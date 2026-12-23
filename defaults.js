"use strict";

// Shared by the settings page, the popup, the background worker and the
// content scripts.

// The job platforms the extension runs on from the moment it's installed, and
// the start of the "Only these sites" list (subdomains included). The
// manifest's two content_scripts entries list the same domains (the second,
// SuccessFactors, only for career pages); any other site needs the user's OK
// in Chrome first (see sitePattern below).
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
  "outlook.com",
  "hotmail.com",
  "microsoftonline.com",
  "yahoo.com",
  "aol.com",
  "proton.me",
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

// Added to the default block list in 3.2.1; background.js adds them once to a
// list the user had already edited.
const BLOCKED_SINCE_3_2_1 = ["outlook.com", "hotmail.com", "yahoo.com", "aol.com", "proton.me"];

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
  // "allow": only the job platforms and the sites the user adds; "block":
  // everywhere except blockedSites. The first screen asks, with "allow" chosen.
  siteMode: "allow",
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

// Staff sign-ins, where the job-hunt login is never used, whatever the
// settings: Workday for employees (myworkday.com, workday.com), SAP's company
// sign-in, and recruiters' BrassRing and Jobvite (and, below, Taleo's and
// iCIMS's staff pages).
const STAFF_SIGN_INS = ["myworkday.com", "workday.com", "accounts.ondemand.com", "accounts.cloud.sap", "trm.brassring.com", "id.jobvite.com", "app.jobvite.com"];
// Taleo's recruiter and admin pages, on the same hosts as its career sections.
const TALEO_STAFF_PATH_RE = /^\/(smartorg|enterprise)(\/|$)/i;
// Taleo Business Edition's staff sign-in ("Customer Login"); its career pages
// are under /<pod>/ats/careers/.
const TBE_STAFF_PATH_RE = /^\/(MANAGER|login)(\/|$)|^\/dispatcher\/(login\.jsp|servlet\/)/i;
// iCIMS: staff work on <employer>.icims.com. Applicants use
// careers-<employer>.icims.com (a portal name, a dash, then the employer, or a
// careers or jobs name), and pages under /jobs. Both enter their password on
// login.icims.com, where nothing tells them apart, so that page is filled in.
const ICIMS_CANDIDATE_LABEL_RE = /^([^.]*-[^.]*|login|\w*careers?\d*|\w*jobs?\d*)$/i;
// SAP SuccessFactors also runs employers' own staff sign-in, so there the
// extension works only on career pages: a career* host or a /career* path.
const CAREER_PAGES_ONLY = ["successfactors.com", "successfactors.eu", "sapsf.com", "sapsf.eu", "sapsf.cn", "hr.cloud.sap", "hr.sapcloud.cn", "ns2cloud.com"];

// True for a staff page: one of the above, or a page on SuccessFactors that
// isn't a career page. The manifest's include_globs come first for
// SuccessFactors, but they match the whole address (query and fragment too),
// and in "everywhere except" mode the script reaches all of these domains, so
// content.js and the worker check this too.
function platformSkipsPage(url) {
  try {
    const { hostname, pathname } = new URL(url);
    if (hostMatches(hostname, STAFF_SIGN_INS)) return true;
    if (hostMatches(hostname, ["taleo.net"]) && TALEO_STAFF_PATH_RE.test(pathname)) return true;
    if (hostMatches(hostname, ["tbe.taleo.net"]) && TBE_STAFF_PATH_RE.test(pathname)) return true;
    if (hostMatches(hostname, ["icims.com"]) && !ICIMS_CANDIDATE_LABEL_RE.test(hostname.split(".")[0]) && !/^\/jobs(\/|$)/.test(pathname)) return true;
    return hostMatches(hostname, CAREER_PAGES_ONLY) && !hostname.startsWith("career") && !pathname.startsWith("/career");
  } catch {
    return false;
  }
}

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
