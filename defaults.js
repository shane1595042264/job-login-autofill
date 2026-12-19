"use strict";

// Shared by the settings page, the popup, the background worker and the
// content scripts.

// The job platforms the extension runs on from the moment it's installed, and
// the start of the "Only these sites" list (subdomains included). The
// manifest's content script lists the same domains; any other site needs the
// user's OK in Chrome first (see sitePattern below).
const DEFAULT_SITES = [
  "myworkdayjobs.com",
  "myworkdaysite.com",
  "amazon.jobs",
  "icims.com",
  "taleo.net",
  "brassring.com",
  "avature.net",
  "jobvite.com",
  "successfactors.com",
  "ns2cloud.com",
];

// "Everywhere except" mode: never fill the job-hunt login on these, since
// submitting it there could trip security alerts or lock real accounts.
const DEFAULT_BLOCKED_SITES = [
  "google.com",
  "gmail.com",
  "youtube.com",
  "apple.com",
  "icloud.com",
  "microsoft.com",
  "live.com",
  "microsoftonline.com",
  "okta.com",
  "onelogin.com",
  "github.com",
  "linkedin.com",
  "facebook.com",
  "instagram.com",
  "x.com",
  "twitter.com",
  "amazon.com",
  "paypal.com",
  "venmo.com",
  "chase.com",
  "bankofamerica.com",
  "wellsfargo.com",
  "capitalone.com",
  "claude.ai",
  "anthropic.com",
  "openai.com",
  "chatgpt.com",
];

// What gets typed into forms. Encrypted, on this computer only (vault.js).
const ACCOUNT_DEFAULTS = {
  email: "",
  password: "",
  firstName: "",
  lastName: "",
  phone: "",
  country: "United States", // matched against country dropdown options
};

// Preferences, in chrome.storage.sync.
const DEFAULTS = {
  enabled: true,
  autoSubmit: true,
  mode: "auto",
  autoCode: true,
  aiJudge: true, // let AI read login errors with unknown wording
  codeEmail: "", // Gmail inbox to read codes from; empty = the login email
  siteMode: "block", // "block": everywhere except blockedSites; "allow": only sites
  sites: DEFAULT_SITES,
  blockedSites: DEFAULT_BLOCKED_SITES,
};

// A site entry the way it's matched, and the way Chrome reads it in sitePattern:
// lowercase, with no leading "*." or "." (subdomains are always included) and
// no trailing dot. So "*.ACME.com.", ".acme.com" and "acme.com" are the same
// site.
function normalizeSite(entry) {
  return entry.trim().toLowerCase().replace(/^\*?\./, "").replace(/\.$/, "");
}

// Whether the host is a listed site or a subdomain of one. Both sides are
// normalized the way sitePattern reads an entry, so "*.acme.com", ".acme.com",
// "ACME.com" and "acme.com." all fill (or block) acme.com and its subdomains,
// the same sites Chrome is asked for. An empty entry ("", "." or "*.") matches
// nothing.
function hostMatches(host, list) {
  const h = normalizeSite(host);
  return list.some((entry) => {
    const d = normalizeSite(entry);
    return d !== "" && (h === d || h.endsWith("." + d));
  });
}

function siteEnabled(host, cfg) {
  return cfg.siteMode === "allow" ? hostMatches(host, cfg.sites) : !hostMatches(host, cfg.blockedSites);
}

// What to store for "this site": the hostname without a leading "www.".
function siteKey(host) {
  return host.replace(/^www\./, "");
}

// --- Where Chrome lets it run ------------------------------------------------

// The files the manifest injects on job platforms, and that are registered for
// any other site once Chrome allows it there.
const CONTENT_SCRIPTS = ["defaults.js", "util.js", "generic.js", "sites/workday.js", "sites/amazon.js", "sites/icims.js", "sites/successfactors.js", "content.js"];

const EVERY_SITE = "https://*/*";
const GMAIL_ORIGIN = "https://mail.google.com/*";
const AI_ORIGINS = {
  gemini: "https://generativelanguage.googleapis.com/*",
  openai: "https://api.openai.com/*",
  anthropic: "https://api.anthropic.com/*",
  xai: "https://api.x.ai/*",
};

const onJobPlatform = (host) => hostMatches(host, DEFAULT_SITES);

// The Chrome match pattern for a site and its subdomains, or null if the entry
// isn't a usable domain. Only https: the login is never sent over plain http.
function sitePattern(domain) {
  const d = normalizeSite(domain);
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(d)) return `https://${d}/*`;
  if (!/^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(d)) return null;
  return `https://*.${d}/*`;
}

// The sites Chrome must allow for these settings: every site in "everywhere
// except" mode, otherwise each listed site that isn't a job platform.
function siteOrigins(cfg) {
  if (cfg.siteMode !== "allow") return [EVERY_SITE];
  return [...new Set(cfg.sites.filter((d) => !onJobPlatform(d)).map(sitePattern).filter(Boolean))];
}

// The extension's own web pages: privacy policy, setup guide, and where
// feedback goes (server/ in the repository).
const SERVER_URL = "https://job-login-autofill.up.railway.app";
const PRIVACY_URL = `${SERVER_URL}/privacy`;
const FEEDBACK_URL = `${SERVER_URL}/feedback`;
