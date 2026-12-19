# Chrome Web Store submission

> Last updated: 2026-12-19, for version 3.2.0

Everything the [developer dashboard](https://chrome.google.com/webstore/devconsole) asks for, in the order it asks, ready to paste. Each grey box is one field: click in it, select all, copy. `node scripts/check-listing.mjs` checks these texts against the store's limits; run it after any change.

## Before you submit

All five must pass, just before you submit. Check 1 and 2 in a private window:

1. **The privacy policy is live:** https://job-login-autofill.up.railway.app/privacy opens and says "Last updated: December 19, 2026". The server must be deployed first; a push to GitHub doesn't update it.
2. **The reviewer guide is current:** https://github.com/shane1595042264/job-login-autofill/blob/main/docs/TESTING.md opens and says "Last updated: December 19, 2026". A push to `main` puts it there.
3. **The package is current:** run `sh package.sh` in the repo, and upload the file it prints, `dist/job-login-autofill-3.2.0.zip`. `dist/` isn't in git, so an older ZIP there may be stale.
4. **Feedback files a ticket.** Done on December 18, 2026: the deployed server filed JLAF-1 and JLAF-2 from the packaged extension. Delete both in Jira. A redeploy that changes only the policy or setup pages leaves this working. Check again only if the server code or its Railway settings change, or if ALLOWED_EXTENSION_IDS is set: send a test from the Send feedback window of the unpacked extension. It must show a new ticket number such as JLAF-3, not "Feedback isn't switched on yet."; then delete that ticket. The settings it needs: JIRA_SITE (or JIRA_BASE_URL), JIRA_EMAIL and JIRA_TOKEN are set, and the deploy log says "feedback on". They point at mayorly-api's Jira settings, so after replacing that token, redeploy this service too, and make sure the token doesn't expire during review. ALLOWED_EXTENSION_IDS is empty, or lists both your unpacked copy's ID and the item ID the dashboard shows after upload (they differ, because the manifest has no key). Leave these settings alone until review finishes.
5. **The contact email is fine to show:** the developer account's contact email (Account, in the dashboard) is shown on the listing, and the privacy policy sends people to it. Make sure it's an address you read and are happy to make public.

The developer account is the one that publishes Mayorly. Its registration fee, contact email and trader status are already done, and apply to this item too.

## Submit, step by step

Chrome doesn't let extensions or embedded browsers operate the dashboard, so these clicks are done by hand. For one-click pasting, run `node scripts/submit-helper.mjs` and open `dist/submit-helper.html`: every field below, in this order, with a Copy button.

1. Open https://chrome.google.com/webstore/devconsole, signed in with the account that publishes Mayorly.
2. Click **New item** (top right), choose `dist/job-login-autofill-3.2.0.zip`, and wait for it to upload.
3. **Store listing** (left menu):
   1. **Description:** paste [Description](#description).
   2. **Category:** Workflow & Planning. **Language:** English.
   3. **Store icon:** `icons/icon128.png`.
   4. **Screenshots:** upload the five files in `store-assets/` that start with a number, 1 to 5, in order.
   5. **Small promo tile:** `store-assets/promo-440x280.png`. Leave the marquee tile empty.
   6. **Official URL:** none. **Homepage URL:** `https://job-login-autofill.up.railway.app`. **Support URL:** `https://github.com/shane1595042264/job-login-autofill/issues`.
   7. **Mature content:** No.
   8. Click **Save draft**.
4. **Privacy** (left menu):
   1. **Single purpose description:** paste [Single purpose](#single-purpose).
   2. **Permission justification:** paste each block below into the box with the same name: [storage](#storage), [activeTab](#activetab), [scripting](#scripting), and [Host permissions](#host-permissions) into the host permission box.
   3. **Are you using remote code?** No, I am not using remote code.
   4. **Data usage:** tick exactly the boxes in [Data usage](#data-usage), then tick all three statements under them.
   5. **Privacy policy URL:** `https://job-login-autofill.up.railway.app/privacy`
   6. Click **Save draft**.
5. **Distribution** (left menu): **Payments:** Free of charge. **Visibility:** Unlisted (she installs it from the link; it doesn't show in search), or Public if you want it findable. Both get the same review, and you can change it later. **Distribution:** All regions. Click **Save draft**.
6. **Test instructions** (left menu): leave username and password empty, paste [Test instructions](#test-instructions) into **Additional instructions**, and click **Save draft**.
7. Click **Submit for review** (top right). Leave **Publish automatically after review** on, then confirm.
8. Once it's published, open the item's store page, copy its link, and send it to her with [docs/SETUP.md](docs/SETUP.md) (also at https://job-login-autofill.up.railway.app/setup).

If it's rejected, the email names a violation ID. Look it up at https://developer.chrome.com/docs/webstore/troubleshooting, fix that, and resubmit. Appeal only a verdict you believe is wrong; a violation can be appealed once.

## Paste-ready text

### Summary

Nothing to paste: the store takes it from the package (`description` in `manifest.json`, 132 characters at most):

> Fills in and submits sign-in and create-account forms on job application sites, and can enter emailed verification codes from Gmail.

**Name:** Job Application Login Auto-Fill

### Description

```text
Many employers ask you to create an account before you can apply. This extension handles that step for you, with one email and password you keep just for your search.

What it does

- Types your details into sign-in and sign-up forms, then presses the button. Forms it recognizes as newsletters, checkouts or account settings are left alone.
- If a sign-in is rejected, it switches to registering instead.
- With your OK, it checks Gmail for the code a site just sent and types it in; on Workday it opens the verification link instead.
- On some hiring platforms, it ticks or accepts the employer's terms or privacy notice for you, on the registration form or the first email step. To accept them yourself, turn off automatic submitting.
- Works on Workday and several other job platforms once you turn it on. Anywhere else, Chrome asks you to allow it first: one website at a time, or all of them if you choose. With all of them, it logs in or registers on any login page not on your block list, shops and forums included.
- Optional: add your own key from one of four supported AI providers. When a rejected login shows an error worded in a way the extension doesn't know, the text that newly appeared on the page (usually just that error) goes to that provider, with email addresses, your name and phone blanked out. The model only answers yes or no: whether to switch to registering.
- Send feedback: a small window where you describe a problem and paste or drag in screenshots. It reaches the developer as a ticket, with the domain of the tab you were on unless you leave it out.

Your data

Your password and details are encrypted on this computer and aren't synced. They're typed only where you've allowed the extension to run. No tracking, no ads. The developer receives only feedback you choose to send.

What it doesn't do: fill in your resume, work history or application questions, solve CAPTCHAs or reset passwords.

Not affiliated with any employer or hiring platform. Gmail and Chrome are trademarks of Google LLC.
```

### Single purpose

```text
Fills in and submits sign-in and create-account forms with the one login the user keeps for their job search, so they can sign in to or register on the sites where employers take applications. By default it works on job platforms and on sites the user adds one at a time. Because employers' career sign-ins run on many systems and domains, the user can instead choose "Every site except a block list"; it then does the same on the sign-in or sign-up form of any https site not on that list, including sites that aren't job sites, such as shops and forums. Other forms it recognizes are left alone. Parts of that same sign-in: typing the verification code the site emails (read from Gmail, only if turned on), opening a Workday verification link, and having AI read an unfamiliar sign-in error to decide whether an account must be created (the user's own provider only if they add a key). A Send feedback window reports problems with the extension to its developer.
```

### storage

```text
Saves what the user enters in the settings page: their job-site login (email, password, name, phone, country), encrypted on this computer and never synced; AI provider keys they add, also encrypted; their consent; and their preferences, site lists and the Gmail address to read codes from (Chrome's synced storage, so settings follow them). While Chrome is open it also keeps an unsent feedback draft, so closing the feedback window doesn't lose it.
```

### activeTab

```text
When the user clicks the toolbar button, the popup reads the current tab's address to show whether autofill is on there, and lets the user add, remove or exclude that site. If they then open Send feedback and press "Add a picture of the page you were on", the feedback window captures the visible part of that same tab (captureVisibleTab needs activeTab or all-sites access, and activeTab is the narrower one). Send feedback also gets that tab's site name (hostname only, such as careers.example.com) and shows it in the window; it goes with the feedback unless the user presses "Leave the site out". activeTab gives no access to any other tab.
```

### scripting

```text
Runs only the extension's own packaged files, never code from elsewhere. 1) When the user allows a site that isn't one of the ten job platforms in the manifest (with "Add this site" in the popup, or by choosing all sites), it registers the packaged content script for that site, and injects it into tabs already open there so they work without a reload. When the user removes the site, it unregisters it. 2) Only if the user turned on Gmail codes and automatic submitting: in a background Gmail tab it reads the verification link for the employer's Workday site the user is on, from Workday's recent verification emails (that employer's first, and at most one other employer's per search).
```

### Host permissions

```text
The content script is declared only for ten job platforms that host employers' sign-in pages (myworkdayjobs.com, myworkdaysite.com, amazon.jobs, icims.com, taleo.net, brassring.com, avature.net, jobvite.com, successfactors.com, ns2cloud.com). There it fills in the user's saved login, presses Sign in or Create account, and reads the error after a rejected sign-in; it skips the staff sign-ins it knows. Other host access is optional, requested at runtime only when the user chooses it: one site via "Add this site"; mail.google.com for Gmail codes; one AI provider's API when they add a key; every https site (https://*/*) if they pick "Every site except a block list" or "Everywhere except these", because employers' career sign-ins run on hundreds of systems and domains. It then does the same on sign-in and sign-up forms of any site not on the block list, shops and forums included. The default list has big email, sign-in, social and AI sites, PayPal, Venmo, four US banks and amazon.com.
```

### Data usage

The store counts data an extension handles even when it stays on the computer. Tick these six; the notes say why and aren't pasted anywhere.

- [x] **Personally identifiable information:** the email, name, phone and country the user saves, which are typed into job sites' forms.
- [x] **Authentication information:** the job-site password the user saves, and AI provider keys they add.
- [x] **Personal communications:** unread Gmail messages read for a verification code or Workday link (only if turned on), and the words of feedback sent to the developer.
- [x] **Location:** the country the user saves for sign-up forms; and the feedback server sees the sender's IP address (the server keeps only a salted hash, in memory, dropped about an hour after their last feedback, to limit abuse; Railway's request logs also record it, with the browser's user agent, for as long as Railway keeps them).
- [x] **Web history:** the name of the site the user was on, sent with feedback unless they leave it out.
- [x] **Website content:** page text read to find sign-in forms and errors; the text that appears after a rejected sign-in (usually the error) sent to the user's own AI provider; a picture of the page if they add one to feedback.

Leave unticked: health information, financial and payment information, user activity. Tick all three statements: not sold to third parties, not used for purposes unrelated to the single purpose, not used to determine creditworthiness or for lending.

### Test instructions

```text
No account or key needed; nothing is sent unless you choose. Guide: https://github.com/shane1595042264/job-login-autofill/blob/main/docs/TESTING.md
1. Settings open on install: Agree and turn on.
2. Signing in: turn off Submit when every field is filled.
3. Account: any test email and password.
4. Open https://nvidia.wd5.myworkdayjobs.com/NVIDIAExternalCareerSite, any job, Apply, Apply Manually (solve any human check): email and password fill in.
5. Toolbar button, Send feedback: window opens.
```

## Graphics

| Asset | File | Size |
|---|---|---|
| Store icon | `icons/icon128.png` | 128×128 |
| Screenshot 1: signing in, with the toolbar popup | `store-assets/1-signs-you-in.png` | 1280×800 |
| Screenshot 2: the feedback window with a screenshot added | `store-assets/2-feedback.png` | 1280×800 |
| Screenshot 3: account settings | `store-assets/3-account.png` | 1280×800 |
| Screenshot 4: signing-in settings | `store-assets/4-signing-in.png` | 1280×800 |
| Screenshot 5: Gmail settings | `store-assets/5-gmail.png` | 1280×800 |
| Small promo tile | `store-assets/promo-440x280.png` | 440×280 |

The screenshots use made-up details (Jane Doe, careers.example.com) and show the real extension pages; the browser toolbar and window frame around them are drawn in. None shows a list of brands; the settings page that names three job platforms (Before you start) is left out for that reason.

## Rules for any later change

- **At most five sites or brands** in the summary and description. Today: Workday, Gmail, Google, Chrome. The job platforms are listed in the privacy-tab justification (reviewers only), never in the description, screenshots or tile.
- **No keyword five times or more** across the name, summary and description. The checker counts every form of a word.
- **The privacy answers, the policy and the code must agree.** A change to what the extension reads or sends changes `PRIVACY.md` (then redeploy the server), the data usage above, and the consent page.
- **Every permission in the manifest needs a justification block** here, and the checker fails without one.
- **Each upload needs a higher version** than the last one uploaded.

## What to expect from review

- No site access is granted at install beyond the ten job platforms. Everything broader is optional and asked for when the user picks it. But the manifest still lists https://*/* under optional host permissions, a pattern Google says can lengthen review, and this is a new item, so allow for a longer first review.
- One clear purpose, every permission explained, and a policy that matches the data answers.
- The test steps need no account and no key. The only thing they send is the test feedback in section 4 of TESTING.md.
- First reviews usually take a few days. Don't cancel and resubmit while it's pending; that starts the queue over.

## Version history

| Version | Date | Changes | Status |
|---|---|---|---|
| 3.2.0 | 2026-12-19 | Send feedback window (pictures shown full size, photo details removed, Jira tickets; no clipboard permission); only job platforms at install, other sites, Gmail and AI asked for at runtime; fills only sign-in, sign-up and verification-code forms (forms it recognizes as newsletters, checkouts, contact forms or account settings left alone; name, phone and country only in sign-up forms; "Only sign in" never submits a sign-up form); skips the staff sign-ins it knows (Workday for employees, SAP's company sign-in, recruiter pages on BrassRing, Jobvite, Taleo and iCIMS, SuccessFactors outside career pages); Gmail codes only from the site's own domain, its job platform or, on a job platform, the employer's .com, .net or .org domain; verification links only on Workday, from Workday's email, leading back to the same employer's site, over HTTPS, opened by the page itself; with automatic submitting off it submits nothing, presses no Resend and opens no links (Workday may still open its email sign-in form); block list adds Yahoo, AOL, Proton, Outlook and Hotmail; the built-in default is now job platforms only too (the consent screen already preselected it); Workday verification emails: that employer's first, at most one other employer's per search, and the search stops when the page closes; Taleo Business Edition and iCIMS staff sign-ins skipped; the AI page follows the AI switch; the AI is asked at most 3 times per sign-in, only about text that appears within 2 minutes of it; every-site mode stated in the listing, privacy fields and policy; name and phone blanked out before AI; policy hosted on Railway | Not submitted |
| 3.1.0 | 2026-12-16 | Consent screen, encrypted login and keys, job platforms only for new users, HTTPS only | Never submitted |
