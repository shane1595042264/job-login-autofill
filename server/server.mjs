// The extension's server on Railway: files feedback as Jira tickets
// (feedback.mjs) and serves the home page, privacy policy and setup guide.
// It keeps nothing: no database, no files, no logs of what people write.
//
// Environment: JIRA_SITE (yoursite.atlassian.net) or JIRA_BASE_URL (needed for
// a scoped token: https://api.atlassian.com/ex/jira/<cloudId>), JIRA_EMAIL and
// JIRA_TOKEN (an Atlassian API token), JIRA_PROJECT (default JLAF), JIRA_ISSUE_TYPE
// (default Bug), ALLOWED_EXTENSION_IDS (optional, comma separated: only these
// extensions may send feedback), PORT. Without the Jira variables the pages
// still work and /feedback answers 503.

import { createServer } from "node:http";
import { isIP } from "node:net";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { HttpError, LIMITS, jiraClient, parseFeedback, rateLimiter } from "./feedback.mjs";
import { markdownToHtml } from "./markdown.mjs";
import { NAME, home, notFound, page } from "./pages.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const EXTENSION_ORIGIN = /^chrome-extension:\/\/([a-p]{32})$/;

const HTML_HEADERS = {
  "Content-Type": "text/html; charset=utf-8",
  "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Cache-Control": "public, max-age=300",
};

export function jiraFromEnv(env) {
  const base = env.JIRA_BASE_URL?.trim() || (env.JIRA_SITE?.trim() ? `https://${env.JIRA_SITE.trim().replace(/^https?:\/\//, "").replace(/\/.*$/, "")}` : "");
  if (!base || !env.JIRA_EMAIL?.trim() || !env.JIRA_TOKEN?.trim()) return null;
  return jiraClient({
    base,
    email: env.JIRA_EMAIL.trim(),
    token: env.JIRA_TOKEN.trim(),
    project: env.JIRA_PROJECT?.trim() || "JLAF",
    issueType: env.JIRA_ISSUE_TYPE?.trim() || "Bug",
  });
}

// One key per sender, for the limits. IPv4 stays as it is, and IPv4 written as
// IPv6 (::ffff:1.2.3.4) counts as that IPv4 address. IPv6 is cut to its first
// 64 bits, because one home or phone usually gets a whole /64 and could
// otherwise pose as countless senders.
function addressKey(value) {
  // A zone, as in fe80::1%eth0, names a network card, not the sender.
  const ip = String(value).trim().toLowerCase().replace(/%.*$/, "");
  if (isIP(ip) !== 6) return ip;
  // Write an IPv4 tail as two groups, then put back the zeros "::" stands for.
  const group = (hi, lo) => (Number(hi) * 256 + Number(lo)).toString(16);
  const [head, tail = ""] = ip.replace(/(\d+)\.(\d+)\.(\d+)\.(\d+)$/, (_, a, b, c, d) => `${group(a, b)}:${group(c, d)}`).split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const groups = [...left, ...Array(8 - left.length - right.length).fill("0"), ...right].map((g) => parseInt(g, 16));
  if (groups.slice(0, 5).every((g) => g === 0) && groups[5] === 0xffff) return [groups[6] >> 8, groups[6] & 255, groups[7] >> 8, groups[7] & 255].join(".");
  return `${groups.slice(0, 4).map((g) => g.toString(16)).join(":")}::/64`;
}

// Who is sending, for the limits. Railway's edge sets X-Real-IP to the address
// it saw, so only that header is trusted, and only its last value, in case the
// edge adds its own after one the sender made up. Others, such as
// X-Forwarded-For, are easy to forge. Without X-Real-IP (running locally) it's
// the address of the connection.
// After deploying, check that forged headers still hit the limit: from one
// machine, send 6 POSTs of {} as JSON with the extension's Origin, one after
// another, each with a different made-up X-Real-IP and X-Forwarded-For. They
// fail the checks, so no tickets are made, but the 6th must get 429. One from
// another network must then get 400, not 429. If either answer is different,
// the edge doesn't set X-Real-IP as expected: use the last X-Forwarded-For
// value instead and check again.
export function clientIp(req) {
  const real = String(req.headers["x-real-ip"] || "").split(",").map((s) => s.trim()).filter(Boolean).at(-1);
  return addressKey(real || req.socket?.remoteAddress || "unknown");
}

export function createApp({ env = process.env, jira = jiraFromEnv(env), limiter = rateLimiter(), readDoc = (p) => readFileSync(join(ROOT, p), "utf8") } = {}) {
  const allowedIds = (env.ALLOWED_EXTENSION_IDS || "").split(",").map((s) => s.trim()).filter(Boolean);
  const originAllowed = (origin) => {
    const m = EXTENSION_ORIGIN.exec(origin || "");
    return !!m && (!allowedIds.length || allowedIds.includes(m[1]));
  };

  const doc = (title, file) => {
    try {
      return page(`${title} · ${NAME}`, markdownToHtml(readDoc(file)));
    } catch (err) {
      console.error(`[server] couldn't read ${file}: ${err.message}`);
      return page(title, `<h1>${title}</h1><p>This page couldn't be loaded. It's also in the source code on GitHub.</p>`);
    }
  };
  const pages = { "/": home(), "/privacy": doc("Privacy policy", "PRIVACY.md"), "/setup": doc("Setup guide", "docs/SETUP.md") };
  const missing = notFound();

  // Every answer, JSON and plain text included, is marked so browsers never
  // guess its type and always use HTTPS.
  const send = (req, res, status, headers, body = "") => {
    res.writeHead(status, { "X-Content-Type-Options": "nosniff", "Strict-Transport-Security": "max-age=31536000", ...headers });
    res.end(req.method === "HEAD" ? undefined : body);
  };
  const json = (req, res, status, data, extra = {}) =>
    send(req, res, status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...extra }, JSON.stringify(data));

  async function readJson(req) {
    if (Number(req.headers["content-length"] || 0) > LIMITS.body) throw new HttpError(413, "That's too big to send. Leave a picture out.");
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > LIMITS.body) throw new HttpError(413, "That's too big to send. Leave a picture out.");
      chunks.push(chunk);
    }
    try {
      return JSON.parse(Buffer.concat(chunks).toString("utf8"));
    } catch {
      throw new HttpError(400, "That wasn't a feedback message.");
    }
  }

  // address() is asked before a message is read, filing() once it has passed
  // its checks. A bare function, which older test setups pass, only checks
  // the address, as it did before.
  const limits = typeof limiter === "function" ? { address: limiter, filing: () => true } : limiter;

  // Only a few messages are handled at once, and one at a time per address,
  // because each can take tens of MB while it waits for Jira. busy holds an
  // address only while its message is being handled.
  const MAX_IN_FLIGHT = 4;
  let inFlight = 0;
  const busy = new Set();

  async function feedback(req, res) {
    const origin = req.headers.origin;
    const allowed = originAllowed(origin);
    const cors = allowed ? { "Access-Control-Allow-Origin": origin, Vary: "Origin" } : { Vary: "Origin" };
    if (req.method === "OPTIONS") {
      if (!allowed) return json(req, res, 403, { error: "Feedback is sent from the extension." }, cors);
      return send(req, res, 204, { ...cors, "Access-Control-Allow-Methods": "POST", "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Max-Age": "86400" });
    }
    if (req.method !== "POST") return json(req, res, 405, { error: "Send feedback with POST." }, { ...cors, Allow: "POST, OPTIONS" });
    if (!allowed) return json(req, res, 403, { error: "Feedback is sent from the extension." }, cors);
    if (!jira) return json(req, res, 503, { error: "Feedback isn't switched on yet. Try again later." }, cors);
    if (!/^application\/json\b/i.test(req.headers["content-type"] || "")) return json(req, res, 415, { error: "That wasn't a feedback message." }, cors);
    const ip = clientIp(req);
    if (inFlight >= MAX_IN_FLIGHT || busy.has(ip)) return json(req, res, 503, { error: "The server is busy. Try again in a minute." }, { ...cors, "Retry-After": "30" });
    if (!limits.address(ip)) return json(req, res, 429, { error: "That's a lot of feedback in a short time. Try again in an hour." }, cors);
    inFlight++;
    busy.add(ip);
    try {
      const parsed = parseFeedback(await readJson(req));
      // The daily caps count a message only once it has passed the checks, so
      // junk never uses them up. The log says when one is reached, so the
      // developer knows feedback is paused; it holds nothing about the sender.
      const bytes = parsed.pictures.reduce((n, p) => n + p.bytes.length, 0);
      if (bytes && limits.pictureRoom && !limits.pictureRoom(bytes)) {
        console.error("[feedback] the day's room for pictures is used up: asked to send without them");
        return json(req, res, 503, { error: "Pictures are paused for today because a lot came in. Remove them and send, or try again tomorrow." }, cors);
      }
      if (!limits.filing(bytes)) {
        console.error("[feedback] the day's ticket limit is reached: feedback is paused");
        return json(req, res, 503, { error: "Feedback is paused for today because a lot came in. Try again tomorrow." }, cors);
      }
      const { key, attached } = await jira.file(parsed);
      console.log(`[feedback] filed ${key} with ${attached} of ${parsed.pictures.length} pictures`);
      return json(req, res, 200, { key, pictures: parsed.pictures.length, attached }, cors);
    } catch (err) {
      if (err instanceof HttpError) {
        if (err.status === 413) res.setHeader("Connection", "close");
        return json(req, res, err.status, { error: err.message }, cors);
      }
      console.error(`[feedback] not filed: ${err.name === "TimeoutError" ? "Jira didn't answer in time" : err.message}`);
      return json(req, res, 502, { error: "It couldn't be filed just now. Try again in a minute." }, cors);
    } finally {
      inFlight--;
      busy.delete(ip);
    }
  }

  const server = createServer((req, res) => {
    // A target starting with // or /\ would be read as a host name (//privacy
    // would show the home page), and one the URL parser rejects, such as /\[,
    // would throw here and stop the whole server.
    if (/^\/[/\\]/.test(req.url)) return send(req, res, 400, { "Content-Type": "text/plain; charset=utf-8" }, "Bad request");
    let path;
    try {
      path = new URL(req.url, "http://localhost").pathname.replace(/\/+$/, "") || "/";
    } catch {
      return send(req, res, 400, { "Content-Type": "text/plain; charset=utf-8" }, "Bad request");
    }
    if (path === "/feedback") {
      return feedback(req, res).catch((err) => {
        console.error(`[feedback] ${err.message}`);
        if (!res.headersSent) json(req, res, 500, { error: "Something went wrong. Try again in a minute." });
        else res.destroy();
      });
    }
    if (req.method !== "GET" && req.method !== "HEAD") return send(req, res, 405, { "Content-Type": "text/plain; charset=utf-8", Allow: "GET, HEAD" }, "Method not allowed");
    if (path === "/health") return send(req, res, 200, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" }, "ok");
    if (pages[path]) return send(req, res, 200, HTML_HEADERS, pages[path]);
    return send(req, res, 404, HTML_HEADERS, missing);
  });
  // The extension gives up after 60 s, so a slower upload has no one waiting
  // for it, and a stalled one shouldn't keep its slot. Node needs
  // headersTimeout to stay at or below requestTimeout.
  server.requestTimeout = 60_000;
  server.headersTimeout = 20_000;
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const jira = jiraFromEnv(process.env);
  const server = createApp({ jira });
  const port = Number(process.env.PORT) || 8080;
  server.listen(port, () => console.log(`[server] listening on ${port}; feedback ${jira ? "on" : "off (set JIRA_SITE, JIRA_EMAIL and JIRA_TOKEN)"}`));
  process.on("SIGTERM", () => server.close(() => process.exit(0)));
}
