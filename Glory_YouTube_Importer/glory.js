(() => {
  "use strict";

  const PENDING_KEY = "gloryYoutubeImportPending";
  const MAX_PENDING_AGE_MS = 10 * 60 * 1000;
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
    const proto = element instanceof HTMLSelectElement
      ? HTMLSelectElement.prototype
      : element instanceof HTMLTextAreaElement
        ? HTMLTextAreaElement.prototype
        : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
    if (setter) setter.call(element, value);
    else element.value = value;
    element.dispatchEvent(new Event("input", { bubbles: true }));
    element.dispatchEvent(new Event("change", { bubbles: true }));
  }

  function findSongTitleInput() {
    for (const label of document.querySelectorAll("label")) {
      if (/song\s*title/i.test(label.textContent || "")) {
        const input = label.control || label.querySelector("input, textarea");
        if (input) return input;
      }
    }
    return [...document.querySelectorAll("input, textarea")].find(input =>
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

  function findYearInput() {
    for (const label of document.querySelectorAll("label")) {
      const labelText = (label.childNodes.length
        ? [...label.childNodes].filter(node => node.nodeType === Node.TEXT_NODE).map(node => node.textContent).join(" ")
        : label.textContent).trim();
      if (/^year$/i.test(labelText)) {
        const input = label.control || label.querySelector("input");
        if (input) return input;
      }
    }
    return [...document.querySelectorAll("input")].find(input =>
      /^year$/i.test((input.getAttribute("aria-label") || "").trim()) ||
      /^year$/i.test((input.getAttribute("name") || "").trim()) ||
      /^year$/i.test((input.placeholder || "").trim())
    ) || null;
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

  function showNotice(message) {
    const notice = document.createElement("div");
    notice.textContent = message;
    Object.assign(notice.style, {
      position: "fixed", right: "20px", bottom: "20px", zIndex: "2147483647",
      maxWidth: "360px", padding: "12px 16px", borderRadius: "10px",
      background: "#153f35", color: "#effff8", font: "600 13px/1.45 system-ui",
      boxShadow: "0 8px 28px rgba(0,0,0,.25)"
    });
    document.body.append(notice);
    setTimeout(() => notice.remove(), 6000);
  }

  async function applyPendingImport() {
    if (applying || !isNewSongRoute()) return;
    applying = true;

    try {
      const stored = await chrome.storage.local.get(PENDING_KEY);
      const pending = stored[PENDING_KEY];

      if (!pending || pending.source !== "glory-youtube-importer" || !pending.url || !pending.title) return;

      if (!pending.createdAt || Date.now() - pending.createdAt > MAX_PENDING_AGE_MS) {
        await chrome.storage.local.remove(PENDING_KEY);
        showNotice("This YouTube import expired. Return to YouTube and try again.");
        return;
      }

      const titleInput = findSongTitleInput();
      const youtubeInput = findYoutubeInput();
      const languageSelect = findLanguageSelect();
      const yearInput = findYearInput();
      if (!titleInput || !youtubeInput) return;

      // This is a fresh "new song" import. Always use the selected video's data,
      // replacing stale values left in the form by a previous import/session.
      setNativeValue(titleInput, pending.title);
      setNativeValue(youtubeInput, pending.url);
      if (yearInput && /^(19|20)\\d{2}$/.test(String(pending.year || ""))) {
        setNativeValue(yearInput, String(pending.year));
      }

      const detected = detectLanguage(pending.title);
      let languageFilled = false;
      if (languageSelect && detected.language && detected.confidence !== "low") {
        const option = matchingOption(languageSelect, detected.language);
        if (option && !languageSelect.value) {
          setNativeValue(languageSelect, option.value);
          languageFilled = true;
        }
      }

      await chrome.storage.local.remove(PENDING_KEY);
      showNotice(
        "YouTube details added to the new-song form. " +
        (languageFilled ? "Suggested language: " + detected.language + ". " : "Check the language manually. ") +
        "Review everything before saving."
      );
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