# Job Application Login Auto-Fill

A Chrome extension for job hunting. Applying to a job usually means a separate account on each company's careers site. This extension fills those sign-in and create-account forms with one job-hunt login and submits them.

![Settings, AI view](docs/settings-ai.png)

## What it does

- **Fills and submits sign-in and create-account forms**: email, password, name, phone and country. It clicks **Sign In** or **Create Account** for you. Forms it recognizes as newsletters, checkouts or account settings are left alone, and so are the staff sign-ins it knows on job platforms.
- **Creates an account when sign-in fails.** If the site says the login doesn't exist, it switches to the create-account form. Known error messages are matched directly. For wording it hasn't seen before, an AI model reads the text that appeared after the sign-in (usually just the error) and decides.
- **Reads verification codes from Gmail, and opens Workday's verification links.** It uses your existing Gmail sign-in in Chrome, so no third party sees your mail. Only email from the job site or its hiring platform counts, or, for a code on a job platform, the employer's .com, .net or .org domain. A Workday link must lead back to the same employer's Workday site; that employer's emails are opened first, and at most one other employer's per search. Off until you turn it on.
- **Handles specific sites:** Workday, Amazon Jobs, iCIMS and SuccessFactors get their own handling. Every other site, Taleo included, uses a general form detector.
- **Lets you limit where it runs.** It runs on job platforms from the start; any other site needs your OK in Chrome first. Add sites one at a time from the popup, or run it everywhere except a block list (big email, sign-in, social and AI sites, PayPal, Venmo, four US banks and amazon.com), which means your job-hunt login is filled in and submitted on the sign-in and sign-up forms of any other site, and accounts are made there when a sign-in is rejected or a page has only a sign-up form. Other companies' frames inside a page, such as ads, get nothing unless they're on a job platform, another hiring system it knows, or a site you added.
- **Takes feedback.** **Send feedback** in the popup opens a small window: write what happened, paste or drag in screenshots, and it becomes a ticket on the developer's Jira board.

## AI for unfamiliar error messages (optional)

Paste an API key under **Settings → AI**. The extension then:

1. works out the provider from the key's prefix: Gemini (`AQ.` / `AIza`), OpenAI (`sk-`), Anthropic (`sk-ant-`) or xAI (`xai-`);
2. lists the models the key can use and tries the cheapest ones first;
3. checks each model on a sample failed-login message and keeps the first one that answers (the AI page shows how it read that message).

If a sign-in form is showing after a sign-in or sign-up, with new text in unfamiliar wording, it sends only that text (usually just the error, at most 1,500 characters), with email addresses and your saved name and phone number blanked out. Keys are encrypted on your computer. They are not synced, and the settings page shows only their last four characters.

Without a key, the extension uses Chrome's on-device model if your Chrome has one, and otherwise a keyword check.

## Install

Follow the [setup guide](docs/SETUP.md). It starts from the [Chrome Web Store](https://chromewebstore.google.com/detail/hopefbhjgkjlbdfjomgjiikfmdijldkc), and covers moving from a ZIP copy and installing without the store.

## Files

| File | Purpose |
|---|---|
| `manifest.json` | Extension manifest (MV3) |
| `generic.js` | Form detection, filling, submitting, and failed-login detection for any site |
| `sites/*.js` | Handling for Workday, Amazon Jobs, iCIMS and SuccessFactors |
| `background.js` | Gmail code and link lookup; routes AI requests; runs the content script on the sites Chrome allows |
| `ai.js` | Provider detection, model ranking, and the AI judge |
| `vault.js` | Encrypts the login and AI keys; records consent |
| `options.*` | Settings page, including the first-run consent screen |
| `popup.*` | Toolbar popup |
| `feedback.*` | Feedback window: text and pictures |
| `server/` | The feedback server on Railway: files feedback as Jira tickets, and serves the privacy policy and setup guide (`Dockerfile` builds it) |

## Privacy

Your login and API keys are encrypted on your computer and not synced. There's no tracking. The only thing that leaves for the developer is feedback you choose to send. See the [privacy policy](PRIVACY.md).

## Feedback server

`server/` has no dependencies. It runs on Node 22, which gets security fixes until April 30, 2027: move the `Dockerfile` to the next long-term version (Node 26) before then. Run its tests with `cd server && node --test`. It needs these variables to file tickets:

| Variable | Value |
|---|---|
| `JIRA_SITE` | Your Atlassian site, such as `example.atlassian.net` |
| `JIRA_BASE_URL` | Instead of `JIRA_SITE`, only for a scoped API token: `https://api.atlassian.com/ex/jira/<cloud id>` |
| `JIRA_EMAIL`, `JIRA_TOKEN` | Best: a separate Atlassian account used only for this, with access to this Jira site only (on paid plans, give it just the permissions to create issues and attachments in this project), and an [API token](https://id.atlassian.com/manage-profile/security/api-tokens) made by that account. The token expires on the date you choose when you make it: set a reminder to replace it, because feedback stops working when it expires (the log shows "Jira refused the ticket: 401") |
| `JIRA_PROJECT` | Project key (default `JLAF`) |
| `JIRA_ISSUE_TYPE` | Issue type for new tickets (default `Bug`) |
| `ALLOWED_EXTENSION_IDS` | Optional. Comma-separated extension IDs allowed to send feedback |

Without them the pages still work and feedback answers "not switched on yet".

### Deploying

The live server is the `job-login-autofill` service in the Railway project `mayorly`, at https://job-login-autofill.up.railway.app. Its `JIRA_SITE`, `JIRA_EMAIL` and `JIRA_TOKEN` are references to the `mayorly-api` service's variables (`${{mayorly-api.JIRA_TOKEN}}` and so on), so both use one token. When that token is replaced, redeploy this service as well, or feedback fails with 401.

To deploy a change, run this from the repository root:

```sh
npx @railway/cli up --service job-login-autofill --environment production --ci
```

The privacy policy and setup guide are read from the uploaded files, so a push to GitHub doesn't change the live pages, and neither does Railway's Redeploy button, which reuses the last upload.

The code relies on these settings of the service. Keep them:

- **One replica, Serverless off, CDN off.** The rate limits live in memory, so each extra replica would add its own allowance and sleeping would reset them, and the CDN would hide the sender's address.
- **The domain.** The extension and the store listing use `job-login-autofill.up.railway.app`. Removing or renaming it breaks feedback and the privacy link for everyone who installed the extension.
- **Health check `/health`, draining time 45 seconds.** A new deploy takes traffic only once it answers, and the old one has time to finish a ticket that's being filed.

## Credits

Started as a fork of the "Workday Account Creation Auto-Fill" Chrome extension ([tekwarts/workday-autofill-registrtion](https://github.com/tekwarts/workday-autofill-registrtion), MIT License), then largely rewritten.
