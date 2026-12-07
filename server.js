// Warmline server: serves the static app and adds two small APIs.
//   POST /api/send   -> sends an email. Default: free Ethereal test inbox (no signup, no key).
//                       With SMTP_* env vars set: your own mailbox (e.g. Gmail + app password).
//                       Safety: unless LIVE_MODE=true, it only ever sends to TEST_RECIPIENT / the address the
//                       app gives as reply-to (yourself), never to a founder.
//   GET  /api/mx     -> live MX lookup for a domain (DNS-over-HTTPS)
// No secrets live in the repo: copy .env.example to .env and fill it in locally.
import http from "node:http";
import { readFile, stat } from "node:fs/promises";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import nodemailer from "nodemailer";
import { mxLookup, mailProvider } from "./pipeline/lib/email.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "app");
// tiny .env loader (no dependency)
if (existsSync(".env")) for (const l of readFileSync(".env", "utf8").split(/\r?\n/)) { const m = l.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, ""); }

const PORT = +process.env.PORT || 5173;
const LIVE = process.env.LIVE_MODE === "true";
let transport, via;
async function getTransport() {
  if (transport) return transport;
  if (process.env.SMTP_HOST) {
    transport = nodemailer.createTransport({ host: process.env.SMTP_HOST, port: +(process.env.SMTP_PORT || 465), secure: (process.env.SMTP_PORT || "465") === "465", auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } });
    via = `SMTP (${process.env.SMTP_HOST})`;
  } else {
    const acct = await nodemailer.createTestAccount(); // free throwaway inbox at ethereal.email
    transport = nodemailer.createTransport({ host: acct.smtp.host, port: acct.smtp.port, secure: acct.smtp.secure, auth: { user: acct.user, pass: acct.pass } });
    via = "Ethereal test inbox";
  }
  return transport;
}

// ---- send (shared by /api/send and the scheduler) ----
async function sendOne({ to, subject, text, fromName, replyTo, attachment }) {
  const allowed = [process.env.TEST_RECIPIENT, replyTo].filter(Boolean).map((x) => x.toLowerCase());
  if (!LIVE && !allowed.includes(String(to).toLowerCase()))
    throw Object.assign(new Error("Test mode: the server only sends to your own address. Set LIVE_MODE=true to send to founders."), { code: 403 });
  const t = await getTransport();
  const attachments = attachment?.content ? [{ filename: attachment.filename || "resume.pdf", content: attachment.content, encoding: "base64", contentType: "application/pdf" }] : [];
  const info = await t.sendMail({ from: `"${fromName || "Warmline test"}" <${process.env.SMTP_USER || "warmline@ethereal.email"}>`, to, replyTo, subject, text, attachments });
  return { via, messageId: info.messageId, preview: nodemailer.getTestMessageUrl(info) || null, attached: attachments.length > 0 };
}

// ---- scheduled sending: a tiny persistent queue (.outbox.json) and a worker that checks every 15s ----
const QUEUE = path.join(path.dirname(fileURLToPath(import.meta.url)), ".outbox.json");
let queue = existsSync(QUEUE) ? JSON.parse(readFileSync(QUEUE, "utf8")) : [];
const persist = () => writeFileSync(QUEUE, JSON.stringify(queue, null, 1));
let working = false;
setInterval(async () => {
  if (working) return; working = true;
  try {
    for (const it of queue.filter((x) => x.status === "scheduled" && x.at <= Date.now())) {
      try { Object.assign(it, { status: "sent", sentAt: Date.now(), ...(await sendOne(it)) }); console.log(`scheduled send -> ${it.to} (${it.subject})`); }
      catch (e) { Object.assign(it, { status: "failed", error: e.message }); }
      delete it.attachment; persist();
      await new Promise((r) => setTimeout(r, 2000));
    }
  } finally { working = false; }
}, 15000);

const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".txt": "text/plain" };
const json = (res, code, obj) => { res.writeHead(code, { "content-type": "application/json" }); res.end(JSON.stringify(obj)); };
const body = (req) => new Promise((r) => { let d = ""; req.on("data", (c) => (d += c)); req.on("end", () => { try { r(JSON.parse(d || "{}")); } catch { r({}); } }); });

http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  try {
    if (url.pathname === "/api/health") return json(res, 200, { ok: true, send: true, verify: true, schedule: true, sendVia: process.env.SMTP_HOST ? `SMTP (${process.env.SMTP_HOST})` : "Ethereal test inbox", live: LIVE });

    if (url.pathname === "/api/mx") {
      const mx = await mxLookup(url.searchParams.get("domain") || "");
      return json(res, 200, { mx, provider: mailProvider(mx) });
    }

    if (url.pathname === "/api/send" && req.method === "POST") {
      try { return json(res, 200, { ok: true, ...(await sendOne(await body(req))) }); }
      catch (e) { return json(res, e.code === 403 ? 403 : 500, { ok: false, error: e.message }); }
    }

    if (url.pathname === "/api/schedule" && req.method === "POST") {
      const { items = [] } = await body(req);
      const bad = items.find((x) => !x.to || !x.at);
      if (bad) return json(res, 400, { ok: false, error: "each item needs to and at" });
      if (!LIVE) { const own = items.find((x) => ![process.env.TEST_RECIPIENT, x.replyTo].filter(Boolean).map((y) => y.toLowerCase()).includes(String(x.to).toLowerCase())); if (own) return json(res, 403, { ok: false, error: "Test mode: scheduled emails can only go to your own address." }); }
      const ids = new Set(items.map((x) => x.id));
      queue = queue.filter((x) => !(ids.has(x.id) && x.status === "scheduled")).concat(items.map((x) => ({ ...x, status: "scheduled", createdAt: Date.now() })));
      persist();
      return json(res, 200, { ok: true, scheduled: items.length });
    }
    if (url.pathname === "/api/schedule" && req.method === "DELETE") {
      const id = url.searchParams.get("id");
      queue = queue.filter((x) => !(x.id === id && x.status === "scheduled")); persist();
      return json(res, 200, { ok: true });
    }
    if (url.pathname === "/api/outbox") return json(res, 200, { items: queue.map(({ attachment, text, ...x }) => x) });

    // static files
    let p = path.normalize(path.join(ROOT, decodeURIComponent(url.pathname)));
    if (!p.startsWith(ROOT)) return json(res, 403, { error: "forbidden" });
    if ((await stat(p).catch(() => null))?.isDirectory()) p = path.join(p, "index.html");
    const data = await readFile(p);
    res.writeHead(200, { "content-type": TYPES[path.extname(p)] || "application/octet-stream" });
    res.end(data);
  } catch (e) {
    if (e.code === "ENOENT") { res.writeHead(404); return res.end("not found"); }
    json(res, 500, { ok: false, error: e.message });
  }
}).listen(PORT, () => console.log(`Warmline running at http://localhost:${PORT}  (${LIVE ? "LIVE mode" : "test mode: sends only to you"})`));
