"use strict";

// Amazon Jobs (passport.amazon.jobs) uses the generic filler for its steps:
// email -> (new email) Create account -> name -> emailed code -> password.
// The sign-in service's own pages for signing in and creating an account. Its
// account pages (password reset, email change, account info) aren't on this list.
const AMAZON_LOGIN_PATH_RE = /^\/(prelogin|unknownEmail|createaccount|otp|verifyMfaOtp|migrationLogin|migrationCreateAccount|idprism\/create)?\/?$/i;

registerSite({
  name: "amazon",
  matches: (host) => /(^|\.)amazon\.jobs$/.test(host),
  // Amazon checks the email first; an unknown email gets a "Create account" button.
  buttons: () => (config.mode === "signin" ? [] : ["#unknownEmailProceedButton"]),
  // On those pages every form is a sign-in or sign-up step, the email-only
  // and name-only ones included.
  loginStep: () => /^passport\./.test(location.hostname) && AMAZON_LOGIN_PATH_RE.test(location.pathname),
  // Only accept verification emails from Amazon.
  codeFrom: "amazon",
  // Amazon only shows the password step for emails it knows, so a rejected
  // password means a wrong password, not a missing account.
  noCreateFallback: true,
});
