"use strict";

const CMS_NEW_SONG_URL = "https://sgavit.github.io/glory-web-app/#/admin/songs/new";
const PENDING_KEY = "gloryYoutubeImportPending";

function isValidVideo(video) {
  return Boolean(
    video &&
    typeof video.title === "string" &&
    video.title.trim() &&
    typeof video.videoId === "string" &&
    /^[A-Za-z0-9_-]{11}$/.test(video.videoId)
  );
}

async function openGlory(video) {
  if (!isValidVideo(video)) {
    throw new Error("Could not detect the current YouTube video's title.");
  }

  const pending = {
    title: video.title.trim(),
    videoId: video.videoId,
    url: "https://www.youtube.com/watch?v=" + video.videoId,
    year: typeof video.year === "string" && /^(19|20)\\d{2}$/.test(video.year) ? video.year : "",
    createdAt: Date.now(),
    source: "glory-youtube-importer"
  };

  await chrome.storage.local.set({ [PENDING_KEY]: pending });
  await chrome.tabs.create({ url: CMS_NEW_SONG_URL, active: true });
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type !== "GLORY_IMPORT_YOUTUBE_VIDEO") return false;

  const senderUrl = sender.url || sender.tab?.url || "";
  if (!/^https:\/\/(?:www\.|m\.)?(?:youtube\.com|youtu\.be)\//i.test(senderUrl)) {
    sendResponse({ ok: false, error: "Import requests are accepted only from YouTube pages." });
    return false;
  }

  openGlory(message.video)
    .then(() => sendResponse({ ok: true }))
    .catch(error => sendResponse({ ok: false, error: error?.message || "Could not open Glory CMS." }));

  return true;
});

chrome.action.onClicked.addListener(async tab => {
  if (!tab?.id || !/^https:\/\/(?:www\.|m\.)?(?:youtube\.com|youtu\.be)\//i.test(tab.url || "")) return;
  try {
    await chrome.tabs.sendMessage(tab.id, { type: "GLORY_TRIGGER_IMPORT" });
  } catch (_) {
    // The in-page button remains the primary workflow; refresh the YouTube tab if the script is unavailable.
  }
});