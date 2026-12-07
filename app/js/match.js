// Rank people (founders) for a user. Every point added produces a human-readable reason,
// so the "why this person" text is the scoring itself, not a separate generated explanation.
import { DOMAINS } from "./facts.js";

const lc = (a) => (a || []).map((x) => x.toLowerCase());

export function companyDomains(s) {
  const text = [s.one_liner, s.description, (s.tags || []).join(" "), s.industry, s.subindustry].join(" ");
  return Object.entries(DOMAINS).filter(([, re]) => re.test(text)).map(([d]) => d);
}

export function scorePerson(user, startup, founder) {
  const reasons = []; // {kind, text, weight}
  const f = founder.facts || {};
  let score = 0;
  const add = (w, kind, text) => { score += w; reasons.push({ kind, text, weight: w }); };

  // 1. shared education (strongest warm hook)
  for (const ue of user.education || []) {
    const exact = (f.education || []).find((fe) => fe.name === ue.name);
    const fam = !exact && (f.education || []).find((fe) => fe.family === ue.family && !["US", "UK", "SG"].includes(fe.family));
    if (exact) { add(30, "school", `You both studied at ${ue.name}`); break; }
    if (fam) { add(15, "school", `Both from the ${ue.family} network (${fe_name(fam)} / ${ue.name})`); break; }
  }
  // 1b. personal connection (Mapped's strongest hook): hometown, school, hobbies the founder also mentions
  const bio = " " + (founder.bio || "").toLowerCase() + " ";
  const hit = (user.personal || []).find((p) => new RegExp(`[^a-z]${p.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}[^a-z]`).test(bio));
  if (hit) add(22, "personal", hit === user.hometown ? `You both have roots in ${hit}` : hit === user.highSchool ? `You went to the same school: ${hit}` : `You both mention ${hit}`);

  // 2. shared past employer
  const sharedCo = (user.companies || []).filter((c) => lc(f.companies).includes(c.toLowerCase()));
  if (sharedCo.length) add(25, "company", `You have both worked at ${sharedCo[0]}`);

  // 3. domain fit: user interests vs what the company does
  const cd = companyDomains(startup);
  const di = (user.interests || []).filter((d) => cd.includes(d));
  if (di.length) add(Math.min(24, 10 + di.length * 5), "domain", `${startup.name} works in ${di.slice(0, 2).join(" & ")}, which you're interested in`);

  // 4. skills the company's work needs, that the user has
  const ctext = [startup.one_liner, startup.description, (startup.tags || []).join(" ")].join(" ").toLowerCase();
  const sk = (user.skills || []).filter((s) => s.length > 1 && new RegExp(`(^|[^a-z0-9])${s.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^a-z0-9+#])`).test(ctext) && !["ar", "vr", "go"].includes(s.toLowerCase()));
  if (sk.length) add(Math.min(15, sk.length * 5), "skills", `Their product uses ${sk.slice(0, 3).join(", ")}, which you know`);

  // 5. shared founder trait (e.g. both founded something, both did research)
  const tr = (user.traits || []).filter((t) => (f.traits || []).includes(t) && t !== "dropout");
  if (tr.length) add(6, "trait", tr[0] === "has founded something" ? "You've both started something yourselves" : `Shared background: ${tr[0]}`);

  // 6. same city
  if ((user.cities || []).some((c) => (startup.city || "").match(new RegExp(c.split(" ")[0], "i"))))
    add(6, "city", `Same city (${startup.city})`);

  // 7. role fit: CTO for engineering asks, CEO for product/business asks
  const t = (founder.title || "").toLowerCase();
  if (user.targetRole === "engineering" && /cto|tech|engineer/.test(t)) add(8, "role", `${founder.title}: the right person for an engineering ask`);
  else if (user.targetRole === "product" && /ceo|product|cpo/.test(t)) add(8, "role", `${founder.title}: owns product and hiring decisions`);
  else if (/ceo|founder/.test(t)) add(4, "role", `${founder.title}: decides hiring at this stage`);

  // 8. company quality & openness
  if (startup.is_hiring) add(6, "hiring", "Hiring right now");
  add(Math.round((startup.want_score || 0) / 10), "fit", `Company fit score ${startup.want_score}/100`);

  return { score: Math.min(100, score), reasons };
}
const fe_name = (x) => x.name;

export function rankPeople(user, db, { onlyShortlist = false, minScore = 0 } = {}) {
  const out = [];
  for (const s of db.startups) {
    if (onlyShortlist && !s.shortlisted) continue;
    for (const f of s.founders) {
      const { score, reasons } = scorePerson(user, s, f);
      if (score >= minScore) out.push({ id: `${s.id}::${f.name}`, startup: s, founder: f, score, reasons });
    }
  }
  return out.sort((a, b) => b.score - a.score);
}
