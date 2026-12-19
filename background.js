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
// How far back a page may ask about email, so it can't reach older mail. A code
// is typed in within a minute or two of being sent; Workday reuses a
// verification email for up to 30 minutes.
const MAX_CODE_AGE_MS = 5 * 60 * 1000;
const MAX_LINK_AGE_MS = 30 * 60 * 1000;
const CODE_EMAIL_RE = /code|verif|one.?time|otp|passcode|confirm/i;
const VERIFY_EMAIL_RE = /verif|confirm|activat/i;
const LINK_TEXT_RE = /verif|confirm|activat/i;
const GMAIL_TAB_TIMEOUT_MS = 30 * 1000;
const MAX_JUDGE_CHARS = 1500;
const usedCodes = new Set();
const usedEmails = new Set(); // verification emails whose link was already opened

// The login, consent and AI keys change only from the extension's own pages.
// Content scripts run inside web pages, so a message from one could be forged.
const PAGES_ONLY = new Set(["saveAccount", "giveConsent", "aiAddKey", "aiRecheck", "aiRemove", "aiSetModel", "aiUseFirst"]);

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  const handlers = {
    getAccount: () => accountFor(sender),
    saveAccount: () => saveAccount(msg.account).then(() => ({})),
    giveConsent: () => giveConsent().then(() => ({})),
    getSetup: async () => ({ consented: await hasConsent(), hasLogin: await loadAccount().then((a) => !!(a.email && a.password)) }),
    getCode: async () => {
      const mail = await mailAllowedFor(sender);
      return { code: mail ? await waitForCode({ ...msg, base: mail.base }, () => mailAllowedFor(sender)) : null };
    },
    verifyEmail: async () => {
      const mail = await mailAllowedFor(sender);
      return mail ? verifyFromEmail({ ...msg, base: mail.base }, sender.tab?.id, () => mailAllowedFor(sender)) : { found: false };
    },
    // Only for a page the login may be filled on, and never more than the
    // 1,500 characters a content script sends, whatever the message says.
    judgeLoginError: async () => ((await pageAllowed(sender)) ? judgeLoginError(String(msg.text || "").slice(0, MAX_JUDGE_CHARS)) : { failed: null }),
    aiAddKey: () => addKey(msg.key),
    aiRecheck: () => recheckKey(msg.id).then(() => ({})),
    aiRemove: () => removeKey(msg.id).then(() => ({})),
    aiSetModel: () => setKeyModel(msg.id, msg.model).then(() => ({})),
    aiUseFirst: () => useProviderFirst(msg.provider).then(() => ({})),
  };
  if (!handlers[msg?.type]) return;
  if (PAGES_ONLY.has(msg.type) && !fromOwnPage(sender)) return;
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
  syncUserSites();
  if (!(await hasConsent())) chrome.runtime.openOptionsPage();
});

// --- Where the content script runs ------------------------------------------
// The manifest injects it on job platforms. Anywhere else it runs only where
// Chrome has allowed it: each added site in "Only these" mode, or every site in
// "Everywhere except" mode. The registration follows the settings and the
// permissions, and tabs already open on a newly allowed site get it at once.

const USER_SITES = "user-sites";
const PLATFORM_MATCHES = chrome.runtime.getManifest().content_scripts[0].matches;

let syncing = Promise.resolve();
function syncUserSites() {
  syncing = syncing.then(syncUserSitesNow).catch((err) => console.error("Couldn't update where the extension runs:", err));
  return syncing;
}

async function syncUserSitesNow() {
  const cfg = await chrome.storage.sync.get(DEFAULTS);
  const matches = [];
  for (const origin of siteOrigins(cfg)) if (await chrome.permissions.contains({ origins: [origin] })) matches.push(origin);
  const [current] = await chrome.scripting.getRegisteredContentScripts({ ids: [USER_SITES] });
  if (!matches.length) {
    if (current) await chrome.scripting.unregisterContentScripts({ ids: [USER_SITES] });
    return;
  }
  const script = { id: USER_SITES, js: CONTENT_SCRIPTS, matches, excludeMatches: PLATFORM_MATCHES, allFrames: true, runAt: "document_idle", persistAcrossSessions: true };
  if (current) await chrome.scripting.updateContentScripts([script]);
  else await chrome.scripting.registerContentScripts([script]);
  const added = matches.filter((m) => !current?.matches.includes(m));
  if (added.length) await injectIntoOpenTabs(added, cfg);
}

// Tabs already open on a site that was just allowed get the content script
// now, rather than after a reload. Only frames on sites these settings let it
// fill get it, so an ad or payment frame from another site is left alone. Job
// platforms are skipped (the manifest covers them), and so are frames that
// have it already.
async function injectIntoOpenTabs(patterns, cfg) {
  const tabs = await chrome.tabs.query({ url: patterns }).catch(() => []);
  for (const tab of tabs) {
    try {
      if (onJobPlatform(new URL(tab.url).hostname)) continue;
      const frames = await chrome.scripting.executeScript({
        target: { tabId: tab.id, allFrames: true },
        func: () => [typeof registerSite === "function", location.hostname],
      });
      const missing = frames
        .filter(({ result }) => {
          const [hasScript, host] = Array.isArray(result) ? result : [];
          return hasScript === false && !!host && !onJobPlatform(host) && siteEnabled(host, cfg);
        })
        .map((f) => f.frameId);
      if (missing.length) await chrome.scripting.executeScript({ target: { tabId: tab.id, frameIds: missing }, files: CONTENT_SCRIPTS });
    } catch {
      // A tab Chrome won't script (the Web Store, an error page): leave it.
    }
  }
}

chrome.runtime.onStartup.addListener(syncUserSites);
chrome.permissions.onAdded.addListener(syncUserSites);
chrome.permissions.onRemoved.addListener(syncUserSites);
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "sync" && (changes.siteMode || changes.sites)) syncUserSites();
});

// The extension's own pages (settings, popup). Chrome sets sender.url itself,
// so a web page can't pass for one.
const fromOwnPage = (sender) => !!sender.url?.startsWith(chrome.runtime.getURL(""));

// Who gets the login: our own settings page always; a web page only once the
// user has agreed, autofill is on for that site, and the connection is encrypted.
async function accountFor(sender) {
  if (fromOwnPage(sender)) return loadAccount();
  const cfg = await chrome.storage.sync.get(DEFAULTS);
  const { protocol, hostname } = new URL(sender.url);
  const secure = protocol === "https:" || /^(localhost|127\.0\.0\.1)$/.test(hostname);
  if (!secure || !cfg.enabled || !siteEnabled(hostname, cfg) || !(await hasConsent())) return ACCOUNT_DEFAULTS;
  return loadAccount();
}

// Whether a page may have Gmail read for it: only an https page that may get
// the login, with Gmail on. Job platforms and sites on the user's list take
// codes as before. Any other site (only in "Everywhere except" mode) takes only
// email sent from its own domain, so a page can't collect a code that another
// service sent. Returns null for no, else {base}: the domain the email must
// come from, or null for any sender.
async function mailAllowedFor(sender) {
  const cfg = await pageAllowed(sender);
  if (!cfg?.autoCode) return null;
  const { hostname } = new URL(sender.url);
  if (onJobPlatform(hostname) || hostMatches(hostname, cfg.sites)) return { base: null };
  const base = registrableDomain(hostname);
  return base ? { base } : null;
}

// Whether the login may be used for the page that sent a message: an https
// page, with the extension on, this site allowed and the user's agreement.
// Returns the settings, or null for no.
async function pageAllowed(sender) {
  if (!sender.url) return null;
  const cfg = await chrome.storage.sync.get(DEFAULTS);
  const { protocol, hostname } = new URL(sender.url);
  if (protocol !== "https:" || !cfg.enabled || !siteEnabled(hostname, cfg) || !(await hasConsent())) return null;
  return cfg;
}

// Hosts where anyone can get their own subdomain, so each subdomain counts as a
// separate site: one Firebase app mustn't get codes that another one emailed.
const SHARED_HOSTS = new Set([
  "github.io", "gitlab.io", "pages.dev", "workers.dev", "web.app", "firebaseapp.com", "appspot.com", "herokuapp.com",
  "netlify.app", "vercel.app", "onrender.com", "up.railway.app", "fly.dev", "glitch.me", "surge.sh", "azurewebsites.net",
  "cloudfront.net", "amazonaws.com", "blogspot.com", "wordpress.com", "wixsite.com", "squarespace.com", "myshopify.com",
  "zendesk.com", "freshdesk.com", "ngrok.io", "ngrok-free.app", "repl.co", "replit.app",
]);

// Country domains that sell names one level down, like acme.co.uk or acme.com.au.
const SECOND_LEVEL_LABELS = new Set(["co", "com", "net", "org", "ac", "gov", "edu", "ne", "or", "go", "ltd", "plc"]);

// The domain a company registers: acme.com for careers.acme.com, and
// acme.co.uk for careers.acme.co.uk. Null for an IP address, or a name too
// short to have one.
function registrableDomain(host) {
  const h = host.toLowerCase().replace(/\.$/, "");
  if (/^[\d.]+$/.test(h) || h.includes(":")) return null; // IPv4, or IPv6 like [::1]
  const labels = h.split(".");
  const shared = [...SHARED_HOSTS].find((s) => h === s || h.endsWith("." + s));
  const n = shared ? shared.split(".").length + 1 : labels.at(-1).length === 2 && SECOND_LEVEL_LABELS.has(labels.at(-2)) ? 3 : 2;
  return labels.length >= n ? labels.slice(-n).join(".") : null;
}

// Whether an email address is at domain `base` or one of its subdomains.
function sentFrom(address, base) {
  const at = address.lastIndexOf("@");
  if (at < 0) return false;
  const domain = address.slice(at + 1);
  return domain === base || domain.endsWith("." + base);
}

async function inboxAddress() {
  const { codeEmail } = await chrome.storage.sync.get(DEFAULTS);
  const { email } = await loadAccount();
  return (codeEmail || email).toLowerCase();
}

// Gmail is on, the user still agrees, and Chrome allows mail.google.com (asked
// for when the user turns the Gmail option on).
async function mayReadGmail() {
  const { autoCode } = await chrome.storage.sync.get(DEFAULTS);
  return !!autoCode && (await hasConsent()) && (await chrome.permissions.contains({ origins: [GMAIL_ORIGIN] }));
}

// Poll the inbox until pick(entries) returns something, or give up. Gmail
// access, and whether the page that asked is still allowed, are checked again
// every round, so turning Gmail or the extension off, excluding the site or
// taking back consent stops a poll that's already running.
async function pollInbox(pick, waitMs, stillAllowed) {
  const deadline = Date.now() + waitMs;
  let inbox = null;
  for (;;) {
    if (!(await mayReadGmail()) || (stillAllowed && !(await stillAllowed()))) return null;
    inbox ??= await inboxAddress();
    const found = await readInbox(inbox);
    const hit = found && pick(found.entries);
    if (hit) return { ...found, hit };
    if (Date.now() + POLL_MS > deadline) return null;
    await new Promise((r) => setTimeout(r, POLL_MS));
  }
}

// base: the domain the email must come from, or null for any sender.
async function waitForCode({ since, from, base = null }, stillAllowed) {
  const after = Math.max(Number(since) || 0, Date.now() - MAX_CODE_AGE_MS);
  const found = await pollInbox((entries) => pickCode(entries, after, from, base), GIVE_UP_MS, stillAllowed);
  if (!found) return null;
  usedCodes.add(found.hit);
  return found.hit;
}

function newestMatching(entries, since, from, re, base) {
  // Plain words only (the site files send "amazon" and "workday"), so a page
  // can't hand the worker a pattern of its own.
  const words = String(from || "").replace(/[^a-z0-9 ]/gi, "");
  const fromRe = words ? new RegExp(words, "i") : null;
  return entries
    .filter((e) => e.issued >= since - 60 * 1000) // allow for clock skew
    .filter((e) => !fromRe || fromRe.test(e.from))
    .filter((e) => !base || sentFrom(e.address, base))
    .filter((e) => re.test(e.title + " " + e.summary))
    .sort((a, b) => b.issued - a.issued);
}

function pickCode(entries, since, from, base) {
  for (const e of newestMatching(entries, since, from, CODE_EMAIL_RE, base)) {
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
// its verification link, and open that link in the tab that asked. base: the
// domain the email must come from, or null for any sender. The page says how
// long to wait, up to 3 minutes.
async function verifyFromEmail({ since, from, linkHost, waitMs, base = null }, tabId, stillAllowed) {
  const after = Math.max(Number(since) || 0, Date.now() - MAX_LINK_AGE_MS);
  const found = await pollInbox(
    (entries) => newestMatching(entries, after, from, VERIFY_EMAIL_RE, base).find((e) => e.id && !usedEmails.has(e.id)),
    Math.min(Number(waitMs) || GIVE_UP_MS, GIVE_UP_MS),
    stillAllowed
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
    address: tag(e, "email").trim().toLowerCase(), // the address alone: a display name can hold an "@" too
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
