"use strict";

// SAP SuccessFactors career sites (career*.successfactors.com, its EU, sapsf,
// hr.cloud.sap and hr.sapcloud.cn domains, and the government cloud
// ns2cloud.com, e.g. L3Harris).
// The extension runs only on career* hosts and /career* pages there, never on
// an employer's own staff sign-in on the same domains (such as
// performancemanager4.successfactors.com; see platformSkipsPage). Sign-in
// and the "Create an Account" form are handled by the generic filler; when
// sign-in is rejected it clicks "Create an account". The sign-up form also
// needs the Applicant Privacy Notice acknowledged, which only opens after the
// country of residence is set.
registerSite((() => {
  let noticeOpenedAt = 0;
  let noticeAttempts = 0;

  const privacyLink = () => document.querySelector("#dataPrivacyId");
  const privacyAccepted = () => !!document.querySelector("#fbclc_dpcsId")?.value;

  function acknowledgePrivacyNotice() {
    if (!privacyLink() || privacyAccepted()) return;
    const accept = [...document.querySelectorAll(".sfDialogBoxButtonWrapper button")].find(
      (b) => isVisible(b) && /^accept$/i.test(b.textContent.trim())
    );
    if (accept) {
      accept.click();
      return;
    }
    // Open the notice once the form is filled; retry a couple of times in case
    // the page's own validation refused to open it yet.
    if (!document.querySelector("#fbclc_country")?.value) return;
    if (noticeAttempts >= 3 || Date.now() - noticeOpenedAt < 3000) return;
    noticeAttempts++;
    noticeOpenedAt = Date.now();
    privacyLink().click();
  }

  return {
    name: "successfactors",
    matches: (host) => /(^|\.)(successfactors\.(com|eu)|sapsf\.(com|eu|cn)|hr\.cloud\.sap|hr\.sapcloud\.cn|ns2cloud\.com)$/.test(host),
    // "Only sign in" never submits the sign-up form, so its notice is left to you too.
    extra: () => config.mode !== "signin" && acknowledgePrivacyNotice(),
    readyToSubmit: () => !privacyLink() || privacyAccepted(),
  };
})());
