"use strict";

// Workday has its own login widget (data-automation-id selectors, a click
// overlay on submit buttons, a terms checkbox), so it gets dedicated handling.
registerSite((() => {
  const ACCOUNT_EXISTS_RE = /already (exists|in use|registered|been used)/i;
  const WRONG_LOGIN_RE = /wrong email address or password|account might be locked/i;
  const VERIFY_BANNER_RE = /verify your account before you sign in/i;
  const VERIFY_LOOKBACK_MS = 30 * 60 * 1000; // a verification email this recent is still good

  let switchedForm = false; // only flip between Sign In / Create Account once per page

  const q = (sel, root = document) => root.querySelector(`[data-automation-id="${sel}"]`);

  // Workday covers its submit buttons with a transparent "click_filter" div that
  // owns the click handler, so click that when it's there.
  function clickSubmit(button) {
    if (!button) return;
    const overlay = button.parentElement && q("click_filter", button.parentElement);
    (overlay || button).click();
  }

  function currentForm() {
    if (q("createAccountSubmitButton")) return "create";
    if (q("signInSubmitButton")) return "signin";
    return null;
  }

  // Some tenants show "Sign in with Google / LinkedIn / email" first.
  function openEmailForm() {
    const btn = q("SignInWithEmailButton");
    if (btn && !q("email")) btn.click();
  }

  // Switch to the form the user wants, if the page landed on the other one.
  function switchFormIfNeeded(form) {
    if (switchedForm) return false;
    const want = config.mode;
    let link = null;
    if (want === "signin" && form === "create") link = q("signInLink");
    if (want === "create" && form === "signin") link = q("createAccountLink");
    if (!link) return false;
    switchedForm = true;
    link.click();
    return true;
  }

  // In "auto" mode, if one form fails, try the other: Create Account says the
  // account exists -> sign in; Sign In says wrong email/password -> create account.
  function fallBackToOtherForm() {
    if (switchedForm || config.mode !== "auto") return;
    const content = q("signInContent");
    if (!content) return;
    const form = currentForm();
    let link = null;
    if (form === "create" && ACCOUNT_EXISTS_RE.test(content.textContent)) link = q("signInLink");
    if (form === "signin" && WRONG_LOGIN_RE.test(content.textContent)) link = q("createAccountLink");
    if (!link) return;
    switchedForm = true;
    link.click();
  }

  const filledInputs = new WeakSet(); // fill each rendered form once
  const submittedForms = new Set(); // submit each form type once per page, so a failed login doesn't loop
  let submitTimer = null;

  function fillForm() {
    const email = q("email");
    if (!email || filledInputs.has(email)) return;

    const form = currentForm();
    if (switchFormIfNeeded(form)) return;
    filledInputs.add(email);

    // Always write our values, even if Chrome's password manager or another
    // extension got there first: those fills often don't reach Workday's React
    // state, and the page reports the fields as empty on submit.
    setReactValue(email, config.email);
    setReactValue(q("password"), config.password);
    setReactValue(q("verifyPassword"), config.password);

    const checkbox = q("createAccountCheckbox") || document.querySelector('div[data-automation-id="checkbox"]');
    if (config.autoSubmit && checkbox && checkbox.checked !== true && checkbox.getAttribute("aria-checked") !== "true") {
      checkbox.click();
    }

    if (!config.autoSubmit || !form || submittedForms.has(form)) return;
    // Restart the timer on every fill so we only click once the form has settled.
    clearTimeout(submitTimer);
    submitTimer = setTimeout(() => {
      submittedForms.add(form);
      // Bail if Workday re-rendered and wiped the values.
      if (q("email")?.value !== config.email) return;
      clickSubmit(q(form === "create" ? "createAccountSubmitButton" : "signInSubmitButton"));
    }, SUBMIT_DELAY_MS);
  }

  // "Verify your account before you sign in": open the link in Workday's
  // verification email from Gmail. If no fresh one is waiting, ask Workday to
  // resend it and wait for that. Once verified, the sign-in form signs in again.
  let verifying = false;

  function verifyAccountIfNeeded() {
    if (verifying) return;
    const content = q("signInContent");
    if (!content || !VERIFY_BANNER_RE.test(content.textContent)) return;
    verifying = true;
    requestVerification({ since: Date.now() - VERIFY_LOOKBACK_MS, from: "workday", waitMs: 15 * 1000 }, (res) => {
      if (!res || res.opened) return;
      const resend = [...content.querySelectorAll("button, a, [role='button']")].find((el) => /resend/i.test(el.textContent));
      if (!resend) return;
      resend.click();
      requestVerification({ since: Date.now() - 60 * 1000, from: "workday", waitMs: 3 * 60 * 1000 }, () => {});
    });
  }

  function tick() {
    openEmailForm();
    fillForm();
    fallBackToOtherForm();
    verifyAccountIfNeeded();
  }

  return {
    name: "workday",
    matches: (host) => /(^|\.)myworkday(jobs|site)\.com$/.test(host),
    tick,
  };
})());
