#!/usr/bin/env node
// Builds dist/submit-helper.html from CHROMEWEBSTORE.md: every dashboard field
// in the order the Chrome Web Store dashboard asks for it, each with a Copy
// button, plus the files to upload. Chrome doesn't let extensions or embedded
// browsers operate the dashboard, so a person clicks through it; this makes
// each paste one click. Run: node scripts/submit-helper.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const md = fs.readFileSync(path.join(root, "CHROMEWEBSTORE.md"), "utf8");
const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));

// The ```text block right under a "### heading".
function block(heading) {
  const at = md.indexOf(`\n### ${heading}\n`);
  if (at < 0) throw new Error(`CHROMEWEBSTORE.md has no "### ${heading}" section`);
  const m = md.slice(at).match(/```text\n([\s\S]*?)\n```/);
  if (!m) throw new Error(`"### ${heading}" has no text block`);
  return m[1];
}

// The ticked data-usage categories, by name.
function dataUsage() {
  const at = md.indexOf("\n### Data usage\n");
  if (at < 0) throw new Error('CHROMEWEBSTORE.md has no "### Data usage" section');
  const part = md.slice(at, md.indexOf("\n### ", at + 5));
  const ticked = [...part.matchAll(/^- \[x\] \*\*(.+?):\*\*/gm)].map((m) => m[1]);
  if (ticked.length === 0) throw new Error("no ticked data-usage boxes found");
  return ticked;
}

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const zip = `dist/job-login-autofill-${manifest.version}.zip`;
if (!fs.existsSync(path.join(root, zip))) throw new Error(`${zip} is missing: run sh package.sh first`);

const HOME = "https://job-login-autofill.up.railway.app";
const fields = [];
const field = (label, text, note = "") => {
  fields.push({ label, text, note });
  return `<div class="field"><div class="row"><b>${esc(label)}</b>${note ? ` <span class="note">${esc(note)}</span>` : ""}<button data-i="${fields.length - 1}">Copy</button></div><pre>${esc(text)}</pre></div>`;
};
const step = (title, body) => `<section><h2>${esc(title)}</h2>${body}</section>`;
const files = (list) => `<ul class="files">${list.map((f) => `<li><code>${esc(f)}</code></li>`).join("")}</ul>`;

const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Submit ${esc(manifest.name)} ${esc(manifest.version)}</title>
<style>
body{font:15px/1.45 -apple-system,system-ui,sans-serif;max-width:860px;margin:24px auto;padding:0 20px;color:#1d1d1f;background:#fafafa}
h1{font-size:22px;margin:0 0 4px} h2{font-size:17px;margin:0 0 10px} p{margin:6px 0}
section{background:#fff;border:1px solid #e3e3e3;border-radius:10px;padding:14px 16px;margin:14px 0}
.field{margin:10px 0}.row{display:flex;align-items:center;gap:8px}.row b{flex:none}.note{color:#666;font-size:13px;flex:1}
button{margin-left:auto;font:inherit;font-size:13px;padding:4px 14px;border-radius:6px;border:1px solid #2d6a4f;background:#2d6a4f;color:#fff;cursor:pointer}
button.done{background:#fff;color:#2d6a4f}
pre{white-space:pre-wrap;background:#f4f4f4;border-radius:6px;padding:8px 10px;margin:6px 0 0;font:13px/1.4 ui-monospace,Menlo,monospace;max-height:9.5em;overflow:auto}
ul{margin:6px 0;padding-left:20px} .files code{font-size:13px} .muted{color:#666;font-size:13px}
</style></head><body>
<h1>Submit ${esc(manifest.name)} ${esc(manifest.version)}</h1>
<p class="muted">Built from CHROMEWEBSTORE.md. Each Copy button copies one field; paste it into the box with the same name. Files are in the repo folder (Finder shows them).</p>
${step("1. Package", `<p>Open <a href="https://chrome.google.com/webstore/devconsole" target="_blank">the developer dashboard</a> (the account that publishes Mayorly), open the item, then <b>Package</b>, then <b>Upload new package</b> (for a new item, click <b>New item</b> instead), and choose:</p>${files([zip])}`)}
${step("2. Store listing", `${field("Description", block("Description"))}
<p><b>Category:</b> Workflow &amp; Planning &nbsp; <b>Language:</b> English &nbsp; <b>Mature content:</b> No</p>
<p><b>Store icon:</b></p>${files(["icons/icon128.png"])}
<p><b>Screenshots</b>, in this order:</p>${files(["store-assets/1-signs-you-in.png", "store-assets/2-feedback.png", "store-assets/3-account.png", "store-assets/4-signing-in.png", "store-assets/5-gmail.png"])}
<p><b>Small promo tile:</b></p>${files(["store-assets/promo-440x280.png"])}
${field("Homepage URL", HOME)}${field("Support URL", "https://github.com/shane1595042264/job-login-autofill/issues")}
<p>Leave Official URL and the marquee tile empty. Click <b>Save draft</b>.</p>`)}
${step("3. Privacy", `${field("Single purpose description", block("Single purpose"))}
${field("storage", block("storage"), "permission justification")}
${field("activeTab", block("activeTab"), "permission justification")}
${field("scripting", block("scripting"), "permission justification")}
${field("Host permission", block("Host permissions"), "host permission justification")}
<p><b>Are you using remote code?</b> No, I am not using remote code.</p>
<p><b>Data usage:</b> tick exactly these:</p><ul>${dataUsage().map((d) => `<li>${esc(d)}</li>`).join("")}</ul>
<p>Leave the others unticked, then tick all three statements under them.</p>
${field("Privacy policy URL", `${HOME}/privacy`)}<p>Click <b>Save draft</b>.</p>`)}
${step("4. Distribution", `<p><b>Payments:</b> Free of charge &nbsp; <b>Visibility:</b> Public &nbsp; <b>Regions:</b> All regions. Click <b>Save draft</b>.</p>`)}
${step("5. Test instructions", `<p>Leave username and password empty.</p>${field("Additional instructions", block("Test instructions"))}<p>Click <b>Save draft</b>.</p>`)}
${step("6. Submit", `<p>Click <b>Submit for review</b> (top right). Leave <b>Publish automatically after review</b> on, and confirm.</p>`)}
<script>
const FIELDS = ${JSON.stringify(fields.map((f) => f.text))};
async function copy(text) {
  try { await navigator.clipboard.writeText(text); return; } catch {}
  const t = document.createElement("textarea"); t.value = text; document.body.append(t); t.select(); document.execCommand("copy"); t.remove();
}
document.addEventListener("click", async (e) => {
  const b = e.target.closest("button[data-i]"); if (!b) return;
  await copy(FIELDS[+b.dataset.i]); b.textContent = "Copied"; b.classList.add("done");
});
</script></body></html>
`;

const out = path.join(root, "dist", "submit-helper.html");
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, html);
console.log(path.relative(root, out), `(${fields.length} copy buttons)`);
