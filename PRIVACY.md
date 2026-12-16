# Privacy policy: Job Application Login Auto-Fill

Last updated: December 16, 2026

The extension fills in and submits sign-in and create-account forms on job application sites. It has no server, no analytics and no ads. Its developer receives none of your data.

It does nothing until you agree on its settings page, which opens when you install it.

## What it uses, and why

| Data | Why | Where it is kept |
|---|---|---|
| Email, password, name, phone and country you enter | To fill in sign-in and sign-up forms | Encrypted (AES-256) in the extension's storage on your computer. Not synced |
| Pages on the sites you allow | To find sign-in forms, press their buttons, and read the error after a rejected sign-in | Your browser keeps the page's text, and which steps were already submitted, for that tab until you close it |
| Unread Gmail inbox messages (sender, subject, preview, and the body of a verification email), **only if you turn this on** | To enter a verification code or open a verification link | Not saved |
| AI provider key, **only if you add one** | To have an AI model read sign-in errors with unfamiliar wording | Encrypted on your computer. Not synced |
| Preferences, such as your site lists | To remember your settings | Chrome's synced storage, so Google syncs them if you use Chrome sync |

## Who receives data

- **The job sites you allow** receive your login and sign-up details, over an encrypted (HTTPS) connection, when their forms are filled in and submitted.
- **Google (Gmail)** is asked for your unread inbox messages, using the Gmail sign-in already in your Chrome, if you turn this on.
- **The AI provider whose key you added** (Google Gemini, OpenAI, Anthropic or xAI) receives your key and the text that appeared after a rejected sign-in, with email addresses removed. Its own privacy policy applies. With no key, Chrome's on-device model or a keyword check is used and nothing is sent.

Nobody else receives it. Data is not sold, not used for advertising or credit decisions, and not read by the developer.

## Limited Use

The use of information received from Google APIs, and of all user data, adheres to the [Chrome Web Store User Data Policy](https://developer.chrome.com/docs/webstore/program-policies/limited-use), including the Limited Use requirements.

## Deleting your data

Clear the fields under Settings → Account, and remove keys under Settings → AI. Removing the extension from Chrome deletes everything it stored on that computer.

## Changes

Changes to this policy appear on this page. If the extension starts using data in a new way, it asks for your agreement again first.

## Contact

[Open an issue on GitHub](https://github.com/shane1595042264/job-login-autofill/issues). Issues are public, so don't include personal details.
