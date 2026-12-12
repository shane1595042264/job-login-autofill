"use strict";

// Amazon Jobs (passport.amazon.jobs) uses the generic filler for its steps:
// email -> (new email) Create account -> name -> emailed code -> password.
registerSite({
  name: "amazon",
  matches: (host) => /(^|\.)amazon\.jobs$/.test(host),
  // Amazon checks the email first; an unknown email gets a "Create account" button.
  buttons: () => (config.mode === "signin" ? [] : ["#unknownEmailProceedButton"]),
  // Only accept verification emails from Amazon.
  codeFrom: "amazon",
  // Amazon only shows the password step for emails it knows, so a rejected
  // password means a wrong password, not a missing account.
  noCreateFallback: true,
});
