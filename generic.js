"use strict";

// Login filler for any allowed site. It works only on sign-in, sign-up and
// verification-code steps, and judges each form on its own: a form with a
// password field, a verification-code field, a first "email, then Continue"
// step on a page that says sign in, log in or create an account, or a step the
// site's own file names. Newsletter, job-alert, contact, checkout, search and
// account-settings forms (delete, change or reset) it recognizes are left
// alone, and name, phone and country
// go only into sign-up forms. It submits only when every visible field in the
// form is one it recognizes and the form's own button says Sign in, Continue,
// Create account or the like (or is the form's only, unlabeled submit button),
// so it won't click through application pages or press Delete, Save or Subscribe.
const Generic = (() => {
  const PHONE_RE = /phone|mobile|cell/i;
  // Order matters: the first rule that matches a field wins.
  const FIELD_RULES = [
    ["code", /otp|one.?time|passcode|code/i], // emailed verification codes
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
  // A field that says what kind of code it wants. One that only says "code" (a
  // booking reference, a "redeem code" box) counts only right after this
  // extension submitted a sign-in or sign-up on this site, alone in its form.
  const VERIFY_CODE_RE = /otp|verif|one.?time|passcode|two.?(step|factor)|2fa|mfa|(sign|log).?in.?code|auth\w*.?code/i;
  const COUNTRY_RE = /country|region/i; // dropdowns: country, or country calling code
  // Email and password are refilled if cleared; other kinds are filled once.
  const REFILL_KINDS = new Set(["email", "password"]);
  // What each kind of step gets. Name, phone and country only go into sign-up forms.
  const FILL_KINDS = {
    signin: ["email", "password", "code"],
    signup: ["email", "password", "firstName", "lastName", "phone", "country", "code"],
    code: ["code", "email"],
    email: ["email"],
    site: ["email", "password", "firstName", "lastName", "phone", "country", "code"],
  };
  const SIGNUP_KINDS = ["firstName", "lastName", "phone", "country"];
  const IGNORED_TYPES = /^(hidden|submit|button|reset|image|file|checkbox|radio|search|range|color)$/;
  const HONEYPOT_RE = /beecatcher|honeypot/i;
  // Tabs that switch between "Sign in" and "Sign up" panels aren't buttons that submit.
  const BUTTONS = 'button:not([role="tab"]), input[type="submit"], input[type="button"], [role="button"]';
  const SUBMIT_TEXT_RE = /^(continue|next|sign ?in|log ?in|log ?on|sign ?on|create (an |a |your |new )?(account|profile)|register|sign ?up|submit|proceed|verify)\b/i;
  const SIGNIN_BUTTON_RE = /^(sign ?in|log ?in|log ?on|sign ?on)\b/i;
  const CREATE_BUTTON_RE = /^(create (an |a |your |new )?(account|profile)|register|sign ?up|new user)\b/i;
  // A first step that asks only for the email counts only if its own button says one of these.
  const EMAIL_STEP_TEXT_RE = /^(continue|next|sign ?in|log ?in|log ?on|sign ?on)\b/i;
  // An email-first sign-up must say it creates an account or profile: "Sign up
  // for updates" and "Register for the webinar" don't.
  const CREATE_ACCOUNT_WORDS_RE = /\bcreate\b.{0,25}\b(account|profile)\b|\bcreate[ _-]?account\b|\bnew (user|candidate)\b|\b(register|sign ?up)\b.{0,25}\b(account|profile)\b/i;
  // ...and not one of these: a checkout's "Continue to shipping" or "Continue as guest".
  const NOT_SIGNIN_BUTTON_RE = /\b(guest|shipping|delivery|billing|payment|order|check ?out|cart|basket)\b/i;
  // A code step may also be confirmed with these.
  const CODE_STEP_TEXT_RE = /^(confirm|done|validate)\b/i;
  const SKIP_TEXT_RE = /google|linkedin|apple|facebook|microsoft|indeed|github|forgot|cancel|back|reset|show|hide|toggle|visib|reveal|resend|new code/i;
  // Never pressed, and a form with one of these buttons is never filled (unless it has a Sign in button).
  const DANGER_TEXT_RE = /\b(delet\w*|remov\w*|deactivat\w*|close (my |your |the )?account|withdraw\w*|unsubscrib\w*|subscrib\w*|purchase|buy|check ?out|place (my |your |the |an )?order|pay|payment|donat\w*|save changes|update\w*)\b/i;
  // A form under a heading like these is left alone, unless the heading also says sign in.
  const DANGER_HEADING_RE = /\b(delet\w*|remov\w*|deactivat\w*|close|cancel|withdraw\w*)\b.{0,30}\b(account|profile|membership|subscription|application)\b|\b(change|update|reset|edit|recover)\b.{0,20}\b(password|e-?mail|user ?name|login|details|profile)\b|\bpassword\b.{0,15}\b(reset|recovery|expired?|change)\b|\b(set|choose|create|enter)\b.{0,10}\bnew password\b|\bset ?up\b.{0,30}\b(two.?(step|factor)|2fa|mfa|authenticat\w*)|\bauthenticator\b|forgot|newsletter|subscri|\bsettings\b|\bpreferences\b/i;
  // Newsletter, job-alert, lead and "stay in touch" boxes are never a sign-in.
  const NEWSLETTER_RE = /newsletter|subscri|mailing list|job alerts?|talent (community|network)|notify me|get notified|stay (up to date|in touch|informed|connected)|special offers|promotions|wait ?list|early access|\d+ ?% off|discount|request a demo|(get|request) a (custom |free )?quote|preferences/i;
  // A password box that asks for the one you have now: an account-settings form.
  const CURRENT_PASSWORD_RE = /current|old|existing|present/i;
  // "New email address", "New username": changing an account's login.
  const NEW_LOGIN_RE = /\bnew (e-?mail|user ?name|user ?id|login)\b/i;
  // Words that make a page a sign-in page, in its address, title or heading.
  const SIGNIN_WORDS_RE = /\b(log|sign)[ _-]?(in|on)\b/i;
  const AUTH_PATH_RE = /(^|\/)(auth|authenticate|authentication|sso)(\/|\.|$)/i;
  const FORGOT_RE = /forgot|reset|recover|find (your|my) (\S+ )?account|trouble (signing|logging)|can.?t (sign|log) ?in/i;
  const CREATE_WORDS_RE = /\bcreate\b.{0,25}\b(account|profile)\b|\bcreate[ _-]?account\b|\bregist(er|ration)\b|\bsign[ _-]?up\b|\bnew (user|candidate)\b/i;
  // Shops: nothing on a checkout or cart page is filled.
  const SHOP_PATH_RE = /(^|\/)(checkouts?|cart|basket)(\/|\.|$)/i;
  const SHOP_WORDS_RE = /\bcheckouts?\b|\bcheck-out\b|\b(shopping|your) (cart|bag|basket)\b/i;
  // Account settings and preferences pages.
  const SETTINGS_PATH_RE = /(^|\/)(settings|preferences)(\/|\.|$)/i;
  const SETTINGS_TITLE_RE = /\b(settings|preferences)\b/i;
  // Page regions that hold their own forms (site header, footer, menus, sidebars, dialogs).
  const LANDMARKS = "header, footer, nav, aside, [role='banner'], [role='contentinfo'], [role='navigation'], [role='complementary']";
  // Outside a <form>, the fields of one form are the ones inside the nearest box
  // that holds one of its buttons, or inside one of these.
  const BOUNDARY_TAGS = /^(DIALOG|HEADER|FOOTER|NAV|ASIDE)$/;
  const ADORNMENT_RE = /^([^\p{L}\p{N}]{1,2}|(clear|help|info|copy|what ?is|what's|need help|having trouble|trouble|not you|change|edit)\b.*)$/iu;
  const BOUNDARY_ROLES = /^(dialog|alertdialog|form|search|banner|contentinfo|navigation|complementary)$/;
  const OTHER_CONTROLS = 'textarea, input[type="radio"], input[type="file"]';
  const SUBMIT_MEMORY_KEY = "jobLoginAutofill.submitted";
  const SUBMIT_MEMORY_MS = 10 * 60 * 1000;
  // "Invalid email address or password", "The password you entered is incorrect", ...
  const LOGIN_FAILED_RE =
    /(invalid|incorrect|wrong|not (valid|correct|recogni[sz]ed)|unrecogni[sz]ed|do(es)?n.?t match|unable to (sign|log) ?in|could not (sign|log) ?in)[^.!]{0,80}(e-?mail|password|credential|login|user ?name|account)|(e-?mail|password|credentials?|user ?name)[^.!]{0,60}(invalid|incorrect|wrong|not (valid|correct|recogni[sz]ed))|(log ?in|sign ?in) (failed|unsuccessful)|account (might be|is) locked|does not correspond to a registered|not (a )?registered (user|account|candidate)|no (such )?(account|user) (found|exists|with)|(account|user)[^.!]{0,40}(not found|does ?n.?t exist|not exist)/i;
  // Without AI, any new text after a rejected login that sounds negative counts as "login failed".
  const FAILURE_HINT_RE = /\b(not|cannot|can.?t|unable|invalid|incorrect|wrong|error|fail(ed|ure)?|unknown|does ?n.?t|did ?n.?t|could ?n.?t|unsuccessful|no account|unrecogni[sz]ed)\b/i;
  // Pages with a ticking clock change their text every second: the AI is asked
  // at most this many times per sign-in, one question at a time.
  const MAX_AI_CHECKS = 3;
  const PAGE_TEXT_KEY = "jobLoginAutofill.textBeforeLogin";
  const LOGIN_SETTLE_MS = 1500;
  // Text that first appears later than this after our sign-in isn't the site's
  // answer to it, so it's never sent to the AI.
  const LOGIN_ANSWER_MS = 2 * 60 * 1000;
  const CREATE_LINK_RE = /^(create (an |a |your |new )?(account|profile)|register( now| here)?|sign ?up( now)?|new (user|candidate)|join( now)?)\b/i;
  const FALLBACK_STEP = "fallback:create-account";
  // The code email can land a little before the code field renders.
  const CODE_LOOKBACK_MS = 2 * 60 * 1000;
  // When a page has more than one form to submit, the first of these goes first.
  const STEP_ORDER = ["code", "site", "signin", "email", "signup"];
  const HEADINGS = "h1, h2, h3, h4, legend, [role='heading']";

  let site = null;
  const filled = new WeakSet();
  const handledControls = new WeakSet();
  const codes = new WeakMap(); // code input -> code fetched from Gmail
  const codeRequested = new WeakSet();
  const submittedSteps = new Set(); // one submit per step, so a failed login doesn't loop
  let pending = null; // the one submit waiting for the page to settle: { root, key, timer }
  const verdicts = new Map(); // new page text (numbers masked) -> true/false/"pending", from the background AI check
  let aiChecks = { since: 0, count: 0, waiting: false }; // AI questions about the latest sign-in
  let buttonCache = null; // root -> its usable buttons, during one tick

  // What a field's label, placeholder or aria-label says.
  function labelText(el) {
    const label = el.id && document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
    return [el.getAttribute("aria-label"), el.placeholder, label?.textContent, el.closest("label")?.textContent].filter(Boolean).join(" ");
  }

  // Everything a field says about itself, its id and name included.
  function describe(el) {
    return [el.id, el.name, el.autocomplete, labelText(el)].filter(Boolean).join(" ");
  }

  function classify(el) {
    if (handledBySite(el)) return "site";
    const text = describe(el);
    if (el.tagName === "SELECT") return COUNTRY_RE.test(text) ? "country" : null;
    if (el.type === "password") return /otp|one.?time|verification|passcode/i.test(text) ? "code" : "password";
    for (const [kind, re] of FIELD_RULES) {
      if (!re.test(text)) continue;
      if (kind === "code") {
        // Not a verification code: left unknown, so it isn't filled and the form
        // isn't submitted. A separate area-code box isn't given the whole phone number.
        if (NOT_A_CODE_RE.test(text)) return PHONE_RE.test(text) && WITH_CODE_RE.test(text) ? "phone" : null;
        return VERIFY_CODE_RE.test(text) ? "code" : "bareCode";
      }
      // "Email or phone" is a sign-in name, not a phone number.
      if (kind === "phone" && /e-?mail|user.?name/i.test(text)) return "email";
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

  // An icon button's name is in its aria-label or title, not its (blank) text.
  function buttonText(b) {
    return ((b.textContent || "").trim() || (b.value || "").trim() || b.getAttribute("aria-label") || b.title || "").trim();
  }

  function usableButtons(root) {
    if (buttonCache?.has(root)) return buttonCache.get(root);
    const buttons = [...root.querySelectorAll(BUTTONS)].filter((b) => isVisible(b) && !b.disabled);
    buttonCache?.set(root, buttons);
    return buttons;
  }

  // The form's first usable button whose text matches re (and not `not`),
  // preferring real submit buttons. Older career sites (Taleo, ...) use
  // <input type="button"> for Login / Register.
  function findSubmit(root, re = SUBMIT_TEXT_RE, not = null) {
    const buttons = usableButtons(root).filter((b) => {
      const text = buttonText(b);
      return re.test(text) && !(not && not.test(text)) && !SKIP_TEXT_RE.test(text) && !DANGER_TEXT_RE.test(text) && !NEWSLETTER_RE.test(text);
    });
    return buttons.find((b) => b.type === "submit") || buttons[0] || null;
  }

  // A <form>'s only submit button, when it has no text at all (an arrow icon).
  function unlabeledSubmit(root) {
    if (root.tagName !== "FORM") return null;
    const submits = usableButtons(root).filter((b) => b.type === "submit");
    return submits.length === 1 && !buttonText(submits[0]) ? submits[0] : null;
  }

  // A button that acts on a form: submits it, or deletes, pays, subscribes...
  function actionButton(b) {
    const text = buttonText(b);
    return !!text && !SKIP_TEXT_RE.test(text) && (SUBMIT_TEXT_RE.test(text) || CODE_STEP_TEXT_RE.test(text) || DANGER_TEXT_RE.test(text) || NEWSLETTER_RE.test(text));
  }

  // Any other button with a name ("Join", "Go"), except a field's own helpers
  // ("?", "x", Clear, Help, Need help?, Change).
  function otherButton(b) {
    const text = buttonText(b);
    return !!text && !SKIP_TEXT_RE.test(text) && !ADORNMENT_RE.test(text);
  }

  // Which form each field belongs to. In a <form>, the form itself, unless its
  // fields sit in separate boxes, each with its own button (a page-wide form
  // with a newsletter box in its header). Outside a <form>, the nearest box
  // around the field that holds a button of a form, or its own heading and
  // another named button (a "Get career tips" box with Join), or a dialog or
  // page region (header, footer, menu, sidebar), so a newsletter box isn't
  // lumped in with the sign-in form, and a help or clear button next to a
  // field doesn't split the sign-in form. Worked out once for all fields, so
  // big pages stay fast.
  function grouping(controls) {
    const holdsButton = new Set();
    const holdsOther = new Set();
    for (const b of document.querySelectorAll(BUTTONS)) {
      if (b.disabled) continue;
      const holds = actionButton(b) ? holdsButton : otherButton(b) ? holdsOther : null;
      if (!holds || !isVisible(b)) continue;
      for (let node = b.parentElement; node && !holds.has(node); node = node.parentElement) holds.add(node);
    }
    const holdsHeading = new Set();
    if (holdsOther.size) {
      for (const h of document.querySelectorAll(HEADINGS)) {
        if (!isVisible(h)) continue;
        for (let node = h.parentElement; node && !holdsHeading.has(node); node = node.parentElement) holdsHeading.add(node);
      }
    }
    const boxOf = (el) => {
      const top = el.form || document.body;
      for (let node = el.parentElement; node && node !== top && node !== document.documentElement; node = node.parentElement) {
        if (holdsButton.has(node) || BOUNDARY_TAGS.test(node.tagName) || BOUNDARY_ROLES.test(node.getAttribute("role") || "")) return node;
        if (!el.form && holdsOther.has(node) && holdsHeading.has(node)) return node;
      }
      return top;
    };
    const boxes = new Map();
    const boxesInForm = new Map(); // form -> the boxes its fields are in
    for (const el of controls) {
      const box = boxOf(el);
      boxes.set(el, box);
      if (!el.form) continue;
      if (!boxesInForm.has(el.form)) boxesInForm.set(el.form, new Set());
      boxesInForm.get(el.form).add(box);
    }
    return (el) => (el.form && boxesInForm.get(el.form)?.size === 1 ? el.form : boxes.get(el) ?? boxOf(el));
  }

  const headingWords = (h) => h.textContent.trim().slice(0, 200);

  // The heading over a form: its first one inside, or else the nearest one
  // before it in the boxes just around it.
  function headingOf(root) {
    const inside = [...root.querySelectorAll(HEADINGS)].find(isVisible);
    if (inside || root === document.body) return inside ? headingWords(inside) : "";
    let node = root.parentElement;
    for (let up = 0; node && up < 3; up++, node = node.parentElement) {
      const before = [...node.querySelectorAll(HEADINGS)].filter((h) => isVisible(h) && h.compareDocumentPosition(root) & Node.DOCUMENT_POSITION_FOLLOWING);
      if (before.length) return headingWords(before[before.length - 1]);
      if (node === document.body) break;
    }
    return "";
  }

  // Every heading inside the form, and the last one before it anywhere on the page.
  function allHeadings(root) {
    const all = [...document.querySelectorAll(HEADINGS)].filter(isVisible);
    const inside = all.filter((h) => root.contains(h));
    const before = all.filter((h) => !root.contains(h) && h.compareDocumentPosition(root) & Node.DOCUMENT_POSITION_FOLLOWING);
    return [...inside, ...before.slice(-1)].map(headingWords);
  }

  // "/candidateLogin/sign_in.jsf" -> "candidate Login sign in jsf"
  function pathWords() {
    return location.pathname.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[/_.\-]+/g, " ");
  }

  // The page's address, its title and the form's heading.
  function pageWords(root) {
    return `${pathWords()} ${document.title} ${headingOf(root)}`;
  }

  // Does the page say sign in or log in? A form in the site's header, footer,
  // menu or sidebar must say so itself: the page's address and title are about
  // the main form.
  function saysSignIn(root, button) {
    if (button && SIGNIN_BUTTON_RE.test(buttonText(button))) return true;
    if (SIGNIN_WORDS_RE.test(headingOf(root))) return true;
    if (root.closest(LANDMARKS)) return false;
    return SIGNIN_WORDS_RE.test(`${pathWords()} ${document.title}`) || AUTH_PATH_RE.test(location.pathname);
  }

  // Does the page or form say create an account, register or sign up? Text
  // that also says sign in ("Sign in or create an account") doesn't count.
  function saysCreate(root, re = CREATE_WORDS_RE) {
    return [pathWords(), document.title, ...allHeadings(root)].some((t) => re.test(t) && !SIGNIN_WORDS_RE.test(t));
  }

  // Whether pressing this button submits the <form> it sits in.
  function submitsForm(root, button) {
    return root.tagName === "FORM" && (button.tagName === "BUTTON" || button.tagName === "INPUT") && button.type === "submit";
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

  function alreadySubmitted(key) {
    const at = submitMemory()[key];
    return !!at && Date.now() - at < SUBMIT_MEMORY_MS;
  }

  function rememberSubmit(key) {
    try {
      sessionStorage.setItem(SUBMIT_MEMORY_KEY, JSON.stringify({ ...submitMemory(), [key]: Date.now() }));
    } catch {}
  }

  // The steps this extension submitted on this site (this tab) lately, from
  // keys like "step:signin:email,password".
  function recentSubmits() {
    return Object.entries(submitMemory())
      .filter(([key, at]) => key.startsWith("step:") && Date.now() - at < SUBMIT_MEMORY_MS)
      .map(([key, at]) => {
        const [, step = "", kinds = ""] = key.split(":");
        return { step, kinds: kinds.split(","), at };
      });
  }

  // Did this extension submit a step lately, optionally one with a field of this kind?
  function justSubmitted(kind) {
    return recentSubmits().some((s) => !kind || s.kinds.includes(kind));
  }

  // ...a step that asked only for the email (and maybe names), not a password?
  function justSubmittedEmailStep() {
    return recentSubmits().some((s) => s.kinds.includes("email") && !s.kinds.includes("password"));
  }

  function lastLoginAt() {
    return Math.max(0, ...recentSubmits().filter((s) => s.kinds.includes("password")).map((s) => s.at));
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
  // anything else goes to the AI (a few times per sign-in at most), or, without
  // it, a keyword check. Returns true, false, or null while the AI is still thinking.
  function loginFailed() {
    const since = lastLoginAt();
    if (Date.now() - since < LOGIN_SETTLE_MS) return false; // the site hasn't answered yet
    const text = newPageText();
    if (!text) return false;
    if (LOGIN_FAILED_RE.test(text)) return true;
    // A countdown or a rotating tip changes only its numbers: the same answer.
    const key = text.replace(/\d+/g, "#");
    if (verdicts.has(key)) {
      const verdict = verdicts.get(key);
      return verdict === "pending" ? null : verdict;
    }
    if (Date.now() - since > LOGIN_ANSWER_MS) return false;
    if (aiChecks.since !== since) aiChecks = { since, count: 0, waiting: false };
    if (aiChecks.waiting) return null;
    if (aiChecks.count >= MAX_AI_CHECKS) return FAILURE_HINT_RE.test(text);
    const check = aiChecks;
    check.count++;
    check.waiting = true;
    verdicts.set(key, "pending");
    sendToBackground({ type: "judgeLoginError", text }, (res) => {
      check.waiting = false;
      const verdict = typeof res?.failed === "boolean" ? res.failed : FAILURE_HINT_RE.test(text);
      verdicts.set(key, verdict);
      if (verdict && stillOn()) tick(site);
    });
    return null;
  }

  function createLink(el) {
    const text = buttonText(el);
    return text.length <= 40 && CREATE_LINK_RE.test(text) && !SKIP_TEXT_RE.test(text) && !NEWSLETTER_RE.test(text) && !DANGER_TEXT_RE.test(text);
  }

  // After our sign-in is rejected ("Invalid email address or password"), the
  // account probably doesn't exist yet: click the page's "Create an account"
  // link once. In "Always create account" mode, do that before signing in.
  // Only on a page whose one password box is a sign-in form's, and only with
  // automatic submitting on (see tick). Returns true if it clicked.
  function fallBackToCreateAccount(forms) {
    if (config.mode === "signin" || site?.noCreateFallback || alreadySubmitted(FALLBACK_STEP)) return false;
    const passwords = [...document.querySelectorAll('input[type="password"]')].filter(isVisible);
    if (passwords.length !== 1) return false; // sign-up forms have two
    if (!forms.some((f) => f.step === "signin" && f.fields.some((x) => x.el === passwords[0]))) return false;
    const link = [...document.querySelectorAll(`a, ${BUTTONS}`)].find((el) => isVisible(el) && createLink(el));
    if (!link) return false;
    if (config.mode !== "create" && !(triedLoginRecently() && loginFailed())) return false;
    rememberSubmit(FALLBACK_STEP);
    link.click();
    return true;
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

  // Forms that are never a sign-in: anything on a checkout, cart or settings
  // page, and forms under a delete, change, reset or newsletter heading or with
  // a Delete, Pay or Subscribe button, unless the form has a Sign in button.
  function notALogin(root) {
    const heading = headingOf(root);
    if (SHOP_PATH_RE.test(location.pathname) || SHOP_WORDS_RE.test(`${document.title} ${heading}`)) return true;
    if (SETTINGS_PATH_RE.test(location.pathname) || SETTINGS_TITLE_RE.test(document.title)) return true;
    if (findSubmit(root, SIGNIN_BUTTON_RE)) return false;
    if (DANGER_HEADING_RE.test(heading) && !SIGNIN_WORDS_RE.test(heading)) return true;
    return usableButtons(root).some((b) => DANGER_TEXT_RE.test(buttonText(b)) || NEWSLETTER_RE.test(buttonText(b)));
  }

  // A first step that asks only for the email. Its own button must say
  // Continue, Next or Sign in (or be a <form>'s only, unlabeled button), the
  // page or form must say sign in or log in (or, outside the site's header,
  // footer and menus, create an account), and it mustn't be a newsletter or a
  // checkout step, or sit next to a sign-in form that already has the password box.
  function emailStep(root) {
    const button = findSubmit(root, EMAIL_STEP_TEXT_RE) || unlabeledSubmit(root);
    if (!button || NOT_SIGNIN_BUTTON_RE.test(buttonText(button))) return false;
    const heading = headingOf(root);
    if (NEWSLETTER_RE.test(heading) && !SIGNIN_WORDS_RE.test(heading)) return false;
    if ([...document.querySelectorAll('input[type="password"]')].some((p) => !root.contains(p) && isVisible(p))) return false;
    return saysSignIn(root, button) || (!root.closest(LANDMARKS) && saysCreate(root, CREATE_ACCOUNT_WORDS_RE));
  }

  // What kind of step a form is ("signin", "signup", "code", "email", "site"),
  // or null to leave it alone.
  function stepOf(root, fields) {
    const count = (kind) => fields.filter((f) => f.kind === kind).length;
    const has = (kind) => count(kind) > 0;
    // Only forms with a password, a code or a lone email box can be a step,
    // apart from the ones a site's own file knows (Amazon's name step).
    if (!has("password") && !has("code") && !has("bareCode") && !(fields.length === 1 && has("email")) && !site?.loginStep) return null;
    if (notALogin(root) || FORGOT_RE.test(pageWords(root))) return null;
    if (site?.loginStep?.(root)) return "site";
    const passwords = count("password");
    // Three password boxes, or one labelled as the current password: an account-settings form.
    if (passwords > 2 || fields.some((f) => f.kind === "password" && CURRENT_PASSWORD_RE.test(labelText(f.el)))) return null;
    const signinButton = findSubmit(root, SIGNIN_BUTTON_RE);
    const createButton = findSubmit(root, CREATE_BUTTON_RE);
    // "New email address": a form that changes the account's login.
    if (fields.some((f) => f.kind === "email" && NEW_LOGIN_RE.test(labelText(f.el))) && !createButton && !saysCreate(root)) return null;
    if (passwords === 2) {
      // A new password and its confirmation: a sign-up form only next to an
      // email or a name, under Create-account wording, or right after our own
      // email step. Otherwise it's a password reset.
      if (has("email") || has("firstName") || has("lastName") || createButton || justSubmittedEmailStep() || saysCreate(root)) return "signup";
      return null;
    }
    if (passwords === 1) {
      // One password: a sign-up form when its button says Create account (and
      // none says Sign in), or the page says create an account and no button
      // says otherwise. A Log in button that can't submit the <form> whose own
      // submit button says Create account ("Already a member? Log in") only
      // switches to the sign-in form, unless the page says sign in.
      const create = saysCreate(root);
      const switchOnly = signinButton && createButton && submitsForm(root, createButton) && !submitsForm(root, signinButton) && !saysSignIn(root, null);
      if ((createButton && (!signinButton || switchOnly)) || (create && (createButton || !signinButton))) return "signup";
      // Name or phone next to one password, under no such wording: a checkout or profile form.
      if (SIGNUP_KINDS.some(has)) return null;
      // A password box alone: right after our email step, or on a sign-in page.
      if (!has("email") && !justSubmitted("email") && !saysSignIn(root, signinButton)) return null;
      return "signin";
    }
    if (has("code")) return "code";
    if (count("bareCode") === 1 && fields.every((f) => f.kind === "bareCode" || f.kind === "email") && justSubmitted()) return "code";
    if (fields.length === 1 && has("email") && emailStep(root)) return "email";
    return null;
  }

  // The button that submits this step: a Sign in button for a sign-in, a Create
  // account button for a sign-up (never the other one), else one whose text
  // says Continue, Next and the like, or, in a <form> with an email field, its
  // only button if that has no text at all (an arrow icon).
  function submitButton(root, step, fields) {
    let named;
    if (step === "signin") named = findSubmit(root, SIGNIN_BUTTON_RE) || findSubmit(root, SUBMIT_TEXT_RE, CREATE_BUTTON_RE);
    else if (step === "signup") named = findSubmit(root, CREATE_BUTTON_RE) || findSubmit(root, SUBMIT_TEXT_RE, SIGNIN_BUTTON_RE);
    else if (step === "email") named = findSubmit(root, EMAIL_STEP_TEXT_RE);
    else named = findSubmit(root, SUBMIT_TEXT_RE) || (step === "code" && findSubmit(root, CODE_STEP_TEXT_RE));
    if (named) return named;
    if (!["signin", "signup", "email"].includes(step) || !fields.some((f) => f.kind === "email")) return null;
    return unlabeledSubmit(root);
  }

  // A step that is part of signing up, which "Only sign in" never submits.
  function signUpStep(form) {
    const { root, step, fields } = form;
    if (step === "signup") return true;
    if (step === "email") return saysCreate(root) && !findSubmit(root, SIGNIN_BUTTON_RE);
    if (step !== "site") return false;
    const has = (kind) => fields.some((f) => f.kind === kind);
    return !!findSubmit(root, CREATE_BUTTON_RE) || SIGNUP_KINDS.some(has) || fields.filter((f) => f.kind === "password").length === 2 || saysCreate(root);
  }

  // Keyed by the step and its fields, not the URL: a rejected sign-in often
  // comes back at a slightly different address, and it must not be retried there.
  function stepKey(step, fields) {
    return `step:${step}:${fields.map((f) => f.kind).join(",")}`;
  }

  // Fill one form; return it as a candidate to submit, or null.
  function handleForm(form) {
    const { root, fields, step } = form;
    let filledNew = false;
    for (const { el, kind } of fields) {
      if (!FILL_KINDS[step].includes(kind)) continue;
      if (kind === "code" && !codes.has(el)) requestCode(el);
      const value = valueFor(el, kind);
      if (!value || el.readOnly || el.disabled) continue;
      // First time, always write our value: autofill from Chrome or other
      // extensions often doesn't reach the page's framework state. After that,
      // refill email/password if something (e.g. a resume import) cleared them.
      if (filled.has(el) && (el.value || !REFILL_KINDS.has(kind))) continue;
      filled.add(el);
      filledNew = true;
      fill(el, value);
    }

    if (!config.autoSubmit) return null;
    if (fields.some((f) => !f.kind || f.kind === "bareCode" || !f.el.value)) return null; // unknown or empty field: leave it to the user
    if (hasOtherControls(root)) return null; // radios/text areas: an application form, not a login
    if (site?.readyToSubmit && !site.readyToSubmit()) return null; // e.g. a notice still to accept
    const key = stepKey(step, fields);
    if (submittedSteps.has(key) || alreadySubmitted(key)) return null;
    if (!submitButton(root, step, fields)) return null;
    return { ...form, key, filledNew };
  }

  // The form the mode prefers (sign-up in "Always create an account first",
  // otherwise sign-in) goes first. The other kind is submitted only when the
  // page has none of the preferred kind, or once our first try was rejected.
  // "Only sign in" never submits a sign-up step.
  function maySubmit(form, forms) {
    if (config.mode === "signin" && signUpStep(form)) return false;
    if (form.step !== "signin" && form.step !== "signup") return true;
    const preferred = config.mode === "create" ? "signup" : "signin";
    if (form.step === preferred) return true;
    return !forms.some((f) => f.step === preferred) || (triedLoginRecently() && loginFailed() === true);
  }

  function rank(form) {
    if (config.mode === "create" && form.step === "signup") return 1.5; // before a sign-in form
    return STEP_ORDER.indexOf(form.step);
  }

  // Many login pages re-render right after a form appears, which swallows an
  // early click, so wait until nothing new was filled for SUBMIT_DELAY_MS. Only
  // one form is submitted at a time.
  function schedule(form) {
    if (pending && pending.root === form.root && pending.key === form.key && !form.filledNew) return;
    clearTimeout(pending?.timer);
    pending = { root: form.root, key: form.key, timer: setTimeout(() => submitNow(form), SUBMIT_DELAY_MS) };
  }

  function submitNow(form) {
    const { root, step, fields, key } = form;
    pending = null;
    // Submitting, the extension or this site may have been switched off meanwhile.
    if (!config.autoSubmit || !stillOn() || !root.isConnected) return;
    if (config.mode === "signin" && signUpStep(form)) return;
    const controls = visibleControls();
    const groupOf = grouping(controls);
    const still = controls.filter((el) => groupOf(el) === root);
    if (!still.length || still.some((el) => !el.value)) return; // re-rendered and wiped
    if (site?.readyToSubmit && !site.readyToSubmit()) return;
    const button = submitButton(root, step, fields);
    if (!button) return;
    submittedSteps.add(key);
    rememberSubmit(key);
    if (fields.some((f) => f.kind === "password")) rememberPageText();
    button.click();
  }

  // Answers from the worker can arrive after the user switched the extension
  // off or excluded this site, and they re-run tick() directly.
  function stillOn() {
    return config.enabled && siteEnabled(location.hostname, config);
  }

  function findForms() {
    const controls = visibleControls();
    const groupOf = grouping(controls);
    const byRoot = new Map();
    for (const el of controls) {
      const root = groupOf(el);
      if (!byRoot.has(root)) byRoot.set(root, []);
      byRoot.get(root).push({ el, kind: classify(el) });
    }
    let forms = [];
    for (const [root, fields] of byRoot) {
      const step = stepOf(root, fields);
      if (!step) continue;
      // A bare "code" box counts as the verification code only in a code step.
      for (const f of fields) if (f.kind === "bareCode" && step === "code") f.kind = "code";
      forms.push({ root, fields, step });
    }
    // One email-first step per page: the one in the main content, else the first.
    const emailSteps = forms.filter((f) => f.step === "email");
    if (emailSteps.length > 1) {
      const keep = emailSteps.find((f) => !f.root.closest(LANDMARKS)) || emailSteps[0];
      forms = forms.filter((f) => f.step !== "email" || f === keep);
    }
    return forms;
  }

  function tick(siteHints) {
    if (!stillOn()) return;
    site = siteHints;
    buttonCache = new Map();
    let forms;
    try {
      forms = findForms();
    } finally {
      buttonCache = null; // filling can change the page's buttons
    }
    // With automatic submitting off, the user presses every button: the site's
    // own buttons, consents and privacy notices, and the Create account link.
    if (config.autoSubmit) {
      clickSiteButtons();
      tickSiteCheckboxes();
      chooseSiteSelects();
      site?.extra?.();
      if (fallBackToCreateAccount(forms)) return;
    }
    const candidates = forms.map(handleForm).filter(Boolean);
    const next = candidates.filter((c) => maySubmit(c, forms)).sort((a, b) => rank(a) - rank(b))[0];
    if (next) schedule(next);
  }

  return { tick };
})();
