// Generates the methodology .docx from real pipeline numbers.
const fs = require("fs");
const path = require("path");
const D = require("docx");
const { Document, Packer, Paragraph, TextRun, HeadingLevel, Table, TableRow, TableCell, WidthType, ShadingType, LevelFormat, AlignmentType, BorderStyle, ExternalHyperlink } = D;

const ROOT = process.argv[2];
const db = JSON.parse(fs.readFileSync(path.join(ROOT, "app/data/startups.json"), "utf8"));
const rep = JSON.parse(fs.readFileSync(path.join(ROOT, "pipeline/raw/email_report.json"), "utf8"));
const S = rep.summary;

// pattern distribution among addresses the mail server or the site confirmed
const pat = {};
const sh = db.startups;
for (const s of sh) for (const f of s.founders) {
  if (!f.email || !["valid", "public", "gravatar"].includes(f.email.status) || !f.email.best) continue;
  const local = f.email.best.split("@")[0];
  const parts = f.name.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").split(/\s+/).map((x) => x.replace(/[^a-z]/g, "")).filter(Boolean);
  const [a, b] = [parts[0], parts[parts.length - 1]];
  const k = local === a ? "first@" : local === `${a}.${b}` ? "first.last@" : local === `${a}${b}` ? "firstlast@" : local === `${a[0]}${b}` ? "flast@" : local === `${a[0]}.${b}` ? "f.last@" : "other";
  pat[k] = (pat[k] || 0) + 1;
}
const confirmed = Object.values(pat).reduce((a, b) => a + b, 0);
const patStr = Object.entries(pat).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}/${confirmed}`).join(", ");
const resolved = S.verified_valid + S.found_public + S.gravatar_confirmed;
const pct = (n, d = S.founders_checked) => `${Math.round((n / d) * 100)}%`;
const provider = Object.entries(S.providers).map(([k, v]) => `${k}: ${v}`).join(", ");
const blockedCompanies = rep.report.filter((r) => r.blocked).map((r) => `${r.company} (${r.provider})`);
const shortlisted = sh.filter((s) => s.shortlisted);
const topList = shortlisted.slice(0, 12).map((s) => s.name).join(", ");

// ---------- helpers ----------
const FONT = "Arial";
const P = (text, opts = {}) => new Paragraph({ spacing: { after: 120 }, ...opts, children: runs(text) });
function runs(text) {
  // **bold** support
  return String(text).split(/(\*\*[^*]+\*\*)/).filter(Boolean).map((t) => t.startsWith("**") ? new TextRun({ text: t.slice(2, -2), bold: true, font: FONT }) : new TextRun({ text: t, font: FONT }));
}
const B = (text) => new Paragraph({ numbering: { reference: "b", level: 0 }, spacing: { after: 60 }, children: runs(text) });
const H1 = (t) => new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun(t)] });
const H2 = (t) => new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun(t)] });
const W = 9360;
function table(rows, widths) {
  return new Table({
    width: { size: W, type: WidthType.DXA }, columnWidths: widths,
    rows: rows.map((r, i) => new TableRow({ tableHeader: i === 0, children: r.map((c, j) => new TableCell({
      width: { size: widths[j], type: WidthType.DXA },
      shading: i === 0 ? { type: ShadingType.CLEAR, color: "auto", fill: "F1EDE7" } : undefined,
      margins: { top: 60, bottom: 60, left: 100, right: 100 },
      children: [new Paragraph({ children: [new TextRun({ text: String(c), bold: i === 0, font: FONT, size: 19 })] })],
    })) })),
  });
}

const body = [
  new Paragraph({ heading: HeadingLevel.TITLE, children: [new TextRun("Warmline: methodology")] }),
  P("Proofr founding full-stack internship assignment · Devanshi Jhawar · 7 December 2026"),
  P(`In short: ${db.counts.total} Indian startups and ${db.counts.founders} founders in the database, ${db.counts.shortlisted} on my shortlist. I checked emails for ${S.founders_checked} founders and confirmed ${resolved} (${pct(resolved)}). Total spend: ₹0.`),

  H1("1. Approach"),
  P("Cold emails to founders usually fail for three reasons. They go to the wrong person, they're generic, and nobody follows up. Mapped fixes this with a simple loop: read the sender's background, rank people by what they share, write from that, then track replies. My version does the same for Indian startups, using a database I built myself."),
  P("I watched Mapped's product video frame by frame and went through the demo on its landing page. I didn't sign up. Two things stood out. The best opener is often personal (same sport, same hometown), and one specific connection works better than general praise. So I copied its personal questions and its connection-first subject lines, e.g. \"Lacrosse Connection | NYU Stern Sophomore Interested in FIG at Goldman Sachs\". I changed the audience to startup founders, the ask to a role rather than an informational call, and added visible proof for every email address."),
  P("What I built, step by step:"),
  B("**Background.** Upload a PDF CV or paste text. The app reads it in the browser and pulls out education, employers, skills and achievements as chips you can edit. It also asks where you grew up, which school you went to, and what you do outside work."),
  B("**People.** All founders, ranked by match score. Each card says why in one line, e.g. \"You both studied at IIT Bombay\". You can filter, select all, and send the selection to drafting."),
  B("**Profile.** The founder's bio, the facts read from it, company details, and every candidate email with its check result."),
  B("**Review and send.** One draft at a time, with the common ground beside it. Your resume is attached. Send, send and next, or schedule the batch over chosen days and hours. In test mode the server only sends to you."),
  B("**Track.** Status per person, follow-up reminder after 4 days, notes, CSV export."),
  P("I started with the data, because matching and email quality depend on it. Testing on my own CV caught real mistakes early: \"LinkedIn\" read as an employer from my profile link, \"Google\" from \"Google Cloud\", \"Harvard\" from an online course. An email claiming a shared employer that isn't real is worse than no email, so I chose precision over coverage throughout."),

  H1("2. Data sourcing"),
  P(`The company list comes from yc-oss, an open mirror of the Y Combinator directory. Of 6,414 companies, ${db.counts.total} are active and based in India. For founders I read each company's public YC page, which YC's robots.txt allows: name, title, bio, LinkedIn link, city. One request every 1.2 seconds, cached, so nothing is fetched twice. I did not scrape LinkedIn.`),
  P("Why YC: it's free, structured and clean, every founder is listed by choice, and the bios give real facts to write from. The downside is coverage. It misses strong non-YC startups like Zerodha or CRED. Section 9 covers how I'd add them."),
  P("To pick the ones I'd want to work at, I scored each startup out of 100:"),
  table([
    ["Signal", "Points", "Why"],
    ["Hiring now", "25", "There's an open role"],
    ["Team of 3–60", "25 (12 if 61–250)", "An intern owns real work"],
    ["Batch 2022 or later", "20 (10 if 2018+)", "Still building the core product"],
    ["AI, dev tools, fintech, B2B, consumer, hiring", "up to 20", "Where I'd do my best work"],
    ["Founders listed", "10", "I can reach them"],
  ], [4200, 1700, 3460]),
  P(""),
  P(`70 or more makes the shortlist: ${db.counts.shortlisted} startups, led by ${topList}. The app can still recommend from all ${db.counts.total}.`),
  P("Founder bios are turned into facts (schools, past employers, skills) by a rule-based extractor. A name only counts if it sits next to a cue like \"ex-\", \"at\", \"intern\" or \"B.Tech\". The same code reads the user's CV, so both sides are judged the same way."),

  H1("3. Email-finding method"),
  P("For each founder I build the usual address patterns: first@, first.last@, firstlast@, flast@ and a few more. If the company's website prints an address on its home, contact, about, team or careers page, I take that as proof of the format."),
  P("Then I check, cheapest first:"),
  B("**MX record** (free DNS lookup): does the domain receive email, and who hosts it."),
  B("**SMTP check:** connect to the company's mail server and ask whether each address exists, then hang up before anything is sent. A yes means the mailbox is real."),
  B("**Catch-all test:** ask about a made-up address too. If that also gets a yes, the server accepts everything, so the result is marked \"best guess\", not \"verified\"."),
  B("**Gravatar:** a free check for whether an avatar is registered to that exact address."),
  B("**Blocks:** when a server refuses to talk to my IP (e.g. a Spamhaus block), I record \"unknown\", not \"doesn't exist\". My first run got this wrong and I fixed it."),
  P("Results from a real run on my home connection:"),
  table([
    ["Outcome", "Founders", "Share"],
    ["Verified by the mail server", S.verified_valid, pct(S.verified_valid)],
    ["Printed on the company website", S.found_public, pct(S.found_public)],
    ["Confirmed by Gravatar", S.gravatar_confirmed, pct(S.gravatar_confirmed)],
    ["Best guess (catch-all domain)", S.catch_all_guess, pct(S.catch_all_guess)],
    ["Unresolved", S.unknown + S.no_mx, pct(S.unknown + S.no_mx)],
    ["Total", S.founders_checked, `${S.companies_checked} companies, ${Math.round(S.runtime_seconds / 60)} min`],
  ], [5560, 1600, 2200]),
  P(""),
  P(`${S.catch_all_domains} of ${S.companies_checked} domains are catch-all. That's the main limit. But ${pat["first@"] || 0} of the ${confirmed} confirmed addresses use first@domain, so that's a strong guess for the rest. I still label those guesses honestly. ${blockedCompanies.length ? `Microsoft 365 and Zoho blocked my home IP (${blockedCompanies.map((x) => x.split(" (")[0]).join(", ")}); a server with a clean IP would fix that. ` : ""}Gravatar found nothing for this group, so I'd drop it.`),
  P("Cost per 1,000 founders:"),
  table([
    ["Approach", "Cost per 1,000", "Notes"],
    ["This pipeline on a laptop", "₹0", "What I ran. Works for Google Workspace, which most of these startups use."],
    ["Same pipeline on a small VPS", "≈ ₹15–40", "A ~$5/month server with a clean IP. About 1–2 hours per 1,000 founders."],
    ["Plus a paid verifier for leftovers", "≈ ₹100–300 more", `Roughly $3–8 per 1,000 checks (approximate), used only on the ${pct(S.catch_all_guess + S.unknown + S.no_mx)} left unconfirmed.`],
    ["A commercial email finder for everything", "≈ ₹1,500–6,000", "Hunter/Apollo-style plans (approximate). 50–100x the cost."],
  ], [2800, 1900, 4660]),
  P(""),
  P("My pick: run the free pipeline on a VPS and treat catch-all addresses as best guesses."),

  H1("4. Matching and personalisation"),
  P("Each founder gets a score. Every point added comes with the sentence shown to the user, so the explanation can't drift from the score."),
  table([
    ["Signal", "Points"],
    ["Same school / same network (IIT, IIM, BITS, DU…)", "30 / 15"],
    ["Same past employer (from the CV's Experience section)", "25"],
    ["Hometown, school or hobby that also appears in the founder's bio", "22"],
    ["Company works in a space the user picked", "10–24"],
    ["Company's product uses the user's skills", "5 each, max 15"],
    ["Both have founded something / both did research", "6"],
    ["Same city", "6"],
    ["Right person for the ask (CTO for engineering, CEO for product)", "8"],
    ["Hiring now / company score", "6 / up to 10"],
  ], [7160, 2200]),
  P(""),
  P("The default email is built from a template, not written by a model. Each line comes from a fact on screen: the strongest shared connection, what the company does (its own one-liner), the CV line closest to the company's work, and a 15-minute ask. Drafts stay around 120 words."),
  P("There's an optional \"polish\" button that runs an open-source model locally through Ollama. No key, no cost, nothing leaves the laptop. If the rewrite adds any name or number that isn't in the facts, it's thrown away and the original stays."),

  H1("5. Tools and AI used"),
  B("Claude Code as a pair programmer for the pipeline and UI. I tested each step on real data, made the product calls (precision first, template first, test mode enforced) and reviewed the code."),
  B("In the product: pdf.js (reading CVs), Nodemailer with a free Ethereal test inbox, Cloudflare DNS (MX lookups), Gravatar, the yc-oss open dataset, and optionally Ollama with any open model."),
  B("No paid APIs and no API keys in the repo."),

  H1("6. Tech stack and architecture"),
  P("Front end: one static page in plain JavaScript, no build step. CV data and outreach history stay in the browser. Server: one small Node file that serves the page and handles sending (with the resume attached), the schedule queue and MX lookups. Data: four Node scripts that build the startup database. Tests: one end-to-end test on a fictional CV."),
  P("The pipeline runs offline and writes the database. The browser does the extraction, ranking and drafting. The server only sends. The same extraction code reads founder bios and CVs."),
  P("Why: anyone can run it in two minutes, every line is easy to explain, CVs never sit on a server, and it costs nothing to run. It also works as a static site; there, Send opens a pre-filled Gmail draft."),

  H1("7. Costs"),
  table([
    ["Item", "Today", "At scale (10k users, 100k founders)"],
    ["Hosting", "₹0", "Static hosting ≈ ₹0; small server ≈ ₹500–1,500/month"],
    ["CV reading, matching, drafting", "₹0 (in the browser)", "₹0, runs on users' devices"],
    ["AI polish", "₹0 (local, optional)", "A few paise per email if hosted"],
    ["Founder data", "₹0 (YC open data)", "Non-YC data is the biggest real cost"],
    ["Email checks", "₹0", "≈ ₹15–40 per 1,000 founders on a VPS"],
    ["Sending", "₹0", "Users send from their own Gmail: ₹0"],
  ], [2300, 2700, 4360]),
  P(""),

  H1("8. Limitations and trade-offs"),
  B(`Catch-all domains (${S.catch_all_domains} of ${S.companies_checked}) can't be verified this way.`),
  B("Microsoft 365 and Zoho block checks from home connections. Fix: a VPS."),
  B("YC only for now, and some founders have short bios, so some matches rest on company-level signals."),
  B("The rule-based extractor misses unusual wording. Users can add or remove any fact to correct it."),
  B("No Gmail sign-in yet, so replies are marked by hand. I left out open tracking on purpose; pixels hurt deliverability and feel off in a first email."),
  B("Not built from Mapped: the meetings calendar (the tracker's Meeting status covers it) and the big table with per-column filters (ranked cards work better for ~300 founders). Scheduled emails only send while the server is running."),
  B("Cut on purpose: accounts, a database server and a React build. None of them helped a single-user tool that should run in two minutes."),

  H1("9. Beyond the product"),
  P("What I'd add next:"),
  B("A reason to write now: recent funding, a launch or a job post in the opening line."),
  B("Route the ask to the right person. At 50+ people, the engineering lead may be better than the CEO."),
  B("A short \"how I'd help at your company\" note attached as proof of work."),
  B("Gmail sign-in to detect replies and bounces and to send follow-ups as drafts."),
  B("Learn which openers get replies and adjust the ranking."),
  P("To scale it: Postgres with a nightly refresh that re-checks only changed domains, email checks on a few clean-IP servers with per-provider rate limits, cached domain results for 30 days, and matching kept in the browser so cost per user stays near zero. Sending stays on each user's own mailbox, which limits abuse."),
  P("Direction: start with students in India looking for their first role. The asset is the database: verified founder contacts and what each founder responds to. Next, the other side: founders who receive good cold emails want a filtered list of strong candidates. That's Proofr's \"startups hire from our community\" model, with outreach as the way in. From day one I'd cap daily sends, skip bulk mode, and honour founder opt-outs, because the tool only works while founders keep reading these emails."),
];

const doc = new Document({
  creator: "Devanshi Jhawar",
  title: "Warmline: methodology",
  styles: {
    default: { document: { run: { font: FONT, size: 21 } } },
    paragraphStyles: [
      { id: "Title", name: "Title", basedOn: "Normal", run: { font: FONT, size: 40, bold: true, color: "1C1A17" }, paragraph: { spacing: { before: 0, after: 120 }, keepNext: true } },
      { id: "Heading1", name: "Heading 1", basedOn: "Normal", next: "Normal", quickFormat: true, run: { font: FONT, size: 28, bold: true, color: "C2412D" }, paragraph: { spacing: { before: 320, after: 120 }, keepNext: true, outlineLevel: 0 } },
      { id: "Heading2", name: "Heading 2", basedOn: "Normal", next: "Normal", quickFormat: true, run: { font: FONT, size: 23, bold: true }, paragraph: { spacing: { before: 200, after: 80 }, keepNext: true, outlineLevel: 1 } },
    ],
  },
  numbering: { config: [{ reference: "b", levels: [{ level: 0, format: LevelFormat.BULLET, text: "•", alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 540, hanging: 260 } } } }] }] },
  sections: [{ properties: { page: { margin: { top: 1200, bottom: 1200, left: 1440, right: 1440 } } }, children: body }],
});
Packer.toBuffer(doc).then((buf) => { fs.writeFileSync(path.join(ROOT, "Warmline_Methodology.docx"), buf); console.log("written; pattern:", patStr, "| blocked:", blockedCompanies); });
