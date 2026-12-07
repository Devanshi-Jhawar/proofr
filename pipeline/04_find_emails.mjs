// Step 4: find and verify founder emails for a sample of the shortlist.
// Usage: node pipeline/04_find_emails.mjs [--limit 25] [--no-smtp]
// Reads  app/data/startups.json, writes email results back into it, plus pipeline/raw/email_report.json
import { readFile, writeFile } from "node:fs/promises";
import { mxLookup, mailProvider, permutations, detectPattern, applyPattern, siteEmails, smtpProbe, gravatarExists, randomLocal } from "./lib/email.mjs";

const args = process.argv.slice(2);
const LIMIT = +(args[args.indexOf("--limit") + 1] || 25) || 25;
const SMTP = !args.includes("--no-smtp");
const DB = new URL("../app/data/startups.json", import.meta.url);
const db = JSON.parse(await readFile(DB, "utf8"));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const targets = db.startups.filter((s) => s.shortlisted && s.founders.length).slice(0, LIMIT);
const report = [];
const t0 = Date.now();

for (const s of targets) {
  const domain = s.domain;
  const mx = await mxLookup(domain);
  const provider = mailProvider(mx);
  const rec = { company: s.name, domain, provider, mx: mx[0]?.host || null, catch_all: null, public_emails: [], pattern: null, founders: [] };

  if (!mx.length) {
    rec.note = "no MX record: domain does not receive email";
    for (const f of s.founders) f.email = { best: null, status: "no_mx", confidence: 0, candidates: [] };
    report.push(rec); console.log(`${s.name}: no MX`); continue;
  }

  // public emails on the company site -> may reveal the naming pattern
  rec.public_emails = await siteEmails(s.website, domain);
  for (const e of rec.public_emails) {
    const local = e.split("@")[0];
    for (const f of s.founders) { const p = detectPattern(local, f.name); if (p) rec.pattern = p; }
  }

  // SMTP: one session per company, all candidates + one random address (catch-all test)
  const cand = Object.fromEntries(s.founders.map((f) => [f.name, permutations(f.name, domain)]));
  let smtp = { results: {}, error: "skipped" };
  if (SMTP) {
    const probeList = [`${randomLocal()}@${domain}`, ...Object.values(cand).flat()];
    smtp = await smtpProbe(mx[0].host, probeList);
    const rnd = smtp.results[probeList[0]];
    rec.catch_all = rnd ? rnd.code === 250 : null;
    // if the random address was refused for policy reasons, the probe tells us nothing about catch-all
    if (rnd && rnd.code >= 500 && !/5\.1\.\d|user unknown|does not exist|no such|not found|invalid recipient|recipient rejected/i.test(rnd.msg)) rec.catch_all = null;
    rec.smtp_error = smtp.error;
  }

  for (const f of s.founders) {
    const list = cand[f.name];
    const scored = [];
    for (const [i, e] of list.entries()) {
      const r = smtp.results[e];
      const onSite = rec.public_emails.includes(e);
      const grav = i < 3 ? await gravatarExists(e) : false; // only top patterns, keeps it cheap
      let status = "unknown", conf = 0.15 - i * 0.015;      // prior: earlier patterns are more common
      if (rec.pattern && e === applyPattern(rec.pattern, f.name, domain)) conf += 0.35;
      if (onSite) { status = "public"; conf = 0.97; }
      // 5.1.x = "no such mailbox" (a real answer). 5.7.x / blocklist text = server refused to answer us (no information).
      else if (r && r.code >= 500 && /5\.1\.\d|user unknown|does not exist|no such|not found|invalid recipient|recipient rejected/i.test(r.msg)) { status = "rejected"; conf = 0.02; }
      else if (r && r.code >= 400) { status = "unknown"; rec.blocked = r.msg; }
      else if (r && r.code === 250 && rec.catch_all === false) { status = "valid"; conf = 0.92; }
      else if (r && r.code === 250 && rec.catch_all) { status = "catch_all"; conf = Math.min(0.6, conf + 0.25); }
      if (grav && status !== "rejected") { conf = Math.max(conf, 0.85); status = status === "unknown" || status === "catch_all" ? "gravatar" : status; }
      scored.push({ email: e, status, smtp: r?.code ?? null, gravatar: grav, confidence: +conf.toFixed(2) });
    }
    scored.sort((a, b) => b.confidence - a.confidence);
    const best = scored[0];
    f.email = {
      best: best && best.status !== "rejected" ? best.email : null,
      status: best?.status || "unknown",
      confidence: best?.confidence || 0,
      candidates: scored.slice(0, 4),
    };
    rec.founders.push({ name: f.name, ...f.email, candidates: undefined });
  }
  s.email_meta = { provider, catch_all: rec.catch_all, pattern: rec.pattern, public_emails: rec.public_emails, checked_at: new Date().toISOString() };
  report.push(rec);
  console.log(`${s.name} [${provider}${rec.catch_all ? ", catch-all" : ""}${rec.smtp_error ? ", smtp: " + rec.smtp_error : ""}] ` + rec.founders.map((f) => `${f.name} -> ${f.best || "-"} (${f.status}, ${f.confidence})`).join(" | "));
  await writeFile(DB, JSON.stringify(db, null, 2)); // save as we go: a crash never loses verification work
  await sleep(1500); // be gentle with mail servers
}

const secs = (Date.now() - t0) / 1000;
const founders = report.flatMap((r) => r.founders);
const summary = {
  companies_checked: report.length,
  founders_checked: founders.length,
  verified_valid: founders.filter((f) => f.status === "valid").length,
  found_public: founders.filter((f) => f.status === "public").length,
  gravatar_confirmed: founders.filter((f) => f.status === "gravatar").length,
  catch_all_guess: founders.filter((f) => f.status === "catch_all").length,
  unknown: founders.filter((f) => f.status === "unknown" || f.status === "rejected").length,
  no_mx: founders.filter((f) => f.status === "no_mx").length,
  catch_all_domains: report.filter((r) => r.catch_all).length,
  providers: report.reduce((a, r) => ((a[r.provider] = (a[r.provider] || 0) + 1), a), {}),
  runtime_seconds: Math.round(secs),
};
db.email_summary = summary;
await writeFile(DB, JSON.stringify(db, null, 2));
await writeFile(new URL("./raw/email_report.json", import.meta.url), JSON.stringify({ summary, report }, null, 2));
console.log("\nSUMMARY", summary);
