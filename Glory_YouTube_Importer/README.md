# Glory YouTube Importer

Chrome / Microsoft Edge Manifest V3 extension to import the current YouTube video's title and URL into the Glory CMS new-song form.

## Workflow
1. Open an individual YouTube video.
2. Click the extension toolbar icon.
3. Review the detected title and canonical video URL.
4. Click **＋ Add to Glory**.
5. The extension opens `https://sgavit.github.io/glory-web-app/#/admin/songs/new`.
6. When the form is ready, it fills Song title, YouTube URL, and a best-effort language guess.
7. Review the fields and save manually in Glory.

The extension never clicks Save or submits the form. Existing non-empty fields are preserved.

## Install
1. Extract this folder.
2. Open `chrome://extensions` or `edge://extensions`.
3. Enable **Developer mode**.
4. Click **Load unpacked** and select this folder (the one containing `manifest.json`).

## Language detection
Gujarati script is detected directly. Marathi, Dangi, Gamit, Mavchi and Hindi use a small title-word dictionary with script fallbacks. These languages can overlap, especially in Devanagari or transliterated titles, so the language guess must be checked before saving. This is heuristic detection, not translation.

## Scope
Runs only on YouTube video pages and the specified Glory GitHub Pages site. Uses `chrome.storage.local` for one pending video record. It does not read or modify existing songs, call Firebase, or submit the form.

## Troubleshooting
If the form does not fill, refresh the Glory new-song page after confirming the extension is enabled. If language is wrong, select the correct language manually before saving.
