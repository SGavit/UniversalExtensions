# Glory YouTube Importer

Chrome / Microsoft Edge Manifest V3 extension to send the current YouTube video directly to the Glory CMS new-song form.

## Workflow
1. Open an individual YouTube video.
2. Click **Add to Glory** directly on the YouTube page, near the video actions/title.
3. The extension reads the current video's title and canonical URL at click time, including after YouTube's in-page navigation.
4. Glory opens at `https://sgavit.github.io/glory-web-app/#/admin/songs/new`.
5. The extension fills the Song title and YouTube URL with the selected video's details. This intentionally replaces stale values in the new-song form.
6. A best-effort language suggestion may be selected. Check it, review the form, and save manually.

The extension never clicks Save or submits the form. It does not read, edit, or delete existing songs.

The toolbar icon can also trigger the same import while a YouTube video is active. The old popup files remain in the folder but are no longer the primary workflow.

## Install / update
1. Open `chrome://extensions` or `edge://extensions`.
2. Enable **Developer mode**.
3. Click **Load unpacked** and select this folder (the one containing `manifest.json`). If already installed, click the extension's **Reload** button after updating the files.

## Language detection
Gujarati script is detected directly. Marathi, Dangi, Gamit, Mavchi and Hindi use a small title-word dictionary. These languages can overlap, especially in Devanagari or transliterated titles, so verify the suggestion before saving. This is heuristic detection, not translation.

## Scope and safety
Runs only on YouTube video pages and the specified Glory GitHub Pages site. Uses `chrome.storage.local` for one pending video record, which expires after 10 minutes. The import only populates the new-song form; it does not call Firebase directly or submit the form.

## Troubleshooting
If the in-page button does not appear, reload the extension at `chrome://extensions` / `edge://extensions`, then reload the YouTube tab. If the CMS form does not fill, confirm that the new-song route is open and the extension is enabled.
