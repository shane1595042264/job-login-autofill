# Privacy policy: Job Application Login Auto-Fill

Last updated: December 23, 2026

Job Application Login Auto-Fill is a Chrome extension made by an independent developer, the publisher named on its Chrome Web Store page ([source on GitHub](https://github.com/shane1595042264/job-login-autofill)). It fills in and submits sign-in and create-account forms on job application sites, on any other site you add yourself (from the toolbar popup or Settings → Sites), and, only if you choose **Every site except a block list**, on every other website's sign-in and sign-up forms too. Forms it recognizes as newsletters, checkouts or account settings are left alone. It has no analytics, no ads and no tracking. The extension sends the developer only the feedback you choose to send.

It fills in, reads and sends nothing until you agree on its settings page, which opens when you install it. Only the Send feedback window works before that, and it sends only what you choose, when you press Send.

## What it uses, and why

| Data | Why | Where it is kept |
|---|---|---|
| Email, password, name, phone and country in your settings (the country is United States until you change it) | To fill in sign-in and sign-up forms | Encrypted (AES-256) in the extension's storage on your computer. Not synced |
| Pages on the sites you allow | To find sign-in, sign-up and verification-code forms, press their buttons, and after a sign-in or sign-up read the text that newly appears, to see if it was rejected | Your browser keeps the page's text, and which steps were already submitted, for that tab until you close it. The extension also notes which steps it submitted on which site (and for which employer, where the address names one), in Chrome's memory only, so a page that comes back isn't sent again; that note is gone when you quit Chrome |
| Unread Gmail inbox messages (sender, subject, preview, and the body of a verification email), **only if you turn this on** | To enter a verification code a site just sent you, or open a Workday verification link | Not saved by the extension. An email opened for its link is usually marked as read (on Workday, this employer's emails, and at most one other employer's per search), and can appear in Chrome's history |
| AI provider key, **only if you add one** | To have an AI model read sign-in errors with unfamiliar wording | Encrypted on your computer. Not synced |
| Preferences, such as your site lists, and the Gmail address to read codes from if you enter one | To remember your settings | Chrome's synced storage, so Google syncs them if you use Chrome sync |
| Feedback, **only when you press Send**: what you write, pictures you add, the extension's version, your browser and operating system, and the name of the site you were on (such as careers.example.com, not the full address) unless you leave it out. The server also gets your IP address, as any website does | To understand and fix problems you report | On the developer's Jira board until the developer deletes it. See [Feedback you send](#feedback-you-send) |

## Feedback you send

The feedback window is opened from the extension's toolbar button or its settings page. Nothing in it leaves your computer until you press Send. You see every picture before it's sent, and can open it full size or remove it.

- **Pictures** get there only if you paste, drag or choose them, or press **Add a picture of the page you were on** (which takes the visible part of the tab you were on). The extension never reads your clipboard; a picture you paste is handed over by Chrome only when you paste it. JPEG and WebP pictures, such as photos from a phone, are redrawn before sending, so camera details such as where a photo was taken aren't sent.
- **Until you send it**, what you've written is kept in Chrome's memory, so closing the window doesn't lose it. It's gone once you send it or quit Chrome.
- **When you press Send**, the feedback goes over an encrypted (HTTPS) connection to the developer's server, which passes it to the developer's Jira board as a ticket and shows you the ticket's number, such as JLAF-12. The server stores nothing and doesn't log what you write or the pictures.
- **To limit abuse**, the server keeps a scrambled (salted hash) form of your IP address, in memory only, and drops it about an hour after your last feedback (sooner if the server restarts).
- **The host's logs:** Railway, which runs the server, logs every request to it, including visits to this website's pages such as this policy: the IP address, browser details (user agent), the page asked for and the time, but not what you write. The developer can see the last 7 days of these logs and can't delete them. Railway decides how long it keeps them (its plans show up to 90 days) and handles them under [its own privacy policy](https://railway.com/legal/privacy).
- **Tickets are kept** in the developer's Jira, which Atlassian hosts and handles only on the developer's instructions (see [Atlassian's data processing terms](https://www.atlassian.com/legal/data-processing-addendum)), until the developer deletes them once the problem is dealt with. To have yours deleted sooner, ask using the ticket's number (see [Contact](#contact)).

Don't include passwords or other secrets in feedback or its pictures.

## Who receives data

- **The sites you allow** receive your login and sign-up details, and the verification code from your Gmail when they ask for one, over an encrypted (HTTPS) connection, when their forms are filled in and submitted. These are the job platforms and any site you add yourself, whatever it is. If you choose **Every site except a block list**, every https site that isn't on that list gets them when the extension finds a sign-in or sign-up form there, shops and forums included. Another company's frame inside a page, such as an ad, doesn't get them unless it's on a job platform, another hiring system the extension knows, or a site you added. A page Chrome loads ahead of time, before you open it, gets nothing until you do. The staff sign-in pages it knows on job platforms don't: Workday's for employees, SAP's company sign-in, SuccessFactors outside its career pages, and recruiters' sign-ins on BrassRing, Jobvite and Taleo. On iCIMS, recruiters and applicants sign in on the same page, so that one does.
- **Which email is used:** a code from Gmail is used only if the email came from that site's own domain or its job platform, or, on a job platform, from the .com, .net or .org domain of the employer named at the start of the site's address (acme.com for careers-acme.icims.com). Verification links are opened only on Workday: only from an email sent by Workday's own domains, and only if the link leads back to the same employer's Workday site, over HTTPS. That employer's emails are opened first, and at most one other employer's Workday email per search. Other mail is left alone.
- **Terms and privacy notices:** on Workday and SuccessFactors, submitting a sign-up form includes accepting that employer's terms and privacy notice for you, and on iCIMS so does submitting its first email step (used both to sign in and to sign up), unless you turn off automatic submitting. On any site, pressing a button such as Create account, Continue or Sign in for you can also accept terms printed beside it. "Only sign in" leaves the sign-up forms' terms to you, but it still accepts iCIMS's, and still presses Continue and Sign in, since those steps also sign you in.
- **Google (Gmail)** is asked for your unread inbox messages, using the Gmail sign-in already in your Chrome, if you turn this on.
- **The AI provider whose key you added** (Google Gemini, OpenAI, Anthropic or xAI) receives your key and, if a sign-in form is showing after a sign-in or sign-up, the text that newly appeared on the page, when its wording is unfamiliar (usually just the error, at most 1,500 characters), with email addresses and your saved name and phone number blanked out. Its own privacy policy applies. On a free plan the provider may keep this text, use it to improve its products, and let its staff read it (Google's free Gemini plan does), so use a paid key if that matters to you. With no key, Chrome's on-device model or a keyword check is used and nothing is sent.
- **Google (Chrome sync)** keeps your preferences, such as your site lists and the Gmail address to read codes from, in your Google Account if you use Chrome sync, under [Google's privacy policy](https://policies.google.com/privacy).
- **The developer** receives feedback you send, through the developer's server on Railway and the developer's Jira board on Atlassian, as described above. Railway and Atlassian may handle it in the United States or other countries, whose laws may protect data less than the laws where you live.

Nobody else receives it. Data is not sold or transferred to anyone else, not used for advertising, credit or lending decisions, and not used for anything unrelated to filling in the login you saved and fixing problems you report. Your login, Gmail messages and AI key never go to the developer.

## Limited Use

The use of information received from Google APIs, and of all user data, adheres to the [Chrome Web Store User Data Policy](https://developer.chrome.com/docs/webstore/program-policies/limited-use), including the Limited Use requirements.

## Deleting your data

Clear the fields under Settings → Account, and remove keys under Settings → AI. Removing the extension from Chrome deletes everything it stored on that computer. Preferences that Chrome synced may stay in your Google Account: deleting Chrome's synced data at [chrome.google.com/data](https://chrome.google.com/data) removes them, but it also removes all your other synced Chrome data, such as bookmarks and passwords. For feedback you sent, see [Feedback you send](#feedback-you-send).

## Your rights

Wherever you live, you can ask for a copy of feedback you sent, or have it corrected, restricted or deleted, using its ticket number (see [Contact](#contact)). Everything else the extension uses stays on your computer, or goes only to the services you chose (the sites you allow, Gmail, your AI provider), so the developer never has it.

If you're in the EU, the EEA or the UK: feedback is handled because you chose to send it (your consent, which you can withdraw by asking for deletion). The scrambled IP address is kept to stop abuse (the developer's legitimate interest, which you can object to; it's dropped within about an hour anyway). Railway keeps its request logs to run and protect its service, under its own privacy policy; the developer can't turn them off or delete them. You can also ask for your feedback in a portable form, and you can complain to your data protection authority.

The extension doesn't track you across websites, so Do Not Track signals don't change anything it does.

## Children

The extension is for people applying for jobs. It isn't directed at children under 13, and the developer doesn't knowingly receive their data.

## Changes

Changes to this policy appear on this page, with a new date at the top. If the extension starts using data in a new way, it asks for your agreement again first.

This page describes version 3.2.1 and later. Versions 3.2.0 and earlier were less strict: they filled in your login, name and phone on other kinds of forms too, such as newsletters, checkouts and password changes, and submitted some of them; they filled in staff sign-ins on job platforms and, with every site allowed, other companies' frames inside a page; they could sign in, or make an account, on a page Chrome had loaded ahead of time, before you opened it; "Only sign in" still submitted a page that had only a sign-up form; on job platforms and sites you added, they didn't check who sent an emailed code or link, or where the link led; and, only if you turned on "Offer screenshots I take", they looked for a picture on your clipboard while the feedback window was open. Chrome installs new versions by itself.

## Contact

Email the address shown in the extension's contact information on its Chrome Web Store page (in Chrome, open chrome://extensions, then the extension's Details, then View in Chrome Web Store), or [open an issue on GitHub](https://github.com/shane1595042264/job-login-autofill/issues). Issues are public, so in an issue give only a ticket number, never personal details. Privacy requests are answered within 30 days.
