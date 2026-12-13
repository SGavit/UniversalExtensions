(() => {
  "use strict";

  if (window.__gloryYouTubeImporterInstalled) return;
  window.__gloryYouTubeImporterInstalled = true;

  const BUTTON_ID = "glory-add-to-glory-button";
  let observer;
  let scheduled = false;
  let lastRenderedVideoId = currentVideoId();
  let lastRenderedTitle = readCurrentTitle();
  let previousVideoTitle = "";

  function currentVideoId() {
    const url = new URL(location.href);
    const host = url.hostname.toLowerCase().replace(/^www\./, "");
    const parts = url.pathname.split("/").filter(Boolean);
    const id = host === "youtu.be"
      ? parts[0]
      : (url.searchParams.get("v") || (["shorts", "live", "embed"].includes(parts[0]) ? parts[1] : ""));
    return /^[A-Za-z0-9_-]{11}$/.test(id || "") ? id : null;
  }

  function readCurrentTitle() {
    const candidates = [
      document.querySelector("ytd-watch-metadata h1 yt-formatted-string"),
      document.querySelector("ytd-watch-metadata h1"),
      document.querySelector("h1.title"),
      document.querySelector('meta[property="og:title"]') ,
      document.querySelector('meta[name="title"]')
    ];

    for (const node of candidates) {
      const value = node?.getAttribute?.("content") || node?.textContent || "";
      const title = value.trim();
      if (title && !/^youtube$/i.test(title) && !/loading\.\.\.$/i.test(title)) return title;
    }

    return document.title.replace(/\s*[-|]\s*YouTube\s*$/i, "").trim();
  }

  function readPublishedYear() {
    const player = window.ytInitialPlayerResponse?.microformat?.playerMicroformatRenderer;
    const candidates = [
      player?.publishDate,
      player?.uploadDate,
      document.querySelector('meta[itemprop="datePublished"]')?.content,
      document.querySelector('meta[itemprop="uploadDate"]')?.content,
      document.querySelector('meta[itemprop="dateCreated"]')?.content,
      document.querySelector('#info-strings yt-formatted-string')?.textContent,
      document.querySelector('#date-text')?.textContent,
      document.querySelector('ytd-video-primary-info-renderer .date')?.textContent
    ];

    for (const candidate of candidates) {
      const match = String(candidate || "").match(/\\b(19\\d{2}|20\\d{2})\\b/);
      if (match) return match[1];
    }
    return "";
  }

  function getVideoData() {
    const videoId = currentVideoId();
    if (!videoId) return null;
    const title = readCurrentTitle();
    if (!title) return null;
    return {
      title,
      url: "https://www.youtube.com/watch?v=" + videoId,
      videoId,
      year: readPublishedYear()
    };
  }

  function addButtonStyles() {
    if (document.getElementById("glory-importer-styles")) return;
    const style = document.createElement("style");
    style.id = "glory-importer-styles";
    style.textContent = `
      #${BUTTON_ID} {
        display:inline-flex;align-items:center;justify-content:center;gap:8px;
        min-height:36px;padding:0 15px;margin:0 8px 0 0;border:0;border-radius:18px;
        background:#174d45;color:#d8fff1;font:600 13px/1 system-ui,-apple-system,"Segoe UI",sans-serif;
        cursor:pointer;white-space:nowrap;transition:background .15s ease,transform .15s ease;
      }
      #${BUTTON_ID}:hover { background:#21695b; }
      #${BUTTON_ID}:disabled { opacity:.65;cursor:wait; }
      #${BUTTON_ID} .glory-mark {
        display:inline-grid;place-items:center;width:19px;height:19px;border-radius:6px;
        background:#65d6b1;color:#08251c;font-weight:900;font-size:12px;
      }
      @media(max-width:520px) {
        #${BUTTON_ID} { min-height:34px;padding:0 12px;font-size:12px; }
      }
    `;
    document.documentElement.append(style);
  }

  function showPageStatus(message, isError = false) {
    let toast = document.getElementById("glory-importer-toast");
    if (!toast) {
      toast = document.createElement("div");
      toast.id = "glory-importer-toast";
      Object.assign(toast.style, {
        position: "fixed", right: "20px", bottom: "20px", zIndex: "2147483647",
        maxWidth: "min(380px, calc(100vw - 32px))", padding: "12px 16px",
        borderRadius: "10px", background: "#153f35", color: "#effff8",
        font: "600 13px/1.45 system-ui", boxShadow: "0 8px 28px rgba(0,0,0,.25)"
      });
      document.body.append(toast);
    }
    toast.textContent = message;
    toast.style.background = isError ? "#6b2929" : "#153f35";
    clearTimeout(toast.__gloryTimer);
    toast.__gloryTimer = setTimeout(() => toast.remove(), 4500);
  }

  async function getFreshVideoData() {
    const initialId = currentVideoId();
    if (!initialId) return null;

    // When YouTube changes videos without reloading, the old title can remain
    // in the DOM briefly. Do not accept that previous title for the new video.
    let title = "";
    for (let attempt = 0; attempt < 16; attempt++) {
      if (currentVideoId() !== initialId) return null;
      title = readCurrentTitle();
      const looksUsable = title && !/^youtube$/i.test(title) && !/loading\.\.\.$/i.test(title);
      const isPreviousTitle = previousVideoTitle && title === previousVideoTitle;
      if (looksUsable && !isPreviousTitle) break;
      await new Promise(resolve => setTimeout(resolve, 150));
    }

    if (currentVideoId() !== initialId || !title || (previousVideoTitle && title === previousVideoTitle)) return null;
    return {
      title,
      url: "https://www.youtube.com/watch?v=" + initialId,
      videoId: initialId,
      year: readPublishedYear()
    };
  }

  async function sendCurrentVideo(button) {
    if (button?.disabled) return;
    if (button) {
      button.disabled = true;
      button.dataset.originalText = button.textContent;
      button.lastChild.textContent = "Preparing…";
    }

    try {
      const video = await getFreshVideoData();
      if (!video) {
        showPageStatus("Open a YouTube video and wait for its title to load.", true);
        return;
      }

      const result = await chrome.runtime.sendMessage({
        type: "GLORY_IMPORT_YOUTUBE_VIDEO",
        video
      });

      if (!result?.ok) throw new Error(result?.error || "Could not open Glory CMS.");
      showPageStatus("Opening Glory CMS with: " + video.title);
    } catch (error) {
      showPageStatus(error?.message || "Could not send this video to Glory.", true);
    } finally {
      if (button?.isConnected) {
        button.disabled = false;
        button.innerHTML = '<span class="glory-mark">G</span><span>Add to Glory</span>';
      }
    }
  }

  function createButton() {
    const button = document.createElement("button");
    button.id = BUTTON_ID;
    button.type = "button";
    button.innerHTML = '<span class="glory-mark">G</span><span>Add to Glory</span>';
    button.addEventListener("click", event => {
      event.preventDefault();
      event.stopPropagation();
      sendCurrentVideo(button);
    });
    return button;
  }

  function placeButton() {
    const videoId = currentVideoId();
    if (!videoId) {
      document.getElementById(BUTTON_ID)?.remove();
      return;
    }

    if (lastRenderedVideoId && videoId !== lastRenderedVideoId) {
      previousVideoTitle = lastRenderedTitle;
    }
    if (videoId !== lastRenderedVideoId) lastRenderedVideoId = videoId;
    const currentTitle = readCurrentTitle();
    if (currentTitle) lastRenderedTitle = currentTitle;

    addButtonStyles();
    let button = document.getElementById(BUTTON_ID);
    if (!button) button = createButton();

    const actions = document.querySelector("#top-level-buttons-computed");
    const title = document.querySelector("ytd-watch-metadata #title, #above-the-fold #title");
    const target = actions || title;
    if (target && button.parentElement !== target) {
      if (actions) target.prepend(button);
      else target.append(button);
    }
  }

  function schedulePlacement() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      placeButton();
    });
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type !== "GLORY_TRIGGER_IMPORT") return false;
    sendCurrentVideo(document.getElementById(BUTTON_ID));
    sendResponse({ ok: true });
    return false;
  });

  window.addEventListener("yt-navigate-finish", schedulePlacement);
  window.addEventListener("yt-page-data-updated", schedulePlacement);
  window.addEventListener("popstate", schedulePlacement);

  observer = new MutationObserver(schedulePlacement);
  observer.observe(document.documentElement, { childList: true, subtree: true });
  schedulePlacement();
})();