// Fact extraction shared by the browser (user CV) and the pipeline (founder bios).
// Deterministic dictionaries + regex: no model, no key, and every fact is traceable to the source text.

export const SCHOOLS = [
  // [canonical, regex, family]
  ["IIT Bombay", /\bIIT[\s-]*(Bombay|B)\b|Indian Institute of Technology,?\s*Bombay/i, "IIT"],
  ["IIT Delhi", /\bIIT[\s-]*(Delhi|D)\b|Indian Institute of Technology,?\s*Delhi/i, "IIT"],
  ["IIT Madras", /\bIIT[\s-]*(Madras|M)\b|Indian Institute of Technology,?\s*Madras/i, "IIT"],
  ["IIT Kanpur", /\bIIT[\s-]*(Kanpur|K)\b|Indian Institute of Technology,?\s*Kanpur/i, "IIT"],
  ["IIT Kharagpur", /\bIIT[\s-]*(Kharagpur|KGP)\b|Indian Institute of Technology,?\s*Kharagpur/i, "IIT"],
  ["IIT Roorkee", /\bIIT[\s-]*Roorkee\b|Indian Institute of Technology,?\s*Roorkee/i, "IIT"],
  ["IIT Guwahati", /\bIIT[\s-]*Guwahati\b|Indian Institute of Technology,?\s*Guwahati/i, "IIT"],
  ["IIT Hyderabad", /\bIIT[\s-]*Hyderabad\b/i, "IIT"],
  ["IIT BHU", /\bIIT[\s-]*\(?BHU\)?|IIT[\s-]*Varanasi/i, "IIT"],
  ["IIT", /\bIITs?\b|Indian Institute of Technology/i, "IIT"],
  ["BITS Pilani", /\bBITS\b|Birla Institute of Technology/i, "BITS"],
  ["IIIT Hyderabad", /\bIIIT[\s-]*(Hyderabad|H)\b/i, "IIIT"],
  ["IIIT Delhi", /\bIIIT[\s-]*(Delhi|D)\b/i, "IIIT"],
  ["IIIT", /\bIIIT\b/i, "IIIT"],
  ["NIT", /\bNIT\b|National Institute of Technology/i, "NIT"],
  ["IIM Ahmedabad", /\bIIM[\s-]*(Ahmedabad|A)\b/i, "IIM"],
  ["IIM Bangalore", /\bIIM[\s-]*(Bangalore|B)\b/i, "IIM"],
  ["IIM Calcutta", /\bIIM[\s-]*(Calcutta|C)\b/i, "IIM"],
  ["IIM", /\bIIMs?\b|Indian Institute of Management/i, "IIM"],
  ["ISB", /\bISB\b|Indian School of Business/i, "ISB"],
  ["Delhi University", /\bDelhi University\b|University of Delhi|\bDU\b/i, "DU"],
  ["DTU", /\bDTU\b|Delhi Technological University|Delhi College of Engineering|\bDCE\b/i, "DTU"],
  ["NSUT", /\bNSUT\b|\bNSIT\b|Netaji Subhas/i, "NSUT"],
  ["VIT", /\bVIT\b|Vellore Institute/i, "VIT"],
  ["Manipal", /\bManipal\b/i, "Manipal"],
  ["SRCC", /\bSRCC\b|Shri Ram College of Commerce/i, "DU"],
  ["St. Stephen's", /St\.?\s*Stephen'?s/i, "DU"],
  ["Stanford", /\bStanford\b/i, "US"],
  ["MIT", /\bMIT\b|Massachusetts Institute of Technology/i, "US"],
  ["Carnegie Mellon", /Carnegie Mellon|\bCMU\b/i, "US"],
  ["UC Berkeley", /\bBerkeley\b/i, "US"],
  ["Harvard", /\bHarvard\b/i, "US"],
  ["Wharton", /\bWharton\b|University of Pennsylvania|\bUPenn\b/i, "US"],
  ["Columbia", /\bColumbia University\b/i, "US"],
  ["Cornell", /\bCornell\b/i, "US"],
  ["Georgia Tech", /Georgia Tech/i, "US"],
  ["Oxford", /\bOxford\b/i, "UK"],
  ["Cambridge", /\bCambridge\b/i, "UK"],
  ["University of Manchester", /University of Manchester/i, "UK"],
  ["NUS", /\bNUS\b|National University of Singapore/i, "SG"],
];

export const COMPANIES = [
  "Google", "Microsoft", "Amazon", "AWS", "Meta", "Facebook", "Apple", "Netflix", "Uber", "Airbnb", "Stripe", "LinkedIn", "Twitter",
  "Salesforce", "Adobe", "Oracle", "IBM", "Intel", "Nvidia", "Qualcomm", "Samsung", "Atlassian", "Goldman Sachs", "JP Morgan", "J.P. Morgan",
  "Morgan Stanley", "McKinsey", "BCG", "Boston Consulting Group", "Bain", "Deloitte", "Accenture", "EY", "KPMG", "PwC",
  "Flipkart", "Swiggy", "Zomato", "Ola", "Paytm", "PhonePe", "Razorpay", "CRED", "Myntra", "Meesho", "Zepto", "Dunzo", "Freshworks",
  "Zoho", "InMobi", "Unacademy", "BYJU'S", "Byju's", "upGrad", "Nykaa", "Lenskart", "OYO", "Practo", "ShareChat", "Dream11", "Groww", "Zerodha",
  "Jio", "Reliance", "AJIO", "Infosys", "TCS", "Wipro", "HCL", "Tata", "Mahindra", "Ottonomy", "Tap4Technologies", "Sprinklr", "Postman",
  "BrowserStack", "Chargebee", "Hasura", "Juspay", "Cars24", "Rapido", "Urban Company", "Udaan", "Ather", "Zetwerk", "Glance", "Gojek",
  "Grab", "Shopify", "Spotify", "OpenAI", "Anthropic", "DeepMind", "Palantir", "Databricks", "Snowflake", "Coinbase", "Robinhood", "Y Combinator",
];

export const SKILLS = [
  "Python", "JavaScript", "TypeScript", "React", "Next.js", "Node.js", "Java", "C++", "Go", "Golang", "Rust", "Kotlin", "Swift", "Flutter",
  "SQL", "PostgreSQL", "MongoDB", "Redis", "AWS", "GCP", "Azure", "Docker", "Kubernetes", "FastAPI", "Django", "Flask", "GraphQL",
  "Machine Learning", "Deep Learning", "NLP", "Computer Vision", "LLM", "LLMs", "RAG", "LangChain", "LangGraph", "PyTorch", "TensorFlow",
  "YOLO", "FAISS", "Data Science", "Data Analysis", "Product Management", "UI/UX", "Figma", "Growth", "Marketing", "Sales", "Unity",
  "AR", "VR", "XR", "Robotics", "ROS", "MCP", "Agents", "Prompt Engineering", "Tableau", "Excel", "System Design", "Distributed Systems",
];

// interest/domain words -> canonical domain, matched against company tags + descriptions
export const DOMAINS = {
  "AI": /\b(AI|artificial intelligence|machine learning|ML|LLMs?|generative|GenAI|agents?|agentic|deep learning|NLP|computer vision)\b/i,
  "Fintech": /\b(fintech|payments?|banking|lending|credit|finance|insurance|insurtech|wealth|trading)\b/i,
  "Developer Tools": /\b(developer tools?|devtools|API|SDK|infrastructure|open source|devops|observability)\b/i,
  "B2B SaaS": /\b(B2B|SaaS|enterprise|workflow|automation)\b/i,
  "Consumer": /\b(consumer|B2C|social|creator|marketplace|community)\b/i,
  "Edtech": /\b(edtech|education|learning|students?|tutor)\b/i,
  "Healthtech": /\b(health|healthcare|medical|clinic|pharma|biotech|fitness)\b/i,
  "HR & Hiring": /\b(hiring|recruit(ing|ment)?|HR|talent|careers?|jobs?)\b/i,
  "E-commerce": /\b(e-?commerce|retail|D2C|shopping|fashion|commerce)\b/i,
  "Robotics & Hardware": /\b(robotics?|hardware|drones?|IoT|manufacturing)\b/i,
  "XR": /\b(AR|VR|XR|mixed reality|augmented reality|virtual reality|3D)\b/i,
  "Climate": /\b(climate|energy|EV|electric vehicles?|sustainab\w+|carbon)\b/i,
  "Logistics": /\b(logistics|supply chain|delivery|freight|mobility|transport)\b/i,
  "Voice": /\b(voice|speech|audio|call(s|ing)?)\b/i,
  "Analytics & Data": /\b(analytics|data|BI|dashboards?)\b/i,
};

export const CITIES = {
  "Bengaluru": /\b(Bengaluru|Bangalore)\b/i, "Delhi NCR": /\b(New Delhi|Delhi|Gurgaon|Gurugram|Noida|NCR)\b/i,
  "Mumbai": /\b(Mumbai|Bombay)\b/i, "Hyderabad": /\bHyderabad\b/i, "Pune": /\bPune\b/i, "Chennai": /\bChennai\b/i,
  "Kolkata": /\b(Kolkata|Calcutta)\b/i, "Ahmedabad": /\bAhmedabad\b/i, "Jaipur": /\bJaipur\b/i,
  "San Francisco": /\b(San Francisco|SF|Bay Area)\b/i,
};

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// short tokens ("Go", "AR", "EY") must match case-sensitively or they hit ordinary words
const wordRe = (w) => new RegExp(`(^|[^A-Za-z0-9])${esc(w)}($|[^A-Za-z0-9+#])`, w.length <= 3 ? "" : "i");

// A name only counts as a *fact about the person* when it appears near a cue word.
// "Google Cloud" or "linkedin.com/in/x" must not become "worked at Google / LinkedIn";
// "Harvard CS50" must not become "studied at Harvard".
const WORK_CUE = /\b(at|@|ex|ex-|former(ly)?|previously|prev|worked|joined|intern(ship)?|engineer(ing)?|developer|SDE|SWE|manager|lead|led|founder|co-?founded|analyst|scientist|PM|consultant|associate|head|director|VP|CTO|CEO|COO|role|employee|alum(nus|ni)?)\b|[|–—-]\s*$/i;
const EDU_CUE = /\b(B\.?\s?Tech|B\.?\s?E|BSc|B\.?\s?Sc|BA|BS|MS|M\.?\s?S|MBA|PhD|M\.?\s?Tech|MSc|degree|graduat\w*|alum(nus|na|ni)?|studied|study|student|undergrad\w*|dropout|dropped out|class of|batch|CGPA|GPA|college|university|school|institute|bachelor'?s?|master'?s?)\b/i;
function inContext(t, re, cue, win = 70) {
  const g = new RegExp(re.source, re.flags.includes("g") ? re.flags : re.flags + "g");
  let m;
  while ((m = g.exec(t))) {
    const ctx = t.slice(Math.max(0, m.index - win), m.index + m[0].length + win);
    if (cue.test(ctx.replace(m[0], " "))) return true;
    if (!m[0].length) g.lastIndex++;
  }
  return false;
}

export function extractFacts(text) {
  const t = (text || "")
    .replace(/https?:\/\/\S+|\b[\w.-]+\.(com|in|io|ai|org|dev|co)\/\S*/gi, " ") // drop URLs (linkedin.com/in/...)
    .replace(/[\w.+-]+@[\w.-]+\.\w+/g, " ") // drop emails
    .replace(/\s+/g, " ");
  const schools = [];
  for (const [name, re, family] of SCHOOLS) {
    // abbreviations like IIT/BITS/IIM are only ever schools; famous names (Harvard, Oxford) need an education cue
    const selfEvident = /^(IIT|IIIT|BITS|IIM|ISB|NIT|DTU|NSUT|VIT)/.test(name) || /University|Institute|College/.test(name);
    if (selfEvident ? re.test(t) : inContext(t, re, EDU_CUE)) schools.push({ name, family });
  }
  // drop generic family entry if a specific one exists ("IIT" when "IIT Delhi" found)
  const edu = schools.filter((s) => !(s.name === s.family && schools.some((o) => o.family === s.family && o.name !== s.name)));
  const companies = [...new Set(COMPANIES.filter((c) => inContext(t, wordRe(c), WORK_CUE, 45)).map((c) => (c === "Facebook" ? "Meta" : c === "J.P. Morgan" ? "JP Morgan" : c === "Byju's" ? "BYJU'S" : c)))];
  const skills = [...new Set(SKILLS.filter((s) => wordRe(s).test(t)).map((s) => (s === "LLMs" ? "LLM" : s === "Golang" ? "Go" : s)))];
  const domains = Object.entries(DOMAINS).filter(([, re]) => re.test(t)).map(([d]) => d);
  const cities = Object.entries(CITIES).filter(([, re]) => re.test(t)).map(([c]) => c);
  const traits = [];
  if (/\b(co-?found(ed|er)|founded|started)\b/i.test(t)) traits.push("has founded something");
  if (/\bhackathon/i.test(t)) traits.push("hackathons");
  if (/\b(dropout|dropped out)\b/i.test(t)) traits.push("dropout");
  if (/\b(research|paper|publication|published)\b/i.test(t)) traits.push("research");
  if (/\bopen[- ]source\b/i.test(t)) traits.push("open source");
  return { education: edu, companies, skills, domains, cities, traits };
}

// CV-specific extras: name, email, links, headline
const HEADERS = /^(work\s+)?(experience|employment|professional experience|projects?|education|skills|technical skills|achievements|awards|certifications?|leadership|publications|research|extracurricular|activities|summary|profile|about|interests|positions of responsibility|volunteer\w*)\s*:?$/i;
function section(lines, re) {
  const i = lines.findIndex((l) => re.test(l) && HEADERS.test(l));
  if (i < 0) return null;
  const j = lines.findIndex((l, k) => k > i && HEADERS.test(l));
  return lines.slice(i + 1, j < 0 ? undefined : j).join("\n");
}
// PDF text breaks bullets mid-sentence; glue a line onto the previous one when it clearly continues it.
function mergeWrapped(raw) {
  const out = [];
  for (const l of raw.split(/\n/).map((x) => x.replace(/\s+/g, " ").trim()).filter(Boolean)) {
    const prev = out[out.length - 1];
    const openParen = prev && (prev.match(/\(/g) || []).length > (prev.match(/\)/g) || []).length;
    if (prev && !HEADERS.test(l) && !/^[•\-–*·●▪]/.test(l) && prev.length >= 50 && !/@|\|/.test(l) && (openParen || (!/[.:;!?]$/.test(prev) && /^[a-z0-9(~%&]/.test(l)))) out[out.length - 1] = prev + " " + l;
    else out.push(l);
  }
  return out;
}

export function extractProfile(text) {
  const facts = extractFacts(text);
  const lines = mergeWrapped(text);
  // On a CV, the Experience section is the only trustworthy place for "worked at" and Education for "studied at".
  const exp = section(lines, /experience|employment/i);
  if (exp) {
    // entry headers ("AI & Cloud Intern | Jio") are short lines; tools named inside long bullets ("tested with Postman") are not employers
    const heads = exp.split("\n").filter((l) => l.length < 110 && !/^(tools|tech|stack|technologies|skills|frameworks)\b/i.test(l) && !/^([•\-–*·●▪]|[A-Z][a-z]+ed\b)/.test(l)).join("\n").replace(/https?:\/\/\S+|\S+\.(com|in|io)\/\S*/g, " ");
    facts.companies = [...new Set(COMPANIES.filter((c) => wordRe(c).test(heads)).map((c) => (c === "Facebook" ? "Meta" : c)))];
  }
  const edu = section(lines, /education/i);
  if (edu) { const e = extractFacts(edu.replace(/\n/g, " ") + " degree").education; if (e.length) facts.education = e; }
  const email = (text.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/) || [])[0] || "";
  const linkedin = (text.match(/linkedin\.com\/in\/[A-Za-z0-9_-]+/i) || [])[0] || "";
  const github = (text.match(/github\.com\/[A-Za-z0-9_-]+/i) || [])[0] || "";
  const name = (lines.find((l) => /^[A-Z][a-zA-Z]+(\s+[A-Z][a-zA-Z.]+){1,3}$/.test(l) && l.length < 40) || "").trim();
  const degree = (text.match(/\b(B\.?\s?Tech|B\.?\s?E\.?|BSc|B\.?\s?Sc|BCA|MCA|M\.?\s?Tech|MBA|MSc|M\.?\s?S\.?|B\.?\s?Com|BBA)\b[^\n]{0,80}/i) || [])[0] || "";
  const gradYear = (text.match(/\b(20[1-3]\d)\s*[-–]\s*(20[1-3]\d|present|expected)/i) || [])[2] || "";
  // short "highlights": lines that read like achievements (have a number or a strong verb)
  const highlights = lines
    .filter((l) => l.length > 40 && l.length < 340 && /(\d+%|\d+x|\d+\+|\b(built|led|shipped|launched|designed|co-?founded|developed|reduced|improved|won)\b)/i.test(l))
    .slice(0, 8)
    .map((l) => l.replace(/^[•\-–*·●▪]\s*/, ""));
  return { name, email, linkedin, github, degree: degree.trim(), gradYear, highlights, ...facts };
}
