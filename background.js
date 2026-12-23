"use strict";

// Reads Gmail for content scripts: verification codes ({type: "getCode"}) and
// verification links ({type: "verifyEmail"}, over a port). Also routes the AI messages:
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
// Workday sends every employer's verification email from its own domains. Each
// search opens this employer's emails, and at most this many others.
const MAX_OTHER_EMPLOYER_EMAILS = 1;

// The login, consent and AI keys change only from the extension's own pages.
// Content scripts run inside web pages, so a message from one could be forged.
const PAGES_ONLY = new Set(["saveAccount", "giveConsent", "aiAddKey", "aiRecheck", "aiRemove", "aiSetModel", "aiUseFirst"]);

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  const handlers = {
    getAccount: async () => ({ ...(await accountFor(sender)), submits: await submitsOf(sender, msg.around) }),
    submitted: () => noteSubmit(sender, msg.step, msg.around).then(() => ({})),
    saveAccount: () => saveAccount(msg.account).then(() => ({})),
    giveConsent: () => giveConsent().then(() => ({})),
    getSetup: async () => ({ consented: await hasConsent(), hasLogin: await loadAccount().then((a) => !!(a.email && a.password)) }),
    // Which senders count, and which sites a link may lead to, come from the
    // page's address, never from the message.
    getCode: async () => {
      const mail = await mailAllowedFor(sender);
      return { code: mail ? await waitForCode({ ...msg, senders: mail }, () => mailAllowedFor(sender)) : null };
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

// Workday's verification email (sites/workday.js, util.js requestVerification).
// It comes over a port, so the search stops as soon as the page that asked
// goes away, and the page opens the link itself, so a tab that has moved on
// isn't sent anywhere.
chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== "verifyEmail") return;
  let open = true;
  port.onDisconnect.addListener(() => (open = false));
  port.onMessage.addListener((msg) => {
    if (msg?.type !== "verifyEmail") return;
    ready
      .then(() => verifyEmailFor(port.sender, msg, () => open))
      .catch((err) => ({ error: err.message || String(err) }))
      .then((res) => open && port.postMessage(res));
  });
});

// The link is taken only from email sent by Workday's own domains, and only if
// it leads back to the same employer's Workday site. This employer's emails
// (sent as <employer>@myworkday.com) are opened first; another employer's
// only once per search. Mail from a domain named after the employer can give
// a code, never a link. Turning automatic submitting off, or leaving the
// page, stops the search.
async function verifyEmailFor(sender, msg, pageOpen) {
  const mail = await mailAllowedFor(sender);
  if (!mail || !WORKDAY_HOST_RE.test(hostOf(sender.url))) return { found: false };
  const stillAllowed = async () => pageOpen() && !!(await mailAllowedFor(sender)) && (await chrome.storage.sync.get(DEFAULTS)).autoSubmit;
  const pageHost = hostOf(sender.url);
  const tenant = workdayTenant(sender.url);
  const senders = { domains: mail.domains, employers: [], prefer: [...new Set([tenant, ...mail.employers].filter(Boolean))] };
  const sameEmployer = (href) => (tenant ? workdayTenant(href) === tenant : hostOf(href) === pageHost);
  const ownEmail = (e) => !!tenant && String(e.address || "").toLowerCase().split("@")[0] === tenant;
  const { since, from, waitMs } = msg;
  return verifyFromEmail({ since, from, waitMs, senders, linkHosts: mail.domains, pageHost, sameEmployer, ownEmail }, stillAllowed);
}

// Data saved by older versions moves over before anything else is answered.
const ready = (async () => {
  await moveOldAccount();
  await encryptOldKeys();
  await addNewBlockedSites();
})().catch((err) => console.error("Couldn't move saved data over:", err));
ready.then(moveOldGeminiKey);

// A block list saved by a version before 3.2.1 lacks the sites added to the
// default list since. Add them, once: newBlocksAdded is saved together with the
// list, here and by every later save (options.js, popup.js), so a site the user
// takes off stays off on every computer the list syncs to. With no saved list
// the default one applies, and it has them.
async function addNewBlockedSites() {
  const { blockedSites, newBlocksAdded } = await chrome.storage.sync.get(["blockedSites", "newBlocksAdded"]);
  if (!blockedSites || newBlocksAdded) return;
  const missing = BLOCKED_SINCE_3_2_1.filter((site) => !hostMatches(site, blockedSites));
  await chrome.storage.sync.set({ blockedSites: [...blockedSites, ...missing], newBlocksAdded: true });
}

// Ask for consent right after installing (or updating from a version that didn't).
chrome.runtime.onInstalled.addListener(async ({ reason }) => {
  leaveOpenTabs = reason === "update" && !browserJustStarted;
  syncUserSites();
  if (!(await hasConsent())) chrome.runtime.openOptionsPage();
});

// --- Where the content script runs ------------------------------------------
// The manifest injects it on job platforms. Anywhere else it runs only where
// Chrome has allowed it: each added site in "Only these" mode, or every site in
// "Everywhere except" mode. The registration follows the settings and the
// permissions, and tabs already open on a newly allowed site get it at once.
// An update clears the registration, but those sites aren't new: tabs open on
// them stay as they are until they're reloaded, so nothing typed there is
// overwritten and no sign-in is sent again. (An update that waited for Chrome
// to restart finds only tabs that have just loaded, and those do get it.)

const USER_SITES = "user-sites";
const PLATFORM_MATCHES = chrome.runtime.getManifest().content_scripts.flatMap((c) => c.matches);

let browserJustStarted = false;
let leaveOpenTabs = false; // during the first registration after an update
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
  const skipOpenTabs = leaveOpenTabs;
  leaveOpenTabs = false;
  if (!matches.length) {
    if (current) await chrome.scripting.unregisterContentScripts({ ids: [USER_SITES] });
    return;
  }
  const script = { id: USER_SITES, js: CONTENT_SCRIPTS, matches, excludeMatches: PLATFORM_MATCHES, allFrames: true, runAt: "document_idle", persistAcrossSessions: true };
  if (current) await chrome.scripting.updateContentScripts([script]);
  else await chrome.scripting.registerContentScripts([script]);
  const added = matches.filter((m) => !current?.matches.includes(m));
  // Not awaited: a tab that is still loading, or showing a dialog, may not
  // answer for a long time, and the next change must not wait for it.
  if (added.length && !skipOpenTabs) injectIntoOpenTabs(added, cfg);
}

// Tabs already open on a site that was just allowed get the content script
// now, rather than after a reload. Only frames on sites these settings let it
// fill get it (accountFor decides which of them also get the login). Job
// platforms are skipped (the manifest covers them), and so are frames that
// have it already.
async function injectIntoOpenTabs(patterns, cfg) {
  const tabs = await chrome.tabs.query({ url: patterns }).catch(() => []);
  await Promise.all(tabs.map((tab) => injectIntoTab(tab, cfg).catch(() => {}))); // a tab Chrome won't script (the Web Store, an error page): leave it
}

async function injectIntoTab(tab, cfg) {
  if (onJobPlatform(new URL(tab.url).hostname)) return;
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
}

chrome.runtime.onStartup.addListener(() => {
  browserJustStarted = true;
  leaveOpenTabs = false;
  syncUserSites();
});
chrome.permissions.onAdded.addListener(syncUserSites);
chrome.permissions.onRemoved.addListener(syncUserSites);
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "sync" && (changes.siteMode || changes.sites)) syncUserSites();
});

// The extension's own pages (settings, popup). Chrome sets sender.url itself,
// so a web page can't pass for one.
const fromOwnPage = (sender) => !!sender.url?.startsWith(chrome.runtime.getURL(""));

// Hiring systems, besides the job platforms, that employers show in a frame on
// their own site.
const HIRING_SYSTEMS = [
  "applicantpro.com", "applicantstack.com", "applytojob.com", "ashbyhq.com", "bamboohr.com", "breezy.hr", "clearcompany.com",
  "csod.com", "dayforcehcm.com", "eightfold.ai", "governmentjobs.com", "greenhouse.io", "hrmdirect.com", "isolvedhire.com",
  "jobdiva.com", "lever.co", "njoyn.com", "pageuppeople.com", "paycomonline.net", "peopleadmin.com", "recruitee.com",
  "recruiting.adp.com", "recruiting.paylocity.com", "recruiting.ultipro.com", "recruiting2.ultipro.com", "selectminds.com",
  "silkroad.com", "smartrecruiters.com", "teamtailor.com", "workable.com",
];

// Whether these settings let the page or frame that sent a message have the
// login. "Only these" goes by the frame's own address. In "everywhere except"
// mode the script also runs in other companies' frames inside a page, such as
// ads and trackers, and those get nothing: a frame has to be on the page's own
// site, a job platform, another hiring system or a site the user added, and the
// page around it must not be on the block list. A page Chrome loads ahead of
// time gets nothing until it's opened (content.js doesn't ask before that).
// Chrome sets everything read here, not the page.
function frameAllowed(sender, cfg) {
  if (sender.documentLifecycle === "prerender") return false;
  const host = hostOf(sender.url);
  if (!siteEnabled(host, cfg)) return false;
  if (cfg.siteMode === "allow" || sender.frameId === 0) return true;
  const page = hostOf(sender.tab?.url); // "" if Chrome won't say, as for an http page
  if (page && !siteEnabled(page, cfg)) return false;
  if (hostMatches(host, [...DEFAULT_SITES, ...CAREER_PAGES_ONLY, ...HIRING_SYSTEMS, ...cfg.sites])) return true;
  const site = registrableDomain(host);
  return host === page || (!!site && site === registrableDomain(page));
}

// Who gets the login: our own settings page always; a web page only once the
// user has agreed, autofill is on for that site, and the connection is encrypted.
async function accountFor(sender) {
  if (fromOwnPage(sender)) return loadAccount();
  if (sender.documentLifecycle === "prerender") throw new Error("This page isn't open yet."); // it asks again
  const cfg = await chrome.storage.sync.get(DEFAULTS);
  const { protocol, hostname } = new URL(sender.url);
  const secure = protocol === "https:" || /^(localhost|127\.0\.0\.1)$/.test(hostname);
  if (!secure || platformSkipsPage(sender.url) || !cfg.enabled || !frameAllowed(sender, cfg) || !(await hasConsent())) return ACCOUNT_DEFAULTS;
  return loadAccount();
}

// Which steps were submitted in each tab lately, so that a sign-in page that
// comes back after a refusal isn't sent again. The page has the same list in its
// session storage (generic.js), but some sites empty that on their sign-in page,
// and then it would be sent over and over. Like that list, each site around a
// frame has its own. Kept in memory only.
const SUBMITS_KEPT_MS = 10 * 60 * 1000;
const submitsKey = ({ tab, url }, around) => `submits:${tab.id}:${new URL(url).origin}${typeof around === "string" ? ` in ${around.slice(0, 200)}` : ""}`;

async function submitsOf(sender, around) {
  if (!sender.tab || fromOwnPage(sender)) return {};
  const key = submitsKey(sender, around);
  return (await chrome.storage.session.get(key))[key] || {};
}

async function noteSubmit(sender, step, around) {
  if (!sender.tab || typeof step !== "string") return;
  const lately = (list) => Object.fromEntries(Object.entries(list).filter(([, at]) => Date.now() - at < SUBMITS_KEPT_MS).slice(-20));
  const mine = lately(await submitsOf(sender, around));
  await chrome.storage.session.set({ [submitsKey(sender, around)]: { ...mine, [step.slice(0, 200)]: Date.now() } });
  const all = Object.entries(await chrome.storage.session.get(null));
  await chrome.storage.session.remove(all.filter(([key, list]) => key.startsWith("submits:") && !Object.keys(lately(list)).length).map(([key]) => key));
}

// Whether a page may have Gmail read for it, and whose email counts: only an
// https page that may get the login, with Gmail on. The email must come from
// the page's own domain or, on a job platform, from that platform's sending
// domains. On a job platform a code may also come from <employer>.com, .net
// or .org, where the employer is named at the start of the address (nvidia in
// nvidia.wd5.myworkdayjobs.com, acme in careers-acme.icims.com). So a code
// another service emails, such as a bank's, isn't typed into a job site.
// Returns null for no, else {site, domains, employers}.
async function mailAllowedFor(sender) {
  const cfg = await pageAllowed(sender);
  if (!cfg?.autoCode) return null;
  const { hostname } = new URL(sender.url);
  const site = registrableDomain(hostname);
  if (!site) return null;
  const platform = PLATFORM_SENDERS.find(([hosts]) => hostMatches(hostname, hosts));
  const employers = platform && !hostMatches(hostname, NO_EMPLOYER_IN_ADDRESS) ? employerNames(hostname, site) : [];
  return { site, domains: [site, ...(platform?.[1] || [])], employers };
}

// Where each job platform sends its verification email from, besides the
// page's own domain: Workday from otp.workday.com (older ones myworkday.com),
// Amazon from amazon.jobs.
const PLATFORM_SENDERS = [
  [["myworkdayjobs.com", "myworkdaysite.com"], ["workday.com", "myworkday.com", "myworkdayjobs.com", "myworkdaysite.com"]],
  [["amazon.jobs"], ["amazon.jobs"]],
  [["icims.com"], ["icims.com"]],
  [["taleo.net"], ["taleo.net"]],
  [["brassring.com"], ["brassring.com"]],
  [["avature.net"], ["avature.net"]],
  [["jobvite.com"], ["jobvite.com"]],
  [CAREER_PAGES_ONLY, CAREER_PAGES_ONLY], // SuccessFactors
];

// Workday's career sites, the only ones whose verification link is opened.
const WORKDAY_HOST_RE = /(^|\.)myworkday(jobs|site)\.com$/;

// Words at the start of a job site's address that name a server, the kind of
// page or a sign-in service, not the employer: www, careers, uscareers, jobs,
// passport, sso, wd5, us2 and the like.
const NOT_EMPLOYER_RE = /^(www\d*|\w*careers?\d*|\w*jobs?\d*|apply|applicants?|candidates?|recruit(ing|ment)?|talent|hiring|external|internal|portal|login|signin|sso|auth|accounts?|passport|secure|boards?|tbe|trm|ats|app|[a-z]{0,4}\d+)$/;
// Words that can be part of an employer's name but never a name alone: us,
// group, inc and the like.
const NAME_PART_RE = /^([a-z]{1,2}|the|and|corp|inc|llc|ltd|company|group|global|holdings?|international|intl|usa)$/;
// Platforms whose addresses start with their own server names (krb-sjobs.
// brassring.com, phf.tbe.taleo.net), never the employer's.
const NO_EMPLOYER_IN_ADDRESS = ["brassring.com", "tbe.taleo.net"];

// The employer named at the start of a job platform's address, spelled the way
// its email domain would be: nvidia for nvidia.wd5.myworkdayjobs.com, acme
// for careers-acme.icims.com, generalmotors and general-motors for
// careers-general-motors.icims.com. Only the first label, since the rest names
// the platform's servers, and only the whole name: careers-us-bank gives
// usbank and us-bank, never bank. None for passport.amazon.jobs.
function employerNames(hostname, site) {
  if (hostname === site || !hostname.endsWith("." + site)) return [];
  const words = hostname.toLowerCase().split(".")[0].split("-").filter((w) => w && !NOT_EMPLOYER_RE.test(w));
  if (!words.length || words.every((w) => NAME_PART_RE.test(w))) return [];
  return [...new Set([words.join(""), words.join("-")])].filter((name) => name.length >= 3);
}

const hostOf = (href) => {
  try {
    return new URL(href).hostname.toLowerCase();
  } catch {
    return "";
  }
};

// The employer in a Workday career site's address: nvidia for
// nvidia.wd5.myworkdayjobs.com and for wd5.myworkdaysite.com/recruiting/nvidia/.
// Null if the address names none.
function workdayTenant(href) {
  try {
    const { hostname, pathname } = new URL(href);
    const labels = hostname.toLowerCase().split(".");
    if (/\.myworkdayjobs\.com$/.test(hostname.toLowerCase())) return labels.length >= 3 && !/^wd\d+$/.test(labels[0]) ? labels[0] : null;
    if (/(^|\.)myworkdaysite\.com$/.test(hostname.toLowerCase())) {
      const parts = pathname.toLowerCase().split("/");
      const at = parts.indexOf("recruiting");
      return at >= 0 && parts[at + 1] ? parts[at + 1] : null;
    }
  } catch {}
  return null;
}

// Whether the login may be used for the page that sent a message: an https
// page, with the extension on, this site allowed and the user's agreement.
// Returns the settings, or null for no.
async function pageAllowed(sender) {
  if (!sender.url) return null;
  const cfg = await chrome.storage.sync.get(DEFAULTS);
  if (new URL(sender.url).protocol !== "https:" || platformSkipsPage(sender.url) || !cfg.enabled || !frameAllowed(sender, cfg) || !(await hasConsent())) return null;
  return cfg;
}

// Hosts where anyone can get their own subdomain, so each subdomain counts as a
// separate site: one Firebase app mustn't get codes that another one emailed.
const SHARED_HOSTS = new Set([
  "github.io", "gitlab.io", "pages.dev", "workers.dev", "web.app", "firebaseapp.com", "appspot.com", "herokuapp.com",
  "netlify.app", "vercel.app", "onrender.com", "up.railway.app", "fly.dev", "glitch.me", "surge.sh", "azurewebsites.net",
  "cloudfront.net", "amazonaws.com", "blogspot.com", "wordpress.com", "wixsite.com", "squarespace.com", "myshopify.com",
  "zendesk.com", "freshdesk.com", "ngrok.io", "ngrok-free.app", "repl.co", "replit.app", "webflow.io", "run.app",
  "azurestaticapps.net", "windows.net", "elasticbeanstalk.com", "weebly.com", "square.site", "carrd.co", "framer.app",
  "framer.website", "notion.site", "me.uk", "gr.jp", "idv.tw",
]);
// Under these the address has more parts (a region, a storage bucket), so only
// exactly the same host is the same site.
const SHARED_WHOLE_HOST = [
  "amazonaws.com", "run.app", "azurestaticapps.net", "appspot.com", "azurewebsites.net", "windows.net", "elasticbeanstalk.com", "ngrok.io",
];

// Country domains that sell names one level down, like acme.co.uk or acme.com.au.
const SECOND_LEVEL_LABELS = new Set(["co", "com", "net", "org", "ac", "gov", "edu", "ne", "or", "go", "ltd", "plc"]);

const sharedHost = (h) => [...SHARED_HOSTS].find((s) => h === s || h.endsWith("." + s));

// The domain a company registers: acme.com for careers.acme.com, and
// acme.co.uk for careers.acme.co.uk. Null for an IP address, or a name too
// short to have one.
function registrableDomain(host) {
  const h = host.toLowerCase().replace(/\.$/, "");
  if (/^[\d.]+$/.test(h) || h.includes(":")) return null; // IPv4, or IPv6 like [::1]
  if (hostMatches(h, SHARED_WHOLE_HOST)) return h;
  const labels = h.split(".");
  const shared = sharedHost(h);
  const n = shared ? shared.split(".").length + 1 : labels.at(-1).length === 2 && SECOND_LEVEL_LABELS.has(labels.at(-2)) ? 3 : 2;
  return labels.length >= n ? labels.slice(-n).join(".") : null;
}

// Whether an email address may have sent a page its code or link (senders from
// mailAllowedFor): it's at one of senders.domains or a subdomain of one, or at
// <employer>.com, .net or .org (or a subdomain) for one of senders.employers.
// Only those three, so the rule stays simple to state, and look-alikes such
// as acme.io or acme.ai, or acme.github.io, which anyone can hold, don't count.
function senderAllowed(address, { domains, employers = [] }) {
  const at = address.lastIndexOf("@");
  if (at < 0) return false;
  const domain = address.slice(at + 1).toLowerCase();
  if (domains.some((d) => domain === d || domain.endsWith("." + d))) return true;
  const registered = registrableDomain(domain);
  if (!registered || sharedHost(registered)) return false;
  const [name, tld, ...rest] = registered.split(".");
  return !rest.length && /^(com|net|org)$/.test(tld) && employers.includes(name);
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

// Poll the inbox until pick(entries) returns something, or give up (null).
// Gmail access, and whether the page that asked is still allowed, are checked
// again every round, so turning Gmail or the extension off, excluding the site
// or taking back consent stops a poll that's already running ({stopped}).
async function pollInbox(pick, waitMs, stillAllowed) {
  const deadline = Date.now() + waitMs;
  let inbox = null;
  for (;;) {
    if (!(await mayReadGmail()) || (stillAllowed && !(await stillAllowed()))) return { stopped: true };
    inbox ??= await inboxAddress();
    const found = await readInbox(inbox);
    const hit = found && pick(found.entries);
    if (hit) return { ...found, hit };
    if (Date.now() + POLL_MS > deadline) return null;
    await new Promise((r) => setTimeout(r, POLL_MS));
  }
}

// senders: whose email counts (see mailAllowedFor). Nothing else is read.
async function waitForCode({ since, from, senders }, stillAllowed) {
  if (!senders?.domains?.length) return null;
  const after = Math.max(Number(since) || 0, Date.now() - MAX_CODE_AGE_MS);
  const found = await pollInbox((entries) => pickCode(entries, after, from, senders), GIVE_UP_MS, stillAllowed);
  if (!found?.hit) return null;
  usedCodes.add(found.hit);
  return found.hit;
}

function newestMatching(entries, since, from, re, senders) {
  // Plain words only (the site files send "amazon" and "workday"), so a page
  // can't hand the worker a pattern of its own. They narrow the senders down
  // further, by name or address, but never replace the address check.
  const words = String(from || "").replace(/[^a-z0-9 ]/gi, "");
  const fromRe = words ? new RegExp(words, "i") : null;
  // senders.prefer: names whose email comes first (nvidia@myworkday.com on
  // NVIDIA's Workday), so another employer's newer email on the same platform
  // isn't taken for this one.
  const prefer = senders.prefer || [];
  const ours = (e) => prefer.some((w) => e.from.toLowerCase().includes(w));
  return entries
    .filter((e) => e.issued >= since - 60 * 1000) // allow for clock skew
    .filter((e) => senderAllowed(e.address, senders))
    .filter((e) => !fromRe || fromRe.test(e.from))
    .filter((e) => re.test(e.title + " " + e.summary))
    .sort((a, b) => ours(b) - ours(a) || b.issued - a.issued);
}

function pickCode(entries, since, from, senders) {
  for (const e of newestMatching(entries, since, from, CODE_EMAIL_RE, senders)) {
    const code = extractCode(e.title + " " + e.summary);
    if (code && !usedCodes.has(code)) return code;
  }
  return null;
}

// "Your code is 123456", "OTP: 1234", or a lone 6-digit number ("123456 is
// your verification code"). Whole words only, so "shipping" isn't a PIN.
function extractCode(text) {
  const m = text.match(/\b(?:code|otp|pin|passcode)\b\D{0,40}?\b(\d{4,8})\b/i) || text.match(/\b(\d{6})\b/);
  return m && m[1];
}

// Find the newest verification email, open it in a background Gmail tab and
// take its verification link, for the page to open. senders: whose email
// counts (see verifyEmailFor). linkHosts: the only domains a link may lead to.
// pageHost: the page's host, whose links come first. sameEmployer: whether a
// link leads back to the page's employer; an email with no such link (another
// employer's, on the same platform) is skipped and the search goes on.
// ownEmail: whether an email is the employer's own; others are opened at most
// MAX_OTHER_EMPLOYER_EMAILS times. The page says how long to wait, up to 3
// minutes. Returns {found, link}, or {found, stopped} once Gmail, the
// extension, the site or automatic submitting is turned off, or the page is gone.
async function verifyFromEmail({ since, from, waitMs, senders, linkHosts, pageHost, sameEmployer, ownEmail = () => false }, stillAllowed) {
  if (!senders?.domains?.length || !linkHosts?.length) return { found: false };
  const after = Math.max(Number(since) || 0, Date.now() - MAX_LINK_AGE_MS);
  const deadline = Date.now() + Math.min(Number(waitMs) || GIVE_UP_MS, GIVE_UP_MS);
  let found = false;
  let others = 0;
  for (;;) {
    const mail = await pollInbox(
      (entries) =>
        newestMatching(entries, after, from, VERIFY_EMAIL_RE, senders).find(
          (e) => e.id && !usedEmails.has(e.id) && (ownEmail(e) || others < MAX_OTHER_EMPLOYER_EMAILS)
        ),
      deadline - Date.now(),
      stillAllowed
    );
    if (mail?.stopped) return { found, stopped: true };
    if (!mail) return { found };
    found = true;
    usedEmails.add(mail.hit.id);
    if (!ownEmail(mail.hit)) others++;
    const link = await linkFromGmail(mail.index, mail.hit.id, linkHosts, pageHost, sameEmployer);
    // Checked again: something may have been turned off while Gmail was open.
    if (link) return (await mayReadGmail()) && (await stillAllowed()) ? { found, link } : { found, stopped: true };
    if (Date.now() >= deadline) return { found };
  }
}

// Open the email in a background Gmail tab and take the first of its links
// that accept() approves, or null: at once if Gmail shows that email and none
// of its links will do, otherwise once Gmail has had its time.
async function linkFromGmail(accountIndex, messageId, linkHosts, pageHost, accept) {
  const tab = await chrome.tabs.create({ url: `https://mail.google.com/mail/u/${accountIndex}/#inbox/${messageId}`, active: false });
  try {
    const deadline = Date.now() + GMAIL_TAB_TIMEOUT_MS;
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 1000));
      const [result] = await chrome.scripting
        .executeScript({ target: { tabId: tab.id }, func: findVerificationLinks, args: [linkHosts, pageHost || "", LINK_TEXT_RE.source, messageId || ""] })
        .catch(() => []);
      const { links = [], own = false } = result?.result || {};
      const link = links.find(accept);
      if (link || own) return link || null;
    }
    return null;
  } finally {
    chrome.tabs.remove(tab.id).catch(() => {});
  }
}

// Runs inside the Gmail tab. Gmail shows each open message's body in .a3s,
// inside a container that carries the message's id. Returns {links, own}: the
// links to the allowed domains, best first, and whether they're from that
// message (otherwise from every message shown, newest first).
function findVerificationLinks(linkHosts, pageHost, linkTextSource, messageId) {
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
  const hostOf = (href) => {
    try {
      return new URL(href).hostname;
    } catch {
      return "";
    }
  };
  // Only the allowed domains or their subdomains: "evilacme.com" doesn't count as acme.com.
  const allowed = (host) => linkHosts.some((d) => host === d || host.endsWith("." + d));
  const mine = (l) => l.host === pageHost;
  // The message the feed matched, if Gmail marks it. Otherwise every open
  // message, newest (last) first: repeat emails get threaded together.
  const own = messageId ? document.querySelector(`[data-legacy-message-id="${CSS.escape(messageId)}"]`) : null;
  const ownBodies = own ? [...own.querySelectorAll(".a3s")] : [];
  const picks = [];
  for (const body of ownBodies.length ? ownBodies : [...document.querySelectorAll(".a3s")].reverse()) {
    // Only https links: the link carries a sign-up token, which mustn't travel unencrypted.
    const links = [...body.querySelectorAll("a[href]")]
      .map((a) => ({ text: a.textContent.trim(), href: unwrap(a.href) }))
      .filter((l) => l.href && /^https:/i.test(l.href) && !/unsubscribe|privacy|mailto:/i.test(l.href + l.text))
      .map((l) => ({ ...l, host: hostOf(l.href) }))
      .filter((l) => l.host && allowed(l.host));
    // A verify, confirm or activate link first, one to the page's own host before others.
    const verify = links.filter((l) => linkTextRe.test(l.text + " " + l.href));
    const rest = links.filter((l) => !verify.includes(l));
    for (const group of [verify, rest]) picks.push(...group.filter(mine), ...group.filter((l) => !mine(l)));
  }
  return { links: [...new Set(picks.map((l) => l.href))], own: ownBodies.length > 0 };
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
