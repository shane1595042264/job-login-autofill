"use strict";

// Login filler for any allowed site: finds email / password / name / phone /
// country / code fields, fills them, and clicks the form's Continue / Sign in /
// Create account button. It only submits when every visible field in the form
// is one it recognizes, so it won't click through real application pages.
const Generic = (() => {
  const PHONE_RE = /phone|mobile|cell/i;
  // Order matters: the first rule that matches a field wins.
  const FIELD_RULES = [
    ["code", /otp|verif|one.?time|code/i], // emailed verification codes
    ["password", /pass(word)?|pwd/i],
    ["firstName", /given|first.?name|fname/i],
    ["lastName", /family|last.?name|surname|lname/i],
    ["phone", PHONE_RE],
    ["email", /e-?mail|user.?name|user.?id|login/i],
  ];
  // ZIP, postal, promo, gift card, referral and invitation codes, a phone's
  // country or area code, a card's security code (CVC) and job codes say "code"
  // too but aren't emailed verification codes.
  const NOT_A_CODE_RE = /postal|post.?code|zip|promo|coupon|discount|voucher|gift.?(card|code)|referral|invit\w*.?code|(country|area|dial(l?ing)?|calling|phone).?code|country\W+(phone|calling|dial\w*)\W+code|cvc|cvv|card\W*(security\W*)?code|(job|req\w*|position).?code/i;
  // A whole phone number: "Mobile phone (with country code)", "Phone number, including area code".
  const WITH_CODE_RE = /(with|incl\w*)[^)]*(country|area).?code/i;
  const COUNTRY_RE = /country|region/i; // dropdowns: country, or country calling code
  // Email and password are filled on any form (unless disabled) and refilled if
  // cleared; other kinds are filled once, and only on login/sign-up steps.
  const REFILL_KINDS = new Set(["email", "password"]);
  const IGNORED_TYPES = /^(hidden|submit|button|reset|image|file|checkbox|radio|search|range|color)$/;
  const HONEYPOT_RE = /beecatcher|honeypot/i;
  const SUBMIT_TEXT_RE = /^(continue|next|sign ?in|log ?in|create (an )?account|register|submit|proceed|verify)\b/i;
  const SKIP_TEXT_RE = /google|linkedin|apple|facebook|microsoft|indeed|github|forgot|cancel|back|reset|show|hide|resend|new code/i;
  const OTHER_CONTROLS = 'textarea, input[type="radio"], input[type="file"]';
  const SUBMIT_MEMORY_KEY = "jobLoginAutofill.submitted";
  const SUBMIT_MEMORY_MS = 10 * 60 * 1000;
  const LOGIN_PAGE_RE = /log.?in|sign.?in|sign.?up|register|create.?(an.?)?account|auth|candidate/i;
  // "Invalid email address or password", "The password you entered is incorrect", ...
  const LOGIN_FAILED_RE =
    /(invalid|incorrect|wrong|not (valid|correct|recogni[sz]ed)|unrecogni[sz]ed|do(es)?n.?t match|unable to (sign|log) ?in|could not (sign|log) ?in)[^.!]{0,80}(e-?mail|password|credential|login|user ?name|account)|(e-?mail|password|credentials?|user ?name)[^.!]{0,60}(invalid|incorrect|wrong|not (valid|correct|recogni[sz]ed))|(log ?in|sign ?in) (failed|unsuccessful)|account (might be|is) locked|does not correspond to a registered|not (a )?registered (user|account|candidate)|no (such )?(account|user) (found|exists|with)|(account|user)[^.!]{0,40}(not found|does ?n.?t exist|not exist)/i;
  // Without on-device AI, any new text after a rejected login that sounds
  // negative counts as "login failed".
  const FAILURE_HINT_RE = /\b(not|cannot|can.?t|unable|invalid|incorrect|wrong|error|fail(ed|ure)?|unknown|does ?n.?t|did ?n.?t|could ?n.?t|unsuccessful|no account|unrecogni[sz]ed)\b/i;
  const PAGE_TEXT_KEY = "jobLoginAutofill.textBeforeLogin";
  const LOGIN_SETTLE_MS = 1500;
  const CREATE_LINK_RE = /^(create (an |a |your |new )?(account|profile)|register( now| here)?|sign ?up( now)?|new (user|candidate)|join( now)?)\b/i;
  const FALLBACK_STEP = "fallback:create-account";
  // The code email can land a little before the code field renders.
  const CODE_LOOKBACK_MS = 2 * 60 * 1000;

  let site = null;
  const filled = new WeakSet();
  const handledControls = new WeakSet();
  const codes = new WeakMap(); // code input -> code fetched from Gmail
  const codeRequested = new WeakSet();
  const submittedSteps = new Set(); // one submit per step, so a failed login doesn't loop
  let pendingStep = null;
  let submitTimer = null;
  const verdicts = new Map(); // new page text -> true/false/"pending", from the background AI check

  function describe(el) {
    const label = el.id && document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
    return [el.id, el.name, el.autocomplete, el.getAttribute("aria-label"), el.placeholder, label?.textContent]
      .filter(Boolean)
      .join(" ");
  }

  function classify(el) {
    if (handledBySite(el)) return "site";
    const text = describe(el);
    if (el.tagName === "SELECT") return COUNTRY_RE.test(text) ? "country" : null;
    if (el.type === "password") return /otp|one.?time|verification|passcode/i.test(text) ? "code" : "password";
    for (const [kind, re] of FIELD_RULES) {
      if (!re.test(text)) continue;
      // Not a verification code: left unknown, so it isn't filled and the form
      // isn't submitted. A separate area-code box isn't given the whole phone number.
      if (kind === "code" && NOT_A_CODE_RE.test(text)) return PHONE_RE.test(text) && WITH_CODE_RE.test(text) ? "phone" : null;
      return kind;
    }
    if (el.type === "email") return "email";
    if (el.type === "tel") return "phone";
    return null;
  }

  function valueFor(el, kind) {
    if (kind === "code") return codes.get(el);
    if (kind === "country") return countryOption(el)?.value;
    return {
      email: config.email,
      password: config.password,
      firstName: config.firstName,
      lastName: config.lastName,
      phone: config.phone,
    }[kind];
  }

  // Options look like "United States" or "United States (+1)"; prefer exact names
  // so "United States" doesn't pick "United States Minor Outlying Islands".
  function countryOption(select) {
    const want = (config.country || "").trim().toLowerCase();
    if (!want) return null;
    const options = [...select.options].map((o) => ({ o, text: o.textContent.trim().toLowerCase() }));
    const hit =
      options.find(({ text }) => text === want) ||
      options.find(({ text }) => text.startsWith(want + " (")) ||
      options.find(({ text }) => text.startsWith(want));
    return hit?.o || null;
  }

  function fill(el, value) {
    if (el.tagName === "SELECT") {
      el.value = value;
      el.dispatchEvent(new Event("change", { bubbles: true }));
    } else {
      setReactValue(el, value);
    }
  }

  function visibleControls() {
    return [...document.querySelectorAll("input, select")].filter(
      (el) => !IGNORED_TYPES.test(el.type) && !HONEYPOT_RE.test(el.name + el.id) && isVisible(el)
    );
  }

  function buttonText(b) {
    return (b.textContent || b.value || b.getAttribute("aria-label") || "").trim();
  }

  function findSubmit(root) {
    // Older career sites (Taleo, ...) use <input type="button"> for Login / Register.
    const buttons = [...root.querySelectorAll('button, input[type="submit"], input[type="button"], [role="button"]')].filter(
      (b) => isVisible(b) && !b.disabled && !SKIP_TEXT_RE.test(buttonText(b))
    );
    return (
      buttons.find((b) => b.type === "submit" && SUBMIT_TEXT_RE.test(buttonText(b))) ||
      buttons.find((b) => SUBMIT_TEXT_RE.test(buttonText(b))) ||
      (root !== document.body && buttons.find((b) => b.type === "submit"))
    );
  }

  function clickSiteButtons() {
    for (const sel of site?.buttons?.() || []) {
      const btn = document.querySelector(sel);
      if (btn && isVisible(btn) && !handledControls.has(btn)) {
        handledControls.add(btn);
        btn.click();
      }
    }
  }

  // Ask the background worker to watch Gmail for the code, then re-run.
  function requestCode(el) {
    if (!config.autoCode || codeRequested.has(el)) return;
    codeRequested.add(el);
    sendToBackground(
      { type: "getCode", since: Date.now() - CODE_LOOKBACK_MS, from: site?.codeFrom || "" },
      (res) => {
        // Gmail, the extension or this site may have been turned off while the worker was waiting.
        if (!res?.code || !config.autoCode || !stillOn()) return;
        codes.set(el, res.code);
        tick(site);
      }
    );
  }

  // Inputs alone don't show the whole form: questions are often radio buttons
  // or text areas (unknown dropdowns are caught as unknown fields), and a form
  // with those isn't a login step.
  function hasOtherControls(root) {
    return [...root.querySelectorAll(OTHER_CONTROLS)].some((el) => isVisible(el) && !handledBySite(el));
  }

  function handledBySite(el) {
    const selectors = [...(site?.checkboxes?.() || []), ...(site?.selects?.() || []).map((s) => s.selector)];
    return selectors.some((sel) => el.matches(sel));
  }

  // Site files can name dropdowns to set, e.g. a required consent choice.
  function chooseSiteSelects() {
    for (const { selector, option } of site?.selects?.() || []) {
      const select = document.querySelector(selector);
      if (!select || !isVisible(select) || select.value || handledControls.has(select)) continue;
      const choice = [...select.options].find((o) => option.test(o.textContent));
      if (!choice) continue;
      handledControls.add(select);
      fill(select, choice.value);
    }
  }

  // submittedSteps is lost when the page reloads, and a page that reloads after
  // a failed submit would then be submitted again forever. Remember submits for
  // this tab in sessionStorage too.
  function submitMemory() {
    try {
      return JSON.parse(sessionStorage.getItem(SUBMIT_MEMORY_KEY) || "{}");
    } catch {
      return {};
    }
  }

  function alreadySubmitted(step) {
    const at = submitMemory()[step];
    return !!at && Date.now() - at < SUBMIT_MEMORY_MS;
  }

  function rememberSubmit(step) {
    try {
      sessionStorage.setItem(SUBMIT_MEMORY_KEY, JSON.stringify({ ...submitMemory(), [step]: Date.now() }));
    } catch {}
  }

  function lastLoginAt() {
    const times = Object.entries(submitMemory())
      .filter(([step]) => step.includes("password"))
      .map(([, at]) => at);
    return Math.max(0, ...times);
  }

  function triedLoginRecently() {
    return Date.now() - lastLoginAt() < SUBMIT_MEMORY_MS;
  }

  // What the page says, line by line. Saved when we submit a sign-in so we can
  // tell afterwards which text is new: the site's answer to that sign-in.
  function pageLines() {
    return document.body.innerText
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l.length >= 3 && l.length <= 400);
  }

  function rememberPageText() {
    try {
      sessionStorage.setItem(PAGE_TEXT_KEY, JSON.stringify(pageLines().slice(0, 400)));
    } catch {}
  }

  function newPageText() {
    let before;
    try {
      before = new Set(JSON.parse(sessionStorage.getItem(PAGE_TEXT_KEY) || "[]"));
    } catch {
      before = new Set();
    }
    return [...new Set(pageLines())].filter((l) => !before.has(l)).join("\n").slice(0, 1500);
  }

  // Did the site reject our sign-in in a way that means "no account yet"? Only
  // text that appeared after the sign-in counts: login pages often say "Not a
  // registered user yet?" all the time. Known wordings are matched directly;
  // anything else goes to Chrome's on-device AI, or, without it, a keyword check.
  // Returns true, false, or null while the AI is still thinking.
  function loginFailed() {
    if (Date.now() - lastLoginAt() < LOGIN_SETTLE_MS) return false; // the site hasn't answered yet
    const text = newPageText();
    if (!text) return false;
    if (LOGIN_FAILED_RE.test(text)) return true;
    if (!verdicts.has(text)) {
      verdicts.set(text, "pending");
      sendToBackground({ type: "judgeLoginError", text }, (res) => {
        const verdict = typeof res?.failed === "boolean" ? res.failed : FAILURE_HINT_RE.test(text);
        verdicts.set(text, verdict);
        if (verdict && stillOn()) tick(site);
      });
    }
    const verdict = verdicts.get(text);
    return verdict === "pending" ? null : verdict;
  }

  // After our sign-in is rejected ("Invalid email address or password"), the
  // account probably doesn't exist yet: click the page's "Create an account"
  // link once. In "Always create account" mode, do that before signing in.
  // Returns true if it clicked.
  function fallBackToCreateAccount() {
    if (config.mode === "signin" || site?.noCreateFallback || alreadySubmitted(FALLBACK_STEP)) return false;
    const passwords = [...document.querySelectorAll('input[type="password"]')].filter(isVisible);
    if (passwords.length !== 1) return false; // sign-up forms have two
    const link = [...document.querySelectorAll('a, button, [role="button"], input[type="button"], input[type="submit"]')].find(
      (el) => isVisible(el) && CREATE_LINK_RE.test(buttonText(el)) && !SKIP_TEXT_RE.test(buttonText(el))
    );
    if (!link) return false;
    if (config.mode !== "create" && !(triedLoginRecently() && loginFailed())) return false;
    rememberSubmit(FALLBACK_STEP);
    link.click();
    return true;
  }

  function looksLikeLogin(root) {
    const heading = (root.querySelector("h1, h2, h3, legend") || document.querySelector("h1, h2"))?.textContent || "";
    return LOGIN_PAGE_RE.test(`${location.pathname} ${document.title} ${heading}`);
  }

  function tickSiteCheckboxes() {
    for (const sel of site?.checkboxes?.() || []) {
      const box = document.querySelector(sel);
      if (box && isVisible(box) && !box.checked && !handledControls.has(box)) {
        handledControls.add(box);
        box.click();
      }
    }
  }

  function handleForm(root, controls) {
    const fields = controls.map((el) => ({ el, kind: classify(el) }));
    // A login step has an email/password field, a verification code, or (like
    // Amazon's "Enter your name" sign-up step) only fields we recognize.
    const isAuthStep = fields.some((f) => ["email", "password", "code"].includes(f.kind)) || fields.every((f) => f.kind);
    if (!isAuthStep) return;

    let filledNew = false;
    for (const { el, kind } of fields) {
      if (kind === "code" && !codes.has(el)) requestCode(el);
      const value = kind && valueFor(el, kind);
      if (!value || el.readOnly || el.disabled) continue;
      // First time, always write our value: autofill from Chrome or other
      // extensions often doesn't reach the page's framework state. After that,
      // refill email/password if something (e.g. a resume import) cleared them.
      if (filled.has(el) && (el.value || !REFILL_KINDS.has(kind))) continue;
      filled.add(el);
      filledNew = true;
      fill(el, value);
    }

    if (!config.autoSubmit) return;
    if (fields.some((f) => !f.kind || !f.el.value)) return; // unknown or empty field: leave it to the user
    if (hasOtherControls(root)) return; // radios/text areas: an application form, not a login
    // An email-only (or name-only) form could be a newsletter sign-up, so on
    // sites without their own file only submit it if the page looks like a login.
    const hasSecret = fields.some((f) => f.kind === "password" || f.kind === "code");
    if (!hasSecret && !site && !looksLikeLogin(root)) return;
    if (site?.readyToSubmit && !site.readyToSubmit()) return; // e.g. a notice still to accept
    // Keyed by the form's fields, not the URL: a rejected sign-in often comes back
    // at a slightly different address, and it must not be retried there.
    const step = "step:" + fields.map((f) => f.kind).join(",");
    if (submittedSteps.has(step) || alreadySubmitted(step) || (pendingStep === step && !filledNew)) return;

    // Many login pages re-render right after a form appears, which swallows an
    // early click, so wait until nothing new was filled for SUBMIT_DELAY_MS.
    pendingStep = step;
    clearTimeout(submitTimer);
    submitTimer = setTimeout(() => {
      pendingStep = null;
      const still = visibleControls().filter((el) => (el.form || document.body) === root);
      if (!still.length || still.some((el) => !el.value)) return; // re-rendered and wiped
      if (site?.readyToSubmit && !site.readyToSubmit()) return;
      const button = findSubmit(root);
      if (!button) return;
      submittedSteps.add(step);
      rememberSubmit(step);
      if (fields.some((f) => f.kind === "password")) rememberPageText();
      button.click();
    }, SUBMIT_DELAY_MS);
  }

  // Answers from the worker can arrive after the user switched the extension
  // off or excluded this site, and they re-run tick() directly.
  function stillOn() {
    return config.enabled && siteEnabled(location.hostname, config);
  }

  function tick(siteHints) {
    if (!stillOn()) return;
    site = siteHints;
    clickSiteButtons();
    if (config.autoSubmit) {
      // Consents and privacy notices: left to the user when they submit themselves.
      tickSiteCheckboxes();
      chooseSiteSelects();
      site?.extra?.();
    }
    if (fallBackToCreateAccount()) return;
    const byForm = new Map();
    for (const el of visibleControls()) {
      const root = el.form || document.body;
      if (!byForm.has(root)) byForm.set(root, []);
      byForm.get(root).push(el);
    }
    for (const [root, controls] of byForm) handleForm(root, controls);
  }

  return { tick };
})();
