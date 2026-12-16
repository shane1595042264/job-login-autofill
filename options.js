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
  document.title = `${view.dataset.title} · Job Login Auto-Fill`;
}
window.addEventListener("hashchange", showView);
$("version").textContent = `Version ${chrome.runtime.getManifest().version}`;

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

function parseSites(text) {
  return text
    .split("\n")
    .map((s) => s.trim().replace(/^https?:\/\//, "").replace(/\/.*$/, ""))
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
  // New users start with the narrow choices; someone already using the
  // extension sees the settings they have.
  $("startGmail").checked = setup.hasLogin && data.autoCode;
  document.querySelector(`input[name="startSiteMode"][value="${setup.hasLogin ? data.siteMode : "allow"}"]`).checked = true;
  showView();
})();

$("agree").addEventListener("click", async () => {
  const siteMode = document.querySelector('input[name="startSiteMode"]:checked').value;
  const autoCode = $("startGmail").checked;
  await chrome.storage.sync.set({ siteMode, autoCode });
  const res = await ask({ type: "giveConsent" });
  if (res.error) return stamp(res.error);
  $("autoCode").checked = autoCode;
  document.querySelector(`input[name="siteMode"][value="${siteMode}"]`).checked = true;
  showSiteList();
  consented = true;
  history.replaceState(null, "", "#account");
  showView();
  window.scrollTo(0, 0);
  if (!$("email").value) $("email").focus();
});

for (const id of ACCOUNT_FIELDS) $(id).addEventListener("input", debounced(() => saveAccountField(id)));
$("codeEmail").addEventListener("input", debounced(() => save({ codeEmail: $("codeEmail").value.trim() })));
$("email").addEventListener("input", () => showScope($("email").value.trim()));
for (const id of SWITCHES) $(id).addEventListener("change", () => save({ [id]: $(id).checked }));
for (const radio of document.querySelectorAll('input[name="mode"]')) {
  radio.addEventListener("change", () => save({ mode: radio.value }));
}
for (const radio of document.querySelectorAll('input[name="siteMode"]')) {
  radio.addEventListener("change", () => {
    showSiteList();
    save({ siteMode: radio.value });
  });
}
$("blockedSites").addEventListener("input", debounced(() => save({ blockedSites: parseSites($("blockedSites").value) })));
$("sites").addEventListener("input", debounced(() => save({ sites: parseSites($("sites").value) })));

// Keep the lists current if the popup's Exclude button changes them meanwhile.
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "sync") {
    if (changes.blockedSites && document.activeElement !== $("blockedSites")) $("blockedSites").value = changes.blockedSites.newValue.join("\n");
    if (changes.sites && document.activeElement !== $("sites")) $("sites").value = changes.sites.newValue.join("\n");
  }
  if (area === "local" && (changes.aiKeys || changes.aiPreferredProvider)) renderKeys();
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

async function renderKeys() {
  const { aiKeys: keys = [], aiPreferredProvider: preferred = null } = await chrome.storage.local.get(["aiKeys", "aiPreferredProvider"]);
  const working = keys.filter((k) => k.status === "ok" && k.defaultModel);
  const inUse = working.find((k) => k.provider === preferred) || working[0];
  $("aiSummary").textContent = inUse
    ? `Asking ${PROVIDER_LABEL[inUse.provider]} (${inUse.preferredModel || inUse.defaultModel}). Each check sends only the new error text, a few dozen tokens: a small fraction of a cent.`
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
        textContent: ok ? `Working · ${model} · checked ${ago(k.checkedAt)}` : `Failing: ${k.lastError} · checked ${ago(k.checkedAt)}`,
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
        recheck.disabled = true;
        recheck.textContent = "Checking…";
        await ask({ type: "aiRecheck", id: k.id });
      });
      const remove = el("button", { type: "button", className: "text danger", textContent: "Remove" });
      remove.addEventListener("click", () => {
        if (confirm(`Remove the ${PROVIDER_LABEL[k.provider]} key ending ${k.keyHint}?`)) ask({ type: "aiRemove", id: k.id });
      });
      const controls = el("div", { className: "key-controls" }, [select]);
      if (ok && working.length > 1 && k !== inUse) {
        const first = el("button", { type: "button", textContent: "Use first" });
        first.addEventListener("click", () => ask({ type: "aiUseFirst", provider: k.provider }));
        controls.append(first);
      }
      controls.append(recheck, remove);

      return el("div", { className: `key${ok ? "" : " failing"}` }, [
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
  $("onDevice").textContent = ON_DEVICE[state] || ON_DEVICE.unavailable;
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
