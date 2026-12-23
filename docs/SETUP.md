# Setup guide

Takes about five minutes. You need a computer with Google Chrome; it doesn't work on phones.

## 1. Install it

**Already have the copy from the ZIP?** Do this first. Click its icon, then **All settings…**, and on the **Account** page click **Show** and write down your email and password (and any sites you added under **Sites**): removing the copy deletes them, and the store copy starts empty. A saved AI key can't be shown again, so have that ready too. Then open `chrome://extensions` and click **Remove** on the card with the reload arrow. With both copies on, a sign-up can be sent twice.

**From the Chrome Web Store:** open [the extension's page](https://chromewebstore.google.com/detail/hopefbhjgkjlbdfjomgjiikfmdijldkc) in Chrome and click **Add to Chrome**. Updates install by themselves. Then go to step 2.

**Without the store:**

1. [Download the ZIP](https://github.com/shane1595042264/job-login-autofill/archive/refs/heads/main.zip) and unpack it: on a Mac, double-click it; on Windows, right-click it and choose **Extract All**.
2. Move the unpacked folder somewhere permanent, such as Documents. Chrome runs the extension from that folder, so deleting or moving it breaks the extension.
3. In Chrome, open `chrome://extensions` and turn on **Developer mode** (top right).
4. Click **Load unpacked** and choose the folder that has `manifest.json` in it. On Windows that's often a folder inside one of the same name.

## 2. Turn it on

The settings page opens by itself.

1. Read what the extension uses.
2. Under **Where it runs**, keep **Job platforms only**.
3. Turn on **Gmail** if you want codes entered for you.
4. Click **Agree and turn on**. If you turned on Gmail, Chrome asks to let the extension read mail.google.com: choose **Allow**.

## 3. Add your details

On the **Account** page, enter:

- **Email:** the one you apply with.
- **Password:** a new one you use only for job sites, never your email's password. The same password goes to every company, so if one leaks, only job accounts are exposed. Use at least 12 characters with upper and lower case, a number and a symbol, so every site accepts it.
- **Name, phone and country:** used when a site asks for them at sign-up. The country starts as United States.

Changes save as you type.

## 4. Gmail codes (optional)

- Be signed in to [Gmail](https://mail.google.com) in the same Chrome.
- If codes arrive at a different address than your sign-in email, enter it under **Settings → Gmail**.
- Only unread mail in the inbox is checked. Outlook, Yahoo and iCloud aren't supported; type those codes yourself.
- Only email from the job site or its hiring platform is used, or, for a code on a job platform, email from the employer's .com, .net or .org domain. A code from anyone else, such as a bank, is never typed in.
- Verification links are opened only on Workday, and only if the link leads back to the same employer's Workday site. That employer's emails are opened first, and at most one other employer's per search; an opened email is usually marked as read.

## 5. Pin it and try it

1. Click the puzzle icon in Chrome's toolbar and pin **Job Application Login Auto-Fill**.
2. Open a job on Workday or iCIMS and click **Apply**. The sign-in page should fill in and submit by itself.
3. On a company's own career site, click the extension's icon, then **Add this site**, and choose **Allow** when Chrome asks.

## What it does without asking

- It **creates an account** when a sign-in is rejected, or when a page has only a sign-up form. To stop that: **Settings → Signing in → Only sign in**.
- It **accepts the employer's terms and privacy notice** on Workday and SuccessFactors sign-up forms, and on iCIMS's first email step. On any site, pressing a button such as **Create account**, **Continue** or **Sign in** can also accept terms printed beside it. To read and accept them yourself, turn off **Submit when every field is filled**.

## What it doesn't do

- Fill in the application itself (resume, work history, questions).
- Solve CAPTCHAs. Solve it, and the extension carries on.
- Reset a forgotten password. If you already have an account with a different password, use the site's **Forgot password** and set it to your job-site password.
- Work on every site. If one misbehaves, click the icon and choose **Remove this site** or **Exclude this site**.
- Copy your login to another computer. Enter it on each one.

## Something wrong? Send feedback

1. On the page with the problem, click the extension's icon, then **Send feedback**. A small window opens.
2. Write what happened, and on which site.
3. Add pictures if they help, up to five:
   - Paste a screenshot: on a Mac, **Control+Shift+Command+4** copies one, then **⌘V** pastes it. On Windows, **Windows+Shift+S**, then **Ctrl+V**.
   - Drag a picture in, including the thumbnail a Mac shows after a screenshot.
   - Click **Add a picture of the page you were on**.
4. Press **Send** (or **⌘Enter** / **Ctrl+Enter**). It becomes a ticket for the developer, and the window shows its number, such as JLAF-12.

Nothing is sent until you press Send. Don't put your password in feedback.

## Optional: AI for unusual errors

Sites word "wrong password" in many ways. Without a key, Chrome's built-in model (where this Chrome has it) or a keyword check handles most of them. To use a cloud AI model instead, add your own key under **Settings → AI**. Don't share one key between people.

## Updating

Store version: updates by itself. If an update changes what the extension uses, the settings page opens again: click **Agree and turn on**, and choose **Allow** if Chrome asks. ZIP version: download the ZIP again, replace the folder's contents, and click the reload arrow on the extension's card in `chrome://extensions`. Your details are kept as long as the folder stays in the same place.
