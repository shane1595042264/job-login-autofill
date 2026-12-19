// Checks CHROMEWEBSTORE.md against the Chrome Web Store's limits before it's
// pasted into the developer dashboard: `node scripts/check-listing.mjs`.
//
// The store rejects a listing for keyword spam when a description names more
// than five sites or brands, or repeats any one keyword five or more times, the
// product's own name included (this developer's other extension was rejected
// for it on 2026-12-18). The name, summary and description are counted as one
// page, since the store shows them together.

import { existsSync, readFileSync } from "node:fs";

const root = new URL("../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf8").replace(/\r\n/g, "\n");
const listing = read("CHROMEWEBSTORE.md");
const manifest = JSON.parse(read("manifest.json"));

const block = (title) => {
  const m = listing.match(new RegExp(`### ${title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\n+\`\`\`text\\n([\\s\\S]*?)\\n\`\`\``));
  if (!m) throw new Error(`CHROMEWEBSTORE.md has no text block under "### ${title}"`);
  return m[1];
};

const BRANDS = ["Workday", "Gmail", "Google", "Amazon", "iCIMS", "Taleo", "SuccessFactors", "SAP", "Oracle", "BrassRing", "Avature", "Jobvite", "LinkedIn", "Indeed", "Jira", "Atlassian", "Railway", "Gemini", "OpenAI", "ChatGPT", "Anthropic", "Claude", "xAI", "Grok", "Outlook", "Yahoo", "iCloud", "GitHub", "Chrome", "Greenhouse", "Lever", "SmartRecruiters", "Ashby", "Workable", "BambooHR", "Microsoft", "Apple"];
const count = (text, word) => (text.match(new RegExp(`\\b${word}\\b`, "gi")) || []).length;

// Words that say nothing about the extension aren't keywords.
const PLAIN = new Set(
  ("a an the and or of to in on at for it its is are be can you your this that which while with from as by only if so when " +
    "what where then them they their there one two no not never also each about into up out over under any all than but " +
    "was were has have do does it's isn't don't doesn't aren't you're they're").split(" ")
);
// One keyword in its regular forms (fill, fills, filled; site, sites), as Mayorly's check does.
const ENDINGS = ["ing", "ed", "es", "s"];
export const stem = (w) => {
  let bare = w.replace(/'s$/, "");
  for (let pass = 0; pass < 2; pass++) {
    if (/ss$/.test(bare)) break;
    const end = ENDINGS.find((e) => bare.endsWith(e) && bare.length - e.length >= 2 && !(e === "ed" && bare.endsWith("eed")));
    if (!end) break;
    bare = bare.slice(0, -end.length);
    if ((end === "ing" || end === "ed") && bare.length >= 4 && /([^aeiouyflsz])\1$/.test(bare)) bare = bare.slice(0, -1);
  }
  return bare.replace(/e$/, "").replace(/([^s])s$/, "$1").replace(/y$/, "i");
};
const keywords = (text) => {
  const counts = new Map();
  for (const w of text.toLowerCase().match(/[a-z0-9]+(?:'[a-z]+)?/g) || []) {
    if (PLAIN.has(w)) continue;
    // "website" is the same keyword as "site" to a reader, so count them together.
    const key = stem(w.replace(/^web(?=sites?$)/, ""));
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return counts;
};

const problems = [];
const expect = (ok, message) => ok || problems.push(message);

const name = listing.match(/^\*\*Name:\*\* (.+)$/m)?.[1];
const description = block("Description");
const page = `${manifest.name}\n${manifest.description}\n${description}`;
expect(name === manifest.name, `The listing's name (${name}) isn't the manifest's (${manifest.name}).`);
expect(manifest.description.length <= 132, `The summary is ${manifest.description.length} characters; the store takes 132.`);
expect(description.length <= 16000, "The description is over 16,000 characters.");

const brands = BRANDS.filter((b) => count(`${manifest.description}\n${description}`, b) > 0);
expect(brands.length <= 5, `The summary and description name ${brands.length} sites or brands (${brands.join(", ")}); keep it to five at most.`);
const over = [...keywords(page)].filter(([, n]) => n >= 5).sort((a, b) => b[1] - a[1]);
expect(!over.length, `Keywords used five or more times on the listing page: ${over.map(([w, n]) => `${w} (${n})`).join(", ")}.`);

const PRIVACY_FIELDS = ["Single purpose", "storage", "activeTab", "scripting", "clipboardRead", "Host permissions"];
for (const title of [...PRIVACY_FIELDS, "Description", "Test instructions"]) {
  expect(!/—/.test(block(title)), `"${title}" has an em dash.`);
}
for (const title of PRIVACY_FIELDS) {
  const n = block(title).length;
  expect(n <= 1000, `"${title}" is ${n} characters; the dashboard takes 1,000.`);
}
for (const p of [...manifest.permissions, ...(manifest.optional_permissions || [])]) {
  expect(listing.includes(`### ${p}\n`), `No justification for the ${p} permission.`);
}

const test = block("Test instructions");
expect(test.length <= 500, `The test instructions are ${test.length} characters; the box takes 500.`);
const steps = test.match(/github\.com\/shane1595042264\/job-login-autofill\/blob\/main\/(\S+\.md)/)?.[1];
expect(!!steps && existsSync(new URL(steps, root)), `The test instructions don't link to a reviewer guide in this repository (${steps}).`);

const top = [...keywords(page)].sort((a, b) => b[1] - a[1]).slice(0, 8);
// No fixed list knows every brand, so show the capitalized words that don't start a sentence or line.
const capitalized = [...new Set(`${manifest.description}\n${description}`.match(/(?<![.!?:\n-] ?|^)(?<=\w[,;]? )[A-Z][\w-]+/gm) || [])];
console.log(`Brands named: ${brands.join(", ") || "none"} (${brands.length} of 5)`);
console.log(`Capitalized words to check by eye: ${capitalized.join(", ") || "none"}`);
console.log(`Most used keywords: ${top.map(([w, n]) => `${w} ${n}`).join(", ")} (4 at most)`);
console.log(`Description ${description.length} chars; test instructions ${test.length} of 500; privacy fields ${PRIVACY_FIELDS.map((t) => block(t).length).join(", ")} of 1,000 each`);
if (problems.length) {
  console.error(`\n${problems.length} problem(s):\n- ${problems.join("\n- ")}`);
  process.exit(1);
}
console.log("The listing is within the store's limits.");
