"use strict";

// Workday has its own login widget (data-automation-id selectors, a click
// overlay on submit buttons, a terms checkbox), so it gets dedicated handling.
registerSite((() => {
  const ACCOUNT_EXISTS_RE = /already (exists|in use|registered|been used)/i;
  const WRONG_LOGIN_RE = /wrong email address or password|account might be locked/i;
  const VERIFY_BANNER_RE = /verify your account before you sign in/i;
  // After Resend, Workday swaps the banner for one of these; the Resend link stays.
  const VERIFY_PAGE_RE = /verify your account before you sign in|an email has been sent to you|resend account verification|failed to resend verification email/i;
  const VERIFY_LOOKBACK_MS = 30 * 60 * 1000; // a verification email this recent is still good

  let switchedForm = false; // only flip between Sign In / Create Account once per page
  let sawForm = false; // the page's first form is the only one switched from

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
  const TERMS_RE = /terms|privacy|agree|consent|acknowledg|policy/i;

  // The create-account form's terms box. Older layouts don't name it, so a
  // plain Workday checkbox counts only if the words next to it are about the
  // terms: a "keep me signed in" or job-alerts box is left alone.
  function termsCheckbox() {
    const named = q("createAccountCheckbox");
    if (named) return named;
    const box = document.querySelector('div[data-automation-id="checkbox"]');
    if (!box) return null;
    const labelledBy = (box.getAttribute("aria-labelledby") || "").split(/\s+/).map((id) => id && document.getElementById(id)?.textContent);
    const words = [box.getAttribute("aria-label"), ...labelledBy, box.closest("label")?.textContent, box.parentElement?.parentElement?.textContent?.slice(0, 500)];
    return words.some((w) => w && TERMS_RE.test(w)) ? box : null;
  }

  function fillForm() {
    const email = q("email");
    if (!email || filledInputs.has(email)) return;

    const form = currentForm();
    // Only the form the page opened on is switched: one the user opened
    // themselves is left as it is. With automatic submitting off the user
    // picks the form, so stay on this one.
    const first = !sawForm;
    sawForm = true;
    if (config.autoSubmit && first && switchFormIfNeeded(form)) return;
    filledInputs.add(email);

    // Always write our values, even if Chrome's password manager or another
    // extension got there first: those fills often don't reach Workday's React
    // state, and the page reports the fields as empty on submit.
    setReactValue(email, config.email);
    setReactValue(q("password"), config.password);
    setReactValue(q("verifyPassword"), config.password);

    // "Only sign in" fills a Create Account form but leaves its terms and
    // submitting to the user.
    const signUpAllowed = () => form !== "create" || config.mode !== "signin";

    // Only on the create-account form, and only when the extension submits it.
    const checkbox = form === "create" ? termsCheckbox() : null;
    if (config.autoSubmit && signUpAllowed() && checkbox && checkbox.checked !== true && checkbox.getAttribute("aria-checked") !== "true") {
      checkbox.click();
    }

    if (!config.autoSubmit || !form || !signUpAllowed() || submittedForms.has(form)) return;
    // Restart the timer on every fill so we only click once the form has settled.
    clearTimeout(submitTimer);
    submitTimer = setTimeout(() => {
      // Submitting, the extension or this site may have been switched off meanwhile.
      if (!config.autoSubmit || !signUpAllowed() || !config.enabled || !siteEnabled(location.hostname, config)) return;
      submittedForms.add(form);
      // Bail if Workday re-rendered and wiped the values.
      if (q("email")?.value !== config.email) return;
      clickSubmit(q(form === "create" ? "createAccountSubmitButton" : "signInSubmitButton"));
    }, SUBMIT_DELAY_MS);
  }

  // "Verify your account before you sign in": open the link in Workday's
  // verification email from Gmail (the worker finds it, from this employer,
  // leading back here). If no fresh one is waiting, ask Workday to resend it
  // and wait for that. Once verified, the sign-in form signs in again.
  let verifying = false;
  const bannerShown = () => VERIFY_BANNER_RE.test(q("signInContent")?.textContent || "");
  const stillOnVerifyPage = () => VERIFY_PAGE_RE.test(q("signInContent")?.textContent || "");
  // The worker can take minutes; by then the user may have switched something
  // off or verified another way.
  const mayVerify = () => config.autoSubmit && config.autoCode && config.enabled && siteEnabled(location.hostname, config) && stillOnVerifyPage();

  function verifyAccountIfNeeded() {
    if (verifying || !bannerShown()) return;
    verifying = true;
    requestVerification({ since: Date.now() - VERIFY_LOOKBACK_MS, from: "workday", waitMs: 15 * 1000 }, (res) => {
      if (!res || res.stopped || !mayVerify()) return;
      if (res.link) return location.assign(res.link);
      const resend = [...q("signInContent").querySelectorAll("button, a, [role='button']")].find((el) => /resend/i.test(el.textContent));
      if (!resend) return;
      resend.click();
      requestVerification({ since: Date.now() - 60 * 1000, from: "workday", waitMs: 3 * 60 * 1000 }, (again) => {
        if (again?.link && mayVerify()) location.assign(again.link);
      });
    });
  }

  function tick() {
    openEmailForm(); // only shows the email fields, so they can be filled; submits nothing
    fillForm();
    // Switching forms, pressing Resend and opening the verification link are
    // left to the user when automatic submitting is off.
    if (config.autoSubmit) {
      fallBackToOtherForm();
      verifyAccountIfNeeded();
    }
  }

  return {
    name: "workday",
    matches: (host) => /(^|\.)myworkday(jobs|site)\.com$/.test(host),
    tick,
  };
})());
