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

## Update to a new version

When a new version is ready, the form will show a banner at the top (and the toolbar icon may show an **UP** badge). You can also click **Check for updates** next to the version at the top of the form, or click the toolbar button, to check right away instead of waiting. Nothing installs itself; that is a Chrome rule for this kind of install.

1. Download the new zip and unzip it.
2. Replace the old folder’s contents with the new files (or unzip over the same folder). The folder path Chrome already loaded should stay the same.
3. Open `chrome://extensions`.
4. Find **New Family Check-In Helper** and click **Reload**.

If Reload is missing, click **Remove**, then **Load unpacked** and choose the new folder again.

## For the person who publishes a new version (Mike)

1. Change the version in two places, using the same number: `manifest.json` (`"version": "1.7.0"`) and `form.js` (`var VERSION = '1.7.0';`).
2. Edit `version.json` in this folder: set `"version"` to that same number, write a short `"notes"` sentence, and put a download link in `"download"` (or leave it blank).
3. Upload `version.json` to the host URL in `config.js`. Until that URL is set to a real file, the “new version” banner will not appear, which is fine.
4. Zip the extension folder and share it with the team. Volunteers follow **Update to a new version** above.

To start sending version notices, put a real raw URL in `config.js` (the first setting in that file). A GitHub file’s “raw” link works. The extension only reads the version number, notes, and download link from that file. It will never run code from the web.

## Troubleshooting

- **Nothing happens when I click the icon.** Sign in to Planning Center in Chrome first, then click it again.
- **Chrome says the extension is missing or could not be loaded.** The folder was moved or renamed. Load unpacked again and pick the folder.
- **I still have the old bookmark.** You can leave it or delete it. The toolbar button replaces it.

This extension only talks to Planning Center in your signed-in browser, and (if configured) to the version file described above. It can only do what your Planning Center account is already allowed to do.
