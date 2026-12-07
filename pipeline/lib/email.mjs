// Founder email finding + verification. Zero paid APIs, zero keys.
//  1. MX lookup over DNS-over-HTTPS (Cloudflare, free)      -> does the domain take mail at all?
//  2. Public pattern discovery: emails printed on the company's own site (robots.txt respected)
//  3. Candidate permutations from the founder's name (first@, first.last@, ...)
//  4. SMTP RCPT TO probe against the MX (no DATA = no email is ever sent)
//     + a random-address probe to detect catch-all domains
//  5. Gravatar hash lookup as an extra free "this address is real" signal
import net from "node:net";
import { createHash, randomBytes } from "node:crypto";

const UA = "proofr-assignment-research/1.0 (student project; low rate)";

export async function mxLookup(domain) {
  try {
    const r = await fetch(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(domain)}&type=MX`, {
      headers: { accept: "application/dns-json" },
    });
    const j = await r.json();
    return (j.Answer || [])
      .filter((a) => a.type === 15)
      .map((a) => { const [p, h] = a.data.split(" "); return { priority: +p, host: h.replace(/\.$/, "") }; })
      .sort((a, b) => a.priority - b.priority);
  } catch { return []; }
}

export function mailProvider(mx) {
  const h = (mx[0]?.host || "").toLowerCase();
  if (h.includes("google")) return "Google Workspace";
  if (h.includes("outlook") || h.includes("protection.outlook")) return "Microsoft 365";
  if (h.includes("zoho")) return "Zoho Mail";
  if (h.includes("secureserver")) return "GoDaddy";
  if (h.includes("mimecast") || h.includes("pphosted") || h.includes("barracuda")) return "Security gateway";
  return h ? "Other" : "None";
}

const clean = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z]/g, "");

export function permutations(fullName, domain) {
  const parts = fullName.split(/\s+/).map(clean).filter(Boolean);
  const first = parts[0], last = parts.length > 1 ? parts[parts.length - 1] : "";
  if (!first) return [];
  const p = [first];
  if (last) p.push(`${first}.${last}`, `${first}${last}`, `${first[0]}${last}`, `${first}${last[0]}`, `${first[0]}.${last}`, `${first}_${last}`, last);
  return [...new Set(p)].map((u) => `${u}@${domain}`);
}

// Which pattern name a found address follows, so it can be applied to other founders at the same company.
export function detectPattern(local, fullName) {
  const parts = fullName.split(/\s+/).map(clean).filter(Boolean);
  const f = parts[0], l = parts[parts.length - 1];
  const map = { "{first}": f, "{first}.{last}": `${f}.${l}`, "{first}{last}": `${f}${l}`, "{f}{last}": `${f[0]}${l}`, "{first}{l}": `${f}${l[0]}`, "{f}.{last}": `${f[0]}.${l}`, "{last}": l };
  for (const [k, v] of Object.entries(map)) if (v && local.toLowerCase() === v) return k;
  return null;
}
export function applyPattern(pattern, fullName, domain) {
  const parts = fullName.split(/\s+/).map(clean).filter(Boolean);
  const f = parts[0], l = parts[parts.length - 1] || "";
  return pattern.replace("{first}", f).replace("{last}", l).replace("{f}", f[0]).replace("{l}", l[0] || "") + "@" + domain;
}

async function robotsAllows(origin, path) {
  try {
    const r = await fetch(origin + "/robots.txt", { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(6000) });
    if (!r.ok) return true;
    const txt = await r.text();
    let applies = false; const dis = [];
    for (const line of txt.split(/\r?\n/)) {
      const [k, ...v] = line.split(":"); const val = v.join(":").trim();
      if (/^user-agent$/i.test(k.trim())) applies = val === "*";
      else if (applies && /^disallow$/i.test(k.trim()) && val) dis.push(val);
    }
    return !dis.some((d) => path.startsWith(d));
  } catch { return true; }
}

// Emails printed publicly on the company's own pages.
export async function siteEmails(website, domain) {
  const found = new Set();
  let origin;
  try { origin = new URL(website).origin; } catch { return []; }
  for (const path of ["/", "/contact", "/about", "/team", "/careers"]) {
    if (!(await robotsAllows(origin, path))) continue;
    try {
      const r = await fetch(origin + path, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(8000), redirect: "follow" });
      if (!r.ok) continue;
      const html = (await r.text()).slice(0, 2_000_000);
      const re = new RegExp(`[a-z0-9._%+-]+@(?:[a-z0-9-]+\\.)*${domain.replace(/\./g, "\\.")}`, "gi");
      for (const m of html.match(re) || []) found.add(m.toLowerCase());
    } catch {}
    await new Promise((r) => setTimeout(r, 400));
  }
  return [...found].filter((e) => !/\.(png|jpg|svg|webp)$/.test(e));
}

// One SMTP session: EHLO, MAIL FROM, then RCPT TO for each address. QUIT before DATA, so nothing is sent.
export function smtpProbe(mxHost, addresses, { heloDomain = "proofr-research.local", from = "verify@proofr-research.local", timeout = 12000 } = {}) {
  return new Promise((resolve) => {
    const results = {};
    const sock = net.connect(25, mxHost);
    sock.setTimeout(timeout);
    let buf = "", step = 0;
    const queue = [`EHLO ${heloDomain}`, `MAIL FROM:<${from}>`, ...addresses.map((a) => `RCPT TO:<${a}>`), "QUIT"];
    const finish = (err) => { clearTimeout(hard); sock.destroy(); resolve({ results, error: err || null }); };
    const hard = setTimeout(() => finish("hard timeout"), 45000); // never hang on a slow-drip server
    sock.on("data", (d) => {
      buf += d.toString();
      // wait for a complete final reply line ("250 ..." not "250-...")
      const lines = buf.split("\r\n").filter(Boolean);
      const last = lines[lines.length - 1];
      if (!last || !/^\d{3} /.test(last) || !buf.endsWith("\r\n")) return;
      const code = +last.slice(0, 3);
      buf = "";
      if (step >= 3 && step - 3 < addresses.length) {
        results[addresses[step - 3]] = { code, msg: last.slice(4, 160) };
      } else if (code >= 400 && step <= 2) return finish(`${code} ${last.slice(4, 120)}`);
      if (step >= queue.length) return finish();
      sock.write(queue[step] + "\r\n");
      step++;
    });
    // step 0 means banner not yet received; the first data event is the banner and sends EHLO.
    sock.on("timeout", () => finish("timeout"));
    sock.on("close", () => finish(step >= queue.length ? null : "connection closed by server"));
    sock.on("error", (e) => finish(e.message));
  });
}

export async function gravatarExists(email) {
  const h = createHash("md5").update(email.trim().toLowerCase()).digest("hex");
  try {
    const r = await fetch(`https://www.gravatar.com/avatar/${h}?d=404`, { method: "HEAD", signal: AbortSignal.timeout(6000) });
    return r.status === 200;
  } catch { return false; }
}

export const randomLocal = () => "zz-" + randomBytes(6).toString("hex");
