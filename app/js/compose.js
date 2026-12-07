// Email drafting. The default writer is a grounded template: every sentence is built from a fact that is
// shown on screen (user's CV or the founder's public bio), so nothing in the email can be made up.
// An optional local open-source model (Ollama) can polish the wording; a guard then rejects any draft
// that introduces names, numbers or companies that were not in the facts.

// "RamAIn - AI employees that do business tasks just…" -> "AI employees that do business tasks"
function cleanLiner(s) {
  let t = s.one_liner || "";
  if (t.toLowerCase().startsWith(s.name.toLowerCase())) t = t.slice(s.name.length).replace(/^\s*[-–:|,]\s*/, "");
  t = t.trim();
  if (/(…|\.\.\.)$/.test(t)) t = t.replace(/(…|\.\.\.)$/, "").split(/\s+/).slice(0, -1).join(" ").replace(/\s+(just|and|or|to|for|with|the|a|of)$/i, "");
  t = t.replace(/\.$/, "");
  // lowercase "Platform for…" but keep acronyms like "AI video editor"
  return t ? (/^[A-Z][a-z]/.test(t) ? t.charAt(0).toLowerCase() : t.charAt(0)) + t.slice(1).replace(/^ai/, "AI") : "";
}
const first = (name) => (name || "").split(/\s+/)[0];

function hookFrom(match, user) {
  const r = match.reasons;
  const s = match.startup;
  const byKind = (k) => r.find((x) => x.kind === k);
  if (byKind("personal")) {
    const t = byKind("personal").text;
    if (t.startsWith("You both have roots in")) return `I noticed you have roots in ${t.replace("You both have roots in ", "")}; so do I.`;
    if (t.startsWith("You went to the same school")) return `I noticed we went to the same school, ${t.split(": ")[1]}.`;
    return `I noticed you're into ${t.replace("You both mention ", "")} too; so am I.`;
  }
  if (byKind("school")) {
    const ue = (user.education || [])[0]?.name;
    const fe = (match.founder.facts.education || []).find((e) => e.name === ue || e.family === (user.education || [])[0]?.family)?.name;
    return fe === ue ? `I noticed you're a ${fe} alum too.` : `I noticed you're from ${fe}; I'm at ${ue}, part of the same network.`;
  }
  if (byKind("company")) return `I noticed we've both spent time at ${byKind("company").text.replace("You have both worked at ", "")}.`;
  if (byKind("trait") && /started/.test(byKind("trait").text)) return `I've started a company myself, so ${s.name}'s story stood out to me.`;
  if (byKind("domain")) return `I've been building in ${(byKind("domain").text.match(/works in (.+?),/)?.[1] || "this space").split(" & ")[0]} myself, and ${s.name} is one of the teams I keep coming back to.`;
  return `I came across ${s.name} on YC's directory and wanted to reach out directly.`;
}

function proofFrom(match, user) {
  // pick the user's highlight that overlaps most with the company's words
  const ctext = [match.startup.one_liner, match.startup.description, (match.startup.tags || []).join(" ")].join(" ").toLowerCase();
  const words = (h) => h.toLowerCase().split(/\W+/).filter((w) => w.length > 3 && ctext.includes(w)).length;
  const best = [...(user.highlights || [])].sort((a, b) => words(b) - words(a))[0];
  if (best) return best.replace(/\.$/, "");
  if (user.companies?.length) return `I've worked at ${user.companies.slice(0, 2).join(" and ")}${user.skills?.length ? `, mostly with ${user.skills.slice(0, 3).join(", ")}` : ""}`;
  if (user.skills?.length) return `I build with ${user.skills.slice(0, 4).join(", ")}`;
  return "";
}

export function draftEmail(match, user, opts = {}) {
  const s = match.startup, f = match.founder;
  const role = opts.role || user.roleLabel || "internship";
  // Mapped-style subject: lead with the connection, then who you are and what you want
  const top = match.reasons.find((x) => ["personal", "school", "company"].includes(x.kind)) || match.reasons.find((x) => x.kind === "domain");
  const conn = !top ? "" : top.kind === "personal" ? `${top.text.replace(/^You both mention |^You both have roots in |^You went to the same school: /, "")} connection`
    : top.kind === "school" ? `${(user.education || [])[0]?.family || "Alumni"} connection` : top.kind === "company" ? `Fellow ${top.text.replace("You have both worked at ", "")} alum` : `${(top.text.match(/works in (.+?)[,&]/)?.[1] || "").trim()} builder`;
  const who = `${user.education?.[0]?.name ? user.education[0].name + " " : ""}student`;
  const subject = opts.subject || `${conn ? conn.charAt(0).toUpperCase() + conn.slice(1) + " | " : ""}${who} interested in a ${role} at ${s.name}`;
  const proof = proofFrom(match, user);
  const school = user.education?.[0]?.name;
  const degree = user.degree ? user.degree.split(/[,(|]/)[0].trim() : "";
  const me = user.name ? `I'm ${first(user.name)}${degree ? `, a ${degree} student${school ? ` at ${school}` : ""}` : school ? `, a student at ${school}` : ""}.` : "";
  const what = cleanLiner(s) ? `${s.name}: ${cleanLiner(s)}` : s.name;
  const lines = [
    `Hi ${first(f.name)},`,
    "",
    `${hookFrom(match, user)} ${me}`.trim(),
    "",
    `I'd love to help build ${what}.${proof ? ` The most relevant thing I've done: ${proof.replace(/\s*\.?$/, "")}.` : ""}`,
    "",
    `Would you be open to a 15-minute chat about a ${role} at ${s.name}?${user.links ? ` My work: ${user.links}` : ""}`,
    "",
    "Thanks,",
    user.name || "",
  ];
  return { subject, body: lines.join("\n").replace(/\n{3,}/g, "\n\n").trim() };
}

// ---------- optional: local open-source model via Ollama (no key, runs on the user's machine) ----------
export async function ollamaAvailable(base = "http://localhost:11434") {
  try { const r = await fetch(base + "/api/tags", { signal: AbortSignal.timeout(1500) }); if (!r.ok) return null; const j = await r.json(); return j.models?.[0]?.name || null; } catch { return null; }
}

export async function polishWithLLM(draft, facts, model, base = "http://localhost:11434") {
  const prompt = `Rewrite this cold email so it reads warm, specific and human. Keep it under 120 words.
RULES: Use ONLY the facts given. Do not add any company, school, number, metric or claim that is not in FACTS or DRAFT. Keep the greeting name and the sign-off. Output only the email body.
FACTS:\n${facts}\nDRAFT:\n${draft}`;
  const r = await fetch(base + "/api/generate", { method: "POST", body: JSON.stringify({ model, prompt, stream: false, options: { temperature: 0.4 } }) });
  const j = await r.json();
  return (j.response || "").trim();
}

// Hallucination guard: every capitalised term and number in the new text must exist in the source text.
export function groundingCheck(text, source) {
  const src = source.toLowerCase();
  const tokens = [...new Set((text.match(/\b([A-Z][a-zA-Z0-9&.'-]{2,}|\d[\d,.%x+]*)\b/g) || []))];
  const common = /^(Hi|Hello|Hey|Thanks|Thank|Best|Regards|Would|I'm|I've|I'd|Most|My|Your|You|The|This|That|And|But|Also|Cheers|Happy|Looking|Hope|Just|Since|When|While|What|Recently|Currently|Really|Would|Could|Open|Love)$/;
  const unknown = tokens.filter((t) => !common.test(t) && !src.includes(t.toLowerCase()));
  return { ok: unknown.length === 0, unknown };
}
