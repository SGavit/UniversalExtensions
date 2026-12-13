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
    const id = host === "youtu.be" ? parts[0] :
      (url.searchParams.get("v") || (["shorts", "live", "embed"].includes(parts[0]) ? parts[1] : ""));
    return /^[A-Za-z0-9_-]{11}$/.test(id || "") ? id : null;
  }

  function readCurrentTitle() {
    const candidates = [
      document.querySelector("ytd-watch-metadata h1 yt-formatted-string"),
      document.querySelector("ytd-watch-metadata h1"),
      document.querySelector("h1.title"),
      document.querySelector('meta[property="og:title"]'),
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
      player?.publishDate, player?.uploadDate,
      document.querySelector('meta[itemprop="datePublished"]')?.content,
      document.querySelector('meta[itemprop="uploadDate"]')?.content,
      document.querySelector('meta[itemprop="dateCreated"]')?.content,
      document.querySelector('#info-strings yt-formatted-string')?.textContent,
      document.querySelector('#date-text')?.textContent,
      document.querySelector('ytd-video-primary-info-renderer .date')?.textContent
    ];
    for (const candidate of candidates) {
      const match = String(candidate || "").match(/\b(19\d{2}|20\d{2})\b/);
      if (match) return match[1];
    }
    return "";
  }

  function addButtonStyles() {
    if (document.getElementById("glory-importer-styles")) return;
    const style = document.createElement("style");
    style.id = "glory-importer-styles";
    style.textContent = `
      #${BUTTON_ID}{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:36px;padding:0 15px;margin:0 8px 0 0;border:0;border-radius:18px;background:#174d45;color:#d8fff1;font:600 13px/1 system-ui,-apple-system,"Segoe UI",sans-serif;cursor:pointer;white-space:nowrap}
      #${BUTTON_ID}:hover{background:#21695b}
      #${BUTTON_ID}:disabled{opacity:.65;cursor:wait}
      #${BUTTON_ID} .glory-mark{display:inline-grid;place-items:center;width:19px;height:19px;border-radius:6px;background:#65d6b1;color:#08251c;font-weight:900;font-size:12px}
      #glory-importer-overlay{position:fixed;inset:0;z-index:2147483647;background:rgba(0,0,0,.58);display:grid;place-items:center;padding:16px;font:14px system-ui,-apple-system,"Segoe UI",sans-serif}
      #glory-importer-dialog{width:min(360px,100%);background:#fff;color:#17211f;border-radius:16px;padding:20px;box-shadow:0 18px 60px rgba(0,0,0,.35)}
      #glory-importer-dialog h2{font-size:18px;margin:0 0 6px}
      #glory-importer-dialog p{color:#596561;margin:0 0 16px;line-height:1.45}
      #glory-importer-dialog button{border:0;border-radius:9px;padding:11px 13px;font:600 13px system-ui;cursor:pointer}
      .glory-choice{display:block;width:100%;text-align:left;background:#edf5f2;color:#16483e;margin:8px 0}
      .glory-secondary{background:#eef0ef;color:#26332f}
      .glory-primary{background:#174d45;color:white}
      .glory-field{display:flex;gap:9px;align-items:center;padding:9px 0;color:#25332e}
      .glory-actions{display:flex;gap:8px;justify-content:flex-end;margin-top:16px}
      @media(max-width:520px){#${BUTTON_ID}{min-height:34px;padding:0 12px;font-size:12px}}
    `;
    document.documentElement.append(style);
  }

  function showPageStatus(message, isError = false) {
    let toast = document.getElementById("glory-importer-toast");
    if (!toast) {
      toast = document.createElement("div");
      toast.id = "glory-importer-toast";
      Object.assign(toast.style, {
        position:"fixed",right:"20px",bottom:"20px",zIndex:"2147483647",
        maxWidth:"min(380px, calc(100vw - 32px))",padding:"12px 16px",
        borderRadius:"10px",background:"#153f35",color:"#effff8",
        font:"600 13px/1.45 system-ui",boxShadow:"0 8px 28px rgba(0,0,0,.25)"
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
    let title = "";
    for (let attempt = 0; attempt < 16; attempt++) {
      if (currentVideoId() !== initialId) return null;
      title = readCurrentTitle();
      const usable = title && !/^youtube$/i.test(title) && !/loading\.\.\.$/i.test(title);
      if (usable && (!previousVideoTitle || title !== previousVideoTitle)) break;
      await new Promise(resolve => setTimeout(resolve, 150));
    }
    if (currentVideoId() !== initialId || !title || (previousVideoTitle && title === previousVideoTitle)) return null;
    return { title, url:"https://www.youtube.com/watch?v="+initialId, videoId:initialId, year:readPublishedYear() };
  }

  async function submitImport(mode, fields, overlay) {
    const buttons = overlay.querySelectorAll("button");
    buttons.forEach(button => button.disabled = true);
    try {
      const video = await getFreshVideoData();
      if (!video) throw new Error("Open a YouTube video and wait for its title to load.");
      const result = await chrome.runtime.sendMessage({
        type:"GLORY_IMPORT_YOUTUBE_VIDEO", mode, fields, video
      });
      if (!result?.ok) throw new Error(result?.error || "Could not import into Glory.");
      overlay.remove();
      showPageStatus(mode === "existing" ? "Selected details sent to your existing Glory song. Review before saving." : "Opening Glory CMS with all detected details.");
    } catch (error) {
      showPageStatus(error?.message || "Could not send this video to Glory.", true);
      buttons.forEach(button => button.disabled = false);
    }
  }

  function openImportDialog() {
    document.getElementById("glory-importer-overlay")?.remove();
    const overlay = document.createElement("div");
    overlay.id = "glory-importer-overlay";
    const dialog = document.createElement("div");
    dialog.id = "glory-importer-dialog";
    overlay.append(dialog);

    const heading = document.createElement("h2");
    heading.textContent = "Add to Glory";
    const intro = document.createElement("p");
    intro.textContent = "Choose where you want to add this YouTube video.";
    const newButton = document.createElement("button");
    newButton.className = "glory-choice";
    newButton.textContent = "＋  New Song";
    const existingButton = document.createElement("button");
    existingButton.className = "glory-choice";
    existingButton.textContent = "✎  Existing Song";
    const cancel = document.createElement("button");
    cancel.className = "glory-secondary";
    cancel.textContent = "Cancel";

    dialog.append(heading,intro,newButton,existingButton);
    const fieldsPanel = document.createElement("div");
    fieldsPanel.hidden = true;
    const fieldsIntro = document.createElement("p");
    fieldsIntro.textContent = "Select only the fields you want to update.";
    fieldsPanel.append(fieldsIntro);
    const options = [
      ["title","Song title",true],
      ["youtube","YouTube link",true],
      ["year","Year",false],
      ["language","Language",false]
    ];
    const checks = {};
    for (const [key,label,checked] of options) {
      const row = document.createElement("label");
      row.className = "glory-field";
      const input = document.createElement("input");
      input.type = "checkbox";
      input.checked = checked;
      checks[key] = input;
      const text = document.createElement("span");
      text.textContent = label;
      row.append(input,text);
      fieldsPanel.append(row);
    }
    const actions = document.createElement("div");
    actions.className = "glory-actions";
    const back = document.createElement("button");
    back.className = "glory-secondary";
    back.textContent = "Back";
    const apply = document.createElement("button");
    apply.className = "glory-primary";
    apply.textContent = "Apply selected";
    actions.append(back,apply);
    fieldsPanel.append(actions);
    dialog.append(fieldsPanel,cancel);

    newButton.addEventListener("click", () => submitImport("new", [], overlay));
    existingButton.addEventListener("click", () => {
      intro.hidden = true;
      newButton.hidden = true;
      existingButton.hidden = true;
      fieldsPanel.hidden = false;
    });
    back.addEventListener("click", () => {
      fieldsPanel.hidden = true;
      intro.hidden = false;
      newButton.hidden = false;
      existingButton.hidden = false;
    });
    cancel.addEventListener("click", () => overlay.remove());
    apply.addEventListener("click", () => {
      const selected = Object.keys(checks).filter(key => checks[key].checked);
      if (!selected.length) {
        showPageStatus("Select at least one field to update.", true);
        return;
      }
      submitImport("existing", selected, overlay);
    });
    overlay.addEventListener("click", event => { if (event.target === overlay) overlay.remove(); });
    document.body.append(overlay);
  }

  function createButton() {
    const button = document.createElement("button");
    button.id = BUTTON_ID;
    button.type = "button";
    button.innerHTML = '<span class="glory-mark">G</span><span>Add to Glory</span>';
    button.addEventListener("click", event => {
      event.preventDefault();
      event.stopPropagation();
      openImportDialog();
    });
    return button;
  }

  function placeButton() {
    const videoId = currentVideoId();
    if (!videoId) { document.getElementById(BUTTON_ID)?.remove(); return; }
    if (lastRenderedVideoId && videoId !== lastRenderedVideoId) previousVideoTitle = lastRenderedTitle;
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
    requestAnimationFrame(() => { scheduled = false; placeButton(); });
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type !== "GLORY_TRIGGER_IMPORT") return false;
    openImportDialog();
    sendResponse({ok:true});
    return false;
  });

  window.addEventListener("yt-navigate-finish", schedulePlacement);
  window.addEventListener("yt-page-data-updated", schedulePlacement);
  window.addEventListener("popstate", schedulePlacement);
  observer = new MutationObserver(schedulePlacement);
  observer.observe(document.documentElement,{childList:true,subtree:true});
  schedulePlacement();
})();
