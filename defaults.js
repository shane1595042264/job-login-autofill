"use strict";

// Shared by the settings page, the popup, the background worker and the
// content scripts.

// "Only these sites" mode: the extension acts on these (and their subdomains).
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

function hostMatches(host, list) {
  return list.some((d) => host === d || host.endsWith("." + d));
}

function siteEnabled(host, cfg) {
  return cfg.siteMode === "allow" ? hostMatches(host, cfg.sites) : !hostMatches(host, cfg.blockedSites);
}

// What to store for "this site": the hostname without a leading "www.".
function siteKey(host) {
  return host.replace(/^www\./, "");
}
