"use strict";

// iCIMS (*.icims.com, usually inside an iframe): email + privacy consent ->
// Next (guarded by an invisible hCaptcha, which may ask you to solve it), then a
// "Candidate Profile" form. The profile and question pages have many other
// fields, so the generic filler fills email/password there but never submits.
registerSite({
  name: "icims",
  matches: (host) => /(^|\.)icims\.com$/.test(host),
  // Next stays disabled until the privacy box is ticked and a consent type is
  // chosen. Pick the narrower consent: this job only, no future contact.
  checkboxes: () => ["#accept_gdpr"],
  selects: () => [{ selector: "#gdpr_consent_type", option: /this job opportunity only/i }],
});
