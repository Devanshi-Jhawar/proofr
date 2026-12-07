// End-to-end smoke test on a sample CV (fictional person) against the real database:
// extract facts -> rank founders -> draft email -> check every capitalised term / number is grounded.
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { extractProfile } from "../app/js/facts.js";
import { rankPeople } from "../app/js/match.js";
import { draftEmail, groundingCheck } from "../app/js/compose.js";

const cv = await readFile(new URL("./sample_cv.txt", import.meta.url), "utf8");
const db = JSON.parse(await readFile(new URL("../app/data/startups.json", import.meta.url), "utf8"));

const p = extractProfile(cv);
assert.equal(p.name, "Aarav Mehta");
assert.ok(p.education.some((e) => e.name === "IIT Bombay"), "education");
assert.ok(p.companies.includes("Razorpay"), "employer from experience header");
assert.ok(!p.companies.includes("Google"), "tool mention (Google Cloud) is not an employer");
assert.ok(!p.companies.includes("LinkedIn"), "profile URL is not an employer");

const user = { ...p, interests: ["AI", "Fintech", "Developer Tools"], targetRole: "engineering", roleLabel: "software engineering internship", links: "github.com/aarav-sample" };
const ranked = rankPeople(user, db);
assert.ok(ranked.length > 100, "ranks the whole founder pool");
assert.ok(ranked[0].score >= ranked[ranked.length - 1].score, "sorted");
assert.ok(ranked[0].reasons.length > 0, "every match explains itself");

for (const m of ranked.slice(0, 10)) {
  const d = draftEmail(m, user);
  const words = d.body.split(/\s+/).length;
  assert.ok(words < 170, `email short (${words} words)`);
  const source = [JSON.stringify(m.startup), JSON.stringify(m.founder), cv, user.links, user.roleLabel, "YC 15-minute"].join(" ");
  const g = groundingCheck(d.body, source);
  assert.ok(g.ok, `grounded: ${m.founder.name} -> ${g.unknown}`);
}
console.log(`ok: ${p.education.map((e) => e.name)} | ${p.companies} | top match ${ranked[0].founder.name} @ ${ranked[0].startup.name} (${ranked[0].score}) | 10 drafts grounded`);
