// Just enough Markdown for PRIVACY.md and docs/SETUP.md: headings, paragraphs,
// lists, tables, links, bold, italics and code. Everything is escaped first,
// and links only go to http(s), mailto, the site itself or an anchor.

const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ESCAPES[c]);

const slug = (s) => s.toLowerCase().replace(/<[^>]+>/g, "").replace(/&[a-z#0-9]+;/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export function inline(text) {
  return text
    .split(/(`[^`]*`)/)
    .map((part) => {
      if (/^`[^`]*`$/.test(part)) return `<code>${esc(part.slice(1, -1))}</code>`;
      return esc(part)
        .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, href) => {
          const url = href.replace(/&amp;/g, "&");
          return /^(https?:\/\/|mailto:|\/|#)/i.test(url) ? `<a href="${esc(url)}">${label}</a>` : label;
        })
        .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
        .replace(/(^|[\s(])\*([^*\s][^*]*)\*/g, "$1<em>$2</em>");
    })
    .join("");
}

const cells = (line) => line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
const isRule = (line) => /^\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?$/.test(line.trim());

// Indented lines that start with a list marker make a list inside the item
// above them, as in docs/SETUP.md. Any other line continues the item above.
function list(lines, ordered) {
  const start = ordered ? /^\d+\.\s+/ : /^[-*]\s+/;
  const items = [];
  for (const line of lines) {
    const last = items.at(-1);
    if (start.test(line)) items.push({ text: line.replace(start, ""), sub: [] });
    else if (!last) continue;
    else if (/^\s+([-*]|\d+\.)\s+/.test(line) || last.sub.length) last.sub.push(line.trim());
    else last.text += " " + line.trim();
  }
  const tag = ordered ? "ol" : "ul";
  const html = ({ text, sub }) => `<li>${inline(text)}${sub.length ? list(sub, /^\d+\.\s/.test(sub[0])) : ""}</li>`;
  return `<${tag}>${items.map(html).join("")}</${tag}>`;
}

export function markdownToHtml(md) {
  const out = [];
  for (const block of md.replace(/\r\n/g, "\n").split(/\n\s*\n/)) {
    const lines = block.split("\n").filter((l) => l.trim());
    if (!lines.length) continue;
    const heading = /^(#{1,3})\s+(.*)$/.exec(lines[0]);
    if (heading) {
      const level = heading[1].length;
      const html = inline(heading[2]);
      out.push(`<h${level} id="${slug(html)}">${html}</h${level}>`);
      lines.shift();
      if (!lines.length) continue;
    }
    if (lines.length >= 2 && lines[0].trim().startsWith("|") && isRule(lines[1])) {
      const head = cells(lines[0]);
      const rows = lines.slice(2).map(cells);
      // Each cell carries its column's name, which narrow screens show above
      // it when the rows are stacked (see pages.mjs).
      const label = (i) => esc((head[i] ?? "").replace(/[*`]/g, ""));
      out.push(
        `<div class="table"><table><thead><tr>${head.map((h) => `<th>${inline(h)}</th>`).join("")}</tr></thead><tbody>` +
          rows.map((r) => `<tr>${r.map((c, i) => `<td data-label="${label(i)}">${inline(c)}</td>`).join("")}</tr>`).join("") +
          `</tbody></table></div>`
      );
    } else if (/^[-*]\s+/.test(lines[0])) {
      out.push(list(lines, false));
    } else if (/^\d+\.\s+/.test(lines[0])) {
      out.push(list(lines, true));
    } else if (/^>\s?/.test(lines[0])) {
      out.push(`<blockquote><p>${inline(lines.map((l) => l.replace(/^>\s?/, "")).join(" "))}</p></blockquote>`);
    } else {
      out.push(`<p>${inline(lines.join(" "))}</p>`);
    }
  }
  return out.join("\n");
}
