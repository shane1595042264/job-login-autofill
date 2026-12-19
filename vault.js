"use strict";

// The login and AI keys, encrypted on this computer. They sit in
// chrome.storage.local as AES-GCM ciphertext; the encryption key is in the
// extension's own IndexedDB, marked non-extractable, so no code (ours included)
// can read the key itself out. Only the background worker opens the vault:
// pages get the login through its "getAccount" message.

const VAULT_DB = "vault";
const VAULT_STORE = "keys";
const VAULT_KEY_ID = "main";

function vaultDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(VAULT_DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(VAULT_STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function vaultRequest(db, mode, run) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(VAULT_STORE, mode);
    const req = run(tx.objectStore(VAULT_STORE));
    tx.oncomplete = () => resolve(req.result);
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
}

async function openVaultKey() {
  const db = await vaultDb();
  try {
    const saved = await vaultRequest(db, "readonly", (store) => store.get(VAULT_KEY_ID));
    if (saved) return saved;
    const fresh = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
    await vaultRequest(db, "readwrite", (store) => store.put(fresh, VAULT_KEY_ID));
    return fresh;
  } finally {
    db.close();
  }
}

let vaultKey = null; // promise, so two callers at startup can't make two keys
function getVaultKey() {
  vaultKey ||= openVaultKey().catch((err) => {
    vaultKey = null;
    throw err;
  });
  return vaultKey;
}

const toBase64 = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const fromBase64 = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

// Any JSON value -> {iv, data}.
async function seal(value) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await getVaultKey(), new TextEncoder().encode(JSON.stringify(value)));
  return { iv: toBase64(iv), data: toBase64(data) };
}

// The value, or null if it was sealed with a key that's gone (say, a Chrome
// profile copied without it): it can never be read again, so act as if unset.
// Trouble opening the key store throws instead, so nothing gets overwritten.
async function unseal(sealed) {
  const key = await getVaultKey();
  try {
    const data = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromBase64(sealed.iv) }, key, fromBase64(sealed.data));
    return JSON.parse(new TextDecoder().decode(data));
  } catch {
    return null;
  }
}

// --- The login and sign-up details -------------------------------------------

async function loadAccount() {
  const { account } = await chrome.storage.local.get("account");
  return { ...ACCOUNT_DEFAULTS, ...(account && (await unseal(account))) };
}

// Saves run one at a time, so two fields typed quickly can't undo each other.
let accountQueue = Promise.resolve();
function saveAccount(patch) {
  const known = Object.fromEntries(Object.entries(patch).filter(([k]) => k in ACCOUNT_DEFAULTS));
  const run = accountQueue.then(async () => {
    await chrome.storage.local.set({ account: await seal({ ...(await loadAccount()), ...known }) });
  });
  accountQueue = run.catch(() => {});
  return run;
}

// Versions before 3.1.0 kept the login unencrypted in synced settings. Move it
// here, and remove the old copy only once the new one reads back correctly.
async function moveOldAccount() {
  const old = await chrome.storage.sync.get(Object.keys(ACCOUNT_DEFAULTS));
  if (!Object.keys(old).length) return;
  const { account } = await chrome.storage.local.get("account");
  if (!account) {
    await saveAccount(old);
    const moved = await loadAccount();
    if (Object.keys(old).some((k) => moved[k] !== old[k])) throw new Error("The saved login didn't survive the move.");
  }
  await chrome.storage.sync.remove(Object.keys(old));
}

// --- Consent -----------------------------------------------------------------

// Nothing is filled or read until the user agrees on the settings page. Raise
// the number when the extension starts using data in a new way, to ask again.
// 2: feedback to the developer (3.2.0).
const CONSENT_VERSION = 2;

async function hasConsent() {
  const { consent } = await chrome.storage.local.get("consent");
  return consent?.version === CONSENT_VERSION;
}

const giveConsent = () => chrome.storage.local.set({ consent: { version: CONSENT_VERSION, at: Date.now() } });
