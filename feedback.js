"use strict";

// The feedback window: what the user types becomes a ticket on the developer's Jira
// board (server/feedback.mjs). Pictures come from pasting, dragging a file in,
// choosing a file, a picture of the page they were on, or, if they turn it on,
// an offer of each screenshot they copy. Nothing is sent until they press Send.

const $ = (id) => document.getElementById(id);

const params = new URLSearchParams(location.search);
const sourceTab = Number(params.get("tab")) || null;
const sourceWindow = Number(params.get("window")) || null;
const site = /^[a-z0-9.-]{1,253}$/i.test(params.get("site") || "") ? params.get("site").toLowerCase() : "";
let includeSite = !!site;

const MAX_PICTURES = 5;
const MAX_EDGE = 2000; // pixels on the long side
const MAX_BYTES = 2.4 * 1024 * 1024; // per picture, so five fit under the server's limit
const DRAFT = "feedbackDraft";
const SEEN = "feedbackSeen";
const CLIPBOARD = { permissions: ["clipboardRead"] };

const version = chrome.runtime.getManifest().version;
const isMac = /mac/i.test(navigator.userAgentData?.platform || navigator.platform);
const browser = (() => {
  const brands = navigator.userAgentData?.brands || [];
  const b = brands.find((x) => !/not.?a.?brand|chromium/i.test(x.brand)) || brands.find((x) => /chromium/i.test(x.brand));
  const platform = navigator.userAgentData?.platform || (isMac ? "macOS" : "");
  return [b ? `${b.brand} ${b.version}` : "Chrome", platform && `on ${platform}`].filter(Boolean).join(" ");
})();

const pictures = []; // {url, hash}
let seen = new Set(); // clipboard pictures already added or turned down (hashes)
let offered = null; // {blob, hash, url} while the screenshot offer shows
let viewerOpener = null; // the picture shown full size, to give focus back to
let watching = false;
let sending = false;

// --- Status line --------------------------------------------------------------

function say(text, error = false) {
  $("status").textContent = text;
  $("status").className = "note" + (error ? " error" : "");
  // With pictures and a screenshot offer showing, this line can end up below
  // the bottom of the window. Scroll so it can be seen.
  if (text) $("status").scrollIntoView({ block: "nearest" });
}

// --- Pictures -----------------------------------------------------------------

async function hashOf(blob) {
  const digest = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
  return [...new Uint8Array(digest).slice(0, 16)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const dataUrl = (blob) =>
  new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });

// Shrinks big pictures so five of them fit in one message: at most 2000 pixels
// on the long side, PNG if that's small enough, otherwise JPEG.
async function shrink(blob) {
  if (!/^image\/(png|jpeg|gif|webp)$/.test(blob.type)) throw new Error("Only PNG, JPEG, GIF and WebP pictures can be added.");
  const bitmap = await createImageBitmap(blob).catch(() => null);
  if (!bitmap) throw new Error("That picture couldn't be opened.");
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  // JPEG and WebP files often carry camera metadata (EXIF), such as where a
  // photo was taken: redraw them so only the pixels are sent.
  if (scale === 1 && blob.size <= MAX_BYTES && /^image\/(png|gif)$/.test(blob.type)) {
    bitmap.close();
    return blob;
  }
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = new OffscreenCanvas(w, h);
  const ctx = canvas.getContext("2d");
  ctx.drawImage(bitmap, 0, 0, w, h);
  let out = await canvas.convertToBlob({ type: "image/png" });
  for (const quality of [0.88, 0.75, 0.6]) {
    if (out.size <= MAX_BYTES) break;
    // JPEG has no transparency: put the picture on white first.
    ctx.globalCompositeOperation = "destination-over";
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = "source-over";
    out = await canvas.convertToBlob({ type: "image/jpeg", quality });
  }
  bitmap.close();
  if (out.size > MAX_BYTES) throw new Error("That picture is too big, even shrunk. Crop it and try again.");
  return out;
}

async function addPicture(blob, hash) {
  if (pictures.length >= MAX_PICTURES) return say(`${MAX_PICTURES} pictures at most. Remove one to add another.`, true);
  hash ||= await hashOf(blob);
  if (pictures.some((p) => p.hash === hash)) return say("That picture is already added.");
  const url = await dataUrl(await shrink(blob));
  pictures.push({ url, hash });
  remember(hash);
  renderPictures();
  say("");
}

async function addFiles(files) {
  for (const file of files) {
    try {
      await addPicture(file);
    } catch (err) {
      say(err.message, true);
    }
  }
}

function renderPictures() {
  const box = $("pics");
  box.textContent = "";
  pictures.forEach((p, i) => {
    const div = document.createElement("div");
    div.className = "pic";
    const img = document.createElement("img");
    img.src = p.url;
    img.alt = `Picture ${i + 1}`;
    img.dataset.hash = p.hash;
    viewable(img, `Picture ${i + 1}`, `View picture ${i + 1} full size`);
    // A paste can finish while a picture is open full size and redraw these:
    // focus then goes back to its new thumbnail.
    if (viewerOpener?.dataset.hash === p.hash) viewerOpener = img;
    // The remove button isn't inside the picture, so pressing it never opens it.
    const remove = document.createElement("button");
    remove.type = "button";
    remove.textContent = "×";
    remove.title = "Remove";
    remove.setAttribute("aria-label", `Remove picture ${i + 1}`);
    remove.addEventListener("click", () => {
      pictures.splice(i, 1);
      renderPictures();
    });
    div.append(img, remove);
    box.append(div);
  });
  const full = pictures.length >= MAX_PICTURES;
  $("dropHint").hidden = full;
  $("pagePic").disabled = full;
}

// --- Seeing a picture full size ---------------------------------------------------
// Thumbnails are too small to check, so a picture opens as wide as the window
// allows, to see what it shows before it's sent.

// A picture opens with a click, or with Enter or Space once Tab reaches it.
function viewable(img, title, label) {
  img.tabIndex = 0;
  img.setAttribute("role", "button");
  img.setAttribute("aria-label", label);
  img.title = "View full size";
  img.addEventListener("click", () => openViewer(img, title));
  img.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    // Space would scroll the page, and Enter would go on to press Close.
    e.preventDefault();
    openViewer(img, title);
  });
}

function openViewer(img, title) {
  if (!img.getAttribute("src")) return;
  viewerOpener = img;
  $("viewerTitle").textContent = title;
  $("viewerImg").alt = title;
  $("viewerImg").src = img.src;
  $("viewer").showModal();
}

$("viewerClose").addEventListener("click", () => $("viewer").close());
// Escape and a click outside close it too. Focus goes back to the picture,
// and the full-size copy is let go.
$("viewer").addEventListener("close", () => {
  $("viewerImg").removeAttribute("src");
  viewerOpener?.focus();
  viewerOpener = null;
});

// Pasting: pictures go in the list, text goes in the box as usual.
document.addEventListener("paste", (e) => {
  const files = [...(e.clipboardData?.files || [])].filter((f) => f.type.startsWith("image/"));
  if (!files.length) return;
  e.preventDefault();
  addFiles(files);
});

// Dragging: a file (or a Mac screenshot's thumbnail) dropped anywhere here.
const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes("Files");
let dragDepth = 0;
document.addEventListener("dragenter", (e) => {
  if (!hasFiles(e)) return;
  dragDepth++;
  $("drop").classList.add("over");
});
document.addEventListener("dragleave", (e) => {
  if (!hasFiles(e)) return;
  if (--dragDepth <= 0) {
    dragDepth = 0;
    $("drop").classList.remove("over");
  }
});
document.addEventListener("dragover", (e) => {
  if (hasFiles(e)) e.preventDefault();
});
document.addEventListener("drop", (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  dragDepth = 0;
  $("drop").classList.remove("over");
  addFiles([...e.dataTransfer.files].filter((f) => f.type.startsWith("image/")));
});

$("choose").addEventListener("click", () => $("file").click());
$("file").addEventListener("change", () => {
  addFiles([...$("file").files]);
  $("file").value = "";
});

// A picture of the tab feedback was opened from. Chrome allows it because the
// user clicked the extension's button on that tab; only the visible part is taken.
$("pagePic").addEventListener("click", async () => {
  try {
    const tab = await chrome.tabs.get(sourceTab);
    if (!tab.active) return say("Switch back to the tab you were on, then try again.", true);
    const url = await chrome.tabs.captureVisibleTab(sourceWindow, { format: "png" });
    await addPicture(await (await fetch(url)).blob());
  } catch {
    say("Chrome wouldn't take a picture of that page. Take a screenshot and paste it here instead.", true);
  }
});

// --- Screenshots the user copies --------------------------------------------------
// With the user's OK (Chrome's clipboardRead permission), each time they come back to
// this window it checks whether the clipboard holds a picture it hasn't offered
// yet, and asks before adding it. It never reads copied text.

async function remember(hash) {
  seen.add(hash);
  await chrome.storage.session.set({ [SEEN]: [...seen].slice(-50) }).catch(() => {});
}

async function checkClipboard() {
  if (!watching || offered || sending || !$("done").hidden || pictures.length >= MAX_PICTURES || !document.hasFocus()) return;
  let items;
  try {
    items = await navigator.clipboard.read();
  } catch {
    return; // nothing readable, or Chrome said no
  }
  for (const item of items) {
    const type = item.types.find((t) => /^image\/(png|jpeg|gif|webp)$/.test(t));
    if (!type) continue;
    const blob = await item.getType(type);
    const hash = await hashOf(blob);
    if (seen.has(hash) || offered) return;
    offered = { blob, hash, url: URL.createObjectURL(blob) };
    $("offerImg").src = offered.url;
    $("offer").hidden = false;
    $("offerYes").focus();
    return;
  }
}

function closeOffer() {
  if (offered) URL.revokeObjectURL(offered.url);
  offered = null;
  $("offer").hidden = true;
  $("offerImg").removeAttribute("src");
}

viewable($("offerImg"), "The screenshot you took", "View the screenshot full size");
$("offerYes").addEventListener("click", async () => {
  if (!offered) return;
  const { blob, hash } = offered;
  closeOffer();
  try {
    await addPicture(blob, hash);
  } catch (err) {
    say(err.message, true);
  }
  $("text").focus();
});
$("offerNo").addEventListener("click", () => {
  if (!offered) return;
  remember(offered.hash);
  closeOffer();
  $("text").focus();
});

window.addEventListener("focus", checkClipboard);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) checkClipboard();
});

function renderWatch() {
  $("watchOff").hidden = watching;
  $("watchOnNote").hidden = !watching;
}

$("watchOn").addEventListener("click", async () => {
  watching = await chrome.permissions.request(CLIPBOARD).catch(() => false);
  renderWatch();
  if (watching) checkClipboard();
  else say("Chrome didn't allow it. You can still paste screenshots.", true);
});
$("watchStop").addEventListener("click", async () => {
  await chrome.permissions.remove(CLIPBOARD).catch(() => {});
  watching = false;
  closeOffer();
  renderWatch();
});

// --- What's sent with it ----------------------------------------------------------

function renderContext() {
  const box = $("context");
  const withSite = site && includeSite;
  box.textContent = `Sent with it: the extension's version (${version}) and your browser (${browser})`;
  box.append(withSite ? `, and the site you were on (${site}).` : ".");
  // The IP address isn't part of the message, but the server sees it anyway.
  box.append(" The server also sees your IP address (see What happens to it).");
  if (withSite) {
    // The button goes last, so it doesn't split the two sentences.
    const leave = document.createElement("button");
    leave.type = "button";
    leave.className = "text link";
    leave.textContent = "Leave the site out";
    leave.addEventListener("click", () => {
      includeSite = false;
      renderContext();
    });
    box.append(" ", leave);
  }
}

// --- Sending ----------------------------------------------------------------------

async function send() {
  if (sending) return;
  const text = $("text").value.trim();
  if (!text) {
    say("Write what happened first.", true);
    return $("text").focus();
  }
  sending = true;
  $("send").disabled = true;
  $("send").textContent = "Sending…";
  say("");
  try {
    const res = await fetch(FEEDBACK_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, pictures: pictures.map((p) => p.url), version, browser, site: includeSite ? site : "" }),
      signal: AbortSignal.timeout(60_000),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok || !body.key) throw new Error(body.error || `The server answered ${res.status}. Try again in a minute.`);
    await chrome.storage.session.remove(DRAFT).catch(() => {});
    closeOffer();
    $("form").hidden = true;
    $("done").hidden = false;
    $("doneTitle").textContent = "Sent. Thank you!";
    $("doneNote").textContent =
      `It's filed as ${body.key}.` + (body.attached < body.pictures ? " The pictures didn't go through, so send them again if they matter." : "");
    $("close").focus();
  } catch (err) {
    const message =
      err.name === "TimeoutError" ? "That took too long. Check your connection and try again."
      : err instanceof TypeError ? "Couldn't reach the server. Check your connection and try again."
      : err.message;
    say(message, true);
  } finally {
    sending = false;
    $("send").disabled = false;
    $("send").textContent = "Send";
  }
}

$("send").addEventListener("click", send);
$("text").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
    e.preventDefault();
    send();
  }
});
$("close").addEventListener("click", () => window.close());
$("again").addEventListener("click", () => {
  $("text").value = "";
  pictures.length = 0;
  renderPictures();
  $("done").hidden = true;
  $("form").hidden = false;
  $("text").focus();
});

// What's written is kept while the window is open or reopened, until Chrome closes.
let draftTimer;
$("text").addEventListener("input", () => {
  clearTimeout(draftTimer);
  draftTimer = setTimeout(() => chrome.storage.session.set({ [DRAFT]: $("text").value }).catch(() => {}), 300);
});

// --- Start ------------------------------------------------------------------------

(async () => {
  $("pasteKeys").textContent = isMac ? "⌘V" : "Ctrl+V";
  $("shotKeys").textContent = isMac
    ? "On a Mac, hold Control too (Control+Shift+Command+4) to copy a screenshot."
    : "On Windows, Windows+Shift+S copies a screenshot.";
  $("privacy").href = `${PRIVACY_URL}#feedback-you-send`;
  $("pagePic").hidden = !(sourceTab && sourceWindow);
  renderContext();
  renderPictures();
  const stored = await chrome.storage.session.get([DRAFT, SEEN]).catch(() => ({}));
  if (stored[DRAFT] && !$("text").value) $("text").value = stored[DRAFT];
  seen = new Set(stored[SEEN] || []);
  watching = await chrome.permissions.contains(CLIPBOARD).catch(() => false);
  renderWatch();
  $("text").focus();
  checkClipboard();
})();
