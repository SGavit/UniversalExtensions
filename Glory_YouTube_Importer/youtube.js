(() => {
  "use strict";
  function getVideoData() {
    const url = new URL(location.href);
    const host = url.hostname.toLowerCase().replace(/^www\./, "");
    const parts = url.pathname.split("/").filter(Boolean);
    let id = host === "youtu.be" ? parts[0] : url.searchParams.get("v");
    if (!id && ["shorts", "live", "embed"].includes(parts[0])) id = parts[1];
    if (!/^[A-Za-z0-9_-]{11}$/.test(id || "")) return null;
    const titleNode = document.querySelector("h1.ytd-watch-metadata yt-formatted-string, h1.title, meta[name='title']");
    const title = (titleNode?.getAttribute("content") || titleNode?.textContent || document.title.replace(/\s*-\s*YouTube\s*$/i, "")).trim();
    return { title, url: "https://www.youtube.com/watch?v=" + id, videoId: id };
  }
  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type !== "GLORY_GET_YOUTUBE_VIDEO") return false;
    const video = getVideoData();
    sendResponse(video ? { ok: true, video } : { ok: false, error: "Open an individual YouTube video, not the home page or a playlist." });
    return false;
  });
})();
