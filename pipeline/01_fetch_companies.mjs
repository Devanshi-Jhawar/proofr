// Step 1: pull the open-source YC company dataset (yc-oss, MIT) and keep active India-based startups.
// Source: https://github.com/yc-oss/api  (a public mirror of the YC company directory)
// Output: pipeline/raw/india_companies.json
import { writeFile, mkdir } from "node:fs/promises";

const SRC = "https://yc-oss.github.io/api/companies/all.json";
await mkdir(new URL("./raw/", import.meta.url), { recursive: true });

const res = await fetch(SRC);
if (!res.ok) throw new Error(`yc-oss fetch failed: ${res.status}`);
const all = await res.json();

const india = all.filter(
  (c) =>
    c.status === "Active" &&
    ((c.regions || []).includes("India") || /India/i.test(c.all_locations || ""))
);

const slim = india.map((c) => ({
  name: c.name,
  slug: c.slug,
  website: c.website,
  one_liner: c.one_liner,
  description: c.long_description,
  team_size: c.team_size,
  industry: c.industry,
  subindustry: c.subindustry,
  tags: c.tags || [],
  batch: c.batch,
  stage: c.stage,
  is_hiring: !!c.isHiring,
  location: c.all_locations,
  logo: c.small_logo_thumb_url,
  yc_url: c.url,
}));

await writeFile(new URL("./raw/india_companies.json", import.meta.url), JSON.stringify(slim, null, 2));
console.log(`YC companies: ${all.length} | active & India-based: ${slim.length}`);
