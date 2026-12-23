// The public pages: a short home page, and the privacy policy and setup guide
// rendered from the repository's own Markdown, so the store's privacy link
// always shows the policy that ships with the code.

import { esc } from "./markdown.mjs";

export const NAME = "Job Application Login Auto-Fill";
export const REPO = "https://github.com/shane1595042264/job-login-autofill";
const STORE = "https://chromewebstore.google.com/detail/hopefbhjgkjlbdfjomgjiikfmdijldkc";

const STYLE = `
:root { color-scheme: light dark; --bg: #ffffff; --text: #141414; --muted: #5d5f5c; --line: #e6e6e3; --panel: #f7f7f5; --accent: #2e6b4f; }
@media (prefers-color-scheme: dark) { :root { --bg: #111111; --text: #f2f2f0; --muted: #b0b0ac; --line: #2a2a2a; --panel: #1b1b1b; --accent: #5cbf8d; } }
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--text); font: 16px/1.6 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; -webkit-font-smoothing: antialiased; }
main { max-width: 720px; margin: 0 auto; padding: 48px 20px 80px; }
header { display: flex; align-items: center; gap: 10px; margin-bottom: 28px; color: var(--muted); font-size: 14px; }
header a { color: inherit; text-decoration: none; font-weight: 600; }
svg.mark { width: 24px; height: 24px; flex: none; }
svg.mark rect { fill: var(--accent); }
svg.mark path { fill: none; stroke: var(--bg); stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
h1 { font-size: 32px; line-height: 1.2; margin: 0 0 12px; letter-spacing: -0.01em; }
h2 { font-size: 21px; line-height: 1.3; margin: 40px 0 8px; }
h3 { font-size: 17px; margin: 28px 0 6px; }
p, li { margin: 0 0 12px; }
ul, ol { padding-left: 22px; margin: 0 0 12px; }
li > ul, li > ol { margin: 8px 0 0; }
li li { margin-bottom: 6px; }
a { color: var(--accent); }
code { font: 14px ui-monospace, Menlo, monospace; background: var(--panel); padding: 1px 5px; border-radius: 4px; }
.lede { font-size: 19px; color: var(--muted); }
.table { overflow-x: auto; margin: 0 0 16px; }
table { border-collapse: collapse; width: 100%; font-size: 15px; }
th, td { text-align: left; vertical-align: top; padding: 10px 12px; border-top: 1px solid var(--line); overflow-wrap: break-word; }
th { font-weight: 600; background: var(--panel); }
/* Phones: each row becomes a block, with its column names above the cells. */
@media (max-width: 600px) {
  .table thead { display: none; }
  .table table, .table tbody, .table tr, .table td { display: block; }
  .table tr { border-top: 1px solid var(--line); padding: 12px 0 4px; }
  .table td { border: 0; padding: 0 0 10px; }
  .table td::before { content: attr(data-label); display: block; margin-bottom: 2px; font-size: 13px; font-weight: 600; color: var(--muted); }
}
nav.links { display: flex; flex-wrap: wrap; gap: 12px 24px; margin-top: 28px; }
footer { margin-top: 56px; padding-top: 16px; border-top: 1px solid var(--line); color: var(--muted); font-size: 14px; }
`;

const MARK = `<svg class="mark" viewBox="0 0 24 24" aria-hidden="true"><rect x="1" y="1" width="22" height="22" rx="6"/><path d="M13 7h3.5a1.5 1.5 0 0 1 1.5 1.5v7a1.5 1.5 0 0 1-1.5 1.5H13"/><path d="M6 12h8m-3-3 3 3-3 3"/></svg>`;

export function page(title, body) {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title><style>${STYLE}</style></head>
<body><main>
<header>${MARK}<a href="/">${esc(NAME)}</a></header>
${body}
<footer><a href="/">Home</a> · <a href="/setup">Setup guide</a> · <a href="/privacy">Privacy policy</a> · <a href="${REPO}/issues">Support</a></footer>
</main></body></html>`;
}

export const home = () =>
  page(
    NAME,
    `<h1>${esc(NAME)}</h1>
<p class="lede">A Chrome extension that fills in and submits the sign-in and create-account forms that stand between you and a job application, using one login you keep for job hunting.</p>
<p>Your login is encrypted on your computer and goes only to the sites you allow. Nothing is tracked. This server does two things: it shows these pages, and it passes on feedback you choose to send from the extension.</p>
<nav class="links">
  <a href="${STORE}">Add to Chrome</a>
  <a href="/setup">Setup guide</a>
  <a href="/privacy">Privacy policy</a>
  <a href="${REPO}">Source code</a>
  <a href="${REPO}/issues">Report a problem</a>
</nav>`
  );

export const notFound = () => page("Not found", `<h1>Not found</h1><p>There's no page here. <a href="/">Go to the home page</a>.</p>`);
