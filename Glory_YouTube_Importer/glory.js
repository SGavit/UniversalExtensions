(() => {
  "use strict";

  const PENDING_KEY = "gloryYoutubeImportPending";
  let applying = false;
  let observer = null;
  const isNewSongRoute = () => location.hash.includes("/admin/songs/new");

  function detectLanguage(title) {
    const value = (title || "").normalize("NFC");
    const words = value.toLowerCase().split(/[^\p{L}\p{M}]+/u).filter(Boolean);
    const has = (...terms) => terms.some(term => words.includes(term));

    if (/[\u0A80-\u0AFF]/.test(value)) return { language: "Gujarati", confidence: "high" };
    if (has("dangi", "dangigeet")) return { language: "Dangi", confidence: "medium" };
    if (has("gamit", "gamiti")) return { language: "Gamit", confidence: "medium" };
    if (has("mavchi", "mavchigeet")) return { language: "Mavchi", confidence: "medium" };
    if (has("ahe", "aahe", "majha", "maza", "tujha", "tuzha", "mauli", "abhang")) return { language: "Marathi", confidence: "medium" };
    if (has("hai", "hain", "mera", "meri", "tera", "teri", "yeshu", "यीशु", "धन्यवाद", "स्तुति", "प्रभु")) return { language: "Hindi", confidence: "medium" };
    return { language: null, confidence: "low" };
  }

  function setNativeValue(element, value) {
    const proto = element instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
    if (setter) setter.call(element, value);
    else element.value = value;
    element.dispatchEvent(new Event("input", { bubbles: true }));
    element.dispatchEvent(new Event("change", { bubbles: true }));
  }

  function findSongTitleInput() {
    for (const label of document.querySelectorAll("label")) {
      if (/song\s*title/i.test(label.textContent || "")) {
        const input = label.control || label.querySelector("input");
        if (input) return input;
      }
    }
    return [...document.querySelectorAll("input")].find(input =>
      /song title/i.test((input.getAttribute("aria-label") || "") + " " + (input.placeholder || ""))
    ) || null;
  }

  function findYoutubeInput() {
    const direct = document.querySelector(
      'input[type="url"], input[placeholder*="youtube.com"], input[placeholder*="youtu.be"], input[aria-label*="YouTube" i], input[aria-label*="video link" i]'
    );
    if (direct) return direct;

    for (const label of document.querySelectorAll("label")) {
      if (/youtube|video\s*link/i.test(label.textContent || "")) {
        const input = label.control || label.querySelector("input");
        if (input) return input;
      }
    }
    return null;
  }

  function findLanguageSelect() {
    for (const label of document.querySelectorAll("label")) {
      if (/language/i.test(label.textContent || "")) {
        const select = label.control || label.querySelector("select");
        if (select) return select;
      }
    }
    return document.querySelector('select[aria-label*="language" i]');
  }

  function matchingOption(select, language) {
    return [...select.options].find(option =>
      option.value.toLowerCase() === language.toLowerCase() ||
      option.textContent.trim().toLowerCase() === language.toLowerCase()
    );
  }

  async function applyPendingImport() {
    if (applying || !isNewSongRoute()) return;
    const stored = await chrome.storage.local.get(PENDING_KEY);
    const pending = stored[PENDING_KEY];

    if (!pending || pending.source !== "glory-youtube-importer" || !pending.url || !pending.title) return;

    const titleInput = findSongTitleInput();
    const youtubeInput = findYoutubeInput();
    const languageSelect = findLanguageSelect();
    if (!titleInput || !youtubeInput || !languageSelect) return;

    applying = true;
    try {
      let titleFilled = false;
      let urlFilled = false;

      if (!titleInput.value.trim()) {
        setNativeValue(titleInput, pending.title);
        titleFilled = true;
      }
      if (!youtubeInput.value.trim()) {
        setNativeValue(youtubeInput, pending.url);
        urlFilled = true;
      }

      const detected = detectLanguage(pending.title);
      let languageFilled = false;
      if (!languageSelect.value && detected.language && detected.confidence !== "low") {
        const option = matchingOption(languageSelect, detected.language);
        if (option) {
          setNativeValue(languageSelect, option.value);
          languageFilled = true;
        }
      }

      await chrome.storage.local.remove(PENDING_KEY);

      const notice = document.createElement("div");
      notice.textContent =
        "YouTube import complete. " +
        (titleFilled || urlFilled ? "Empty fields were prefilled. " : "Existing title/link were kept. ") +
        (languageFilled ? "Language selected: " + detected.language + ". " : "Please verify or select the language manually. ") +
        "Review the form before saving.";

      Object.assign(notice.style, {
        position: "fixed", right: "20px", bottom: "20px", zIndex: "2147483647",
        maxWidth: "360px", padding: "12px 16px", borderRadius: "10px",
        background: "#153f35", color: "#effff8", font: "600 13px/1.45 system-ui",
        boxShadow: "0 8px 28px rgba(0,0,0,.25)"
      });
      document.body.append(notice);
      setTimeout(() => notice.remove(), 6000);
    } finally {
      applying = false;
    }
  }

  function start() {
    if (observer) observer.disconnect();
    observer = new MutationObserver(() => applyPendingImport().catch(() => {}));
    observer.observe(document.documentElement, { childList: true, subtree: true });
    applyPendingImport().catch(() => {});
  }

  window.addEventListener("hashchange", start);
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes[PENDING_KEY]) applyPendingImport().catch(() => {});
  });
  start();
})();