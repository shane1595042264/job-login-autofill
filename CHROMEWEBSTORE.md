# Chrome Web Store submission

> Last updated: 2026-12-16, for version 3.1.0

Everything the [developer dashboard](https://chrome.google.com/webstore/devconsole) asks for. Copy each field across.

## Steps

1. Sign in to the dashboard with the Google account that should own the extension. 2-Step Verification must be on.
2. First time only: accept the developer agreement, pay the one-time registration fee, set a publisher name and contact email, and declare trader or non-trader status (a free personal project is normally non-trader).
3. Account settings → **Trusted testers**: add the Google account of each person who should be able to install it.
4. **Add new item** → upload `dist/job-login-autofill-3.1.0.zip`.
5. Fill in the tabs below, then **Submit for review**.

## Store listing

**Name:** Job Application Login Auto-Fill

**Short description** (from the manifest): Fills in and submits sign-in and create-account forms on job application sites, and can enter emailed verification codes from Gmail.

**Category:** Workflow & Planning (Productivity)

**Language:** English

**Detailed description:**

```
Fills in and submits sign-in and create-account forms on job application sites, using one login you keep just for job hunting.

Most companies make you create a separate account before you can apply. This extension handles that step so you can get to the application.

FEATURES
• Fills in your email, password, name, phone and country, then presses Sign in or Create account
• Creates an account when the site says your login doesn't exist
• Enters emailed verification codes and opens verification links from your Gmail (optional)
• Runs only on job platforms by default; add other sites from the toolbar button
• Turn off automatic submitting, account creation or any site at any time

HOW TO USE
1. Install it and read the page that opens, then choose Agree and turn on
2. Enter the email and password you want to use for job sites
3. Open a job and click Apply

PRIVACY
Your login is encrypted on your computer and is not synced. There is no server, tracking or ads, and the developer receives nothing. Your details go only to the job sites you allow.

PERMISSIONS
• "Read and change all your data on all websites": companies host job applications on thousands of different addresses, so you can add any site. It fills forms only on the sites you allow.

LIMITS
It does not fill in the application itself, solve CAPTCHAs or reset passwords. It reads codes from Gmail only.

This extension is not affiliated with or endorsed by any job site or employer.

SUPPORT
https://github.com/shane1595042264/job-login-autofill/issues
```

**Graphics:** icon `icons/icon128.png`; screenshots `store-assets/1-…` to `5-…` (1280×800); small promo tile `store-assets/promo-440x280.png`.

**Homepage:** https://github.com/shane1595042264/job-login-autofill

**Support URL:** https://github.com/shane1595042264/job-login-autofill/issues

## Privacy

**Single purpose:** Signs the user in to, or creates their account on, job application sites using the login details they saved.

**Permission justifications:**

| Permission | Justification |
|---|---|
| `storage` | Saves the user's job-site login (encrypted, on this device), their preferences, and their list of allowed or blocked sites. |
| `activeTab` | When the user opens the toolbar popup, shows the current site's address and lets them add or exclude that site. |
| `scripting` | Only if the user turned on Gmail: reads the verification link from the verification email the extension opened in a background Gmail tab. Not used on any other site. |
| Host access: content script on all sites | Employers host sign-in pages on many platforms and on their own domains, which can't be listed in advance. New users start with a short list of job platforms and add other sites themselves. On any site that isn't allowed, the script does nothing and never receives the login. |
| `mail.google.com` | Only if the user turned it on: finds the verification code or link a job site just emailed, in unread inbox mail. |
| `generativelanguage.googleapis.com`, `api.openai.com`, `api.anthropic.com`, `api.x.ai` | Only if the user adds their own API key for that provider: sends the text of an unfamiliar sign-in error, with email addresses removed, to decide whether the account doesn't exist yet. |

**Remote code:** No. All code is in the package; AI replies are only read as yes or no.

**Data use, tick these:**

- Personally identifiable information
- Authentication information
- Personal communications
- Website content

Leave the rest unticked (health, financial, location, web history, user activity). Then tick all three certifications.

**Privacy policy URL:** https://github.com/shane1595042264/job-login-autofill/blob/main/PRIVACY.md

## Distribution

**Visibility:** Private, trusted testers only. Change it to Unlisted to share by link with anyone. All three visibilities get the same review.

**Regions:** All regions. **Price:** Free.

## Test instructions for the reviewer

```
No account is needed to test.
1. After installing, the settings page opens. Choose "Agree and turn on".
2. On the Account page enter any test email and a password such as Example-Only-1!.
3. Under "Signing in", turn off "Submit when every field is filled" so that no real account is created.
4. Open any job on a site hosted at myworkdayjobs.com, click Apply, then Create Account. The email and password fields fill in.
Gmail and AI features are off until the user turns them on or adds a key.
```

## Known review risks

- **Access to all websites** makes the review slower and is the likeliest reason for rejection. Fallback: list only the job platforms in the manifest and ask for each extra site when the user adds it.
- It handles passwords and reads email, so expect questions about data use. Consent, encryption and the privacy policy cover the written requirements.

## Version history

| Version | Date | Changes | Status |
|---|---|---|---|
| 3.1.0 | 2026-12-16 | Consent screen, encrypted login and keys, job platforms only for new users, HTTPS only | Not submitted |
