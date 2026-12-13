"use strict";

const CMS_URL = "https://sgavit.github.io/glory-web-app/";
const CMS_NEW_SONG_URL = CMS_URL + "#/admin/songs/new";
const PENDING_KEY = "gloryYoutubeImportPending";

function isValidVideo(video) {
  return Boolean(video && typeof video.title === "string" && video.title.trim() &&
    typeof video.videoId === "string" && /^[A-Za-z0-9_-]{11}$/.test(video.videoId));
}

function makePending(video) {
  return {
    title: video.title.trim(),
    videoId: video.videoId,
    url: "https://www.youtube.com/watch?v=" + video.videoId,
    year: typeof video.year === "string" && /^(19|20)\d{2}$/.test(video.year) ? video.year : "",
    createdAt: Date.now(),
    source: "glory-youtube-importer"
  };
}

async function findGloryTabs() {
  const tabs = await chrome.tabs.query({ url: "https://sgavit.github.io/glory-web-app/*" });
  return tabs.sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0));
}

async function importNewSong(video) {
  const tabs = await findGloryTabs();
  if (!tabs.length) {
    await chrome.storage.local.set({ [PENDING_KEY]: makePending(video) });
    await chrome.tabs.create({ url: CMS_NEW_SONG_URL, active: true });
    return;
  }

  const tab = tabs[0];
  let approval;
  try {
    approval = await chrome.tabs.sendMessage(tab.id, { type: "GLORY_CONFIRM_NEW_SONG_NAVIGATION" });
  } catch (_) {
    throw new Error("Your Glory tab needs a refresh before it can be reused. Refresh it and try again.");
  }
  if (!approval?.confirmed) throw new Error("Cancelled. Your current Glory page was left unchanged.");

  await chrome.storage.local.set({ [PENDING_KEY]: makePending(video) });
  await chrome.tabs.update(tab.id, { url: CMS_NEW_SONG_URL, active: true });
}

async function importIntoExistingSong(video, fields) {
  const selected = Array.isArray(fields) ? fields.filter(x => ["title", "youtube", "year", "language"].includes(x)) : [];
  if (!selected.length) throw new Error("Select at least one field to update.");

  const tabs = await findGloryTabs();
  if (!tabs.length) throw new Error("No Glory tab found. Open the song you want to edit in Glory CMS first.");

  let result;
  try {
    result = await chrome.tabs.sendMessage(tabs[0].id, {
      type: "GLORY_APPLY_EXISTING_SONG_IMPORT",
      video: makePending(video),
      fields: selected
    });
  } catch (_) {
    throw new Error("Could not reach the existing Glory page. Refresh that tab and try again.");
  }
  if (!result?.ok) throw new Error(result?.error || "Could not update the existing song form.");
  await chrome.tabs.update(tabs[0].id, { active: true });
  return result;
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type !== "GLORY_IMPORT_YOUTUBE_VIDEO") return false;

  const senderUrl = sender.url || sender.tab?.url || "";
  if (!/^https:\/\/(?:www\.|m\.)?(?:youtube\.com|youtu\.be)\//i.test(senderUrl)) {
    sendResponse({ ok: false, error: "Import requests are accepted only from YouTube pages." });
    return false;
  }
  if (!isValidVideo(message.video)) {
    sendResponse({ ok: false, error: "Could not detect the current YouTube video's title." });
    return false;
  }

  const task = message.mode === "existing"
    ? importIntoExistingSong(message.video, message.fields)
    : importNewSong(message.video);

  task.then(() => sendResponse({ ok: true }))
    .catch(error => sendResponse({ ok: false, error: error?.message || "Could not import into Glory." }));
  return true;
});

chrome.action.onClicked.addListener(async tab => {
  if (!tab?.id || !/^https:\/\/(?:www\.|m\.)?(?:youtube\.com|youtu\.be)\//i.test(tab.url || "")) return;
  try {
    await chrome.tabs.sendMessage(tab.id, { type: "GLORY_TRIGGER_IMPORT" });
  } catch (_) {
    // Refresh the YouTube tab if its content script is unavailable.
  }
});
