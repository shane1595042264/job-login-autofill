"use strict";

const $ = (id) => document.getElementById(id);

let cfg = null;
let setup = { consented: true, hasLogin: true };
let host = null; // hostname of the active tab, or null if it can't be autofilled

function render() {
  $("enabled").checked = cfg.enabled;
  if (!setup.consented || !setup.hasLogin) {
    $("host").textContent = "Not set up yet";
    $("siteState").textContent = setup.consented ? "Add your job-site email and password in settings." : "Turn the extension on in settings first.";
    $("toggleSite").hidden = true;
    $("openSettings").textContent = "Finish setup";
    $("openSettings").className = "";
    return;
  }
  if (!host) {
    $("host").textContent = "This page";
    $("siteState").textContent = "Autofill doesn't run on this kind of page.";
    $("toggleSite").hidden = true;
    return;
  }
  const on = siteEnabled(host, cfg);
  $("host").textContent = host;
  $("siteState").textContent = on ? "Autofill is on for this site" : "Autofill is off for this site";
  $("siteState").className = "state " + (on ? "on" : "off");
  const allowMode = cfg.siteMode === "allow";
  $("toggleSite").hidden = false;
  $("toggleSite").className = on ? "danger" : "";
  $("toggleSite").textContent = allowMode
    ? on ? "Remove this site" : "Add this site"
    : on ? "Exclude this site" : "Allow this site again";
}

function flash(text) {
  $("status").textContent = text;
  setTimeout(() => ($("status").textContent = ""), 3000);
}

// Block mode: add the site to / remove it from the excluded list.
// Allow mode: add it to / remove it from the allowed list.
$("toggleSite").addEventListener("click", async () => {
  const key = cfg.siteMode === "allow" ? "sites" : "blockedSites";
  const matching = cfg[key].filter((d) => hostMatches(host, [d]));
  if (matching.length) {
    cfg[key] = cfg[key].filter((d) => !matching.includes(d));
    flash(`Removed ${matching.join(", ")}`);
  } else {
    cfg[key] = [...cfg[key], siteKey(host)];
    flash(`Added ${siteKey(host)}`);
  }
  await chrome.storage.sync.set({ [key]: cfg[key] });
  render();
});

$("enabled").addEventListener("change", () => {
  cfg.enabled = $("enabled").checked;
  chrome.storage.sync.set({ enabled: cfg.enabled });
});

$("openSettings").addEventListener("click", () => chrome.runtime.openOptionsPage());

(async () => {
  cfg = await chrome.storage.sync.get(DEFAULTS);
  setup = (await chrome.runtime.sendMessage({ type: "getSetup" }).catch(() => null)) || setup;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  try {
    const url = new URL(tab?.url || "");
    if (/^https?:$/.test(url.protocol)) host = url.hostname;
  } catch {}
  render();
})();
