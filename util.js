"use strict";

// Many login pages re-render the form right after it first appears, which
// swallows an early click. Submits wait until nothing new was filled for this long.
const SUBMIT_DELAY_MS = 1000;

let config = null;

// Each file in sites/ registers itself here. A site either takes over the page
// completely (tick) or adds hints to the generic login filler (buttons, codeFrom).
const SITES = [];
function registerSite(site) {
  SITES.push(site);
}

// setReactValue is adapted from Workday Account Creation Auto-Fill
// (github.com/tekwarts/workday-autofill-registrtion, MIT License), which this
// extension started from.
const nativeInputValueSetter = Object.getOwnPropertyDescriptor(
  HTMLInputElement.prototype,
  "value"
).set;

// Set the value in a way React/Angular forms notice, not just the DOM.
function setReactValue(el, value) {
  if (!el) return;
  el.focus();
  nativeInputValueSetter.call(el, value);
  for (const type of ["input", "change", "blur"]) {
    el.dispatchEvent(new Event(type, { bubbles: true, cancelable: true }));
  }
}

// Reloading or updating the extension leaves the copy of this script already in
// open tabs running, but cut off: chrome.runtime is gone from under it.
function extensionAlive() {
  return !!chrome.runtime?.id;
}

// For a page inside a frame, the site of the page around it all.
const SITE_AROUND = [...(location.ancestorOrigins || [])].pop();

// Message the background worker. cb gets its reply, or null if it can't be reached.
function sendToBackground(msg, cb) {
  if (!extensionAlive()) return cb(null);
  try {
    chrome.runtime.sendMessage(msg, (res) => cb(chrome.runtime?.lastError ? null : res));
  } catch {
    cb(null);
  }
}

// Ask the background worker to find this site's verification email in Gmail.
// The worker works out from this page's address which senders and which links
// count; this page opens the link itself. cb gets {found, link}, {found,
// stopped: true}, {found} or null (an {error} reply counts as not found). It
// asks over a port, so the worker stops looking once this page goes away.
function requestVerification({ since, from, waitMs }, cb) {
  if (!config.autoCode || !extensionAlive()) return cb(null);
  let done = false;
  const finish = (res) => {
    if (done) return;
    done = true;
    try {
      port.disconnect();
    } catch {}
    cb(res?.error ? { found: false } : res);
  };
  let port;
  try {
    port = chrome.runtime.connect({ name: "verifyEmail" });
    port.onMessage.addListener(finish);
    port.onDisconnect.addListener(() => finish(null));
    port.postMessage({ type: "verifyEmail", since, from, waitMs });
  } catch {
    finish(null);
  }
}

function isVisible(el) {
  return !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden";
}
