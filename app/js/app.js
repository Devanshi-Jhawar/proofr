import { extractProfile, DOMAINS } from "./facts.js";
import { rankPeople, companyDomains } from "./match.js";
import { draftEmail, ollamaAvailable, polishWithLLM, groundingCheck } from "./compose.js";

// ---------------- state (persisted in localStorage; nothing leaves the browser) ----------------
const LS = "warmline.v1";
const blank = { profile: null, answers: { target: "engineering", interests: [] }, selected: [], drafts: {}, outreach: {}, view: "background" };
let S = { ...blank, ...JSON.parse(localStorage.getItem(LS) || "{}") };
const save = () => localStorage.setItem(LS, JSON.stringify(S));
let DB = null, RANKED = [], SERVER = null, LLM = null;

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const h = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const toast = (html, ms = 3500) => { const t = $("#toast"); t.innerHTML = html; t.hidden = false; clearTimeout(t._t); t._t = setTimeout(() => (t.hidden = true), ms); };
const initials = (n) => n.split(/\s+/).map((x) => x[0]).slice(0, 2).join("").toUpperCase();
const hue = (s) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 360, 7);
const avatar = (name) => `<div class="avatar" style="background:hsl(${hue(name)} 45% 52%)">${h(initials(name))}</div>`;
const logo = (s) => s.logo ? `<div class="avatar"><img src="${h(s.logo)}" alt="" onerror="this.parentNode.textContent='${h(initials(s.name))}';this.parentNode.style.background='hsl(${hue(s.name)} 45% 52%)'"></div>` : avatar(s.name);

// ---------------- navigation ----------------
function go(view) {
  S.view = view; save();
  $("#selBar").hidden = true;
  $$(".view").forEach((v) => v.classList.toggle("active", v.id === "view-" + view));
  $$(".step").forEach((b) => b.classList.toggle("active", b.dataset.view === view));
  const done = { background: !!S.profile, people: S.selected.length > 0, emails: Object.values(S.outreach).some((o) => o.status !== "Drafted"), tracker: false };
  $$(".step").forEach((b) => b.classList.toggle("done", !!done[b.dataset.view] && b.dataset.view !== view));
  ({ background: renderBackground, people: renderPeople, emails: renderEmails, tracker: renderTracker, database: renderDatabase })[view]?.();
  window.scrollTo(0, 0);
}
$$(".step").forEach((b) => b.addEventListener("click", () => go(b.dataset.view)));

// ---------------- 1. background ----------------
async function pdfText(file) {
  const pdfjs = await import("../vendor/pdf.min.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("../vendor/pdf.worker.min.mjs", import.meta.url).href;
  const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
  let out = "";
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const tc = await page.getTextContent();
    // rebuild lines from y positions so bullet points stay on their own line
    let lastY = null;
    for (const it of tc.items) {
      const y = Math.round(it.transform[5]);
      if (lastY !== null && Math.abs(y - lastY) > 2) out += "\n";
      out += it.str + (it.hasEOL ? "\n" : "");
      lastY = y;
    }
    out += "\n";
  }
  return out;
}

function ingest(text, source) {
  const p = extractProfile(text);
  S.profile = { ...p, source, rawLength: text.length };
  if (!S.answers.name && p.name) S.answers.name = p.name;
  if (!S.answers.email && p.email) S.answers.email = p.email;
  if (!S.answers.links) S.answers.links = [p.github, p.linkedin].filter(Boolean).join(" · ");
  if (!S.answers.interests?.length) S.answers.interests = p.domains.slice(0, 4);
  save();
  $("#parseStatus").textContent = `Read ${text.length.toLocaleString()} characters from ${source}.`;
  renderBackground();
}

const drop = $("#drop");
["dragover", "dragenter"].forEach((e) => drop.addEventListener(e, (ev) => { ev.preventDefault(); drop.classList.add("over"); }));
["dragleave", "drop"].forEach((e) => drop.addEventListener(e, () => drop.classList.remove("over")));
drop.addEventListener("drop", (ev) => { ev.preventDefault(); const f = ev.dataTransfer.files[0]; if (f) handleFile(f); });
$("#cvFile").addEventListener("change", (e) => e.target.files[0] && handleFile(e.target.files[0]));
async function handleFile(f) {
  $("#parseStatus").textContent = "Reading " + f.name + "…";
  try {
    if (f.name.toLowerCase().endsWith(".pdf")) {
      if (f.size < 2_000_000) { // keep a copy so it can be attached to emails (stays in this browser)
        const b64 = await new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(String(fr.result).split(",")[1]); fr.readAsDataURL(f); });
        try { localStorage.setItem("warmline.cv", JSON.stringify({ name: f.name, b64 })); } catch {}
      }
      ingest(await pdfText(f), f.name);
    } else ingest(await f.text(), f.name);
  }
  catch (e) { $("#parseStatus").textContent = "Could not read that file: " + e.message; }
}
$("#parseText").addEventListener("click", () => { const t = $("#cvText").value.trim(); if (t) ingest(t, "pasted text"); });

const ANSWER_FIELDS = { "f-name": "name", "f-email": "email", "f-target": "target", "f-role": "role", "f-links": "links", "f-home": "hometown", "f-school": "highSchool", "f-hobbies": "hobbies" };
for (const [id, key] of Object.entries(ANSWER_FIELDS)) $("#" + id).addEventListener("input", (e) => { S.answers[key] = e.target.value; save(); });

function renderBackground() {
  for (const [id, key] of Object.entries(ANSWER_FIELDS)) $("#" + id).value = S.answers[key] || (key === "target" ? "engineering" : "");
  $("#interestChips").innerHTML = Object.keys(DOMAINS).map((d) => `<span class="chip ${S.answers.interests?.includes(d) ? "on" : ""}" data-d="${h(d)}">${h(d)}</span>`).join("");
  $$("#interestChips .chip").forEach((c) => c.addEventListener("click", () => {
    const d = c.dataset.d, a = S.answers.interests || (S.answers.interests = []);
    a.includes(d) ? a.splice(a.indexOf(d), 1) : a.push(d); save(); c.classList.toggle("on");
  }));
  const p = S.profile;
  $("#factsCard").hidden = !p;
  if (!p) return;
  const groups = [
    ["Education", "education", "school", (x) => x.name],
    ["Companies", "companies", "company", (x) => x],
    ["Skills", "skills", "skill", (x) => x],
    ["Cities", "cities", "", (x) => x],
    ["Background", "traits", "", (x) => x],
  ];
  let html = "", n = 0;
  for (const [label, key, cls, fmt] of groups) {
    const arr = p[key] || []; n += arr.length;
    html += `<b>${label}</b><div class="chips">${arr.map((x, i) => `<span class="chip ${cls}">${h(fmt(x))}<x data-k="${key}" data-i="${i}">×</x></span>`).join("")}<input class="add" data-k="${key}" placeholder="+ add" /></div>`;
  }
  html += `<b>Degree</b><div>${h(p.degree || "—")}</div>`;
  html += `<b>Highlights</b><div>${p.highlights?.length ? `<ul class="hl">${p.highlights.map((x) => `<li>${h(x)}</li>`).join("")}</ul>` : '<span class="muted">None found. Add achievement lines to your CV.</span>'}</div>`;
  $("#facts").innerHTML = html;
  $("#factCount").textContent = `${n} facts`;
  $$("#facts x").forEach((x) => x.addEventListener("click", () => { p[x.dataset.k].splice(+x.dataset.i, 1); save(); renderBackground(); }));
  $$("#facts .add").forEach((inp) => inp.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || !inp.value.trim()) return;
    const v = inp.value.trim(), k = inp.dataset.k;
    p[k].push(k === "education" ? { name: v, family: v } : v); save(); renderBackground();
  }));
}
$("#goPeople").addEventListener("click", () => go("people"));

// ---------------- 2. people ----------------
function userModel() {
  const p = S.profile || {}, a = S.answers;
  const roleLabel = a.role || { engineering: "software engineering internship", product: "product internship", business: "growth internship", design: "design internship" }[a.target];
  const personal = [a.hometown, a.highSchool, ...(a.hobbies || "").split(",")].map((x) => (x || "").trim()).filter((x) => x.length >= 3);
  return { ...p, name: a.name || p.name, email: a.email || p.email, interests: a.interests || [], targetRole: a.target, roleLabel, links: a.links, hometown: a.hometown, highSchool: a.highSchool, personal };
}
function rerank() { RANKED = DB ? rankPeople(userModel(), DB) : []; }

function emailBadge(f) {
  const e = f.email;
  if (!e) return `<span class="estatus es-none">email not checked yet</span>`;
  const label = { valid: "verified (SMTP)", public: "public on site", gravatar: "confirmed (Gravatar)", catch_all: "best guess · catch-all domain", unknown: "unverified guess", no_mx: "domain has no mail", rejected: "no valid pattern" }[e.status] || e.status;
  return `<span class="estatus es-${e.status}">✉ ${label}${e.confidence ? ` · ${Math.round(e.confidence * 100)}%` : ""}</span>`;
}

function renderPeople() {
  if (!S.profile) { $("#peopleList").innerHTML = `<div class="empty">Add your background first, so we know who you have things in common with.<br><br><button class="btn primary" onclick="document.querySelector('[data-view=background]').click()">Add background</button></div>`; return; }
  rerank();
  const q = $("#q").value.toLowerCase(), dom = $("#fDomain").value, hiring = $("#fHiring").checked, short = $("#fShort").checked, em = $("#fEmail").checked;
  const list = RANKED.filter((m) => {
    if (short && !m.startup.shortlisted) return false;
    if (hiring && !m.startup.is_hiring) return false;
    if (em && !["valid", "public", "gravatar"].includes(m.founder.email?.status)) return false;
    if (dom && !companyDomains(m.startup).includes(dom)) return false;
    if (q && ![m.founder.name, m.startup.name, m.startup.one_liner, ...(m.startup.tags || [])].join(" ").toLowerCase().includes(q)) return false;
    return true;
  });
  $("#peopleSub").textContent = `${list.length} founders across ${new Set(list.map((m) => m.startup.id)).size} startups, ranked by what you have in common.`;
  SHOWN = list.slice(0, 120).map((m) => m.id);
  $("#selAll").checked = SHOWN.length > 0 && SHOWN.every((id) => S.selected.includes(id));
  $("#peopleList").innerHTML = list.slice(0, 120).map((m) => `
    <div class="person ${S.selected.includes(m.id) ? "sel" : ""}" data-id="${h(m.id)}">
      <input type="checkbox" ${S.selected.includes(m.id) ? "checked" : ""} />
      ${logo(m.startup)}
      <div>
        <div class="pname">${h(m.founder.name)}</div>
        <div class="prole">${h(m.founder.title)} · <b>${h(m.startup.name)}</b> · ${h(m.startup.one_liner || "")}</div>
        <ul class="reasons">${m.reasons.filter((r) => r.kind !== "fit").slice(0, 3).map((r) => `<li class="${r.kind}">${h(r.text)}</li>`).join("")}</ul>
        <div class="ptags">${emailBadge(m.founder)}<span class="pill">${h(m.startup.batch || "")}</span><span class="pill">${h(m.startup.city || "")}</span>${m.startup.team_size ? `<span class="pill">${m.startup.team_size} people</span>` : ""}${m.startup.is_hiring ? '<span class="pill" style="background:var(--ok-soft);color:var(--ok)">hiring</span>' : ""}</div>
      </div>
      <div class="ring" style="--p:${m.score}" title="match score"><b>${m.score}</b></div>
    </div>`).join("") || `<div class="empty">No founders match these filters.</div>`;
  $$(".person").forEach((el) => {
    const id = el.dataset.id;
    el.querySelector("input").addEventListener("click", (e) => { e.stopPropagation(); toggleSel(id, el); });
    el.addEventListener("click", () => openProfile(id));
  });
  updateDraftBtn();
}
function toggleSel(id, el) {
  const i = S.selected.indexOf(id);
  i >= 0 ? S.selected.splice(i, 1) : S.selected.push(id);
  save(); el?.classList.toggle("sel", i < 0); updateDraftBtn();
}
let SHOWN = [];
function updateDraftBtn() {
  const n = S.selected.length, b = $("#draftSelected");
  b.disabled = !n; b.textContent = `Draft emails (${n}) →`;
  $("#selBar").hidden = !n || S.view !== "people"; $("#selN").textContent = `${n} selected`;
}
$("#selAll").addEventListener("change", (e) => {
  S.selected = e.target.checked ? [...new Set([...S.selected, ...SHOWN])] : S.selected.filter((id) => !SHOWN.includes(id));
  save(); renderPeople();
});
$("#selClear").addEventListener("click", () => { S.selected = []; save(); renderPeople(); });
$("#selGo").addEventListener("click", () => { S.cursor = 0; S.emailTab = "drafts"; save(); go("emails"); });
["#q", "#fDomain", "#fHiring", "#fShort", "#fEmail"].forEach((s) => $(s).addEventListener("input", renderPeople));
$("#draftSelected").addEventListener("click", () => go("emails"));

function openProfile(id) {
  const m = RANKED.find((x) => x.id === id); if (!m) return;
  const { startup: s, founder: f } = m, fx = f.facts || {};
  const chips = (arr, cls) => (arr || []).map((x) => `<span class="chip ${cls}">${h(x.name || x)}</span>`).join("") || '<span class="muted small">none found in bio</span>';
  $("#drawer").innerHTML = `
    <button class="btn sm close" id="dclose">Close</button>
    <div class="row">${logo(s)}<span class="pill">${h(s.name)} · ${h(s.batch)}</span></div>
    <h2>${h(f.name)}</h2>
    <div class="muted">${h(f.title)} at ${h(s.name)} · ${h(s.city || "")}</div>
    <div class="row" style="margin-top:12px">
      ${f.linkedin ? `<a class="btn sm" target="_blank" rel="noopener" href="${h(f.linkedin)}">LinkedIn ↗</a>` : ""}
      <a class="btn sm" target="_blank" rel="noopener" href="${h(s.yc_url)}">YC profile ↗</a>
      ${s.website ? `<a class="btn sm" target="_blank" rel="noopener" href="${h(s.website)}">Website ↗</a>` : ""}
      <button class="btn sm brand" id="dsel">${S.selected.includes(id) ? "✓ Selected" : "+ Select for email"}</button>
    </div>
    <div class="sec"><h4>Why this person · match ${m.score}/100</h4><ul class="reasons">${m.reasons.map((r) => `<li class="${r.kind}">${h(r.text)} <span class="muted small">+${r.weight}</span></li>`).join("")}</ul></div>
    <div class="sec"><h4>Experience &amp; background</h4><div class="bio">${h(f.bio || "No public bio.")}</div></div>
    <div class="sec"><h4>Facts we read from the bio</h4>
      <div class="kv"><span>Education</span><div class="chips">${chips(fx.education, "school")}</div><span>Companies</span><div class="chips">${chips(fx.companies, "company")}</div><span>Skills</span><div class="chips">${chips(fx.skills, "skill")}</div><span>Background</span><div class="chips">${chips(fx.traits, "")}</div></div></div>
    <div class="sec"><h4>Company</h4>
      <div class="kv"><span>What they do</span><div>${h(s.one_liner)}</div><span>Team</span><div>${h(s.team_size || "?")} people${s.is_hiring ? " · hiring" : ""}</div><span>Founded</span><div>${h(s.year_founded || "—")}</div><span>Tags</span><div class="chips">${(s.tags || []).map((t) => `<span class="chip">${h(t)}</span>`).join("")}</div></div>
      <p class="muted small" style="margin-top:10px">${h((s.description || "").slice(0, 600))}</p></div>
    <div class="sec"><h4>Email</h4>${emailBlock(f, s)}</div>`;
  $("#drawer").hidden = $("#drawerBg").hidden = false;
  $("#dclose").onclick = $("#drawerBg").onclick = closeDrawer;
  $("#dsel").onclick = () => { toggleSel(id, $(`.person[data-id="${CSS.escape(id)}"]`)); openProfile(id); };
  $("#dverify")?.addEventListener("click", () => liveVerify(f, s, id));
}
function emailBlock(f, s) {
  const e = f.email;
  let html = e?.best ? `<div class="row"><span class="mono">${h(e.best)}</span>${emailBadge(f)}</div>` : `<div>${emailBadge(f)}</div>`;
  if (e?.candidates?.length) html += `<table class="cands" style="margin-top:10px">${e.candidates.map((c) => `<tr><td class="mono">${h(c.email)}</td><td><span class="estatus es-${c.status}">${h(c.status)}</span></td><td>SMTP ${c.smtp ?? "–"}</td><td>${Math.round(c.confidence * 100)}%</td></tr>`).join("")}</table>`;
  if (s.email_meta) html += `<p class="muted small">Mail host: ${h(s.email_meta.provider)}${s.email_meta.catch_all ? " · accepts any address (catch-all), so SMTP can't confirm" : ""}${s.email_meta.pattern ? ` · pattern seen on site: ${h(s.email_meta.pattern)}` : ""}</p>`;
  if (SERVER?.verify) html += `<button class="btn sm" id="dverify">Re-check MX now</button>`;
  return html;
}
async function liveVerify(f, s, id) {
  const r = await fetch(`/api/mx?domain=${encodeURIComponent(s.domain)}`).then((r) => r.json()).catch(() => null);
  toast(r?.mx?.length ? `${h(s.domain)} takes mail via ${h(r.provider)} (${h(r.mx[0].host)})` : `${h(s.domain)}: no MX record found`);
}
function closeDrawer() { $("#drawer").hidden = $("#drawerBg").hidden = true; }
document.addEventListener("keydown", (e) => e.key === "Escape" && closeDrawer());

// ---------------- 3. emails ----------------
function factsText(m, u) {
  return [
    `Founder: ${m.founder.name}, ${m.founder.title} at ${m.startup.name}. Bio: ${m.founder.bio}`,
    `Company: ${m.startup.name}: ${m.startup.one_liner}. ${m.startup.description || ""}`,
    `Sender: ${u.name}. ${u.degree || ""}. Education: ${(u.education || []).map((e) => e.name).join(", ")}. Companies: ${(u.companies || []).join(", ")}. Skills: ${(u.skills || []).join(", ")}. Highlights: ${(u.highlights || []).join(" | ")}. Links: ${u.links || ""}`,
    `Common ground: ${m.reasons.map((r) => r.text).join("; ")}`,
  ].join("\n");
}
function recipient(m) { return S.answers.liveMode ? m.founder.email?.best || "" : S.answers.email || ""; }

// Mapped-style review: one draft at a time ("2 of 7"), send / send & next, resume attached,
// a Drafts / Outbox split, and scheduled sending spread across chosen days and hours.
const CV_KEY = "warmline.cv";
const getCv = () => { try { return JSON.parse(localStorage.getItem(CV_KEY) || "null"); } catch { return null; } };
const isPending = (id) => { const st = S.outreach[id]?.status; return !st || st === "Drafted"; };

function draftItems() {
  rerank();
  const u = userModel();
  const items = S.selected.map((id) => RANKED.find((m) => m.id === id)).filter(Boolean);
  for (const m of items) if (!S.drafts[m.id]) S.drafts[m.id] = draftEmail(m, u);
  save();
  return { u, items, pending: items.filter((m) => isPending(m.id)) };
}

function renderEmails() {
  const { u, items, pending } = draftItems();
  const outbox = Object.entries(S.outreach).filter(([, o]) => o.status && o.status !== "Drafted");
  const tab = S.emailTab || "drafts";
  $("#llmBadge").textContent = LLM ? `Local model ready: ${LLM}` : "Writer: grounded template (start Ollama for AI polish)";
  const cv = getCv();
  let html = `<div class="mtabs">
      <button class="mtab ${tab === "drafts" ? "on" : ""}" data-tab="drafts">Drafts <span>${pending.length}</span></button>
      <button class="mtab ${tab === "outbox" ? "on" : ""}" data-tab="outbox">Outbox <span>${outbox.length}</span></button>
      <div style="margin-left:auto" class="row">
        <label class="tog" title="${cv ? h(cv.name) : "Upload a PDF CV in step 1 to attach it"}"><input type="checkbox" id="attachCv" ${cv && S.attachCv !== false ? "checked" : ""} ${cv ? "" : "disabled"} /> 📎 Attach ${cv ? h(cv.name) : "resume (upload a PDF in step 1)"}</label>
        <button class="btn" id="openSched" ${pending.length && SERVER?.send ? "" : "disabled"} title="${SERVER?.send ? "" : "Scheduling needs the Node server (npm start)"}">Schedule ${pending.length || ""} emails</button>
      </div></div><div id="schedPanel"></div>`;

  if (tab === "outbox") { $("#emailList").innerHTML = html + outboxHtml(outbox); bindEmailChrome(pending, u); bindOutbox(); return; }

  if (!items.length) html += `<div class="empty">Select people on the previous step to draft emails.<br><br><button class="btn primary" onclick="document.querySelector('[data-view=people]').click()">Find people</button></div>`;
  else if (!pending.length) html += `<div class="empty">All ${items.length} drafts are sent or scheduled. See the Outbox, or pick more people.</div>`;
  else {
    S.cursor = Math.min(Math.max(0, S.cursor || 0), pending.length - 1);
    const m = pending[S.cursor], d = S.drafts[m.id];
    const fx = m.founder.facts || {};
    html += `<div class="mail" data-id="${h(m.id)}">
      <div class="mh">${avatar(m.founder.name)}<div><b>${h(m.founder.name)}</b> <span class="muted">· ${h(m.founder.title)}, ${h(m.startup.name)}</span><div class="small">${emailBadge(m.founder)} ${m.founder.email?.best ? `<span class="mono muted">${h(m.founder.email.best)}</span>` : ""}</div></div>
        <div class="pager"><button class="btn sm" id="prevD" ${S.cursor ? "" : "disabled"}>‹</button><span>${S.cursor + 1} of ${pending.length}</span><button class="btn sm" id="nextD" ${S.cursor < pending.length - 1 ? "" : "disabled"}>›</button></div></div>
      <div class="mb">
        <div class="edit">
          <div class="to"><span>To</span><input class="mto" value="${h(recipient(m))}" ${S.answers.liveMode ? "" : "readonly title='Test mode: sends go to your own address'"} /></div>
          <div class="to"><span>Subject</span><input class="msub" value="${h(d.subject)}" /></div>
          <textarea class="mbody">${h(d.body)}</textarea>
          ${cv && S.attachCv !== false ? `<div class="attach">📎 ${h(cv.name)}</div>` : ""}
          <div class="gwarn small" style="color:var(--bad)"></div>
        </div>
        <div class="ground"><h5>Common ground used</h5><ul>${m.reasons.filter((r) => !["fit", "hiring"].includes(r.kind)).map((r) => `<li>${h(r.text)}</li>`).join("") || "<li>None strong: consider skipping</li>"}</ul>
          <h5>Background</h5><div class="chips" style="margin-bottom:10px">${[...(fx.education || []).map((e) => `<span class="chip school">${h(e.name)}</span>`), ...(fx.companies || []).map((c) => `<span class="chip company">${h(c)}</span>`)].join("") || '<span class="muted">—</span>'}</div>
          <h5>Their bio</h5><p class="muted" style="margin:0">${h((m.founder.bio || "—").slice(0, 320))}${(m.founder.bio || "").length > 320 ? "…" : ""}</p>
          <h5 style="margin-top:12px">Company</h5><p class="muted" style="margin:0">${h(m.startup.one_liner || "")} · ${h(m.startup.team_size || "?")} people · ${h(m.startup.batch || "")}</p></div>
      </div>
      <div class="mf">
        <button class="btn ghost mremove" title="Remove from this batch">🗑</button>
        <button class="btn mregen">Reset draft</button>
        <button class="btn mcopy">Copy</button>
        ${LLM ? '<button class="btn mllm">✨ Polish with local AI</button>' : ""}
        <span class="wc"></span>
        <button class="btn msend">${SERVER?.send ? "Send" : "Open in Gmail"}</button>
        <button class="btn brand msendnext">${SERVER?.send ? "Send & next →" : "Gmail & next →"}</button>
      </div></div>`;
  }
  $("#emailList").innerHTML = html;
  bindEmailChrome(pending, u);
  if (!pending.length) return;

  const m = pending[S.cursor], id = m.id, el = $(".mail");
  const body = $(".mbody", el), sub = $(".msub", el), wc = $(".wc", el);
  const count = () => { const n = body.value.split(/\s+/).filter(Boolean).length; wc.textContent = `${n} words${n > 150 ? " · try to keep it under 150" : ""}`; };
  count();
  body.addEventListener("input", () => { S.drafts[id].body = body.value; save(); count(); });
  sub.addEventListener("input", () => { S.drafts[id].subject = sub.value; save(); });
  $("#prevD").onclick = () => { S.cursor--; save(); renderEmails(); };
  $("#nextD").onclick = () => { S.cursor++; save(); renderEmails(); };
  $(".mcopy", el).onclick = () => { navigator.clipboard.writeText(`Subject: ${sub.value}\n\n${body.value}`); toast("Copied"); };
  $(".mregen", el).onclick = () => { S.drafts[id] = draftEmail(m, u); save(); renderEmails(); };
  $(".mremove", el).onclick = () => { S.selected = S.selected.filter((x) => x !== id); save(); renderEmails(); };
  $(".mllm", el)?.addEventListener("click", async (e) => {
    e.target.disabled = true; e.target.textContent = "Polishing…";
    try {
      const facts = factsText(m, u);
      const out = await polishWithLLM(body.value, facts, LLM);
      const g = groundingCheck(out, facts + "\n" + body.value);
      if (g.ok) { body.value = out; S.drafts[id].body = out; save(); count(); $(".gwarn", el).textContent = ""; toast("Polished. Every name and number checked against the facts."); }
      else $(".gwarn", el).textContent = `Rejected the AI rewrite: it added things not in the facts (${g.unknown.slice(0, 5).join(", ")}). Kept your draft.`;
    } catch (err) { toast("Local model error: " + h(err.message)); }
    e.target.disabled = false; e.target.textContent = "✨ Polish with local AI";
  });
  const doSend = async (btn) => {
    const to = $(".mto", el).value.trim();
    if (!to) { toast("Add your email in step 1 first (test sends go to you)."); return false; }
    const rec = { status: "Sent", sentAt: Date.now(), to, subject: sub.value, body: body.value, name: m.founder.name, company: m.startup.name, title: m.founder.title, score: m.score, test: !S.answers.liveMode };
    if (SERVER?.send) {
      const label = btn.textContent; btn.disabled = true; btn.textContent = "Sending…";
      try {
        const r = await fetch("/api/send", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ to, subject: sub.value, text: body.value, fromName: u.name, replyTo: u.email, attachment: attachmentFor() }) }).then((r) => r.json());
        if (!r.ok) throw new Error(r.error);
        rec.preview = r.preview || null; rec.via = r.via; rec.attached = !!attachmentFor();
        toast(r.preview ? `Sent to a test inbox (${h(r.via)}). <a target="_blank" href="${h(r.preview)}">Open it</a>` : `Sent via ${h(r.via)} to ${h(to)}`, 7000);
      } catch (err) { btn.disabled = false; btn.textContent = label; toast("Send failed: " + h(err.message)); return false; }
    } else {
      window.open(`https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(to)}&su=${encodeURIComponent(sub.value)}&body=${encodeURIComponent(body.value)}`, "_blank");
      rec.via = "Gmail compose";
    }
    S.outreach[id] = { ...(S.outreach[id] || {}), ...rec, history: [...(S.outreach[id]?.history || []), { at: Date.now(), event: `Sent (${rec.via})` }] };
    save(); return true;
  };
  // after a send the item leaves the pending list, so the same cursor already points at the next draft
  $(".msend", el).onclick = async (e) => { if (await doSend(e.target)) { S.cursor = Math.max(0, S.cursor - (S.cursor >= pending.length - 1 ? 1 : 0)); renderEmails(); } };
  $(".msendnext", el).onclick = async (e) => { if (await doSend(e.target)) { if (S.cursor >= pending.length - 1) S.cursor = 0; save(); renderEmails(); } };
}

function attachmentFor() {
  const cv = getCv();
  return cv && S.attachCv !== false ? { filename: cv.name, content: cv.b64 } : null;
}

function bindEmailChrome(pending, u) {
  $$(".mtab").forEach((b) => (b.onclick = () => { S.emailTab = b.dataset.tab; save(); renderEmails(); }));
  const ac = $("#attachCv"); if (ac) ac.onchange = () => { S.attachCv = ac.checked; save(); renderEmails(); };
  const os = $("#openSched"); if (os) os.onclick = () => renderSchedule(pending, u);
}

// ---------- scheduling: choose days + a time window; sends are spread evenly with a little jitter ----------
function renderSchedule(pending, u) {
  const days = [...Array(7)].map((_, i) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + i); return d; });
  const sc = S.sched || (S.sched = { days: days.map((d) => d.getDay() >= 2 && d.getDay() <= 4), start: "10:15", end: "14:15" });
  if (sc.days.length !== 7) sc.days = days.map((d) => d.getDay() >= 2 && d.getDay() <= 4);
  const pct = (t) => { const [hh, mm] = t.split(":").map(Number); return ((hh * 60 + mm - 360) / (18 * 60)) * 100; }; // 6 AM..12 AM track
  $("#schedPanel").innerHTML = `<div class="card sched">
    <div class="row between"><h3>When should these ${pending.length} emails go out?</h3><span class="muted small">Your time zone: ${h(Intl.DateTimeFormat().resolvedOptions().timeZone)}</span></div>
    <div class="row" style="margin-bottom:12px"><label class="tog">From <input type="time" id="sStart" value="${sc.start}" style="width:auto"></label><label class="tog">to <input type="time" id="sEnd" value="${sc.end}" style="width:auto"></label><span class="muted small">Founders read email best mid-morning to early afternoon, Tue–Thu.</span></div>
    ${days.map((d, i) => { const past = i === 0 && new Date().getHours() * 60 + new Date().getMinutes() > toMin(sc.end); return `<div class="srow">
      <label class="tog"><input type="checkbox" data-i="${i}" ${sc.days[i] && !past ? "checked" : ""} ${past ? "disabled" : ""}> <b>${d.toLocaleDateString(undefined, { weekday: "short" })}</b> <span class="muted">${d.toLocaleDateString(undefined, { day: "numeric", month: "short" })}${i === 0 ? " · today" : ""}</span></label>
      <div class="strack">${sc.days[i] && !past ? `<i style="left:${pct(sc.start)}%;width:${pct(sc.end) - pct(sc.start)}%"></i>` : ""}</div>
      <span class="small muted">${past ? "Passed" : sc.days[i] ? `${sc.start}–${sc.end}` : "Off"}</span></div>`; }).join("")}
    <div class="row end"><span id="sSummary" class="muted small"></span><button class="btn ghost" id="sCancel">Cancel</button><button class="btn brand" id="sGo">Schedule ${pending.length} emails</button></div></div>`;
  const slots = () => planSlots(pending.length, days, sc);
  const sum = () => { const s = slots(); const ds = [...new Set(s.map((t) => new Date(t).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })))]; $("#sSummary").textContent = s.length ? `${s.length} emails across ${ds.join(", ")}` : "Pick at least one day with time left in the window"; $("#sGo").disabled = !s.length; };
  sum();
  $$("#schedPanel input[data-i]").forEach((c) => (c.onchange = () => { sc.days[+c.dataset.i] = c.checked; save(); renderSchedule(pending, u); }));
  $("#sStart").onchange = (e) => { sc.start = e.target.value; save(); renderSchedule(pending, u); };
  $("#sEnd").onchange = (e) => { sc.end = e.target.value; save(); renderSchedule(pending, u); };
  $("#sCancel").onclick = () => ($("#schedPanel").innerHTML = "");
  $("#sGo").onclick = async () => {
    const at = slots();
    const items = pending.map((m, i) => ({ id: m.id, at: at[i], to: recipient(m), subject: S.drafts[m.id].subject, text: S.drafts[m.id].body, fromName: u.name, replyTo: u.email, attachment: attachmentFor() }));
    if (items.some((x) => !x.to)) return toast("Add your email in step 1 first (test sends go to you).");
    const r = await fetch("/api/schedule", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ items }) }).then((r) => r.json()).catch((e) => ({ ok: false, error: e.message }));
    if (!r.ok) return toast("Could not schedule: " + h(r.error));
    for (const [i, m] of pending.entries()) S.outreach[m.id] = { ...(S.outreach[m.id] || {}), status: "Scheduled", scheduledFor: at[i], to: items[i].to, subject: items[i].subject, body: items[i].text, name: m.founder.name, company: m.startup.name, title: m.founder.title, score: m.score, test: !S.answers.liveMode, via: "Scheduled", history: [{ at: Date.now(), event: "Scheduled" }] };
    S.emailTab = "outbox"; save(); toast(`Scheduled ${items.length} emails. The server sends them on time while it's running.`); renderEmails();
  };
}
const toMin = (t) => { const [a, b] = t.split(":").map(Number); return a * 60 + b; };
export function planSlots(n, days, sc) {
  const wins = [];
  for (const [i, d] of days.entries()) {
    if (!sc.days[i]) continue;
    let s = d.getTime() + toMin(sc.start) * 6e4; const e = d.getTime() + toMin(sc.end) * 6e4;
    s = Math.max(s, Date.now() + 2 * 6e4);
    if (e > s) wins.push([s, e]);
  }
  const total = wins.reduce((a, [s, e]) => a + (e - s), 0);
  if (!n || !total) return [];
  const step = total / n, out = [];
  for (let k = 0; k < n; k++) {
    let off = step * k + step * (0.2 + 0.6 * ((k * 7919) % 100) / 100); // deterministic jitter inside each slot
    for (const [s, e] of wins) { if (off < e - s) { out.push(Math.round(s + off)); break; } off -= e - s; }
  }
  return out;
}

// ---------- outbox ----------
function outboxHtml(rows) {
  if (!rows.length) return `<div class="empty">Nothing sent or scheduled yet.</div>`;
  rows.sort((a, b) => (b[1].sentAt || b[1].scheduledFor || 0) - (a[1].sentAt || a[1].scheduledFor || 0));
  return `<div class="card flush"><table class="tbl"><thead><tr><th>Person</th><th>Subject</th><th>Status</th><th>When</th><th></th></tr></thead><tbody>${rows.map(([id, o]) => `<tr data-id="${h(id)}">
    <td><b>${h(o.name)}</b><div class="muted small">${h(o.company)}</div><div class="mono small muted">${h(o.to || "")}${o.test ? " · test" : ""}</div></td>
    <td class="small">${h(o.subject || "")}${o.attached ? ' <span class="muted">📎</span>' : ""}</td>
    <td class="st-${h(o.status)}"><b>${h(o.status)}</b>${o.error ? `<div class="small" style="color:var(--bad)">${h(o.error)}</div>` : ""}</td>
    <td class="small">${o.status === "Scheduled" ? new Date(o.scheduledFor).toLocaleString(undefined, { weekday: "short", hour: "2-digit", minute: "2-digit" }) : o.sentAt ? new Date(o.sentAt).toLocaleString() : ""}<div class="muted">${h(o.via || "")}${o.preview ? ` · <a target="_blank" href="${h(o.preview)}">view</a>` : ""}</div></td>
    <td>${o.status === "Scheduled" ? '<button class="btn sm ocancel">Cancel</button>' : ""}</td></tr>`).join("")}</tbody></table></div>`;
}
function bindOutbox() {
  $$("#emailList tr[data-id]").forEach((tr) => {
    const id = tr.dataset.id;
    $(".ocancel", tr)?.addEventListener("click", async () => {
      await fetch(`/api/schedule?id=${encodeURIComponent(id)}`, { method: "DELETE" }).catch(() => {});
      S.outreach[id].status = "Drafted"; delete S.outreach[id].scheduledFor; save(); renderEmails();
    });
  });
}
// pull scheduled-send results from the server so Outbox/Tracker show "Sent" with the preview link
async function syncOutbox() {
  if (!SERVER?.send) return;
  const q = await fetch("/api/outbox").then((r) => r.json()).catch(() => null);
  if (!q?.items) return;
  let changed = false;
  for (const it of q.items) {
    const o = S.outreach[it.id];
    if (!o || o.status !== "Scheduled" || it.status === "scheduled") continue;
    if (it.status === "sent") Object.assign(o, { status: "Sent", sentAt: it.sentAt, via: it.via, preview: it.preview, attached: !!it.attached });
    else Object.assign(o, { status: "Bounced", error: it.error });
    (o.history ||= []).push({ at: Date.now(), event: o.status });
    changed = true;
  }
  if (changed) { save(); if (S.view === "emails") renderEmails(); if (S.view === "tracker") renderTracker(); }
}
setInterval(syncOutbox, 15000);


// ---------------- 4. tracker ----------------
const STATUSES = ["Drafted", "Scheduled", "Sent", "Replied", "Meeting", "Declined", "Bounced"];
const DAY = 864e5;
function renderTracker() {
  const rows = Object.entries(S.outreach);
  const c = (st) => rows.filter(([, o]) => o.status === st).length;
  const due = rows.filter(([, o]) => o.status === "Sent" && Date.now() - o.sentAt > 4 * DAY).length;
  const replyRate = rows.length ? Math.round(((c("Replied") + c("Meeting")) / rows.filter(([, o]) => o.status !== "Drafted").length || 0) * 100) : 0;
  $("#stats").innerHTML = [["Contacted", rows.length], ["Awaiting reply", c("Sent")], ["Replied", c("Replied")], ["Meetings", c("Meeting")], ["Follow-ups due", due], ["Reply rate", (isFinite(replyRate) ? replyRate : 0) + "%"]].map(([k, v]) => `<div class="stat"><b>${v}</b><span>${k}</span></div>`).join("");
  if (!rows.length) { $("#trackTbl").innerHTML = `<tr><td class="empty" style="border:0">Nothing sent yet. Sent emails show up here.</td></tr>`; return; }
  rows.sort((a, b) => (b[1].sentAt || 0) - (a[1].sentAt || 0));
  $("#trackTbl").innerHTML = `<thead><tr><th>Person</th><th>Status</th><th>Sent</th><th>Next step</th><th>Notes</th><th></th></tr></thead><tbody>` + rows.map(([id, o]) => {
    const age = o.sentAt ? Math.floor((Date.now() - o.sentAt) / DAY) : null;
    const next = o.status === "Scheduled" ? `Sends ${new Date(o.scheduledFor).toLocaleString(undefined, { weekday: "short", hour: "2-digit", minute: "2-digit" })}` : o.status === "Sent" ? (age >= 4 ? `<span class="due">Follow up now</span>` : `Follow up in ${4 - age}d`) : o.status === "Replied" ? "Book a call" : o.status === "Meeting" ? "Prepare" : "—";
    return `<tr data-id="${h(id)}"><td><b>${h(o.name)}</b><div class="muted small">${h(o.title || "")}, ${h(o.company)}</div><div class="mono small muted">${h(o.to || "")}${o.test ? " · test send" : ""}</div></td>
      <td><select class="tstat st-${o.status}">${STATUSES.map((s) => `<option ${s === o.status ? "selected" : ""}>${s}</option>`).join("")}</select></td>
      <td>${o.sentAt ? new Date(o.sentAt).toLocaleDateString() : o.scheduledFor ? "scheduled" : "—"}<div class="muted small">${h(o.via || "")}</div></td>
      <td>${next}</td>
      <td><input class="note" value="${h(o.notes || "")}" placeholder="Add a note" /></td>
      <td>${o.status === "Sent" ? '<button class="btn sm tfu">Draft follow-up</button>' : ""}</td></tr>`;
  }).join("") + "</tbody>";
  $$("#trackTbl tr[data-id]").forEach((tr) => {
    const id = tr.dataset.id, o = S.outreach[id];
    $(".tstat", tr).onchange = (e) => { o.status = e.target.value; (o.history ||= []).push({ at: Date.now(), event: o.status }); save(); renderTracker(); };
    $(".note", tr).oninput = (e) => { o.notes = e.target.value; save(); };
    $(".tfu", tr)?.addEventListener("click", () => {
      const first = o.name.split(" ")[0];
      const text = `Hi ${first},\n\nFloating this back up in case it got buried. Happy to share a short note on how I'd contribute at ${o.company} if that's easier than a call.\n\nThanks,\n${S.answers.name || ""}`;
      navigator.clipboard.writeText(`Subject: Re: ${o.subject}\n\n${text}`); toast("Follow-up copied to clipboard");
    });
  });
}
$("#exportCsv").addEventListener("click", () => {
  const rows = [["name", "title", "company", "to", "status", "sent_at", "subject", "notes"], ...Object.values(S.outreach).map((o) => [o.name, o.title, o.company, o.to, o.status, o.sentAt ? new Date(o.sentAt).toISOString() : "", o.subject, o.notes || ""])];
  const csv = rows.map((r) => r.map((x) => `"${String(x ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" })); a.download = "warmline-outreach.csv"; a.click();
});

// ---------------- database ----------------
function renderDatabase() {
  const c = DB.counts, es = DB.email_summary;
  $("#dbSub").innerHTML = `${c.total} active India-based startups, ${c.shortlisted} on my shortlist, ${c.founders} founders. Source: ${h(DB.source)}. Built ${new Date(DB.generated_at).toLocaleDateString()}.`;
  $("#emailSummary").innerHTML = es ? [["Founders checked", es.founders_checked], ["SMTP-verified", es.verified_valid], ["Found on site", es.found_public], ["Gravatar-confirmed", es.gravatar_confirmed], ["Best guess (catch-all)", es.catch_all_guess], ["Unresolved", es.unknown + es.no_mx]].map(([k, v]) => `<div class="stat"><b>${v}</b><span>${k}</span></div>`).join("") : "";
  const q = $("#dq").value.toLowerCase(), short = $("#dShort").checked;
  const rows = DB.startups.filter((s) => (!short || s.shortlisted) && (!q || [s.name, s.one_liner, ...(s.tags || [])].join(" ").toLowerCase().includes(q)));
  $("#dbTbl").innerHTML = `<thead><tr><th>Startup</th><th>Batch</th><th>Team</th><th>Fit</th><th>Why I'd work here</th><th>Founders · email</th></tr></thead><tbody>` + rows.map((s) => `<tr>
    <td><div class="row" style="flex-wrap:nowrap">${logo(s)}<div><b>${h(s.name)}</b><div class="muted small">${h(s.one_liner || "")}</div><div class="small muted">${h(s.city || "")}${s.is_hiring ? " · hiring" : ""}</div></div></div></td>
    <td class="small">${h(s.batch)}</td><td>${h(s.team_size ?? "")}</td><td><b>${s.want_score}</b></td>
    <td class="small muted">${s.want_reasons.map(h).join("<br>")}</td>
    <td class="small">${s.founders.map((f) => `<div>${h(f.name)} ${f.email?.best ? `<span class="mono">${h(f.email.best)}</span>` : ""} ${f.email ? `<span class="estatus es-${f.email.status}">${h(f.email.status)}</span>` : ""}</div>`).join("") || '<span class="muted">—</span>'}</td></tr>`).join("") + "</tbody>";
}
["#dq", "#dShort"].forEach((s) => $(s).addEventListener("input", renderDatabase));

// ---------------- boot ----------------
async function boot() {
  DB = await fetch("data/startups.json").then((r) => r.json());
  $("#dbcount").textContent = `${DB.counts.total} startups · ${DB.counts.founders} founders`;
  const doms = new Set(DB.startups.flatMap(companyDomains));
  $("#fDomain").innerHTML += [...doms].sort().map((d) => `<option>${h(d)}</option>`).join("");
  SERVER = await fetch("/api/health").then((r) => (r.ok ? r.json() : null)).catch(() => null);
  $("#serverBadge").textContent = SERVER ? `Server: sending via ${SERVER.sendVia}` : "Static mode: sends open Gmail compose";
  const live = !!S.answers.liveMode;
  $("#modeBadge").className = "badge " + (live ? "live" : "safe");
  $("#modeBadge").textContent = live ? "LIVE mode: emails go to founders" : "Test mode: every email goes to you";
  ollamaAvailable().then((m) => { LLM = m; if (S.view === "emails") renderEmails(); });
  go(S.view || "background");
  syncOutbox();
}
boot();
