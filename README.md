# Job Application Login Auto-Fill

A Chrome extension for job hunting. Applying to a job usually means a separate account on each company's careers site. This extension fills those sign-in and create-account forms with one job-hunt login and submits them.

![Settings, AI view](docs/settings-ai.png)

## What it does

- **Fills and submits sign-in and create-account forms**: email, password, name, phone and country. It clicks **Sign In** or **Create Account** for you.
- **Creates an account when sign-in fails.** If the site says the login doesn't exist, it switches to the create-account form. Known error messages are matched directly. For wording it hasn't seen before, an AI model reads the new error text and decides.
- **Reads verification codes and links from Gmail.** It uses your existing Gmail sign-in in Chrome, so no third party sees your mail.
- **Handles specific sites:** Workday, Amazon Jobs, iCIMS and SuccessFactors get their own handling. Every other site, Taleo included, uses a general form detector.
- **Lets you limit where it runs.** You can run it everywhere except a block list (banks, Google and so on are blocked by default), or only on sites you list. The popup has an **Exclude this site** button.

## AI for unfamiliar error messages (optional)

Paste an API key under **Settings → AI**. The extension then:

1. works out the provider from the key's prefix: Gemini (`AQ.` / `AIza`), OpenAI (`sk-`), Anthropic (`sk-ant-`) or xAI (`xai-`);
2. lists the models the key can use and tries the cheapest ones first;
3. checks each model on a real failed-login message and keeps the first one that answers correctly.

Each check sends only the new error text, a few dozen tokens. Keys are kept in `chrome.storage.local` on your computer. They are not synced, and the settings page shows only their last four characters.

Without a key, the extension uses Chrome's on-device model if your Chrome has one, and otherwise a keyword check.

## Install

1. Download or clone this repository.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and choose the repository folder.
4. Open the extension's settings and enter the email and password you use for job sites.

## Files

| File | Purpose |
|---|---|
| `manifest.json` | Extension manifest (MV3) |
| `generic.js` | Form detection, filling, submitting, and failed-login detection for any site |
| `sites/*.js` | Handling for Workday, Amazon Jobs, iCIMS and SuccessFactors |
| `background.js` | Gmail code and link lookup; routes AI requests |
| `ai.js` | Provider detection, model ranking, and the AI judge |
| `options.*` | Settings page |
| `popup.*` | Toolbar popup |

## Privacy

Your login is kept in Chrome's synced extension storage, and API keys in local storage. The extension sends data only to the sites you're signing in to, to Gmail (to read codes), and to the AI provider whose key you added (only the error text). Use a password you don't use anywhere else.

## Credits

Started as a fork of the "Workday Account Auto-Fill" Chrome extension, then largely rewritten.
