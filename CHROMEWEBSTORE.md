# Chrome Web Store submission

> Last updated: 2026-12-18, for version 3.2.0

Everything the [developer dashboard](https://chrome.google.com/webstore/devconsole) asks for, in the order it asks, ready to paste. Each grey box is one field: click in it, select all, copy. `node scripts/check-listing.mjs` checks these texts against the store's limits; run it after any change.

## Before you submit

All five must pass, just before you submit. Check 1 and 2 in a private window:

1. **The privacy policy is live:** https://job-login-autofill.up.railway.app/privacy opens and says "Last updated: December 18, 2026". The server must be deployed first; a push to GitHub doesn't update it.
2. **The reviewer guide exists:** https://github.com/shane1595042264/job-login-autofill/blob/main/docs/TESTING.md opens. A push to `main` puts it there.
3. **The package is current:** run `sh package.sh` in the repo, and upload the file it prints, `dist/job-login-autofill-3.2.0.zip`. `dist/` isn't in git, so an older ZIP there may be stale.
4. **Feedback files a ticket:** checked on December 18, 2026, when the deployed server filed JLAF-1 from the packaged extension; delete JLAF-1 in Jira. Check again only if you change the Railway service. On Railway, JIRA_SITE (or JIRA_BASE_URL), JIRA_EMAIL and JIRA_TOKEN are set, and the deploy log says "feedback on". They point at mayorly-api's Jira settings, so after replacing that token, redeploy this service too, and make sure the token doesn't expire during review. ALLOWED_EXTENSION_IDS is empty, or lists both your unpacked copy's ID and the item ID the dashboard shows after upload (they differ, because the manifest has no key). From the unpacked extension, send a test in the Send feedback window. It must show a ticket number such as JLAF-1, not "Feedback isn't switched on yet." Delete that test ticket, and leave these settings alone until review finishes.
5. **The contact email is fine to show:** the developer account's contact email (Account, in the dashboard) is shown on the listing, and the privacy policy sends people to it. Make sure it's an address you read and are happy to make public.

The developer account is the one that publishes Mayorly. Its registration fee, contact email and trader status are already done, and apply to this item too.

## Submit, step by step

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
   2. **Permission justification:** paste each block below into the box with the same name: [storage](#storage), [activeTab](#activetab), [scripting](#scripting), [clipboardRead](#clipboardread), and [Host permissions](#host-permissions) into the host permission box. If the dashboard shows no box for clipboardRead, skip that one.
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
Most employers want a separate account before you can apply. This extension handles that step for you, with one email and password you keep just for your search.

What it does

- Types your details into sign-in and sign-up pages, then presses the button.
- If a site says it has no record of you, it switches to registering instead.
- With your OK, it checks Gmail for the code or verification link a site just sent, then types the code or opens the link.
- Where a registration form requires it, it ticks or accepts the terms or privacy notice for you. To accept them yourself, turn off automatic submitting.
- Works on Workday and the other big hiring platforms right after install. Anywhere else, Chrome asks you to allow it first: one website at a time, or all of them if you choose.
- Optional: add your own key from one of four supported AI providers. When an error message is worded in a way the extension doesn't know, its text goes to that provider, with your email, name and phone blanked out, and its model decides what to do next.
- Send feedback: a small window where you describe a problem and paste or drag in screenshots. It reaches the developer as a ticket.

Your data

Your password and details are encrypted on this computer and aren't synced. They're typed only where you've allowed the extension to run. No tracking, no ads. The developer receives only feedback you choose to send.

What it doesn't do: fill in the application itself, solve CAPTCHAs or reset passwords.

Not affiliated with any employer or hiring platform.
```

### Single purpose

```text
Signs the user in to, or creates their account on, job application websites, using login details they saved in the extension. That includes entering the verification code or opening the verification link the site emails them (from Gmail, only if they turn it on), and having an AI provider read an unfamiliar sign-in error (only if they add their own key) to decide whether an account must be created. A Send feedback window lets the user report problems with the extension to its developer.
```

### storage

```text
Saves what the user enters in the settings page: their job-site login (email, password, name, phone, country), encrypted on this computer and never synced; AI provider keys they add, also encrypted; their consent; and their preferences, site lists and the Gmail address to read codes from (Chrome's synced storage, so settings follow them). While Chrome is open it also keeps an unsent feedback draft, so closing the feedback window doesn't lose it, and short fingerprints of the pictures already added or offered there, so it doesn't offer the same screenshot twice.
```

### activeTab

```text
When the user clicks the toolbar button, the popup reads the current tab's address to show whether autofill is on there, and lets the user add, remove or exclude that site. If they then open Send feedback and press "Add a picture of the page you were on", the feedback window captures the visible part of that same tab (captureVisibleTab needs activeTab or all-sites access, and activeTab is the narrower one). Send feedback also gets that tab's site name (hostname only, such as careers.example.com) and shows it in the window; it goes with the feedback unless the user unticks it. activeTab gives no access to any other tab.
```

### scripting

```text
Runs only the extension's own packaged files, never code from elsewhere. 1) When the user allows a site that isn't one of the ten job platforms in the manifest (with "Add this site" in the popup, or by choosing all sites), it registers the packaged content script for that site, and injects it into tabs already open there so they work without a reload. When the user removes the site, it unregisters it. 2) Only if the user turned on Gmail codes: in a background Gmail tab it reads the verification link from the email a job site just sent.
```

### clipboardRead

```text
Optional, and asked for only when the user clicks "Turn on" next to "Offer screenshots I take" in the feedback window. Each time the user comes back to that window, it checks whether the clipboard holds a picture it hasn't offered yet, such as a screenshot just taken, and asks "Add this screenshot to your feedback?". It reads only pictures, never copied text, only while that window is open, and sends nothing unless the user presses Send. "Turn off" gives the permission back.
```

### Host permissions

```text
The content script is declared only for ten job platforms where employers host their sign-in pages (myworkdayjobs.com, myworkdaysite.com, amazon.jobs, icims.com, taleo.net, brassring.com, avature.net, jobvite.com, successfactors.com, ns2cloud.com). There it fills in the user's saved login, presses Sign in or Create account, and reads the error after a rejected sign-in. All other host access is optional (https://*/*) and requested at runtime only when the user chooses it: one employer's careers site when they click "Add this site"; every https site if they pick "Every site except a block list" on the first screen or "Everywhere except these" under Sites; mail.google.com if they turn on Gmail codes; one AI provider's API address when they add a key for it.
```

### Data usage

The store counts data an extension handles even when it stays on the computer. Tick these six; the notes say why and aren't pasted anywhere.

- [x] **Personally identifiable information:** the email, name, phone and country the user saves, which are typed into job sites' forms.
- [x] **Authentication information:** the job-site password the user saves, and AI provider keys they add.
- [x] **Personal communications:** unread Gmail messages read for a verification code (only if turned on), and the words of feedback sent to the developer.
- [x] **Location:** the country the user saves for sign-up forms; and the feedback server sees the sender's IP address (the server keeps only a salted hash, in memory, dropped about an hour after their last feedback, to limit abuse; Railway's request logs also record it, with the browser's user agent, for as long as Railway keeps them).
- [x] **Web history:** the name of the site the user was on, sent with feedback unless they leave it out.
- [x] **Website content:** page text read to find sign-in forms and errors; the text that appears after a rejected sign-in (usually the error) sent to the user's own AI provider; a picture of the page if they add one to feedback.

Leave unticked: health information, financial and payment information, user activity. Tick all three statements: not sold to third parties, not used for purposes unrelated to the single purpose, not used to determine creditworthiness or for lending.

### Test instructions

```text
No account or key needed; nothing is sent unless you choose. Full steps: https://github.com/shane1595042264/job-login-autofill/blob/main/docs/TESTING.md
1. Settings open after install: click Agree and turn on.
2. Account: enter any test email and password.
3. Signing in: turn off Submit when every field is filled.
4. Open a job on a myworkdayjobs.com site, click Apply, then Apply Manually: the email and password fill in.
5. Toolbar button, Send feedback: the feedback window opens.
```

## Graphics

| Asset | File | Size |
|---|---|---|
| Store icon | `icons/icon128.png` | 128×128 |
| Screenshot 1: signing in, with the toolbar popup | `store-assets/1-signs-you-in.png` | 1280×800 |
| Screenshot 2: the feedback window offering a screenshot | `store-assets/2-feedback.png` | 1280×800 |
| Screenshot 3: account settings | `store-assets/3-account.png` | 1280×800 |
| Screenshot 4: signing-in settings | `store-assets/4-signing-in.png` | 1280×800 |
| Screenshot 5: Gmail settings | `store-assets/5-gmail.png` | 1280×800 |
| Small promo tile | `store-assets/promo-440x280.png` | 440×280 |

The screenshots use made-up details (Jane Doe, careers.example.com) and show the real extension pages; the browser toolbar and window frame around them are drawn in. None shows a list of brands; the settings page that names three job platforms (Before you start) is left out for that reason.

## Rules for any later change

- **At most five sites or brands** in the summary and description. Today: Workday, Gmail, Chrome. The job platforms are listed in the privacy-tab justification (reviewers only), never in the description, screenshots or tile.
- **No keyword five times or more** across the name, summary and description. The checker counts every form of a word.
- **The privacy answers, the policy and the code must agree.** A change to what the extension reads or sends changes `PRIVACY.md` (then redeploy the server), the data usage above, and the consent page.
- **Every permission in the manifest needs a justification block** here, and the checker fails without one.
- **Each upload needs a higher version** than the last one uploaded.

## Why review should be quick

- No site access is granted at install beyond the ten job platforms. Everything broader is optional and asked for when the user picks it. Google says broad host permissions can lengthen review, and this version has none at install.
- One clear purpose, every permission explained, and a policy that matches the data answers.
- The test steps need no account and no key. The only thing they send is the test feedback in step 4.
- First reviews usually take a few days. Don't cancel and resubmit while it's pending; that starts the queue over.

## Version history

| Version | Date | Changes | Status |
|---|---|---|---|
| 3.2.0 | 2026-12-18 | Send feedback window (pictures shown full size, screenshot offers, photo details removed, Jira tickets); only job platforms at install, other sites, Gmail and AI asked for at runtime; Gmail codes typed only on job platforms, listed sites, or a site whose own domain sent them; name and phone blanked out before AI; policy hosted on Railway | Not submitted |
| 3.1.0 | 2026-12-16 | Consent screen, encrypted login and keys, job platforms only for new users, HTTPS only | Never submitted |
