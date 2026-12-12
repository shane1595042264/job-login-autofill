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

// Message the background worker. cb gets its reply, or null if it can't be reached.
function sendToBackground(msg, cb) {
  if (!extensionAlive()) return cb(null);
  try {
    chrome.runtime.sendMessage(msg, (res) => cb(chrome.runtime?.lastError ? null : res));
  } catch {
    cb(null);
  }
}

// Ask the background worker to find this site's verification email in Gmail
// and open its link in this tab. cb gets {found, opened} or null.
function requestVerification({ since, from, waitMs }, cb) {
  if (!config.autoCode) return cb(null);
  const linkHost = location.hostname.split(".").slice(-2).join(".");
  sendToBackground({ type: "verifyEmail", since, from, linkHost, waitMs }, cb);
}

function isVisible(el) {
  return !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden";
}
