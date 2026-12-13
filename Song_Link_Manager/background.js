const WINDOW_ID_KEY = 'slm_manager_window_id';
const WINDOW_BOUNDS_KEY = 'slm_manager_window_bounds';
const PENDING_KEY = 'slm_pending_candidates';
const MANAGER_URL = chrome.runtime.getURL('index.html');

const YOUTUBE_PATTERNS = [
  'https://www.youtube.com/*',
  'https://youtube.com/*',
  'https://m.youtube.com/*',
  'https://music.youtube.com/*',
  'https://youtu.be/*'
];

function getVideoId(rawUrl) {
  try {
    const url = new URL(rawUrl);
    const host = url.hostname.toLowerCase().replace(/^www\./, '');
    if (host === 'youtu.be') {
      const id = url.pathname.split('/').filter(Boolean)[0];
      return isValidVideoId(id) ? id : null;
    }
    if (host === 'youtube.com' || host.endsWith('.youtube.com')) {
      const path = url.pathname.split('/').filter(Boolean);
      let id = url.searchParams.get('v');
      if (!id && ['shorts', 'embed', 'live', 'v'].includes(path[0])) id = path[1];
      return isValidVideoId(id) ? id : null;
    }
  } catch (_) {
    return null;
  }
  return null;
}

function isValidVideoId(id) {
  return typeof id === 'string' && /^[A-Za-z0-9_-]{11}$/.test(id);
}

function canonicalUrl(rawUrl) {
  const id = getVideoId(rawUrl);
  return id ? `https://www.youtube.com/watch?v=${id}` : null;
}

function extractYoutubeUrls(text) {
  if (!text) return [];
  const matches = text.match(/https?:\/\/(?:www\.|m\.|music\.)?(?:youtube\.com\/[^\s<>"']*|youtu\.be\/[^\s<>"']*)/gi) || [];
  return [...new Set(matches.map(value => value.replace(/[),.;\]}]+$/g, '')).filter(value => getVideoId(value)))];
}

async function fetchVideoTitle(url) {
  const canonical = canonicalUrl(url);
  if (!canonical) return '';
  try {
    const response = await fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(canonical)}&format=json`, {
      method: 'GET',
      redirect: 'follow'
    });
    if (!response.ok) return '';
    const data = await response.json();
    return typeof data.title === 'string' ? data.title.trim() : '';
  } catch (_) {
    return '';
  }
}

async function createContextMenus() {
  await new Promise(resolve => chrome.contextMenus.removeAll(resolve));
  chrome.contextMenus.create({
    id: 'slm-save-current-video',
    title: 'Save this YouTube video to Song Link Manager',
    contexts: ['page', 'video'],
    documentUrlPatterns: YOUTUBE_PATTERNS
  });
  chrome.contextMenus.create({
    id: 'slm-save-youtube-link',
    title: 'Save YouTube link to Song Link Manager',
    contexts: ['link'],
    targetUrlPatterns: YOUTUBE_PATTERNS
  });
  chrome.contextMenus.create({
    id: 'slm-save-selected-links',
    title: 'Save selected YouTube links to Song Link Manager',
    contexts: ['selection']
  });
}

async function appendPendingCandidates(candidates) {
  if (!candidates.length) return;
  const stored = await chrome.storage.local.get(PENDING_KEY);
  const current = Array.isArray(stored[PENDING_KEY]) ? stored[PENDING_KEY] : [];
  const combined = [...current, ...candidates].slice(-50);
  await chrome.storage.local.set({ [PENDING_KEY]: combined });
  await openManager(true);
}

async function buildCandidate(url, tab) {
  const canonical = canonicalUrl(url);
  if (!canonical) return null;
  const videoId = getVideoId(canonical);
  let title = await fetchVideoTitle(canonical);
  if (!title && tab?.url && getVideoId(tab.url) === videoId && tab.title) {
    title = tab.title.replace(/\s*-\s*YouTube\s*$/i, '').trim();
  }
  return {
    title: title || `YouTube video ${videoId}`,
    url: canonical,
    videoId,
    source: 'context-menu'
  };
}

async function handleContextMenu(info, tab) {
  let urls = [];
  if (info.menuItemId === 'slm-save-selected-links') {
    urls = extractYoutubeUrls(info.selectionText || '');
  } else if (info.menuItemId === 'slm-save-youtube-link') {
    const link = info.linkUrl || '';
    urls = getVideoId(link) ? [link] : [];
  } else if (info.menuItemId === 'slm-save-current-video') {
    const candidateUrl = info.srcUrl && getVideoId(info.srcUrl) ? info.srcUrl : (info.pageUrl || tab?.url || '');
    urls = getVideoId(candidateUrl) ? [candidateUrl] : [];
  }

  if (!urls.length) return;
  const unique = [...new Set(urls.map(canonicalUrl).filter(Boolean))];
  const candidates = [];
  for (const url of unique) {
    const candidate = await buildCandidate(url, tab);
    if (candidate) candidates.push(candidate);
  }
  await appendPendingCandidates(candidates);
}

async function openManager(withPending = false) {
  const stored = await chrome.storage.local.get([WINDOW_ID_KEY, WINDOW_BOUNDS_KEY]);
  const existingId = stored[WINDOW_ID_KEY];
  if (Number.isInteger(existingId)) {
    try {
      const existing = await chrome.windows.get(existingId, { populate: true });
      await chrome.windows.update(existingId, { focused: true, state: existing.state === 'minimized' ? 'normal' : existing.state });
      if (withPending) {
        const tabs = existing.tabs || await chrome.tabs.query({ windowId: existingId });
        const managerTab = tabs.find(item => item.url && item.url.startsWith(MANAGER_URL));
        if (managerTab) {
          await chrome.tabs.update(managerTab.id, { url: `${MANAGER_URL}?pending=1&ts=${Date.now()}` });
        }
      }
      return;
    } catch (_) {
      await chrome.storage.local.remove(WINDOW_ID_KEY);
    }
  }

  const bounds = stored[WINDOW_BOUNDS_KEY] || {};
  const createOptions = {
    url: withPending ? `${MANAGER_URL}?pending=1` : MANAGER_URL,
    type: 'popup',
    width: Math.max(360, Number(bounds.width) || 430),
    height: Math.max(450, Number(bounds.height) || 620),
    focused: true
  };
  if (Number.isFinite(bounds.left)) createOptions.left = bounds.left;
  if (Number.isFinite(bounds.top)) createOptions.top = bounds.top;

  const created = await chrome.windows.create(createOptions);
  if (created?.id != null) {
    await chrome.storage.local.set({ [WINDOW_ID_KEY]: created.id });
  }
}

chrome.runtime.onInstalled.addListener(() => {
  createContextMenus();
});

chrome.runtime.onStartup.addListener(() => {
  createContextMenus();
});

chrome.action.onClicked.addListener(async () => {
  // On a YouTube video page, use the toolbar button as a reliable quick-save fallback.
  try {
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    if (tab?.url && getVideoId(tab.url)) {
      const candidate = await buildCandidate(tab.url, tab);
      if (candidate) {
        await appendPendingCandidates([candidate]);
        return;
      }
    }
  } catch (error) {
    console.warn('Song Link Manager could not detect the active YouTube video:', error);
  }
  await openManager(false);
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  handleContextMenu(info, tab).catch(error => console.warn('Song Link Manager context menu failed:', error));
});

chrome.windows.onBoundsChanged.addListener(async window => {
  const stored = await chrome.storage.local.get(WINDOW_ID_KEY);
  if (window.id !== stored[WINDOW_ID_KEY] || window.state !== 'normal') return;
  await chrome.storage.local.set({
    [WINDOW_BOUNDS_KEY]: {
      left: window.left,
      top: window.top,
      width: Math.max(360, window.width || 430),
      height: Math.max(450, window.height || 620)
    }
  });
});

chrome.windows.onRemoved.addListener(async windowId => {
  const stored = await chrome.storage.local.get(WINDOW_ID_KEY);
  if (windowId === stored[WINDOW_ID_KEY]) await chrome.storage.local.remove(WINDOW_ID_KEY);
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === 'SLM_FETCH_YOUTUBE_TITLE') {
    fetchVideoTitle(message.url)
      .then(title => sendResponse({ title }))
      .catch(() => sendResponse({ title: '' }));
    return true;
  }

  if (message?.type === 'SLM_SAVE_CURRENT_VIDEO') {
    (async () => {
      const url = message.url || sender.tab?.url || '';
      const tab = {
        url,
        title: message.title || sender.tab?.title || ''
      };
      const candidate = await buildCandidate(url, tab);
      if (!candidate) {
        sendResponse({ ok: false, error: 'This page is not a supported YouTube video URL.' });
        return;
      }
      await appendPendingCandidates([candidate]);
      sendResponse({ ok: true, title: candidate.title });
    })().catch(error => {
      console.warn('Song Link Manager quick-save failed:', error);
      sendResponse({ ok: false, error: 'Could not prepare this video. Try the extension button.' });
    });
    return true;
  }

  return false;
});
