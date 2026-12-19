// POST /feedback: what someone typed in the extension's feedback window, and
// the pictures they added, filed as a ticket on the developer's Jira board.
// Nothing is stored here and the words are never logged: the server checks
// the request, passes it to Jira, and answers with the ticket's key.

import { createHash, randomBytes } from "node:crypto";

export const LIMITS = {
  text: 5000, // characters
  pictures: 5,
  pictureBytes: 5 * 1024 * 1024, // each, decoded
  picturesBytes: 12 * 1024 * 1024, // all of them, decoded
  body: 17 * 1024 * 1024, // the JSON as sent: base64 makes pictures a third bigger
};

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const PICTURE_TYPES = {
  png: { mime: "image/png", ext: "png", magic: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  jpeg: { mime: "image/jpeg", ext: "jpg", magic: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  gif: { mime: "image/gif", ext: "gif", magic: (b) => b.subarray(0, 4).toString("latin1") === "GIF8" },
  webp: { mime: "image/webp", ext: "webp", magic: (b) => b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP" },
};

const str = (v, max) => (typeof v === "string" ? v.slice(0, max) : "");
// Control characters (but tabs and line breaks) would only garble the ticket.
const clean = (s) => s.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "");

// The ticket's title: the first few words of the first line, cut at a word.
export function summarize(text, maxWords = 8, maxChars = 70) {
  const flat = (text.split("\n").find((l) => l.trim()) || "").replace(/\s+/g, " ").trim();
  let out = "";
  for (const word of flat.split(" ").slice(0, maxWords)) {
    const next = out ? `${out} ${word}` : word;
    if (next.length > maxChars) break;
    out = next;
  }
  if (!out) out = flat.slice(0, maxChars - 1);
  return out.length < flat.length ? `${out.replace(/[\s.,;:!?-]+$/, "")}…` : out;
}

// Checks the request body; throws HttpError(400) with words a person can read.
export function parseFeedback(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new HttpError(400, "That wasn't a feedback message.");
  if (typeof body.text !== "string") throw new HttpError(400, "Write something first.");
  if (body.text.length > LIMITS.text) throw new HttpError(400, `That's longer than ${LIMITS.text} characters. Shorten it a little.`);
  const text = clean(body.text).trim();
  if (!text) throw new HttpError(400, "Write something first.");

  const raw = body.pictures ?? [];
  if (!Array.isArray(raw)) throw new HttpError(400, "The pictures didn't come through. Try adding them again.");
  if (raw.length > LIMITS.pictures) throw new HttpError(400, `Add ${LIMITS.pictures} pictures at most.`);
  let total = 0;
  const pictures = raw.map((url, i) => {
    const m = typeof url === "string" && /^data:image\/(png|jpeg|gif|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(url);
    if (!m) throw new HttpError(400, `Picture ${i + 1} isn't a PNG, JPEG, GIF or WebP image.`);
    const type = PICTURE_TYPES[m[1]];
    const bytes = Buffer.from(m[2], "base64");
    if (!type.magic(bytes)) throw new HttpError(400, `Picture ${i + 1} isn't a PNG, JPEG, GIF or WebP image.`);
    if (bytes.length > LIMITS.pictureBytes) throw new HttpError(400, `Picture ${i + 1} is too big. Use a smaller one.`);
    total += bytes.length;
    return { bytes, mime: type.mime, name: `picture-${i + 1}.${type.ext}` };
  });
  if (total > LIMITS.picturesBytes) throw new HttpError(400, "The pictures are too big together. Leave one out.");

  const version = /^\d{1,4}(\.\d{1,4}){0,3}$/.test(str(body.version, 20)) ? body.version : "unknown";
  const browser = clean(str(body.browser, 120)).replace(/\s+/g, " ").trim() || "unknown";
  // The whole value is checked, not a slice of it: anything longer or odder
  // than a hostname is dropped rather than shown on the ticket as the site.
  const site = typeof body.site === "string" && /^[a-z0-9.-]{1,253}$/i.test(body.site) ? body.site.toLowerCase() : "";
  return { text, pictures, version, browser, site };
}

// Atlassian Document Format: one paragraph per block of text, line breaks kept.
function paragraph(lines) {
  const content = [];
  lines.forEach((line, i) => {
    if (i) content.push({ type: "hardBreak" });
    if (line) content.push({ type: "text", text: line });
  });
  return { type: "paragraph", content };
}

export function description({ text, pictures, version, browser, site }) {
  const blocks = text.split(/\n\s*\n/).map((b) => paragraph(b.split("\n")));
  const facts = [
    ["Extension version", version],
    ["Browser", browser],
    ["Site", site || "not sent"],
    ["Pictures", pictures.length ? `${pictures.length} attached` : "none"],
  ];
  return {
    type: "doc",
    version: 1,
    content: [
      ...blocks,
      { type: "rule" },
      ...facts.map(([k, v]) => ({ type: "paragraph", content: [{ type: "text", text: `${k}: `, marks: [{ type: "strong" }] }, { type: "text", text: v }] })),
    ],
  };
}

export function jiraClient({ base, email, token, project, issueType, timeoutMs = 20000, fetchImpl = fetch }) {
  const auth = "Basic " + Buffer.from(`${email}:${token}`).toString("base64");
  const call = (path, init) => fetchImpl(`${base}/rest/api/3${path}`, { ...init, headers: { Authorization: auth, Accept: "application/json", ...init.headers }, signal: AbortSignal.timeout(timeoutMs) });

  // What Jira said went wrong, without echoing anything the person wrote.
  // API tokens expire on a set date, and then every call gets 401, so the log
  // says where to look. It never shows the token itself.
  const reason = async (res) => {
    const body = await res.json().catch(() => ({}));
    const hint = res.status === 401 ? " (check JIRA_TOKEN; it may have expired)" : "";
    return `${res.status}${body.errors ? ` fields=${Object.keys(body.errors).join(",")}` : ""}${body.errorMessages?.length ? ` messages=${body.errorMessages.length}` : ""}${hint}`;
  };

  return {
    async file(feedback) {
      const label = `v${feedback.version}`.replace(/[^\w.-]/g, "-");
      const res = await call("/issue", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fields: {
            project: { key: project },
            issuetype: { name: issueType },
            summary: summarize(feedback.text),
            description: description(feedback),
            labels: ["feedback", label],
          },
        }),
      });
      if (!res.ok) throw new Error(`Jira refused the ticket: ${await reason(res)}`);
      const { key } = await res.json();
      if (!feedback.pictures.length) return { key, attached: 0 };
      try {
        const form = new FormData();
        for (const p of feedback.pictures) form.append("file", new Blob([p.bytes], { type: p.mime }), p.name);
        const att = await call(`/issue/${encodeURIComponent(key)}/attachments`, { method: "POST", headers: { "X-Atlassian-Token": "no-check" }, body: form });
        if (!att.ok) throw new Error(await reason(att));
        return { key, attached: feedback.pictures.length };
      } catch (err) {
        console.error(`[feedback] ${key}: pictures not attached (${err.message})`);
        return { key, attached: 0 };
      }
    },
  };
}

// In-memory counters, so a script can't flood the board: one IP address may
// send a few messages an hour, and the whole server files only so many tickets
// a day. An address is kept only as a salted hash, in memory, until about an
// hour after that address's last request.
//
// address() runs before the message is read. pictureRoom() and filing() run
// only once it has passed its checks, so junk never uses up the day's room.
// Five an hour is at most 120 a day, so one address alone can't fill the
// daily cap either. The pictures' own daily cap keeps a flood of big pictures
// from filling the Jira site's storage, which other projects may share.
export function rateLimiter({ perHour = 5, perDay = 200, pictureBytesPerDay = 50 * 1024 * 1024, now = Date.now, pruneEveryMs = 60_000 } = {}) {
  const salt = randomBytes(16);
  const byIp = new Map();
  // Each ticket filed in the last 24 hours, and the size of its pictures.
  let day = [];
  const lastDay = (t) => (day = day.filter((s) => t - s.t < 86_400_000));

  // Drops addresses whose last request is an hour old.
  const prune = (t) => {
    for (const [k, v] of byIp) {
      const recent = v.filter((s) => t - s < 3_600_000);
      if (recent.length) byIp.set(k, recent);
      else byIp.delete(k);
    }
  };
  // Forget addresses on time, not only when the next message arrives, which
  // can be days away. unref() lets the process exit while this waits.
  setInterval(() => prune(now()), pruneEveryMs).unref();

  return {
    address(ip) {
      const t = now();
      prune(t);
      const key = createHash("sha256").update(salt).update(String(ip)).digest("base64");
      const recent = byIp.get(key) || [];
      if (recent.length >= perHour) return false;
      recent.push(t);
      byIp.set(key, recent);
      return true;
    },
    // Whether the last 24 hours leave room for this many bytes of pictures.
    pictureRoom(bytes) {
      return lastDay(now()).reduce((n, s) => n + s.bytes, 0) + bytes <= pictureBytesPerDay;
    },
    // Counts one ticket, and its pictures' size, if the day has room for it.
    filing(bytes = 0) {
      const t = now();
      if (lastDay(t).length >= perDay) return false;
      day.push({ t, bytes });
      return true;
    },
    // How many addresses are held right now, for the tests.
    get held() {
      return byIp.size;
    },
  };
}
