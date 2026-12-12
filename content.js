"use strict";

// Entry point: load settings, then run the matching site handler (or the
// generic filler) on every DOM change, as long as this site is enabled.
// The site check runs on every tick so "Exclude this site" applies at once.
chrome.storage.sync.get(DEFAULTS, (data) => {
  config = data;

  const site = SITES.find((s) => s.matches(location.hostname)) || null;
  let observer, interval;
  const tick = () => {
    // After an extension reload the new copy of this script takes over (on
    // page refresh); the old one stops instead of throwing every tick.
    if (!extensionAlive()) {
      observer?.disconnect();
      clearInterval(interval);
      return;
    }
    if (!config.enabled || !config.email || !config.password) return;
    if (!siteEnabled(location.hostname, config)) return;
    if (site?.tick) site.tick();
    else Generic.tick(site);
  };

  chrome.storage.onChanged.addListener((changes) => {
    for (const [key, { newValue }] of Object.entries(changes)) config[key] = newValue;
  });

  observer = new MutationObserver(tick);
  observer.observe(document.documentElement, { childList: true, subtree: true });
  // Scripts that clear a field's value (e.g. a resume import) don't change the
  // DOM, so the observer misses them; re-check periodically too.
  interval = setInterval(() => document.hidden || tick(), 1500);
  tick();
});
