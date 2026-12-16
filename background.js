"use strict";

// Reads Gmail for content scripts: verification codes ({type: "getCode"}) and
// verification links ({type: "verifyEmail"}). Also routes the AI messages:
// whether a login page's error means "no account yet" ({type: "judgeLoginError"})
// and the settings page's key list (ai.js). Finds mail through Gmail's Atom
// feed (unread inbox mail), which works off the Gmail login already in this
// Chrome profile, so no OAuth setup is needed. The feed only has a preview of
// each email, so for links the email is opened in a background Gmail tab.

importScripts("defaults.js", "vault.js", "ai.js");

const POLL_MS = 4000;
const GIVE_UP_MS = 3 * 60 * 1000;
const FETCH_TIMEOUT_MS = 15 * 1000;
const CODE_EMAIL_RE = /code|verif|one.?time|otp|passcode|confirm/i;
const VERIFY_EMAIL_RE = /verif|confirm|activat/i;
const LINK_TEXT_RE = /verif|confirm|activat/i;
const GMAIL_TAB_TIMEOUT_MS = 30 * 1000;
const usedCodes = new Set();
const usedEmails = new Set(); // verification emails whose link was already opened

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  const handlers = {
    getAccount: () => accountFor(sender),
    saveAccount: () => saveAccount(msg.account).then(() => ({})),
    giveConsent: () => giveConsent().then(() => ({})),
    getSetup: async () => ({ consented: await hasConsent(), hasLogin: await loadAccount().then((a) => !!(a.email && a.password)) }),
    getCode: () => waitForCode(msg).then((code) => ({ code })),
    verifyEmail: () => verifyFromEmail(msg, sender.tab?.id),
    judgeLoginError: () => judgeLoginError(msg.text),
    aiAddKey: () => addKey(msg.key),
    aiRecheck: () => recheckKey(msg.id).then(() => ({})),
    aiRemove: () => removeKey(msg.id).then(() => ({})),
    aiSetModel: () => setKeyModel(msg.id, msg.model).then(() => ({})),
    aiUseFirst: () => useProviderFirst(msg.provider).then(() => ({})),
  };
  if (!handlers[msg?.type]) return;
  ready.then(handlers[msg.type]).then(reply, (err) => reply({ error: err.message || String(err) }));
  return true; // reply asynchronously
});

// Data saved by older versions moves over before anything else is answered.
const ready = (async () => {
  await moveOldAccount();
  await encryptOldKeys();
})().catch((err) => console.error("Couldn't move saved data over:", err));
ready.then(moveOldGeminiKey);

// Ask for consent right after installing (or updating from a version that didn't).
chrome.runtime.onInstalled.addListener(async () => {
  if (!(await hasConsent())) chrome.runtime.openOptionsPage();
});

// Who gets the login: our own settings page always; a web page only once the
// user has agreed, autofill is on for that site, and the connection is encrypted.
async function accountFor(sender) {
  if (sender.url?.startsWith(chrome.runtime.getURL(""))) return loadAccount();
  const cfg = await chrome.storage.sync.get(DEFAULTS);
  const { protocol, hostname } = new URL(sender.url);
  const secure = protocol === "https:" || /^(localhost|127\.0\.0\.1)$/.test(hostname);
  if (!secure || !cfg.enabled || !siteEnabled(hostname, cfg) || !(await hasConsent())) return ACCOUNT_DEFAULTS;
  return loadAccount();
}

async function inboxAddress() {
  const { codeEmail } = await chrome.storage.sync.get(DEFAULTS);
  const { email } = await loadAccount();
  return (codeEmail || email).toLowerCase();
}

// Poll the inbox until pick(entries) returns something, or give up.
async function pollInbox(pick, waitMs) {
  const inbox = await inboxAddress();
  const deadline = Date.now() + waitMs;
  for (;;) {
    const found = await readInbox(inbox);
    const hit = found && pick(found.entries);
    if (hit) return { ...found, hit };
    if (Date.now() + POLL_MS > deadline) return null;
    await new Promise((r) => setTimeout(r, POLL_MS));
  }
}

async function waitForCode({ since, from }) {
  const found = await pollInbox((entries) => pickCode(entries, since, from), GIVE_UP_MS);
  if (!found) return null;
  usedCodes.add(found.hit);
  return found.hit;
}

function newestMatching(entries, since, from, re) {
  const fromRe = from ? new RegExp(from, "i") : null;
  return entries
    .filter((e) => e.issued >= since - 60 * 1000) // allow for clock skew
    .filter((e) => !fromRe || fromRe.test(e.from))
    .filter((e) => re.test(e.title + " " + e.summary))
    .sort((a, b) => b.issued - a.issued);
}

function pickCode(entries, since, from) {
  for (const e of newestMatching(entries, since, from, CODE_EMAIL_RE)) {
    const code = extractCode(e.title + " " + e.summary);
    if (code && !usedCodes.has(code)) return code;
  }
  return null;
}

function extractCode(text) {
  const m = text.match(/(?:code|otp|pin|passcode)\D{0,40}?\b(\d{4,8})\b/i) || text.match(/\b(\d{6})\b/);
  return m && m[1];
}

// Find the newest verification email, open it in a background Gmail tab, take
// its verification link, and open that link in the tab that asked.
async function verifyFromEmail({ since, from, linkHost, waitMs = GIVE_UP_MS }, tabId) {
  const found = await pollInbox(
    (entries) => newestMatching(entries, since, from, VERIFY_EMAIL_RE).find((e) => e.id && !usedEmails.has(e.id)),
    waitMs
  );
  if (!found) return { found: false };
  usedEmails.add(found.hit.id);
  const link = await linkFromGmail(found.index, found.hit.id, linkHost);
  if (!link) return { found: true, opened: false };
  if (tabId !== undefined) await chrome.tabs.update(tabId, { url: link });
  return { found: true, opened: true };
}

async function linkFromGmail(accountIndex, messageId, linkHost) {
  const tab = await chrome.tabs.create({ url: `https://mail.google.com/mail/u/${accountIndex}/#inbox/${messageId}`, active: false });
  try {
    const deadline = Date.now() + GMAIL_TAB_TIMEOUT_MS;
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 1000));
      const [result] = await chrome.scripting
        .executeScript({ target: { tabId: tab.id }, func: findVerificationLink, args: [linkHost || "", LINK_TEXT_RE.source] })
        .catch(() => []);
      if (result?.result) return result.result;
    }
    return null;
  } finally {
    chrome.tabs.remove(tab.id).catch(() => {});
  }
}

// Runs inside the Gmail tab. Gmail shows the open message's body in .a3s.
function findVerificationLink(linkHost, linkTextSource) {
  const linkTextRe = new RegExp(linkTextSource, "i");
  const unwrap = (href) => {
    try {
      const url = new URL(href);
      // Gmail sometimes routes links through google.com/url?q=<real link>.
      if (/(^|\.)google\.com$/.test(url.hostname) && url.pathname === "/url") return url.searchParams.get("q") || href;
      return href;
    } catch {
      return null;
    }
  };
  const onSite = (l) => linkHost && new URL(l.href).hostname.endsWith(linkHost);
  // Repeat verification emails get threaded together; the newest body is last.
  for (const body of [...document.querySelectorAll(".a3s")].reverse()) {
    const links = [...body.querySelectorAll("a[href]")]
      .map((a) => ({ text: a.textContent.trim(), href: unwrap(a.href) }))
      .filter((l) => l.href && /^https?:/.test(l.href) && !/unsubscribe|privacy|mailto:/i.test(l.href + l.text))
      .filter((l) => !/(^|\.)(google|gmail)\.com$/.test(new URL(l.href).hostname));
    const pick =
      links.find((l) => onSite(l) && linkTextRe.test(l.text + " " + l.href)) ||
      links.find((l) => linkTextRe.test(l.text + " " + l.href)) ||
      links.find(onSite);
    if (pick) return pick.href;
  }
  return null;
}

// Return the unread mail of Gmail account `inbox`, plus its account slot.
// The feed accepts the address in place of the slot (/mail/u/you@gmail.com/)
// and redirects to /mail/u/<slot>/, so there's no probing slots one by one:
// a slot nobody is signed into answers with a login challenge that can stall.
async function readInbox(inbox) {
  let res, xml;
  try {
    res = await fetchWithTimeout(`https://mail.google.com/mail/u/${inbox}/feed/atom`, { credentials: "include", cache: "no-store" });
    if (!res.ok) return null;
    xml = await res.text();
  } catch {
    return null;
  }
  // The feed title is "Gmail - Inbox for you@gmail.com".
  if (!tag(xml, "title").toLowerCase().includes(inbox)) return null;
  const index = (res.url.match(/\/mail\/u\/(\d+)\//) || [])[1] || "0";
  const entries = [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map(([, e]) => ({
    id: (e.match(/message_id=([0-9a-f]+)/i) || [])[1],
    title: tag(e, "title"),
    summary: tag(e, "summary"),
    from: `${tag(e, "name")} ${tag(e, "email")}`,
    issued: Date.parse(tag(e, "issued")),
  }));
  return { index, entries };
}

async function fetchWithTimeout(url, init, timeoutMs = FETCH_TIMEOUT_MS) {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: abort.signal });
  } finally {
    clearTimeout(timer);
  }
}

// Service workers have no DOMParser, and the feed is simple enough for regex.
function tag(xml, name) {
  const m = xml.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`));
  return m ? decodeEntities(m[1]) : "";
}

function decodeEntities(s) {
  return s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&");
}
