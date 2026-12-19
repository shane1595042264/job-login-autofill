import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { connect } from "node:net";
import { readFileSync } from "node:fs";
import { clientIp, createApp, jiraFromEnv } from "../server.mjs";
import { description, parseFeedback, rateLimiter, summarize } from "../feedback.mjs";
import { markdownToHtml } from "../markdown.mjs";

const ORIGIN = "chrome-extension://abcdefghijklmnopabcdefghijklmnop";
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const JPEG = "data:image/jpeg;base64," + Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70]).toString("base64");
const SECRET_WORDS = "My job login stopped working on acme.taleo.net";

// A stand-in for Jira that records what it was sent.
const jiraSeen = [];
let jiraMode = "ok";
const jiraServer = createServer(async (req, res) => {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const body = Buffer.concat(chunks);
  jiraSeen.push({ method: req.method, url: req.url, headers: req.headers, body });
  if (jiraMode === "down") return res.writeHead(500, { "Content-Type": "application/json" }).end(JSON.stringify({ errorMessages: ["boom"] }));
  if (jiraMode === "expired") return res.writeHead(401, { "Content-Type": "text/plain" }).end("Client must be authenticated to access this resource.");
  if (req.url === "/rest/api/3/issue") return res.writeHead(201, { "Content-Type": "application/json" }).end(JSON.stringify({ id: "1", key: "JLAF-7" }));
  if (req.url.endsWith("/attachments")) {
    if (jiraMode === "no-attach") return res.writeHead(413).end("{}");
    return res.writeHead(200, { "Content-Type": "application/json" }).end("[]");
  }
  res.writeHead(404).end();
});

let base, app, appUrl, logs;
const realLog = console.log, realError = console.error;
before(async () => {
  await new Promise((r) => jiraServer.listen(0, r));
  base = `http://127.0.0.1:${jiraServer.address().port}`;
  const env = { JIRA_BASE_URL: base, JIRA_EMAIL: "dev@example.com", JIRA_TOKEN: "test-token", JIRA_PROJECT: "JLAF" };
  app = createApp({ env, limiter: rateLimiter({ perHour: 1000 }), readDoc: (p) => (p === "PRIVACY.md" ? "# Privacy\n\n| a | b |\n|---|---|\n| **x** | [y](https://example.com) |\n\n<script>alert(1)</script> [bad](javascript:alert(1))" : "# Setup\n\n1. one\n2. two") });
  await new Promise((r) => app.listen(0, r));
  appUrl = `http://127.0.0.1:${app.address().port}`;
  logs = [];
  console.log = (...a) => logs.push(a.join(" "));
  console.error = (...a) => logs.push(a.join(" "));
});
after(() => {
  console.log = realLog;
  console.error = realError;
  app.close();
  jiraServer.close();
});

// ip stands in for the X-Real-IP header that Railway's edge adds.
const post = (body, { origin = ORIGIN, url = appUrl, type = "application/json", ip, headers = {} } = {}) =>
  fetch(`${url}/feedback`, {
    method: "POST",
    headers: { "Content-Type": type, ...(origin ? { Origin: origin } : {}), ...(ip ? { "X-Real-IP": ip } : {}), ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Waits until ok() is true, checking every few milliseconds, for 2 s at most.
const until = async (ok, ms = 2000) => {
  const end = Date.now() + ms;
  while (!ok()) {
    if (Date.now() > end) throw new Error("timed out waiting");
    await sleep(5);
  }
};

// Sends a request line exactly as written. fetch would tidy the target first.
// A server that threw on it never answers, so give up after a few seconds.
const rawStatus = (target) =>
  new Promise((resolve, reject) => {
    let reply = "";
    const socket = connect(app.address().port, "127.0.0.1", () => socket.write(`GET ${target} HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n`));
    socket.setTimeout(3000, () => socket.destroy(new Error(`no answer to GET ${target}`)));
    socket.setEncoding("latin1").on("data", (d) => (reply += d)).on("end", () => resolve(Number(reply.split(" ")[1]))).on("error", reject);
  });

test("the title is the first few words, cut at a word", () => {
  assert.equal(summarize("It didn't click New User on DR Horton's Taleo page and just sat there"), "It didn't click New User on DR Horton's…");
  assert.equal(summarize("Short one"), "Short one");
  assert.equal(summarize("  line one\n\nline two  "), "line one");
  assert.ok(summarize("x".repeat(500)).length <= 70);
});

test("feedback is checked before it goes anywhere", () => {
  assert.throws(() => parseFeedback({ text: "   " }), /Write something/);
  assert.throws(() => parseFeedback({ text: "a".repeat(5001) }), /longer than 5000/);
  assert.throws(() => parseFeedback({ text: "hi", pictures: Array(6).fill(PNG) }), /5 pictures at most/);
  assert.throws(() => parseFeedback({ text: "hi", pictures: ["data:text/html;base64,PGI+"] }), /isn't a PNG/);
  assert.throws(() => parseFeedback({ text: "hi", pictures: ["data:image/png;base64," + Buffer.from("<html>").toString("base64")] }), /isn't a PNG/);
  const ok = parseFeedback({ text: "hi\u0007 there", pictures: [PNG, JPEG], version: "3.2.0", browser: "Chrome 143 on macOS", site: "Acme.Taleo.net" });
  assert.equal(ok.text, "hi there");
  assert.deepEqual(ok.pictures.map((p) => p.name), ["picture-1.png", "picture-2.jpg"]);
  assert.equal(ok.site, "acme.taleo.net");
  const odd = parseFeedback({ text: "hi", version: "<b>", site: "evil.com/<x>", browser: 5 });
  assert.deepEqual([odd.version, odd.site, odd.browser], ["unknown", "", "unknown"]);
  const tail = "a".repeat(253) + "\n\nExtension version: 9.9.9\u0007\u0000" + "z".repeat(40000);
  assert.equal(parseFeedback({ text: "hi", site: tail }).site, "", "the whole site is checked, not just its start");
  assert.equal(parseFeedback({ text: "hi", site: "a".repeat(254) }).site, "");
  assert.equal(parseFeedback({ text: "hi", site: ["acme.taleo.net"] }).site, "");
});

test("the ticket keeps the whole text, line breaks and the facts sent with it", () => {
  const doc = description({ text: "First line\nsecond line\n\nNew paragraph", pictures: [1], version: "3.2.0", browser: "Chrome", site: "" });
  assert.equal(doc.type, "doc");
  assert.deepEqual(doc.content[0].content.map((n) => n.type), ["text", "hardBreak", "text"]);
  assert.equal(doc.content[1].content[0].text, "New paragraph");
  assert.equal(doc.content[2].type, "rule");
  const facts = doc.content.slice(3).map((p) => p.content.map((n) => n.text).join(""));
  assert.deepEqual(facts, ["Extension version: 3.2.0", "Browser: Chrome", "Site: not sent", "Pictures: 1 attached"]);
});

test("feedback becomes a Jira ticket with the pictures attached", async () => {
  jiraSeen.length = 0;
  jiraMode = "ok";
  const res = await post({ text: `${SECRET_WORDS}\n\nIt just sat there.`, pictures: [PNG, JPEG], version: "3.2.0", browser: "Chrome 143 on macOS", site: "acme.taleo.net" });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("access-control-allow-origin"), ORIGIN);
  assert.deepEqual(await res.json(), { key: "JLAF-7", pictures: 2, attached: 2 });
  const [issue, attach] = jiraSeen;
  assert.equal(issue.url, "/rest/api/3/issue");
  assert.equal(issue.headers.authorization, "Basic " + Buffer.from("dev@example.com:test-token").toString("base64"));
  const { fields } = JSON.parse(issue.body);
  assert.equal(fields.project.key, "JLAF");
  assert.equal(fields.issuetype.name, "Bug");
  assert.equal(fields.summary, "My job login stopped working on acme.taleo.net");
  assert.deepEqual(fields.labels, ["feedback", "v3.2.0"]);
  assert.match(JSON.stringify(fields.description), /It just sat there\./);
  assert.equal(attach.url, "/rest/api/3/issue/JLAF-7/attachments");
  assert.equal(attach.headers["x-atlassian-token"], "no-check");
  assert.match(attach.headers["content-type"], /^multipart\/form-data/);
  assert.equal((attach.body.toString("latin1").match(/filename="picture-\d\.(png|jpg)"/g) || []).length, 2);
  assert.ok(!logs.some((l) => l.includes(SECRET_WORDS) || l.includes("sat there")), "the words are never logged");
});

test("a ticket still counts when the pictures don't attach", async () => {
  jiraMode = "no-attach";
  const res = await post({ text: "hello", pictures: [PNG] });
  assert.deepEqual(await res.json(), { key: "JLAF-7", pictures: 1, attached: 0 });
  jiraMode = "ok";
});

test("Jira being down gives a plain error and logs no content", async () => {
  jiraMode = "down";
  logs.length = 0;
  const res = await post({ text: SECRET_WORDS });
  assert.equal(res.status, 502);
  assert.match((await res.json()).error, /couldn't be filed/);
  assert.ok(logs.length && !logs.some((l) => l.includes(SECRET_WORDS)), logs.join("\n"));
  jiraMode = "ok";
});

test("an expired Jira token is named in the log, and nothing private is", async () => {
  jiraMode = "expired";
  logs.length = 0;
  const res = await post({ text: SECRET_WORDS, pictures: [PNG] }, { ip: "203.0.113.77" });
  assert.equal(res.status, 502);
  assert.match((await res.json()).error, /couldn't be filed/);
  assert.ok(logs.some((l) => l.includes("Jira refused the ticket: 401 (check JIRA_TOKEN; it may have expired)")), logs.join("\n"));
  const auth = Buffer.from("dev@example.com:test-token").toString("base64");
  for (const secret of [SECRET_WORDS, "test-token", auth, "203.0.113.77", PNG.slice(30)]) assert.ok(!logs.some((l) => l.includes(secret)), `the log shows ${secret}`);
  jiraMode = "ok";
});

test("only the extension may send feedback", async () => {
  assert.equal((await post({ text: "hi" }, { origin: "https://evil.example" })).status, 403);
  assert.equal((await post({ text: "hi" }, { origin: null })).status, 403);
  const pre = await fetch(`${appUrl}/feedback`, { method: "OPTIONS", headers: { Origin: ORIGIN, "Access-Control-Request-Method": "POST" } });
  assert.equal(pre.status, 204);
  assert.equal(pre.headers.get("access-control-allow-headers"), "Content-Type");
  const bad = await fetch(`${appUrl}/feedback`, { method: "OPTIONS", headers: { Origin: "https://evil.example" } });
  assert.equal(bad.status, 403);
  assert.equal(bad.headers.get("access-control-allow-origin"), null);
});

test("a list of extension IDs narrows who may send", async () => {
  const only = createApp({ env: { ALLOWED_EXTENSION_IDS: "pppppppppppppppppppppppppppppppp" }, jira: { file: async () => ({ key: "JLAF-1", attached: 0 }) }, readDoc: () => "# x" });
  await new Promise((r) => only.listen(0, r));
  const url = `http://127.0.0.1:${only.address().port}`;
  assert.equal((await post({ text: "hi" }, { url })).status, 403);
  assert.equal((await post({ text: "hi" }, { url, origin: "chrome-extension://pppppppppppppppppppppppppppppppp" })).status, 200);
  only.close();
});

test("bad requests get plain answers", async () => {
  assert.equal((await post("not json")).status, 400);
  assert.equal((await post({ text: "hi" }, { type: "text/plain" })).status, 415);
  assert.equal((await fetch(`${appUrl}/feedback`, { headers: { Origin: ORIGIN } })).status, 405);
  const big = await fetch(`${appUrl}/feedback`, { method: "POST", headers: { Origin: ORIGIN, "Content-Type": "application/json" }, body: JSON.stringify({ text: "x", pad: "y".repeat(18 * 1024 * 1024) }) }).catch((e) => e);
  assert.ok(big instanceof Error || big.status === 413, `got ${big.status}`);
});

test("a request the URL parser rejects gets 400, and the server keeps running", async () => {
  assert.equal(await rawStatus("//"), 400);
  assert.equal(await rawStatus("/\\["), 400);
  assert.equal((await fetch(`${appUrl}/health`)).status, 200);
});

test("a target starting with // or /\\ gets 400, not a page read as a host name", async () => {
  assert.equal(await rawStatus("//privacy"), 400);
  assert.equal(await rawStatus("/\\privacy"), 400);
  assert.equal(await rawStatus("http://localhost/privacy"), 200, "a full URL as the target still works, as HTTP requires");
});

test("every answer tells browsers not to guess its type and to use HTTPS", async () => {
  const answers = [
    await fetch(`${appUrl}/health`),
    await fetch(`${appUrl}/nope`),
    await fetch(`${appUrl}/privacy`),
    await post("not json"),
    await fetch(`${appUrl}/feedback`, { method: "OPTIONS", headers: { Origin: ORIGIN, "Access-Control-Request-Method": "POST" } }),
  ];
  for (const res of answers) {
    assert.equal(res.headers.get("x-content-type-options"), "nosniff", `${res.url} ${res.status}`);
    assert.match(res.headers.get("strict-transport-security") || "", /^max-age=\d+$/, `${res.url} ${res.status}`);
  }
});

test("too much feedback from one address is turned away for an hour", async (t) => {
  let clock = 0;
  const l = rateLimiter({ perHour: 2, perDay: 3, now: () => clock });
  assert.deepEqual([l.address("a"), l.address("a"), l.address("a")], [true, true, false]);
  assert.equal(l.address("b"), true, "each address has its own count");
  clock = 3_600_000;
  assert.equal(l.address("a"), true, "an hour later it may send again");
  assert.deepEqual([l.filing(), l.filing(), l.filing(), l.filing()], [true, true, true, false], "the daily cap holds across addresses");
  clock += 86_400_000;
  assert.equal(l.filing(), true, "and lasts a day");
  const strict = createApp({ env: {}, jira: { file: async () => ({ key: "JLAF-1", attached: 0 }) }, limiter: rateLimiter({ perHour: 1 }), readDoc: () => "# x" });
  t.after(() => strict.close());
  await new Promise((r) => strict.listen(0, r));
  const url = `http://127.0.0.1:${strict.address().port}`;
  assert.equal((await post({ text: "one" }, { url })).status, 200);
  const forged = await post({ text: "two" }, { url, headers: { "X-Forwarded-For": "198.51.100.1", "X-Real-IP": "198.51.100.2, 127.0.0.1" } });
  assert.equal(forged.status, 429, "made-up headers don't make a new sender");
  assert.equal((await post({ text: "three" }, { url, ip: "203.0.113.5" })).status, 200, "another address may still send");
});

test("messages that fail the checks never use up the daily cap", async (t) => {
  let filed = 0;
  const capped = createApp({ env: {}, jira: { file: async () => ({ key: `JLAF-${++filed}`, attached: 0 }) }, limiter: rateLimiter({ perHour: 100, perDay: 1 }), readDoc: () => "# x" });
  t.after(() => capped.close());
  await new Promise((r) => capped.listen(0, r));
  const url = `http://127.0.0.1:${capped.address().port}`;
  for (const junk of [{}, { text: " " }, "not json", { text: "hi", pictures: ["data:text/html;base64,PGI+"] }]) assert.equal((await post(junk, { url })).status, 400);
  assert.equal((await post({ text: "one" }, { url })).status, 200, "the junk didn't use up the day's room");
  const full = await post({ text: "two" }, { url, ip: "203.0.113.8" });
  assert.equal(full.status, 503);
  assert.equal(full.headers.get("retry-after"), null, "it's tomorrow, not in an hour");
  assert.deepEqual(await full.json(), { error: "Feedback is paused for today because a lot came in. Try again tomorrow." });
  assert.equal(filed, 1);
  assert.ok(logs.some((l) => l.includes("the day's ticket limit is reached")), "the log says feedback is paused");
});

test("pictures have their own daily cap, so they can't fill the Jira site", async (t) => {
  let clock = 0;
  const l = rateLimiter({ perHour: 100, pictureBytesPerDay: 100, now: () => clock });
  assert.equal(l.pictureRoom(60), true);
  assert.equal(l.filing(60), true);
  assert.equal(l.pictureRoom(60), false, "60 more bytes would pass the day's 100");
  assert.equal(l.pictureRoom(40), true);
  clock += 86_400_000;
  assert.equal(l.pictureRoom(100), true, "a day later there's room again");

  let filed = 0;
  const capped = createApp({ env: {}, jira: { file: async () => ({ key: `JLAF-${++filed}`, attached: 0 }) }, limiter: rateLimiter({ perHour: 100, pictureBytesPerDay: 10 }), readDoc: () => "# x" });
  t.after(() => capped.close());
  await new Promise((r) => capped.listen(0, r));
  const url = `http://127.0.0.1:${capped.address().port}`;
  const from = logs.length;
  const full = await post({ text: "with a picture", pictures: [PNG] }, { url });
  assert.equal(full.status, 503);
  assert.match((await full.json()).error, /^Pictures are paused for today/);
  assert.equal((await post({ text: "without pictures" }, { url })).status, 200, "words alone still go through");
  assert.equal(filed, 1);
  const said = logs.slice(from).join("\n");
  assert.match(said, /the day's room for pictures is used up/);
  assert.ok(!said.includes("with a picture"), "the log holds nothing that was written");
});

test("a bare limiter function, as older test setups pass, still checks each address", async (t) => {
  const seen = [];
  const limiter = (ip) => {
    seen.push(ip);
    return seen.length < 2;
  };
  const old = createApp({ env: {}, jira: { file: async () => ({ key: "JLAF-1", attached: 0 }) }, limiter, readDoc: () => "# x" });
  t.after(() => old.close());
  await new Promise((r) => old.listen(0, r));
  const url = `http://127.0.0.1:${old.address().port}`;
  assert.equal((await post({ text: "one" }, { url, ip: "203.0.113.20" })).status, 200);
  assert.equal((await post({ text: "two" }, { url, ip: "203.0.113.20" })).status, 429);
  assert.deepEqual(seen, ["203.0.113.20", "203.0.113.20"]);
});

test("an address is forgotten an hour after its last request, even with no more traffic", async () => {
  let clock = 0;
  const l = rateLimiter({ now: () => clock, pruneEveryMs: 10 });
  l.address("a");
  clock = 1_800_000;
  l.address("a");
  clock = 1_800_000 + 3_599_999;
  await sleep(50);
  assert.equal(l.held, 1, "kept until an hour after its last request");
  clock = 1_800_000 + 3_600_000;
  await until(() => l.held === 0);
});

test("each sender is one address: only X-Real-IP's last value is trusted, and IPv6 counts by its /64", () => {
  const ip = (headers, remoteAddress = "::ffff:192.0.2.1") => clientIp({ headers, socket: { remoteAddress } });
  assert.equal(ip({}), "192.0.2.1", "IPv4 written as IPv6 is plain IPv4");
  assert.equal(ip({ "x-forwarded-for": "198.51.100.7" }), "192.0.2.1", "X-Forwarded-For is ignored");
  assert.equal(ip({ "x-real-ip": "203.0.113.9" }), "203.0.113.9");
  assert.equal(ip({ "x-real-ip": "198.51.100.7, 203.0.113.9" }), "203.0.113.9", "the edge's value comes last");
  assert.equal(ip({ "x-real-ip": " , " }), "192.0.2.1");
  assert.equal(ip({ "x-real-ip": "2001:DB8:0:1:2:3:4:5" }), "2001:db8:0:1::/64");
  assert.equal(ip({ "x-real-ip": "2001:db8:0:1::9" }), "2001:db8:0:1::/64", "the same /64 is the same sender");
  assert.equal(ip({ "x-real-ip": "2001:db8::1" }), "2001:db8:0:0::/64", ":: stands for the zeros where it is");
  assert.equal(ip({ "x-real-ip": "2001:db8:1::" }), "2001:db8:1:0::/64");
  assert.equal(ip({ "x-real-ip": "::1" }), "0:0:0:0::/64");
  assert.equal(ip({}, "fe80::1%eth0"), "fe80:0:0:0::/64");
  assert.equal(ip({ "x-real-ip": "::ffff:c000:201" }), "192.0.2.1", "mapped IPv4 written in hex");
  assert.equal(ip({ "x-real-ip": "0:0:0:0:0:FFFF:192.0.2.1" }), "192.0.2.1");
  assert.equal(clientIp({ headers: {}, socket: {} }), "unknown");
});

test("one message at a time from each address, and only a few at once", async (t) => {
  let open;
  const gate = new Promise((r) => (open = r));
  let waiting = 0;
  // Jira holds on to "hold" messages until the gate opens, and files the rest at once.
  const jira = {
    async file(p) {
      if (p.text === "hold") {
        waiting++;
        await gate;
      }
      return { key: "JLAF-1", attached: 0 };
    },
  };
  const slow = createApp({ env: {}, jira, limiter: rateLimiter({ perHour: 100 }), readDoc: () => "# x" });
  // Even if a check fails, let the held messages finish so the run can end.
  t.after(() => {
    open();
    slow.close();
  });
  await new Promise((r) => slow.listen(0, r));
  const url = `http://127.0.0.1:${slow.address().port}`;
  const held = [post({ text: "hold" }, { url, ip: "203.0.113.1" })];
  await until(() => waiting === 1);
  const same = await post({ text: "again" }, { url, ip: "203.0.113.1" });
  assert.equal(same.status, 503);
  assert.equal(same.headers.get("retry-after"), "30");
  assert.deepEqual(await same.json(), { error: "The server is busy. Try again in a minute." });
  assert.equal((await post({ text: "other" }, { url, ip: "203.0.113.2" })).status, 200, "another address goes through");
  for (const n of [3, 4, 5]) held.push(post({ text: "hold" }, { url, ip: `203.0.113.${n}` }));
  await until(() => waiting === 4);
  assert.equal((await post({ text: "fifth" }, { url, ip: "203.0.113.6" })).status, 503, "four at most at once");
  open();
  assert.deepEqual((await Promise.all(held)).map((r) => r.status), [200, 200, 200, 200]);
  assert.equal((await post({ text: "later" }, { url, ip: "203.0.113.1" })).status, 200, "the address is free once its message is done");
});

test("without Jira settings the pages work and feedback says so", async () => {
  const bare = createApp({ env: {}, readDoc: () => "# x" });
  await new Promise((r) => bare.listen(0, r));
  const url = `http://127.0.0.1:${bare.address().port}`;
  assert.equal((await post({ text: "hi" }, { url })).status, 503);
  assert.equal((await fetch(`${url}/health`)).status, 200);
  bare.close();
  assert.equal(jiraFromEnv({ JIRA_SITE: "https://acme.atlassian.net/", JIRA_EMAIL: "a@b.c" }), null);
  assert.ok(jiraFromEnv({ JIRA_SITE: "https://acme.atlassian.net/", JIRA_EMAIL: "a@b.c", JIRA_TOKEN: "t" }));
});

test("the policy page is rendered safely, with its table and links", async () => {
  const res = await fetch(`${appUrl}/privacy`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-security-policy"), /default-src 'none'/);
  const html = await res.text();
  assert.match(html, /<h1 id="privacy">Privacy<\/h1>/);
  assert.match(html, /<td data-label="a"><strong>x<\/strong><\/td><td data-label="b"><a href="https:\/\/example.com">y<\/a><\/td>/, "cells carry their column's name for phones");
  assert.ok(!html.includes("<script>alert"), "HTML in the Markdown is escaped");
  assert.ok(!/href="javascript/i.test(html), "javascript: links are dropped");
  assert.match(await (await fetch(`${appUrl}/setup`)).text(), /<ol><li>one<\/li><li>two<\/li><\/ol>/);
  assert.equal((await fetch(`${appUrl}/`, { method: "HEAD" })).status, 200);
  assert.equal((await fetch(`${appUrl}/nope`)).status, 404);
  assert.equal((await fetch(`${appUrl}/`, { method: "DELETE" })).status, 405);
});

test("Markdown: lists with continuation lines, quotes and code", () => {
  const html = markdownToHtml("## A & B\nText right under\n\n- one\n  more\n- two `<x>`\n\n> note");
  assert.match(html, /<h2 id="a-b">A &amp; B<\/h2>\n<p>Text right under<\/p>/);
  assert.match(html, /<ul><li>one more<\/li><li>two <code>&lt;x&gt;<\/code><\/li><\/ul>/);
  assert.match(html, /<blockquote><p>note<\/p><\/blockquote>/);
});

test("Markdown: a list inside a list item", () => {
  const html = markdownToHtml("1. one\n2. two:\n   - a\n   - b\n     more\n3. three\n\n- x\n  1. y");
  assert.match(html, /<ol><li>one<\/li><li>two:<ul><li>a<\/li><li>b more<\/li><\/ul><\/li><li>three<\/li><\/ol>/);
  assert.match(html, /<ul><li>x<ol><li>y<\/li><\/ol><\/li><\/ul>/);
});

test("the real policy and setup guide render with no Markdown left over", () => {
  const render = (file) => markdownToHtml(readFileSync(new URL(`../../${file}`, import.meta.url), "utf8"));
  for (const file of ["PRIVACY.md", "docs/SETUP.md"]) {
    const html = render(file);
    for (const [mark, what] of [["**", "bold marks"], ["](", "link syntax"], ["|---", "a table rule"], ["`", "code marks"]]) assert.ok(!html.includes(mark), `${file} shows ${what}`);
    for (const [, item] of html.matchAll(/<li>(.*?)<\/li>/g)) assert.ok(!item.includes(" - "), `${file} runs list items together: ${item.slice(0, 80)}`);
  }
  assert.match(render("docs/SETUP.md"), /<li>Add pictures if they help, up to five:<ul><li>Paste a screenshot/);
});
