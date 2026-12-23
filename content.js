"use strict";

// Entry point: load settings, then run the matching site handler (or the
// generic filler) on every DOM change, as long as this site is enabled.
// The site check runs on every tick so "Exclude this site" applies at once.
const ACCOUNT_RETRY_MS = 5000;

// Chrome may load a page ahead of time, when the mouse only rests on its link.
// Nothing happens there until the user opens it, or the extension would sign in,
// or make an account, on a page nobody opened.
const opened = new Promise((open) => (document.prerendering ? document.addEventListener("prerenderingchange", open, { once: true }) : open()));

opened.then(() => chrome.storage.sync.get(DEFAULTS)).then((data) => {
  config = { ...ACCOUNT_DEFAULTS, ...data };

  const site = SITES.find((s) => s.matches(location.hostname)) || null;
  let observer, interval;

  // The login comes from the background worker, and only when this page has
  // something to fill. Asked again if it, the consent or the site lists change.
  let account = "needed"; // "needed" | "asked" | "loaded"
  const loadAccount = () => {
    account = "asked";
    sendToBackground({ type: "getAccount", around: SITE_AROUND }, (res) => {
      if (!res || res.error) return setTimeout(() => (account = "needed"), ACCOUNT_RETRY_MS);
      Object.assign(config, res);
      if (account === "asked") account = "loaded";
      tick();
    });
  };
  const tick = () => {
    // After an extension reload the new copy of this script takes over (on
    // page refresh); the old one stops instead of throwing every tick.
    if (!extensionAlive()) {
      observer?.disconnect();
      clearInterval(interval);
      return;
    }
    // A staff sign-in that platformSkipsPage knows is never filled, however the script got there.
    if (!config.enabled || platformSkipsPage(location.href) || !siteEnabled(location.hostname, config)) return;
    if (account === "needed" && (site?.tick || document.querySelector("input"))) loadAccount();
    if (!config.email || !config.password) return;
    if (site?.tick) site.tick();
    else Generic.tick(site);
  };

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "sync") {
      for (const key of Object.keys(changes)) if (key in DEFAULTS) config[key] = changes[key].newValue ?? DEFAULTS[key];
      account = "needed";
    } else if (changes.account || changes.consent) account = "needed";
  });

  observer = new MutationObserver(tick);
  observer.observe(document.documentElement, { childList: true, subtree: true });
  // Scripts that clear a field's value (e.g. a resume import) don't change the
  // DOM, so the observer misses them; re-check periodically too.
  interval = setInterval(() => document.hidden || tick(), 1500);
  tick();
});
