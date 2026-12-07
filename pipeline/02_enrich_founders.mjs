// Step 2: for each company, read its public YC company page (allowed by ycombinator.com/robots.txt)
// and take the founder list (name, title, bio, LinkedIn) plus company LinkedIn / city / year founded.
// Polite: one request at a time, 1.2s apart, cached to disk so reruns never refetch.
// Output: pipeline/raw/founders.json
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";

const RAW = new URL("./raw/", import.meta.url);
const CACHE = new URL("./raw/cache/", import.meta.url);
await mkdir(CACHE, { recursive: true });

const companies = JSON.parse(await readFile(new URL("india_companies.json", RAW), "utf8"));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const unescape = (s) =>
  s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

const out = {};
let fetched = 0;
for (const c of companies) {
  const cacheFile = new URL(`${c.slug}.json`, CACHE);
  let data;
  if (existsSync(cacheFile)) {
    data = JSON.parse(await readFile(cacheFile, "utf8"));
  } else {
    try {
      const res = await fetch(`https://www.ycombinator.com/companies/${c.slug}`, {
        headers: { "User-Agent": "proofr-assignment-research/1.0 (student project; low rate)" },
      });
      if (!res.ok) { console.warn(`skip ${c.slug}: ${res.status}`); await sleep(1200); continue; }
      const html = await res.text();
      const m = html.match(/data-page="([^"]+)"/);
      if (!m) { console.warn(`skip ${c.slug}: no data`); continue; }
      const company = JSON.parse(unescape(m[1])).props.company;
      data = {
        city: company.city,
        country: company.country,
        year_founded: company.year_founded,
        linkedin_url: company.linkedin_url,
        twitter_url: company.twitter_url,
        founders: (company.founders || []).map((f) => ({
          name: f.full_name,
          title: f.title,
          bio: f.founder_bio,
          linkedin: f.linkedin_url,
          twitter: f.twitter_url,
          active: f.is_active,
        })),
      };
      await writeFile(cacheFile, JSON.stringify(data));
      fetched++;
      await sleep(1200);
    } catch (e) {
      console.warn(`skip ${c.slug}: ${e.message}`);
      continue;
    }
  }
  out[c.slug] = data;
  process.stdout.write(".");
}
await writeFile(new URL("founders.json", RAW), JSON.stringify(out, null, 2));
console.log(`\nenriched ${Object.keys(out).length} companies (${fetched} fresh fetches)`);
