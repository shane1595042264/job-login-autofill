"use strict";

const $ = (id) => document.getElementById(id);

let cfg = null;
let setup = { consented: true, hasLogin: true };
let tab = null;
let host = null; // hostname of the active tab, or null if it can't be autofilled
let access = true; // whether Chrome lets the extension run on that site

// The site permission this tab's site needs: "" if none (job platforms are
// allowed from install), null if Chrome can't be asked for it (localhost, an
// intranet name). "Everywhere except" mode needs every site. In "Only these"
// mode it's the pattern of the list entry that covers this site, the one the
// background worker registers, not the tab's own host: "acme.com" covers
// jobs.acme.com. If several entries cover it, the longest (most specific) one
// is used, since Chrome allowing any wider entry covers it too.
function neededOrigin() {
  if (onJobPlatform(host)) return "";
  if (cfg.siteMode !== "allow") return EVERY_SITE;
  const entries = cfg.sites.filter((d) => hostMatches(host, [d]));
  if (!entries.length) return sitePattern(siteKey(host));
  const patterns = entries.map(sitePattern).filter(Boolean);
  return patterns.sort((a, b) => b.length - a.length)[0] || null;
}

async function checkAccess() {
  const origin = host && neededOrigin();
  access = origin === "" || (!!origin && (await chrome.permissions.contains({ origins: [origin] })));
}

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
  if (platformSkipsPage(tab.url)) {
    $("host").textContent = host;
    $("siteState").textContent = "Autofill is off on staff sign-in pages";
    $("siteState").className = "state off";
    $("toggleSite").hidden = true;
    return;
  }
  const allowMode = cfg.siteMode === "allow";
  const listed = siteEnabled(host, cfg);
  const on = listed && access;
  $("host").textContent = host;
  $("siteState").textContent = on ? "Autofill is on for this site" : listed ? "Chrome hasn't allowed the extension here yet" : "Autofill is off for this site";
  $("siteState").className = "state " + (on ? "on" : "off");
  $("toggleSite").hidden = false;
  $("toggleSite").className = on ? "danger" : "";
  $("toggleSite").textContent = listed && !access
    ? allowMode ? "Allow on this site" : "Allow on all sites"
    : allowMode
      ? on ? "Remove this site" : "Add this site"
      : on ? "Exclude this site" : "Allow this site again";
}

function flash(text) {
  $("status").textContent = text;
  setTimeout(() => ($("status").textContent = ""), 3000);
}

let busy = false; // a click on the site button is still being handled

// Allow mode: add the site to / remove it from the allowed list.
// Block mode: add it to / remove it from the excluded list.
// Turning a site on also asks Chrome, unless Chrome already allows it there.
// Chrome's prompt can close the popup before the answer comes back, and
// nothing after that would run. So the new list is saved before the prompt
// shows, and put back if Chrome says no while the popup is still open. If it
// has closed, the worker picks up Chrome's OK by itself; after a no, the list
// keeps the change and Settings → Sites offers Allow.
$("toggleSite").addEventListener("click", async () => {
  // A second click meanwhile would save the list again, and its answer could
  // undo the first click's.
  if (busy) return;
  const key = cfg.siteMode === "allow" ? "sites" : "blockedSites";
  // newBlocksAdded: a block list saved here needs nothing from addNewBlockedSites (background.js).
  const save = (list) => chrome.storage.sync.set(key === "sites" ? { sites: list } : { blockedSites: list, newBlocksAdded: true });
  const before = cfg[key];
  // Listed but not allowed by Chrome yet: only Chrome's OK is missing.
  const allowOnly = siteEnabled(host, cfg) && !access;
  const origin = access ? "" : neededOrigin();
  if (origin === null) return flash(allowOnly ? "Autofill can't run on this address." : "This address can't be added.");
  const matching = before.filter((d) => hostMatches(host, [d]));
  const next = allowOnly ? before : matching.length ? before.filter((d) => !matching.includes(d)) : [...before, siteKey(host)];
  busy = true;
  try {
    // Not awaited: permissions.request has to be the first await, while the
    // click still counts.
    const saving = next === before ? null : save(next);
    if (origin) {
      const granted = await chrome.permissions.request({ origins: [origin] }).catch(() => false);
      if (!granted) {
        if (saving) await save(before);
        return flash("Chrome didn't allow it, so nothing changed.");
      }
    }
    await saving;
    cfg[key] = next;
    flash(allowOnly ? "Allowed. Autofill starts now." : matching.length ? `Removed ${matching.join(", ")}` : `Added ${siteKey(host)}`);
    await checkAccess();
    render();
  } finally {
    busy = false;
  }
});

$("enabled").addEventListener("change", () => {
  cfg.enabled = $("enabled").checked;
  chrome.storage.sync.set({ enabled: cfg.enabled });
});

$("openSettings").addEventListener("click", () => chrome.runtime.openOptionsPage());

// The feedback window stays open while the user takes a screenshot; the popup
// would close. It's told which tab they were on, so it can offer a picture of it.
$("feedback").addEventListener("click", async () => {
  const params = new URLSearchParams();
  if (tab && host) {
    params.set("tab", tab.id);
    params.set("window", tab.windowId);
    params.set("site", host);
  }
  await chrome.windows.create({ url: chrome.runtime.getURL(`feedback.html?${params}`), type: "popup", width: 520, height: 760 });
  window.close();
});

(async () => {
  cfg = await chrome.storage.sync.get(DEFAULTS);
  setup = (await chrome.runtime.sendMessage({ type: "getSetup" }).catch(() => null)) || setup;
  [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  try {
    const url = new URL(tab?.url || "");
    if (url.protocol === "https:") host = url.hostname;
  } catch {}
  await checkAccess();
  render();
})();
