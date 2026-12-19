# Testing steps for Chrome Web Store reviewers

No account, API key or real job application is needed. Nothing is sent anywhere unless you choose to, and Chrome asks before the extension can reach any site beyond ten job platforms.

## 1. Turn it on

1. After installing, the settings page opens at **Before you start**. Keep **Job platforms only** and leave Gmail off, then click **Agree and turn on**. With these choices Chrome asks for nothing.
2. On the **Account** page, enter any test email (such as reviewer@example.com) and a password (such as Example-Only-1!).
3. Open **Signing in** and turn off **Submit when every field is filled**, so no account is created on a real site.

## 2. Watch it fill a sign-in page

1. Open a careers site hosted on myworkdayjobs.com, for example https://nvidia.wd5.myworkdayjobs.com/NVIDIAExternalCareerSite.
2. Open any job, click **Apply**, then **Apply Manually**.
3. On the **Create Account** (or **Sign In**) page, the email and password fill in by themselves. With step 1.3 off, nothing is submitted.
4. Click the extension's toolbar button: it shows the site and "Autofill is on for this site".

## 3. Permissions asked for at runtime

- **One more site:** on any https page with a sign-in form, click the toolbar button, then **Add this site**. Chrome asks to allow just that site.
- **Every site:** Settings, **Sites**, **Everywhere except these**. Chrome asks for all websites.
- **Gmail:** Settings, **Gmail**, **Read codes and verification links**. Chrome asks for mail.google.com.
- **AI:** Settings, **AI**. Adding a key asks Chrome for that provider's address only. No key is needed to review; without one, Chrome's on-device model (if this Chrome has it) or a keyword check is used, and nothing is sent.

## 4. Send feedback

1. Go back to the Workday tab from step 2 (or any https page), click the toolbar button, then **Send feedback**. A small window opens.
2. Type a few words. Paste a screenshot, drag a picture in, or click **Add a picture of the page you were on**.
3. Optional: click **Turn on** next to **Offer screenshots I take**. Chrome asks for clipboard access. Copy a screenshot (on a Mac, Control+Shift+Command+4; on Windows, Windows+Shift+S), then click back into the window: it asks whether to add the screenshot.
4. Press **Send**. The window shows the ticket's number. Feedback is the only thing that reaches the developer.

The privacy policy is at https://job-login-autofill.up.railway.app/privacy.
