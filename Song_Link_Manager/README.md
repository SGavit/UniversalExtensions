# Song Link Manager

A local-first Chrome/Edge extension for managing YouTube song links. It uses Manifest V3 and `chrome.storage.local`; no Firebase account, backend, or third-party service is required for library storage.

## Install in Chrome or Microsoft Edge

1. Extract `Song-Link-Manager.zip` to a folder.
2. Open `chrome://extensions` in Chrome or `edge://extensions` in Microsoft Edge.
3. Turn on **Developer mode**.
4. Select **Load unpacked**.
5. Choose the extracted `song-link-manager` folder (the folder containing `manifest.json`).
6. Click the extension icon to open the manager window.

## Main features

- Separate manager window, initially 430 × 620 px, with saved position and size.
- One manager window is reused when the toolbar icon is clicked again.
- Light, dark, and system themes.
- Add one song at a time; the dialog stays open so several songs can be added in one session.
- Bulk paste using `Song title | YouTube URL`, or paste one URL per line.
- YouTube title lookup through YouTube's public oEmbed endpoint. Titles can be edited before saving.
- Right-click inside the YouTube player to show an in-page “Save to Song Link Manager” action (YouTube suppresses the browser context menu in its player). Right-click a YouTube page outside the player, a YouTube link, or selected YouTube URL text to use the native extension context-menu actions. Clicking the extension toolbar icon while on a YouTube video also opens the review flow. These actions open the manager with the candidate ready for review.
- Strict duplicate detection: a matching normalized title **or** matching YouTube video ID blocks an addition.
- Recent-first ordering, optional custom ordering with drag-and-drop and move arrows.
- Search, automatic numbering, URL reveal/hide, edit, copy, open, delete confirmation, and Copy all.
- JSON export and duplicate-safe JSON import.
- All saved songs and preferences stay in the browser's local extension storage.

## Notes and browser limitations

- Chrome extensions cannot make a normal extension window's custom HTML header act as a native draggable title bar. This build uses the operating-system window frame for dragging and resizing; the branded header is part of the app UI.
- The extension window opens at 430 × 620 px and the app layout has a 360 × 450 px minimum viewport. Chromium's extension windows API does not expose native `minWidth` / `minHeight` constraints, so the operating system may allow a smaller outer window on some setups.
- Automatic title lookup requires an internet connection and may fail for private, removed, age-restricted, or otherwise unavailable videos. When lookup fails, enter the title manually.
- The context-menu action for selected links reads URLs present in selected text. Selecting several clickable link elements without selecting their URL text is not exposed consistently by Chrome's context-menu API.
- Data is stored per browser profile. Export a JSON backup before resetting or removing the browser profile. Removing the extension may remove its local data when Chrome asks whether to delete extension data.

## Project files

- `manifest.json` — Manifest V3 configuration and permissions.
- `background.js` — Window lifecycle, context menus, title lookup, and save handoff.
- `content.js` — In-player right-click action for YouTube pages.
- `index.html`, `styles.css`, `app.js` — Manager UI and song library logic.
- `icons/` — Extension icons.


## v1.0.5 save reliability fix

Song additions and edits are now committed to `chrome.storage.local` before the in-memory library is updated. A failed write leaves the entry in the dialog and displays the actual storage error instead of showing a false success. Bulk additions use the same commit path.


## Language, category, filters and copy

Songs can now be assigned a language and category. These appear as compact tags on each song tile.
Available languages: Gamit, Hindi, Marathi, Gujarati, English, Other.
Available categories: Worship, Praise, Hymn, Christmas, Easter, Children, Other.

Use the library filters to narrow by language and/or category, and sort by default order, newest, oldest, title A–Z or Z–A. **Copy all** copies the currently visible (filtered) songs and includes language/category labels.

Bulk paste supports:
`Song title | YouTube URL | Language | Category`
Language and category are optional. Existing backup files remain compatible; older songs simply show no metadata until edited.


## Custom language and category management (v1.0.7)

Use **Manage languages & categories** above the library to add, rename, and remove language/category options.
- New options are stored in `chrome.storage.local` and included in JSON backups.
- Renaming an option updates every song using it.
- Removing an option keeps the songs but clears that label.
- Existing predefined options remain available.
- Legacy songs and imported songs retain their metadata; metadata found in imports is added to the option lists.


### Large libraries
Version 1.0.7 uses virtual scrolling for the song list. Only visible rows and a small buffer are rendered, while search, filters, sorting, and Copy All continue to operate on the complete filtered library.
