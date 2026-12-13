const CMS_NEW_SONG_URL = "https://sgavit.github.io/glory-web-app/#/admin/songs/new";
const titleEl = document.getElementById("video-title");
const urlEl = document.getElementById("video-url");
const statusEl = document.getElementById("status");
const addButton = document.getElementById("add");
const YOUTUBE_URL_RE = /^https?:\/\/(?:www\.|m\.)?(?:youtube\.com|youtu\.be)\//i;

let currentVideo = null;

function setStatus(message, isError = false) {
  statusEl.textContent = message;
  statusEl.classList.toggle("error", isError);
}

async function getVideoFromTab(tab) {
  try {
    return await chrome.tabs.sendMessage(tab.id, { type: "GLORY_GET_YOUTUBE_VIDEO" });
  } catch (_) {
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ["youtube.js"]
    });
    return await chrome.tabs.sendMessage(tab.id, { type: "GLORY_GET_YOUTUBE_VIDEO" });
  }
}

async function loadCurrentVideo() {
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });

  if (!tab?.id || !YOUTUBE_URL_RE.test(tab.url || "")) {
    titleEl.textContent = "No YouTube video detected";
    setStatus("Open a YouTube video, then click the extension.", true);
    return;
  }

  try {
    const response = await getVideoFromTab(tab);
    if (!response?.ok || !response.video) {
      titleEl.textContent = "This page is not a video";
      setStatus(response?.error || "Open a YouTube video first.", true);
      return;
    }

    currentVideo = response.video;
    titleEl.textContent = currentVideo.title || "Untitled YouTube video";
    urlEl.textContent = currentVideo.url;
    addButton.disabled = false;
    setStatus("Ready to send to the Glory new-song form.");
  } catch (error) {
    titleEl.textContent = "Could not read this YouTube page";
    setStatus(error?.message || "Refresh the tab and try again.", true);
  }
}

addButton.addEventListener("click", async () => {
  if (!currentVideo) return;
  addButton.disabled = true;
  setStatus("Opening Glory CMS…");

  try {
    await chrome.storage.local.set({
      gloryYoutubeImportPending: {
        ...currentVideo,
        createdAt: Date.now(),
        source: "glory-youtube-importer"
      }
    });
    await chrome.tabs.create({ url: CMS_NEW_SONG_URL, active: true });
    window.close();
  } catch (error) {
    addButton.disabled = false;
    setStatus("Could not open Glory: " + (error?.message || "unknown error"), true);
  }
});

loadCurrentVideo();