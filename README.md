# New Family Check-In Helper (Chrome extension)

Register a whole new family in Planning Center Check-Ins from a single form. This is the one-click version of the helper: after you are signed in, click the New Family button in Chrome’s toolbar and the form opens on its own.

You do **not** need the Chrome Web Store for this. It is an unpacked extension you install once on each check-in computer.

## Install (one time, about a minute)

The easiest way to install on a check-in computer is the [install page](index.html). Share that page over WhatsApp; it has a download button and numbered steps. Once GitHub Pages is on for this repo, that page will also be at https://mikematta.github.io/new-family-helper/.

Or follow the steps here:

1. If you received a zip file, unzip it. You should have a folder that contains `manifest.json`, `form.js`, and an `icons` folder. Keep that folder somewhere it will not be deleted, such as the computer’s Documents folder.
2. In Chrome, open a new tab and type `chrome://extensions` in the address bar. Press Enter.
3. Turn on **Developer mode** (the switch in the top right).
4. Click **Load unpacked** and choose the folder from step 1. (You can also drag the folder onto the extensions page.)
5. Pin it: click the puzzle-piece icon to the right of Chrome’s address bar, find **New Family Check-In Helper**, and click the pin. A navy people icon appears on the toolbar.

That’s it. Leave Developer mode on; Chrome needs it for unpacked extensions.

## Use it at the check-in desk

1. Sign in to Planning Center Check-Ins as you normally do.
2. Click the **New Family** icon in the toolbar. The Planning Center editor page opens and the family form appears automatically. You do not need to click a second time.
3. The form opens on a **search**. Type the family's last name, phone number or email and press Search.
   - **Found them:** you'll see each matching household with everyone in it. Click **Use this household**, then **Add a child** or **Add a parent / guardian**, fill in that person and click **Add to household**. They get the household's phone, email and address unless you tick "Different phone / email". You can add several people in a row.
   - **Fix someone's details:** in a household, click **Edit** next to a person. Change their name, gender, adult/child, phone, email, and (for a child) birthdate, grade or medical note. Click **Review changes** to see exactly what will change, then **Save changes**. Only the things you changed are saved. The household is refreshed afterwards. If Planning Center won't let your account edit that person, the helper says so and gives a link to open them in Check-Ins instead.
   - **Not found:** the new-family form opens with what you searched already filled in. Fill in the family and click **Create family**, just as before.
   - Already know they're new? Click **+ New family** to skip the search.

**Kids check-in report:** right-click the toolbar icon and choose **Open kids check-in report** (or click **Kids report** at the top of the form). One service at a time (9:00 / 11:00), refreshed every minute: each classroom with its kids (first name + last initial), kids registered today highlighted with **New registration · <date>**, and assigned teachers flagged if they haven't checked in. Read-only; it uses your own Planning Center sign-in. Not on Chrome, or using a phone? Follow the short steps on the [Kids Report page](report/) to save a bookmark, then open it while signed in to Planning Center Check-Ins.

If the form was hidden mid-way through a family, click the icon again on the same page and it comes back.

If you are already signed in, that is a single click. If you are signed out, sign in when Planning Center asks, and the form should open after you land on the editor page. If it doesn’t, click the icon once more.

## Updates

**The form updates itself.** From version 1.8.0, each time you click **New Family**, the extension loads the newest form from the web, so there is nothing to install on each computer when the form changes. The header shows the version number.

If the newest form can't be downloaded (for example the internet is down), the extension opens the copy built into it instead. The header then says **built-in** and a yellow note explains why. It works the same. You can also right-click the toolbar icon and choose **Open New Family (built-in copy)** at any time.

**The kids report:** the phone and computer **bookmark** always loads the latest report by itself. The report opened from the extension (right-click the icon → **Open kids check-in report**) is built into the extension, so changes to it (like the date picker and filters in 1.8.1) arrive only with a new extension zip.

When the extension itself needs an update, the form shows a banner and the toolbar icon may show an **UP** badge. To update: come back to the [install page](https://mikematta.github.io/new-family-helper/), download and unzip the new file over the same folder, open `chrome://extensions`, find **New Family Check-In Helper**, and click **Reload**.

## For the person who publishes (Mike)

- **Change the form:** edit `form.js`, bump `var VERSION`, run `node app-web/build.mjs app` and push the new `app/form-<version>.js` plus `app/app.json` to this repo. Every computer gets it the next time the form opens. Old `form-<version>.js` files stay on the site. Keep `/app-test/` for trying a change before release.
- **Roll back a bad form:** revert `app/app.json` to the previous commit (it points to the previous `form-<version>.js`). Or set `"mode": "bundled"` so everyone uses the built-in copy, or `"mode": "off"` with a `"message"` to pause the form.
- **Change the kids report:** edit `extension/report-core.js`, run `node report-web/build-report.mjs report-test` to try it at `/report-test/`, then `node report-web/build-report.mjs report` and push `report/kids-report.js`. Bookmarks get it right away; the copy built into the extension needs a new zip.
- **Change the extension itself** (rare): bump `manifest.json`, update `version.json` and the [install page](index.html), zip the folder as `New-Family-Helper-Extension.zip`, and push. Computers still on 1.5–1.7 will then see the update banner.

## Troubleshooting

- **Nothing happens when I click the icon.** Sign in to Planning Center in Chrome first, then click it again.
- **Chrome says the extension is missing or could not be loaded.** The folder was moved or renamed. Load unpacked again and pick the folder.
- **I still have the old bookmark.** You can leave it or delete it. The toolbar button replaces it.

This extension only talks to Planning Center in your signed-in browser, and to mikematta.github.io / GitHub for the form and the version file. The form runs inside the Planning Center page with your own sign-in, so it can only do what your Planning Center account is already allowed to do.
