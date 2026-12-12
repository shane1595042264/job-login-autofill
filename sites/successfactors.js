"use strict";

// SAP SuccessFactors career sites (career*.successfactors.com, and the
// government cloud ns2cloud.com, e.g. L3Harris). Sign-in and the "Create an
// Account" form are handled by the generic filler; when sign-in is rejected it
// clicks "Create an account". The sign-up form also needs the Applicant Privacy
// Notice acknowledged, which only opens after the country of residence is set.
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
    matches: (host) => /(^|\.)(successfactors\.(com|eu)|ns2cloud\.com)$/.test(host),
    extra: acknowledgePrivacyNotice,
    readyToSubmit: () => !privacyLink() || privacyAccepted(),
  };
})());
