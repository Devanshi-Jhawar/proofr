// Step 3: merge companies + founders, extract structured facts from founder bios,
// and score each startup on "would I want to work here" for an early-career engineer.
// Output: app/data/startups.json  (the database the app recommends from)
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { extractFacts } from "../app/js/facts.js";

const RAW = new URL("./raw/", import.meta.url);
const companies = JSON.parse(await readFile(new URL("india_companies.json", RAW), "utf8"));
const founders = JSON.parse(await readFile(new URL("founders.json", RAW), "utf8"));

const WANT_TAGS = /\b(AI|Artificial Intelligence|Generative AI|Machine Learning|Developer Tools|DevTools|B2B|SaaS|Fintech|Infrastructure|API|Open Source|Consumer|Education|Recruiting|HR Tech|Productivity|Analytics|Robotics|Voice|LLM|AI Assistant|Automation|Payments|Hiring)\b/i;

function batchYear(b) { const m = (b || "").match(/(\d{4})/); return m ? +m[1] : 0; }

function score(c, f) {
  let s = 0; const why = [];
  const y = batchYear(c.batch);
  if (c.is_hiring) { s += 25; why.push("hiring now on YC"); }
  if (c.team_size >= 3 && c.team_size <= 60) { s += 25; why.push(`small team (${c.team_size}): real ownership`); }
  else if (c.team_size > 60 && c.team_size <= 250) { s += 12; why.push(`mid-size team (${c.team_size})`); }
  if (y >= 2022) { s += 20; why.push(`recent batch (${c.batch})`); } else if (y >= 2018) { s += 10; }
  const hit = c.tags.filter((t) => WANT_TAGS.test(t));
  if (hit.length) { s += Math.min(20, hit.length * 7); why.push(`space I care about: ${hit.slice(0, 3).join(", ")}`); }
  if (f?.founders?.length) { s += 10; why.push("founders are public and reachable"); }
  return { score: Math.min(100, s), why };
}

const startups = companies.map((c) => {
  const f = founders[c.slug] || {};
  const { score: want_score, why } = score(c, f);
  let domain = null;
  try { domain = new URL(c.website).hostname.replace(/^www\./, ""); } catch {}
  return {
    id: c.slug,
    name: c.name,
    website: c.website,
    domain,
    one_liner: c.one_liner,
    description: c.description,
    team_size: c.team_size,
    industry: c.industry,
    subindustry: c.subindustry,
    tags: c.tags,
    batch: c.batch,
    stage: c.stage,
    is_hiring: c.is_hiring,
    city: f.city || (c.location || "").split(",")[0],
    year_founded: f.year_founded || null,
    linkedin: f.linkedin_url || null,
    logo: c.logo,
    yc_url: c.yc_url,
    want_score,
    want_reasons: why,
    founders: (f.founders || []).filter((x) => x.active !== false).map((x) => ({
      name: x.name,
      title: x.title || "Founder",
      bio: x.bio || "",
      linkedin: x.linkedin || null,
      twitter: x.twitter || null,
      facts: extractFacts(x.bio || ""),
    })),
  };
});

// keep email results from a previous step-4 run, so rebuilding facts never throws away verification work
let prev = null;
try { prev = JSON.parse(await readFile(new URL("../app/data/startups.json", import.meta.url), "utf8")); } catch {}
if (prev) {
  const byId = Object.fromEntries(prev.startups.map((s) => [s.id, s]));
  for (const s of startups) {
    const p = byId[s.id]; if (!p) continue;
    if (p.email_meta) s.email_meta = p.email_meta;
    for (const f of s.founders) { const pf = p.founders.find((x) => x.name === f.name); if (pf?.email) f.email = pf.email; }
  }
}

startups.sort((a, b) => b.want_score - a.want_score);
// Shortlist: the startups I'd actually want to work at (score >= 70, founders known, website live-looking)
for (const s of startups) s.shortlisted = s.want_score >= 70 && s.founders.length > 0 && !!s.domain;

const db = {
  generated_at: new Date().toISOString(),
  source: "yc-oss open dataset (github.com/yc-oss/api) + public YC company pages (robots.txt-allowed)",
  counts: {
    total: startups.length,
    shortlisted: startups.filter((s) => s.shortlisted).length,
    founders: startups.reduce((n, s) => n + s.founders.length, 0),
  },
  ...(prev?.email_summary ? { email_summary: prev.email_summary } : {}),
  startups,
};
await mkdir(new URL("../app/data/", import.meta.url), { recursive: true });
await writeFile(new URL("../app/data/startups.json", import.meta.url), JSON.stringify(db, null, 2));
console.log(db.counts);
