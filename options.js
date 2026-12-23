"use strict";

// Settings: one view per area (picked by the URL hash), and every control
// saves itself with a quiet "Saved" stamp. Preferences go to
// chrome.storage.sync; the login and AI keys go to the background worker, which
// keeps them encrypted (vault.js). Until the user agrees, only the "start"
// view is shown.

const $ = (id) => document.getElementById(id);
const ACCOUNT_FIELDS = Object.keys(ACCOUNT_DEFAULTS);
const SWITCHES = ["enabled", "autoSubmit", "autoCode", "aiJudge"];
const SAVE_DELAY_MS = 400;

// --- Views ------------------------------------------------------------------

let consented = true; // until the background worker says otherwise

function showView() {
  document.body.classList.toggle("first-run", !consented);
  const hash = location.hash.slice(1);
  const name = !consented ? "start" : hash && hash !== "start" ? hash : "account";
  const view = document.querySelector(`section[data-view="${name}"]`) || document.querySelector('section[data-view="account"]');
  for (const s of document.querySelectorAll("section[data-view]")) s.classList.toggle("shown", s === view);
  for (const a of document.querySelectorAll("[data-nav]")) {
    if (a.dataset.nav === view.dataset.view) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  }
  $("title").textContent = view.dataset.title;
  $("subline").textContent = view.dataset.subline;
  document.title = `${view.dataset.title} · Job Application Login Auto-Fill`;
}
window.addEventListener("hashchange", showView);
$("version").textContent = `Version ${chrome.runtime.getManifest().version}`;
for (const a of document.querySelectorAll("[data-privacy]")) a.href = PRIVACY_URL;

// The feedback window is its own small window, so it stays open while the user
// takes a screenshot.
$("feedbackLink").addEventListener("click", (e) => {
  e.preventDefault();
  chrome.windows.create({ url: chrome.runtime.getURL("feedback.html"), type: "popup", width: 520, height: 700 });
});

// --- What Chrome allows ---------------------------------------------------------
// Job platforms work from install. Every other site, Gmail and the AI providers
// need Chrome's OK, asked for when the setting that needs it is turned on.

const allowed = (origins) => (origins.length ? chrome.permissions.contains({ origins }) : Promise.resolve(true));
const request = (origins) => (origins.length ? chrome.permissions.request({ origins }).catch(() => false) : Promise.resolve(true));

async function missingSiteOrigins() {
  const cfg = await chrome.storage.sync.get(DEFAULTS);
  const missing = [];
  for (const o of siteOrigins(cfg)) if (!(await allowed([o]))) missing.push(o);
  return { cfg, missing };
}

async function showAccess() {
  const { cfg, missing } = await missingSiteOrigins();
  $("siteAccess").hidden = !missing.length;
  $("siteAccessText").textContent =
    cfg.siteMode !== "allow"
      ? "Chrome hasn't allowed the extension on all websites yet, so it only runs on job platforms."
      : `Chrome hasn't allowed the extension on ${missing.map((o) => o.replace(/^https:\/\/(\*\.)?|\/\*$/g, "")).join(", ")} yet.`;
  $("gmailAccess").hidden = !(cfg.autoCode && !(await allowed([GMAIL_ORIGIN])));
}
chrome.permissions.onAdded.addListener(() => (showAccess(), renderKeys()));
chrome.permissions.onRemoved.addListener(() => (showAccess(), renderKeys()));

$("siteAllow").addEventListener("click", async () => {
  // The click must reach Chrome first, so the origins are worked out from the page.
  const siteMode = document.querySelector('input[name="siteMode"]:checked')?.value;
  const origins = siteOrigins({ siteMode, sites: parseSites($("sites").value) });
  if (!(await request(origins))) stamp("Chrome didn't allow it");
  showAccess();
});
$("gmailAllow").addEventListener("click", async () => {
  if (!(await request([GMAIL_ORIGIN]))) stamp("Chrome didn't allow it");
  showAccess();
});

// --- Saving -----------------------------------------------------------------

let stampTimer = null;
function stamp(text) {
  $("saved").textContent = text;
  clearTimeout(stampTimer);
  stampTimer = setTimeout(() => ($("saved").textContent = ""), 1600);
}

function save(settings) {
  chrome.storage.sync.set(settings, () => stamp("Saved"));
}

async function saveAccountField(id) {
  const value = id === "password" ? $(id).value : $(id).value.trim();
  const res = await ask({ type: "saveAccount", account: { [id]: value } });
  stamp(res.error ? `Not saved: ${res.error}` : "Saved");
}

function debounced(fn) {
  let timer = null;
  return () => {
    clearTimeout(timer);
    timer = setTimeout(fn, SAVE_DELAY_MS);
  };
}

// One site per line, saved the way it's matched (normalizeSite), so the list
// shows what actually fills: "https://*.ACME.com/jobs" is saved as acme.com.
function parseSites(text) {
  return text
    .split("\n")
    .map((s) => normalizeSite(s.trim().replace(/^https?:\/\//i, "").replace(/\/.*$/, "")))
    .filter(Boolean);
}

function showSiteList() {
  const block = document.querySelector('input[name="siteMode"]:checked')?.value !== "allow";
  $("blockedBox").hidden = !block;
  $("allowedBox").hidden = block;
}

function showScope(email) {
  $("scope").textContent = email || "Not set up yet";
  $("codeEmail").placeholder = email || "you@gmail.com";
}

(async () => {
  const setup = await ask({ type: "getSetup" });
  const account = await ask({ type: "getAccount" });
  const data = await chrome.storage.sync.get(DEFAULTS);
  consented = !!setup.consented;
  for (const id of ACCOUNT_FIELDS) $(id).value = account[id] ?? ACCOUNT_DEFAULTS[id];
  $("codeEmail").value = data.codeEmail;
  for (const id of SWITCHES) $(id).checked = data[id];
  for (const name of ["mode", "siteMode"]) {
    const radio = document.querySelector(`input[name="${name}"][value="${data[name]}"]`);
    if (radio) radio.checked = true;
  }
  $("blockedSites").value = data.blockedSites.join("\n");
  $("sites").value = data.sites.join("\n");
  showSiteList();
  showScope(account.email);
  showAccess();
  // New users start with the narrow choices; someone already using the
  // extension sees the settings they have.
  $("startGmail").checked = setup.hasLogin && data.autoCode;
  document.querySelector(`input[name="startSiteMode"][value="${setup.hasLogin ? data.siteMode : "allow"}"]`).checked = true;
  showView();
})();

$("agree").addEventListener("click", async () => {
  const siteMode = document.querySelector('input[name="startSiteMode"]:checked').value;
  const autoCode = $("startGmail").checked;
  // Ask Chrome for what these choices need, while the click still counts: every
  // site for "Every site except a block list", and Gmail. Nothing more, since
  // this screen names nothing more. Other sites already on the "Only these"
  // list (from an older version, or synced from another computer) are allowed
  // later from Sites, which names them.
  const origins = [...(siteMode === "block" ? [EVERY_SITE] : []), ...(autoCode ? [GMAIL_ORIGIN] : [])];
  if (!(await request(origins))) {
    $("agreeNote").textContent = "Chrome didn't allow it, so nothing was turned on. Choose Allow when Chrome asks, or pick job platforms only and leave Gmail off.";
    $("agreeNote").classList.add("error");
    return;
  }
  await chrome.storage.sync.set({ siteMode, autoCode });
  // Redo the Sites and Gmail notes: they were worked out from the settings
  // before this choice.
  await showAccess();
  const res = await ask({ type: "giveConsent" });
  if (res.error) return stamp(res.error);
  $("autoCode").checked = autoCode;
  document.querySelector(`input[name="siteMode"][value="${siteMode}"]`).checked = true;
  showSiteList();
  consented = true;
  // Land on Sites if listed sites still need Chrome's OK: its note names them
  // and has the Allow button. Without a login nothing fills anyway, so then
  // Account comes first.
  const toSites = $("email").value && (await missingSiteOrigins()).missing.length;
  history.replaceState(null, "", toSites ? "#sites" : "#account");
  showView();
  window.scrollTo(0, 0);
  if (!$("email").value) $("email").focus();
});

for (const id of ACCOUNT_FIELDS) $(id).addEventListener("input", debounced(() => saveAccountField(id)));
$("codeEmail").addEventListener("input", debounced(() => save({ codeEmail: $("codeEmail").value.trim() })));
$("email").addEventListener("input", () => showScope($("email").value.trim()));
for (const id of SWITCHES.filter((id) => id !== "autoCode")) $(id).addEventListener("change", () => save({ [id]: $(id).checked }));

// Gmail: turning it on asks Chrome for mail.google.com; turning it off gives
// that back.
$("autoCode").addEventListener("change", async () => {
  const on = $("autoCode").checked;
  if (on && !(await request([GMAIL_ORIGIN]))) {
    $("autoCode").checked = false;
    return stamp("Chrome didn't allow it");
  }
  if (!on) await chrome.permissions.remove({ origins: [GMAIL_ORIGIN] }).catch(() => {});
  save({ autoCode: on });
  showAccess();
});
for (const radio of document.querySelectorAll('input[name="mode"]')) {
  radio.addEventListener("change", () => save({ mode: radio.value }));
}
for (const radio of document.querySelectorAll('input[name="siteMode"]')) {
  radio.addEventListener("change", async () => {
    const origins = siteOrigins({ siteMode: radio.value, sites: parseSites($("sites").value) });
    if (radio.value === "allow") return onlyTheseSites(origins);
    if (!(await request(origins))) {
      // Chrome said no: stay as before.
      const { siteMode } = await chrome.storage.sync.get(DEFAULTS);
      document.querySelector(`input[name="siteMode"][value="${siteMode}"]`).checked = true;
      showSiteList();
      return stamp("Chrome didn't allow it");
    }
    showSiteList();
    chrome.storage.sync.set({ siteMode: radio.value }, () => (stamp("Saved"), showAccess()));
  });
}

// "Only these" doesn't need access to all websites, so it's given back. Chrome
// then also takes back everything that access covered, even Gmail and AI
// providers allowed on their own (checked in Chrome 140). So, in the same
// click, Chrome is asked again for what's still in use: the listed sites,
// Gmail if it's on, and the providers of saved AI keys. If the user says no,
// the Sites, Gmail and AI notes each offer Allow or Re-check.
async function onlyTheseSites(listed) {
  const keep = [...new Set([...listed, ...($("autoCode").checked ? [GMAIL_ORIGIN] : []), ...keyProviders.map((p) => AI_ORIGINS[p]).filter(Boolean)])];
  showSiteList();
  // Saved first, so the choice holds even if this page closes while Chrome asks.
  chrome.storage.sync.set({ siteMode: "allow" });
  await chrome.permissions.remove({ origins: [EVERY_SITE] }).catch(() => {}); // fails harmlessly if it wasn't allowed
  const ok = await request(keep);
  stamp(ok ? "Saved" : "Saved. Chrome didn't allow everything again");
  showAccess();
}
// newBlocksAdded: this list needs nothing from addNewBlockedSites (background.js).
$("blockedSites").addEventListener("input", debounced(() => save({ blockedSites: parseSites($("blockedSites").value), newBlocksAdded: true })));
$("sites").addEventListener("input", debounced(() => chrome.storage.sync.set({ sites: parseSites($("sites").value) }, () => (stamp("Saved"), showAccess()))));

// Keep the lists, and what Chrome still has to allow, current if the popup
// changes them meanwhile.
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "sync") {
    if (changes.blockedSites && document.activeElement !== $("blockedSites")) $("blockedSites").value = changes.blockedSites.newValue.join("\n");
    if (changes.sites && document.activeElement !== $("sites")) $("sites").value = changes.sites.newValue.join("\n");
    if (changes.sites || changes.siteMode || changes.autoCode) showAccess();
  }
  if (area === "local" && (changes.aiKeys || changes.aiPreferredProvider)) renderKeys();
  // The AI page describes what happens with the AI switch as it is now.
  if (area === "sync" && changes.aiJudge) {
    renderKeys();
    showOnDevice();
  }
});

for (const btn of document.querySelectorAll("[data-reveal]")) {
  btn.addEventListener("click", () => {
    const input = $(btn.dataset.reveal);
    const hidden = input.type === "password";
    input.type = hidden ? "text" : "password";
    btn.textContent = hidden ? "Hide" : "Show";
  });
}

// --- AI keys ----------------------------------------------------------------

const KEY_NOTE = $("keyNote").textContent;

function ask(msg) {
  return new Promise((resolve) =>
    chrome.runtime.sendMessage(msg, (res) =>
      resolve(chrome.runtime.lastError ? { error: "The extension didn't answer. Reload it and try again." } : res || {})
    )
  );
}

function note(text, isError = false) {
  $("keyNote").textContent = text;
  $("keyNote").classList.toggle("error", isError);
}

$("newKey").addEventListener("input", () => {
  const raw = $("newKey").value.trim();
  if (!raw) return note(KEY_NOTE);
  const d = detectProvider(raw);
  note(d.provider ? `Looks like a key for ${PROVIDER_LABEL[d.provider]}.` : d.reason, !d.provider && raw.length >= 20);
});

$("addKeyForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const raw = $("newKey").value.trim();
  const d = detectProvider(raw);
  if (!d.provider) return note(d.reason, true);
  // Each provider's address is allowed when its key is added.
  if (!(await request([AI_ORIGINS[d.provider]]))) {
    return note(`Chrome didn't allow the extension to reach ${PROVIDER_LABEL[d.provider]}, so the key wasn't added.`, true);
  }
  $("addKey").disabled = true;
  $("addKey").textContent = "Checking…";
  note(`Listing your ${PROVIDER_LABEL[d.provider]} models and trying the cheapest…`);
  const res = await ask({ type: "aiAddKey", key: raw });
  $("addKey").disabled = false;
  $("addKey").textContent = "Add key";
  if (res.error) return note(res.error, true);
  $("newKey").value = "";
  $("newKey").type = "password";
  note(`${PROVIDER_LABEL[res.provider]} key added.`);
});

function ago(time) {
  const s = Math.round((Date.now() - time) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(time).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function el(tag, props = {}, children = []) {
  const node = Object.assign(document.createElement(tag), props);
  for (const child of [].concat(children)) node.append(child);
  return node;
}

// Providers of the saved keys, so switching to "Only these" can ask Chrome for
// them again without first waiting on storage.
let keyProviders = [];

async function renderKeys() {
  const { aiKeys: keys = [], aiPreferredProvider: preferred = null } = await chrome.storage.local.get(["aiKeys", "aiPreferredProvider"]);
  const { aiJudge } = await chrome.storage.sync.get(DEFAULTS);
  keyProviders = keys.map((k) => k.provider);
  const reachable = Object.fromEntries(await Promise.all(Object.entries(AI_ORIGINS).map(async ([p, o]) => [p, await allowed([o])])));
  // A key Chrome won't let the extension reach right now isn't used, even if
  // its last check passed.
  const working = keys.filter((k) => k.status === "ok" && k.defaultModel && reachable[k.provider]);
  // With AI off (the switch above), no key is asked.
  const inUse = aiJudge ? working.find((k) => k.provider === preferred) || working[0] : null;
  $("aiSummary").textContent = !aiJudge
    ? keys.length
      ? "AI is off, so no key is asked."
      : ""
    : inUse
    ? `Asking ${PROVIDER_LABEL[inUse.provider]} (${inUse.preferredModel || inUse.defaultModel}). Each check sends only the text that appeared after the sign-in or sign-up, usually just the error (at most 1,500 characters): a small fraction of a cent.`
    : keys.length
      ? "No key is working, so the extension falls back to Chrome's on-device AI or a keyword check."
      : "";
  $("keyList").replaceChildren(
    ...keys.map((k) => {
      const ok = k.status === "ok";
      const model = k.preferredModel || k.defaultModel;
      const head = el("div", { className: "key-head" }, [
        el("span", { className: "key-name", textContent: PROVIDER_LABEL[k.provider] }),
        el("span", { className: "key-hint", textContent: `···· ${k.keyHint}` }),
      ]);
      if (k === inUse) head.append(el("span", { className: "key-badge", textContent: "In use" }));

      const status = el("div", {
        className: "key-status",
        textContent: !reachable[k.provider]
          ? `Chrome hasn't allowed the extension to reach ${PROVIDER_LABEL[k.provider]}. Re-check to allow it.`
          : ok ? `Working · ${model} · checked ${ago(k.checkedAt)}` : `Failing: ${k.lastError} · checked ${ago(k.checkedAt)}`,
      });

      // What the key does, on the real error that started all this.
      const sample = el("div", { className: "key-sample" });
      if (ok && k.sampleVerdict !== null) {
        sample.append(
          "Read ",
          el("q", { textContent: "…does not correspond to a registered user." }),
          k.sampleVerdict ? " as: create an account." : " as: not a rejected sign-in. A different model may do better."
        );
      }

      const select = el("select", { ariaLabel: `${PROVIDER_LABEL[k.provider]} model` }, [
        el("option", { value: "", textContent: `Cheapest that works (${k.defaultModel || "none yet"})` }),
        ...k.models.slice(0, 40).map((m) => el("option", { value: m, textContent: m })),
      ]);
      select.value = k.preferredModel || "";
      select.disabled = !k.models.length;
      select.addEventListener("change", () => ask({ type: "aiSetModel", id: k.id, model: select.value || null }));

      const recheck = el("button", { type: "button", textContent: "Re-check" });
      recheck.addEventListener("click", async () => {
        if (!(await request([AI_ORIGINS[k.provider]]))) return stamp("Chrome didn't allow it");
        recheck.disabled = true;
        recheck.textContent = "Checking…";
        await ask({ type: "aiRecheck", id: k.id });
      });
      const remove = el("button", { type: "button", className: "text danger", textContent: "Remove" });
      remove.addEventListener("click", () => {
        if (confirm(`Remove the ${PROVIDER_LABEL[k.provider]} key ending ${k.keyHint}?`)) ask({ type: "aiRemove", id: k.id });
      });
      const controls = el("div", { className: "key-controls" }, [select]);
      if (working.includes(k) && working.length > 1 && k !== inUse) {
        const first = el("button", { type: "button", textContent: "Use first" });
        first.addEventListener("click", () => ask({ type: "aiUseFirst", provider: k.provider }));
        controls.append(first);
      }
      controls.append(recheck, remove);

      return el("div", { className: `key${ok && reachable[k.provider] ? "" : " failing"}` }, [
        el("div", { className: "key-mono", textContent: PROVIDER_LABEL[k.provider][0], ariaHidden: "true" }),
        head,
        status,
        sample,
        controls,
      ]);
    })
  );
}
renderKeys();

// --- Chrome's on-device model (used when there's no working key) -------------

const ON_DEVICE = {
  available: "Chrome's on-device AI is ready and is used when no key works.",
  downloadable: "Chrome's on-device AI isn't downloaded yet (a few GB). Without it or a key, a keyword check is used.",
  downloading: "Chrome is downloading its on-device AI…",
  unavailable: "This Chrome has no on-device AI. Without a key, a keyword check is used.",
};

async function showOnDevice() {
  const state = typeof LanguageModel === "undefined" ? "unavailable" : await LanguageModel.availability(ON_DEVICE_LANGUAGES);
  const { aiJudge } = await chrome.storage.sync.get(DEFAULTS);
  $("onDevice").textContent =
    state === "available" && !aiJudge ? "Chrome's on-device AI is ready; it's used when AI is on and no key works." : ON_DEVICE[state] || ON_DEVICE.unavailable;
  $("onDeviceDownload").hidden = state !== "downloadable";
}
showOnDevice();

$("onDeviceDownload").addEventListener("click", async () => {
  $("onDeviceDownload").hidden = true;
  try {
    const session = await LanguageModel.create({
      ...ON_DEVICE_LANGUAGES,
      monitor: (m) =>
        m.addEventListener("downloadprogress", (e) => {
          $("onDevice").textContent = `Downloading Chrome's on-device AI… ${Math.round(e.loaded * 100)}%`;
        }),
    });
    session.destroy();
  } catch (err) {
    $("onDevice").textContent = `Download failed: ${err.message}`;
    return;
  }
  showOnDevice();
});
