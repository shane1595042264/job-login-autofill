"use strict";

// iCIMS (*.icims.com, usually inside an iframe): email + privacy consent ->
// Next (guarded by an invisible hCaptcha, which may ask you to solve it). An
// email it knows then signs in on login.icims.com, which the generic filler
// handles; a new one gets a "Candidate Profile" form, which it leaves to you.
registerSite({
  name: "icims",
  matches: (host) => /(^|\.)icims\.com$/.test(host),
  // Next stays disabled until the privacy box is ticked and a consent type is
  // chosen. Pick the narrower consent: this job only, no future contact.
  checkboxes: () => ["#accept_gdpr"],
  // The email box next to the privacy consent is the sign-in step.
  loginStep: (root) => !!root.querySelector("#accept_gdpr, #gdpr_consent_type"),
  selects: () => [{ selector: "#gdpr_consent_type", option: /this job opportunity only/i }],
});
