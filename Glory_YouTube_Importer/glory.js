(() => {
  "use strict";
  const PENDING_KEY = "gloryYoutubeImportPending";
  let applying = false;
  let observer = null;
  const isNewSongRoute = () => location.hash.includes("/admin/songs/new");

  function detectLanguage(title) {
    const text = (title || "").toLowerCase();
    const words = text.normalize("NFC").split(/[^\p{L}\p{M}]+/u).filter(Boolean);
    const has = (...terms) => terms.some(term => words.includes(term));
    if (/[\u0A80-\u0AFF]/.test(title)) return { language: "Gujarati", confidence: "high" };
    if (has("ahe", "aahe", "majha", "maza", "tujha", "tuzha", "deva", "stuti", "aaradhana", "krupa", "mauli")) return { language: "Marathi", confidence: "medium" };
    if (has("dangi", "dangigeet")) return { language: "Dangi", confidence: "medium" };
    if (has("gamit", "gamiti")) return { language: "Gamit", confidence: "medium" };
    if (has("mavchi", "mavchigeet")) return { language: "Mavchi", confidence: "medium" };
    if (has("hai", "hain", "mera", "meri", "tera", "तेरा", "मेरे", "है", "हैं", "यीशु", "धन्यवाद", "स्तुति")) return { language: "Hindi", confidence: "medium" };
    if (/[\u0900-\u097F]/.test(title)) return { language: "Hindi", confidence: "low" };
    if (/[a-z]/i.test(title)) return { language: "English", confidence: "low" };
    return { language: "Other", confidence: "low" };
  }

  function setNativeValue(element, value) {
    const proto = element instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
    if (setter) setter.call(element, value); else element.value = value;
    element.dispatchEvent(new Event("input", { bubbles: true }));
    element.dispatchEvent(new Event("change", { bubbles: true }));
  }
  function findSongTitleInput() {
    for (const label of document.querySelectorAll("label")) {
      if (/song\s*title/i.test(label.textContent || "")) { const input = label.querySelector("input"); if (input) return input; }
    }
    return [...document.querySelectorAll("input")].find(el => /song title/i.test(el.getAttribute("aria-label") || el.placeholder || "")) || null;
  }
  function findYoutubeInput() { return document.querySelector('input[placeholder*="youtube.com/watch"], input[placeholder*="youtu.be"], input[inputmode="url"]'); }
  function findLanguageSelect() {
    for (const label of document.querySelectorAll("label")) {
      if (/language/i.test(label.textContent || "")) { const select = label.querySelector("select"); if (select) return select; }
    }
    return null;
  }
  async function applyPendingImport() {
    if (applying || !isNewSongRoute()) return;
    const stored = await chrome.storage.local.get(PENDING_KEY);
    const pending = stored[PENDING_KEY];
    if (!pending || pending.source !== "glory-youtube-importer" || !pending.url || !pending.title) return;
    const titleInput = findSongTitleInput(), youtubeInput = findYoutubeInput(), languageSelect = findLanguageSelect();
    if (!titleInput || !youtubeInput || !languageSelect) return;
    applying = true;
    try {
      if (!titleInput.value.trim()) setNativeValue(titleInput, pending.title);
      if (!youtubeInput.value.trim()) setNativeValue(youtubeInput, pending.url);
      const detected = detectLanguage(pending.title);
      if ([...languageSelect.options].some(option => option.value === detected.language)) setNativeValue(languageSelect, detected.language);
      await chrome.storage.local.remove(PENDING_KEY);
      const notice = document.createElement("div");
      notice.textContent = detected.confidence === "low" ? "YouTube details imported. Please verify the suggested language." : "YouTube title, link and language imported. Review before saving.";
      Object.assign(notice.style, { position:"fixed", right:"20px", bottom:"20px", zIndex:"2147483647", maxWidth:"360px", padding:"12px 16px", borderRadius:"10px", background:"#153f35", color:"#effff8", font:"600 13px/1.45 system-ui", boxShadow:"0 8px 28px rgba(0,0,0,.25)" });
      document.body.append(notice); setTimeout(() => notice.remove(), 5000);
    } finally { applying = false; }
  }
  function start() {
    if (observer) observer.disconnect();
    observer = new MutationObserver(() => { applyPendingImport().catch(() => {}); });
    observer.observe(document.documentElement, { childList:true, subtree:true });
    applyPendingImport().catch(() => {});
  }
  window.addEventListener("hashchange", start);
  chrome.storage.onChanged.addListener((changes, area) => { if (area === "local" && changes[PENDING_KEY]) applyPendingImport().catch(() => {}); });
  start();
})();
