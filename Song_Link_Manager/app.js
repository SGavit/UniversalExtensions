const STORAGE_KEY = 'slm_library_state';
const PENDING_KEY = 'slm_pending_candidates';

const $ = selector => document.querySelector(selector);
const els = {
  songCount: $('#songCount'),
  songList: $('#songList'),
  emptyState: $('#emptyState'),
  emptyTitle: $('#emptyTitle'),
  emptyDescription: $('#emptyDescription'),
  searchInput: $('#searchInput'),
  languageFilter: $('#languageFilter'),
  categoryFilter: $('#categoryFilter'),
  sortFilter: $('#sortFilter'),
  songLanguageInput: $('#songLanguageInput'),
  songCategoryInput: $('#songCategoryInput'),
  optionsDialog: $('#optionsDialog'),
  languageOptionsList: $('#languageOptionsList'),
  categoryOptionsList: $('#categoryOptionsList'),
  newLanguageInput: $('#newLanguageInput'),
  newCategoryInput: $('#newCategoryInput'),
  listHeading: $('#listHeading'),
  listHint: $('#listHint'),
  themeSelect: $('#themeSelect'),
  recentSortButton: $('#recentSortButton'),
  customSortButton: $('#customSortButton'),
  copyAllButton: $('#copyAllButton'),
  songDialog: $('#songDialog'),
  songForm: $('#songForm'),
  songDialogTitle: $('#songDialogTitle'),
  songDialogEyebrow: $('#songDialogEyebrow'),
  dialogTabs: $('#dialogTabs'),
  singlePanel: $('#singlePanel'),
  bulkPanel: $('#bulkPanel'),
  songTitleInput: $('#songTitleInput'),
  songUrlInput: $('#songUrlInput'),
  titleFetchStatus: $('#titleFetchStatus'),
  fetchTitleButton: $('#fetchTitleButton'),
  saveSongButton: $('#saveSongButton'),
  bulkInput: $('#bulkInput'),
  bulkEntryCount: $('#bulkEntryCount'),
  confirmDialog: $('#confirmDialog'),
  confirmMessage: $('#confirmMessage'),
  toastRegion: $('#toastRegion'),
  importFileInput: $('#importFileInput'),
  backupPopover: $('#backupPopover'),
  backupMenuButton: $('#backupMenuButton')
};

const DEFAULT_STATE = {
  version: 1,
  songs: [],
  settings: {
    theme: 'system',
    sortMode: 'recent',
    customOrder: [],
    languages: ['Gamit', 'Hindi', 'Marathi', 'Gujarati', 'English', 'Other'],
    categories: ['Worship', 'Praise', 'Hymn', 'Christmas', 'Easter', 'Children', 'Other']
  }
};

let state = structuredClone(DEFAULT_STATE);
let editingSongId = null;
let songPendingDeleteId = null;
let lastAutoTitle = '';
let titleFetchTimer = null;
let pendingDragId = null;
let writeQueue = Promise.resolve();
let toastTimers = new Set();
let highlightTimer = null;
let filteredSongsCache = [];
const VIRTUAL_ROW_HEIGHT = 96; // 88px card + 8px list gap
const VIRTUAL_OVERSCAN = 6;

const ICONS = {
  edit: '<path d="m14.5 5.5 4 4M4 20l4.2-.9L19 8.3a2.1 2.1 0 0 0-3-3L5.2 16.1 4 20Z"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.1 0l2-2a5 5 0 0 0-7.1-7.1l-1.1 1.1"/><path d="M14 11a5 5 0 0 0-7.1 0l-2 2A5 5 0 0 0 12 20.1l1.1-1.1"/>',
  open: '<path d="M14 4h6v6M20 4l-9 9"/><path d="M18 13v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h5"/>',
  eye: '<path d="M2.5 12s3.4-6 9.5-6 9.5 6 9.5 6-3.4 6-9.5 6-9.5-6-9.5-6Z"/><circle cx="12" cy="12" r="2.5"/>',
  eyeoff: '<path d="m3 3 18 18M10.6 6.2A10 10 0 0 1 12 6c6.1 0 9.5 6 9.5 6a17 17 0 0 1-3 3.7M6.2 6.8C3.8 8.3 2.5 12 2.5 12s3.4 6 9.5 6c1.2 0 2.3-.2 3.3-.6"/>',
  trash: '<path d="M4 7h16M10 11v6m4-6v6M6 7l1 14h10l1-14M9 7V4h6v3"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  up: '<path d="m6 14 6-6 6 6"/>',
  down: '<path d="m6 10 6 6 6-6"/>'
};

function icon(name) {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;
}

function makeId() {
  return globalThis.crypto?.randomUUID?.() || `song-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function nextCreatedAt() {
  const latest = state.songs.reduce((value, song) => Math.max(value, Number(song.createdAt) || 0), 0);
  return Math.max(Date.now(), latest + 1);
}

function normalizeTitle(value) {
  return String(value || '')
    .normalize('NFC')
    .trim()
    .replace(/\s+/gu, ' ')
    .toLocaleLowerCase();
}

function isValidVideoId(id) {
  return typeof id === 'string' && /^[A-Za-z0-9_-]{11}$/.test(id);
}

function getVideoId(rawUrl) {
  try {
    const url = new URL(String(rawUrl).trim());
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

function normalizeYoutubeUrl(rawUrl) {
  const videoId = getVideoId(rawUrl);
  return videoId ? { videoId, url: `https://www.youtube.com/watch?v=${videoId}` } : null;
}

function findConflicts(candidate, sourceSongs = state.songs, excludeId = null) {
  const normalized = normalizeYoutubeUrl(candidate.url);
  const candidateTitle = normalizeTitle(candidate.title);
  if (!normalized) return [];
  return sourceSongs.filter(song => {
    if (song.id === excludeId) return false;
    const sameTitle = Boolean(candidateTitle) && normalizeTitle(song.title) === candidateTitle;
    const existingVideoId = song.videoId || getVideoId(song.url);
    const sameVideo = Boolean(normalized.videoId) && existingVideoId === normalized.videoId;
    return sameTitle || sameVideo;
  });
}

async function persistState() {
  const snapshot = structuredClone(state);
  // Recover the queue after a failed write so one storage error cannot block all later saves.
  writeQueue = writeQueue.catch(() => {}).then(() => chrome.storage.local.set({ [STORAGE_KEY]: snapshot }));
  return writeQueue;
}

// Commit song changes to Chrome storage before updating the in-memory library.
// This keeps the visible list and persisted data in sync if a storage write fails.
async function commitSongs(nextSongs) {
  const nextState = { ...structuredClone(state), songs: nextSongs };
  writeQueue = writeQueue.catch(() => {}).then(() => chrome.storage.local.set({ [STORAGE_KEY]: nextState }));
  await writeQueue;
  state = nextState;
}

async function loadState() {
  const stored = await chrome.storage.local.get(STORAGE_KEY);
  const saved = stored[STORAGE_KEY];
  if (saved && typeof saved === 'object' && Array.isArray(saved.songs)) {
    state = {
      version: 1,
      songs: saved.songs.filter(song => song && typeof song.title === 'string' && typeof song.url === 'string')
        .map(song => {
          const normalized = normalizeYoutubeUrl(song.url);
          if (!normalized) return null;
          return {
            id: typeof song.id === 'string' ? song.id : makeId(),
            title: song.title.trim(),
            language: typeof song.language === 'string' ? song.language : '',
            category: typeof song.category === 'string' ? song.category : '',
            url: normalized.url,
            videoId: normalized.videoId,
            createdAt: Number.isFinite(Number(song.createdAt)) ? Number(song.createdAt) : Date.now(),
            updatedAt: Number.isFinite(Number(song.updatedAt)) ? Number(song.updatedAt) : null
          };
        }).filter(Boolean),
      settings: {
        ...DEFAULT_STATE.settings,
        ...(saved.settings && typeof saved.settings === 'object' ? saved.settings : {})
      }
    };
    if (!['system', 'light', 'dark'].includes(state.settings.theme)) state.settings.theme = 'system';
    if (!['recent', 'custom'].includes(state.settings.sortMode)) state.settings.sortMode = 'recent';
    if (!Array.isArray(state.settings.customOrder)) state.settings.customOrder = [];
    if (!Array.isArray(state.settings.languages)) state.settings.languages = [...DEFAULT_STATE.settings.languages];
    if (!Array.isArray(state.settings.categories)) state.settings.categories = [...DEFAULT_STATE.settings.categories];
    state.songs.forEach(song => {
      if (song.language && !state.settings.languages.includes(song.language)) state.settings.languages.push(song.language);
      if (song.category && !state.settings.categories.includes(song.category)) state.settings.categories.push(song.category);
    });
  } else {
    state = structuredClone(DEFAULT_STATE);
  }
  syncCustomOrder();
  applyTheme();
  els.themeSelect.value = state.settings.theme;
  renderOptionControls();
  render();
  await persistState();
}

function syncCustomOrder() {
  const validIds = new Set(state.songs.map(song => song.id));
  const existing = state.settings.customOrder.filter(id => validIds.has(id));
  const missing = state.songs.filter(song => !existing.includes(song.id)).map(song => song.id);
  state.settings.customOrder = [...existing, ...missing];
}

function currentSortedSongs() {
  if (state.settings.sortMode === 'custom') {
    const byId = new Map(state.songs.map(song => [song.id, song]));
    return state.settings.customOrder.map(id => byId.get(id)).filter(Boolean);
  }
  return [...state.songs].sort((a, b) => b.createdAt - a.createdAt || (b.updatedAt || 0) - (a.updatedAt || 0));
}

function applyTheme() {
  document.documentElement.dataset.theme = state.settings.theme || 'system';
}

function showToast(message, kind = 'success', duration = 3000) {
  const toast = document.createElement('div');
  toast.className = `toast ${kind === 'success' ? '' : kind}`.trim();
  toast.textContent = message;
  els.toastRegion.append(toast);
  const timer = setTimeout(() => {
    toast.remove();
    toastTimers.delete(timer);
  }, duration);
  toastTimers.add(timer);
}

function formatDate(timestamp) {
  try {
    return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(timestamp));
  } catch (_) {
    return '';
  }
}

function createActionButton(name, label, action, extraClass = '') {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `song-action ${extraClass}`.trim();
  button.dataset.action = action;
  button.setAttribute('aria-label', label);
  button.title = label;
  button.innerHTML = icon(name);
  return button;
}

function fillSelect(select, values, firstLabel, selected = '') {
  const options = [new Option(firstLabel, ''), ...values.map(value => new Option(value, value))];
  select.replaceChildren(...options);
  select.value = values.includes(selected) ? selected : '';
}

function renderOptionControls() {
  const languages = state.settings.languages || DEFAULT_STATE.settings.languages;
  const categories = state.settings.categories || DEFAULT_STATE.settings.categories;
  const selectedLanguage = els.languageFilter.value;
  const selectedCategory = els.categoryFilter.value;
  const songLanguage = els.songLanguageInput.value;
  const songCategory = els.songCategoryInput.value;
  fillSelect(els.languageFilter, languages, 'All languages', selectedLanguage);
  fillSelect(els.categoryFilter, categories, 'All categories', selectedCategory);
  fillSelect(els.songLanguageInput, languages, 'Select language', songLanguage);
  fillSelect(els.songCategoryInput, categories, 'Select category', songCategory);
  renderOptionList('language', languages, els.languageOptionsList);
  renderOptionList('category', categories, els.categoryOptionsList);
}

function renderOptionList(type, values, container) {
  container.replaceChildren();
  values.forEach(value => {
    const row = document.createElement('div');
    row.className = 'option-row';
    const name = document.createElement('span');
    name.textContent = value;
    const actions = document.createElement('div');
    actions.className = 'option-row-actions';
    const rename = document.createElement('button');
    rename.type = 'button'; rename.className = 'text-button'; rename.textContent = 'Rename';
    rename.addEventListener('click', () => renameOption(type, value));
    const remove = document.createElement('button');
    remove.type = 'button'; remove.className = 'text-button option-remove'; remove.textContent = 'Remove';
    remove.addEventListener('click', () => removeOption(type, value));
    actions.append(rename, remove); row.append(name, actions); container.append(row);
  });
}

async function addOption(type) {
  const input = type === 'language' ? els.newLanguageInput : els.newCategoryInput;
  const key = type === 'language' ? 'languages' : 'categories';
  const value = input.value.trim().replace(/\\s+/gu, ' ');
  if (!value) return;
  if (state.settings[key].some(item => item.toLocaleLowerCase() === value.toLocaleLowerCase())) {
    showToast('That option already exists.', 'warning'); return;
  }
  state.settings[key].push(value);
  input.value = '';
  await persistState(); renderOptionControls(); render();
  showToast(`${type === 'language' ? 'Language' : 'Category'} added.`);
}

async function renameOption(type, oldValue) {
  const key = type === 'language' ? 'languages' : 'categories';
  const label = type === 'language' ? 'language' : 'category';
  const next = window.prompt(`Rename ${label}:`, oldValue);
  if (next === null) return;
  const value = next.trim().replace(/\\s+/gu, ' ');
  if (!value) { showToast('Name cannot be empty.', 'warning'); return; }
  if (state.settings[key].some(item => item.toLocaleLowerCase() === value.toLocaleLowerCase() && item !== oldValue)) {
    showToast('That option already exists.', 'warning'); return;
  }
  state.settings[key] = state.settings[key].map(item => item === oldValue ? value : item);
  const field = type;
  state.songs = state.songs.map(song => song[field] === oldValue ? {...song, [field]: value} : song);
  await persistState(); renderOptionControls(); render();
  showToast(`${label[0].toUpperCase()+label.slice(1)} renamed.`);
}

async function removeOption(type, value) {
  const key = type === 'language' ? 'languages' : 'categories';
  const label = type === 'language' ? 'language' : 'category';
  if (!window.confirm(`Remove "${value}"? Songs using this ${label} will keep their songs but the ${label} label will be cleared.`)) return;
  state.settings[key] = state.settings[key].filter(item => item !== value);
  state.songs = state.songs.map(song => song[type] === value ? {...song, [type]: ''} : song);
  if (type === 'language' && els.languageFilter.value === value) els.languageFilter.value = '';
  if (type === 'category' && els.categoryFilter.value === value) els.categoryFilter.value = '';
  await persistState(); renderOptionControls(); render();
  showToast(`${label[0].toUpperCase()+label.slice(1)} removed.`);
}

function createSongCard(song, index, total) {
  const card = document.createElement('article');
  card.className = `song-card${state.settings.sortMode === 'custom' ? ' custom-mode' : ''}`;
  card.dataset.id = song.id;
  card.draggable = state.settings.sortMode === 'custom';

  const number = document.createElement('div');
  number.className = 'song-index';
  number.textContent = String(index + 1).padStart(2, '0');
  card.append(number);

  const handle = document.createElement('div');
  handle.className = 'drag-handle';
  handle.textContent = '⠿';
  handle.title = 'Drag to reorder';
  handle.setAttribute('aria-hidden', 'true');
  card.append(handle);

  const main = document.createElement('div');
  main.className = 'song-card-main';
  const title = document.createElement('div');
  title.className = 'song-title';
  title.textContent = song.title;
  title.title = song.title;
  const meta = document.createElement('div');
  meta.className = 'song-meta';
  meta.textContent = `Song #${index + 1} · Added ${formatDate(song.createdAt)}`;
  const url = document.createElement('div');
  url.className = 'song-url';
  const link = document.createElement('a');
  link.href = song.url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.textContent = song.url;
  url.append(link);
  const tags = document.createElement('div');
  tags.className = 'song-tags';
  if (song.language) { const tag = document.createElement('span'); tag.className = 'song-tag language-tag'; tag.textContent = song.language; tags.append(tag); }
  if (song.category) { const tag = document.createElement('span'); tag.className = 'song-tag category-tag'; tag.textContent = song.category; tags.append(tag); }
  main.append(title, meta, tags, url);
  card.append(main);

  const actions = document.createElement('div');
  actions.className = 'song-actions';
  if (state.settings.sortMode === 'custom') {
    const reorder = document.createElement('div');
    reorder.className = 'reorder-controls';
    const up = createActionButton('up', 'Move up', 'move-up');
    const down = createActionButton('down', 'Move down', 'move-down');
    up.classList.add('reorder-button');
    down.classList.add('reorder-button');
    up.disabled = index === 0;
    down.disabled = index === total - 1;
    reorder.append(up, down);
    actions.append(reorder);
  }
  actions.append(
    createActionButton('eye', 'Reveal YouTube URL', 'reveal'),
    createActionButton('edit', 'Edit song', 'edit'),
    createActionButton('copy', 'Copy title', 'copy-title', 'action-copy-title'),
    createActionButton('link', 'Copy YouTube link', 'copy-link'),
    createActionButton('open', 'Open video', 'open'),
    createActionButton('trash', 'Delete song', 'delete', 'delete')
  );
  card.append(actions);
  return card;
}

function renderVirtualSongs(songs) {
  const total = songs.length;
  const viewport = els.songList.clientHeight || 520;
  const firstVisible = Math.floor(els.songList.scrollTop / VIRTUAL_ROW_HEIGHT);
  const visibleCount = Math.ceil(viewport / VIRTUAL_ROW_HEIGHT);
  const start = Math.max(0, firstVisible - VIRTUAL_OVERSCAN);
  const end = Math.min(total, firstVisible + visibleCount + VIRTUAL_OVERSCAN);
  const topSpace = document.createElement('div');
  topSpace.className = 'virtual-spacer';
  topSpace.style.height = `${Math.max(0, start * VIRTUAL_ROW_HEIGHT - 8)}px`;
  topSpace.setAttribute('aria-hidden', 'true');
  const bottomSpace = document.createElement('div');
  bottomSpace.className = 'virtual-spacer';
  bottomSpace.style.height = `${Math.max(0, (total - end) * VIRTUAL_ROW_HEIGHT - 8)}px`;
  bottomSpace.setAttribute('aria-hidden', 'true');
  const fragment = document.createDocumentFragment();
  if (start > 0) fragment.append(topSpace);
  for (let index = start; index < end; index += 1) {
    fragment.append(createSongCard(songs[index], index, total));
  }
  if (end < total) fragment.append(bottomSpace);
  els.songList.replaceChildren(fragment);
}

function render() {
  renderOptionControls();
  const sorted = currentSortedSongs();
  const query = normalizeTitle(els.searchInput.value);
  const language = els.languageFilter.value;
  const category = els.categoryFilter.value;
  let filtered = sorted.filter(song =>
    (!query || normalizeTitle(song.title).includes(query) || song.url.toLowerCase().includes(query)) &&
    (!language || song.language === language) &&
    (!category || song.category === category)
  );
  const sortBy = els.sortFilter.value;
  if (sortBy === 'newest') filtered.sort((a,b) => b.createdAt-a.createdAt);
  if (sortBy === 'oldest') filtered.sort((a,b) => a.createdAt-b.createdAt);
  if (sortBy === 'title-asc') filtered.sort((a,b) => a.title.localeCompare(b.title));
  if (sortBy === 'title-desc') filtered.sort((a,b) => b.title.localeCompare(a.title));
  els.songCount.textContent = String(state.songs.length);
  els.recentSortButton.classList.toggle('active', state.settings.sortMode === 'recent');
  els.customSortButton.classList.toggle('active', state.settings.sortMode === 'custom');
  els.listHeading.textContent = state.settings.sortMode === 'recent' ? 'Recently added' : 'Custom order';
  els.listHint.textContent = state.settings.sortMode === 'recent' ? 'Newest songs appear first' : 'Drag songs or use the arrows to rearrange';
  filteredSongsCache = filtered;
  // A fresh filter/search/sort starts at the top; scrolling itself only paints the visible window.
  els.songList.scrollTop = 0;
  renderVirtualSongs(filtered);

  const hasSongs = state.songs.length > 0;
  const hasMatches = filtered.length > 0;
  els.emptyState.classList.toggle('visible', !hasMatches);
  if (!hasSongs) {
    els.emptyTitle.textContent = 'Your library is ready';
    els.emptyDescription.textContent = 'Add a song link or paste several YouTube links to get started.';
    $('#emptyAddButton').textContent = 'Add your first song';
  } else {
    els.emptyTitle.textContent = 'No songs found';
    els.emptyDescription.textContent = 'Try another search term or clear the search field.';
    $('#emptyAddButton').textContent = 'Add a song';
  }
  els.copyAllButton.disabled = !hasSongs;
  els.copyAllButton.style.opacity = hasSongs ? '1' : '.45';
}

function highlightConflicts(songs) {
  if (highlightTimer) clearTimeout(highlightTimer);
  const ids = new Set(songs.map(song => song.id));
  document.querySelectorAll('.song-card').forEach(card => {
    card.classList.toggle('duplicate-highlight', ids.has(card.dataset.id));
  });
  const first = [...document.querySelectorAll('.song-card')].find(card => ids.has(card.dataset.id));
  first?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  highlightTimer = setTimeout(() => {
    document.querySelectorAll('.song-card.duplicate-highlight').forEach(card => card.classList.remove('duplicate-highlight'));
  }, 4200);
}

function duplicateMessage(conflicts) {
  const sameTitle = conflicts.some(song => normalizeTitle(song.title) === normalizeTitle(els.songTitleInput.value));
  const sameVideo = conflicts.some(song => song.videoId === getVideoId(els.songUrlInput.value));
  if (sameTitle && sameVideo) return 'This song title and YouTube video are already saved.';
  if (sameTitle) return 'A song with this title is already saved.';
  return 'This YouTube video is already saved under another title.';
}

function openSongDialog(mode = 'add', song = null, tab = 'single') {
  editingSongId = mode === 'edit' ? song?.id || null : null;
  lastAutoTitle = '';
  els.songDialogEyebrow.textContent = mode === 'edit' ? 'UPDATE YOUR LIBRARY' : 'YOUR LIBRARY';
  els.songDialogTitle.textContent = mode === 'edit' ? 'Edit song' : 'Add songs';
  els.saveSongButton.textContent = mode === 'edit' ? 'Save changes' : 'Add song';
  els.dialogTabs.hidden = mode === 'edit';
  els.songTitleInput.value = song?.title || '';
  els.songUrlInput.value = song?.url || '';
  els.songLanguageInput.value = song?.language || '';
  els.songCategoryInput.value = song?.category || '';
  els.titleFetchStatus.textContent = mode === 'edit' ? 'Update the title or YouTube link. Duplicate checks run before saving.' : 'The video title is fetched automatically when possible. You can edit it before saving.';
  els.titleFetchStatus.className = 'field-help';
  els.bulkInput.value = '';
  switchDialogTab(mode === 'edit' ? 'single' : tab);
  els.songDialog.showModal();
  setTimeout(() => (mode === 'edit' ? els.songTitleInput : tab === 'bulk' ? els.bulkInput : els.songUrlInput).focus(), 50);
}

function switchDialogTab(tab) {
  const isBulk = tab === 'bulk';
  els.singlePanel.hidden = isBulk;
  els.bulkPanel.hidden = !isBulk;
  els.dialogTabs.querySelectorAll('[data-tab]').forEach(button => button.classList.toggle('active', button.dataset.tab === tab));
}

async function fetchYoutubeTitle(rawUrl) {
  const normalized = normalizeYoutubeUrl(rawUrl);
  if (!normalized) return '';
  try {
    const response = await chrome.runtime.sendMessage({ type: 'SLM_FETCH_YOUTUBE_TITLE', url: normalized.url });
    return typeof response?.title === 'string' ? response.title.trim() : '';
  } catch (_) {
    return '';
  }
}

async function fetchAndFillTitle() {
  const url = els.songUrlInput.value.trim();
  const normalized = normalizeYoutubeUrl(url);
  if (!normalized) {
    setFetchStatus('Enter a valid YouTube video URL first.', 'error');
    return;
  }
  els.fetchTitleButton.disabled = true;
  els.fetchTitleButton.textContent = 'Fetching…';
  setFetchStatus('Checking the YouTube video title…');
  const title = await fetchYoutubeTitle(normalized.url);
  els.fetchTitleButton.disabled = false;
  els.fetchTitleButton.textContent = 'Fetch title';
  if (title) {
    if (!els.songTitleInput.value.trim() || els.songTitleInput.value.trim() === lastAutoTitle) {
      els.songTitleInput.value = title;
    }
    lastAutoTitle = title;
    setFetchStatus('YouTube title found. You can edit it before saving.', 'success');
  } else {
    setFetchStatus('Could not retrieve the video title. Enter the song title manually.', 'error');
  }
}

function setFetchStatus(message, kind = '') {
  els.titleFetchStatus.textContent = message;
  els.titleFetchStatus.className = `field-help ${kind}`.trim();
}

function scheduleAutoTitleFetch() {
  if (titleFetchTimer) clearTimeout(titleFetchTimer);
  const url = els.songUrlInput.value.trim();
  if (!url) return;
  const normalized = normalizeYoutubeUrl(url);
  if (!normalized) {
    setFetchStatus('Enter a valid YouTube video URL.', 'error');
    return;
  }
  if (lastAutoTitle && els.songTitleInput.value.trim() === lastAutoTitle) {
    els.songTitleInput.value = '';
  }
  titleFetchTimer = setTimeout(async () => {
    const currentUrl = els.songUrlInput.value.trim();
    const currentNormalized = normalizeYoutubeUrl(currentUrl);
    if (!currentNormalized || currentNormalized.videoId !== normalized.videoId) return;
    setFetchStatus('Fetching YouTube title…');
    const title = await fetchYoutubeTitle(currentNormalized.url);
    if (!title) {
      setFetchStatus('Title could not be fetched. Enter it manually.');
      return;
    }
    if (!els.songTitleInput.value.trim() || els.songTitleInput.value.trim() === lastAutoTitle) {
      els.songTitleInput.value = title;
      lastAutoTitle = title;
      setFetchStatus('Video title found. You can edit it before saving.', 'success');
    }
  }, 650);
}

async function addOrUpdateSingleSong() {
  const urlInput = els.songUrlInput.value.trim();
  const normalized = normalizeYoutubeUrl(urlInput);
  if (!normalized) {
    setFetchStatus('Enter a valid YouTube video URL.', 'error');
    els.songUrlInput.focus();
    return;
  }
  let title = els.songTitleInput.value.trim();
  if (!title) {
    setFetchStatus('Fetching the song title…');
    title = await fetchYoutubeTitle(normalized.url);
  }
  if (!title) {
    setFetchStatus('A title is required. Enter it manually because YouTube did not return one.', 'error');
    els.songTitleInput.focus();
    return;
  }
  const candidate = { title, url: normalized.url, videoId: normalized.videoId };
  const conflicts = findConflicts(candidate, state.songs, editingSongId);
  if (conflicts.length) {
    showToast(duplicateMessage(conflicts), 'warning', 4200);
    render();
    highlightConflicts(conflicts);
    return;
  }

  if (editingSongId) {
    const index = state.songs.findIndex(song => song.id === editingSongId);
    if (index < 0) return;
    const nextSongs = [...state.songs];
    nextSongs[index] = {
      ...nextSongs[index],
      title,
      language: els.songLanguageInput.value,
      category: els.songCategoryInput.value,
      url: normalized.url,
      videoId: normalized.videoId,
      updatedAt: Date.now()
    };
    await commitSongs(nextSongs);
    els.songDialog.close();
    showToast('Song updated successfully.');
    editingSongId = null;
  } else {
    const song = {
      id: makeId(), title, language: els.songLanguageInput.value, category: els.songCategoryInput.value,
      url: normalized.url, videoId: normalized.videoId,
      createdAt: nextCreatedAt(), updatedAt: null
    };
    await commitSongs([...state.songs, song]);
    state.settings.customOrder.unshift(song.id);
    await persistState();
    render();
    const card = els.songList.querySelector(`[data-id="${CSS.escape(song.id)}"]`);
    card?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    showToast('Song added to your library.');
    els.songTitleInput.value = '';
    els.songUrlInput.value = '';
    els.songLanguageInput.value = '';
    els.songCategoryInput.value = '';
    lastAutoTitle = '';
    setFetchStatus('Ready for another song. Paste a YouTube URL to fetch its title automatically.');
    els.songUrlInput.focus();
  }
  render();
}

function parseBulkLines(rawText) {
  const lines = String(rawText || '').split(/\r?\n/u).map(line => line.trim()).filter(Boolean);
  return lines.map((line, index) => {
    const cleaned = line.replace(/^(?:[-*•]|\d+[.)])\s*/u, '').trim();
    const pipeIndex = cleaned.indexOf('|');
    let title = '';
    let language = '';
    let category = '';
    let urlText = cleaned;
    if (pipeIndex >= 0) {
      const parts = cleaned.split('|').map(part => part.trim());
      title = parts[0] || '';
      urlText = parts[1] || '';
      language = parts[2] || '';
      category = parts[3] || '';
    }
    const urlMatch = urlText.match(/https?:\/\/[^\s<>"']+/iu);
    if (!urlMatch) return { index: index + 1, title, language, category, url: '', error: 'No URL found' };
    const url = urlMatch[0].replace(/[),.;\]}]+$/u, '');
    if (!title && pipeIndex < 0) {
      const beforeUrl = cleaned.slice(0, cleaned.indexOf(urlMatch[0])).replace(/[|–—:\s-]+$/u, '').trim();
      title = beforeUrl;
    }
    return { index: index + 1, title, language, category, url };
  });
}

async function processBulkSongs() {
  const entries = parseBulkLines(els.bulkInput.value);
  if (!entries.length) {
    showToast('Paste at least one YouTube link.', 'warning');
    return;
  }
  const button = $('#processBulkButton');
  button.disabled = true;
  button.textContent = 'Processing…';
  let duplicates = 0;
  let duplicateTitleMatches = 0;
  let duplicateVideoMatches = 0;
  let invalid = 0;
  let fetched = 0;
  const conflictingSongs = new Map();
  const accepted = [];
  const workingSongs = [...state.songs];
  const latestCreatedAt = state.songs.reduce((value, song) => Math.max(value, Number(song.createdAt) || 0), 0);
  const batchCreatedAt = Math.max(Date.now(), latestCreatedAt + entries.length + 1);

  for (const entry of entries) {
    const normalized = normalizeYoutubeUrl(entry.url);
    if (!normalized) {
      invalid++;
      continue;
    }
    let title = entry.title.trim();
    if (!title) {
      title = await fetchYoutubeTitle(normalized.url);
      if (title) fetched++;
    }
    if (!title) {
      invalid++;
      continue;
    }
    const candidate = { title, url: normalized.url, videoId: normalized.videoId };
    const conflicts = findConflicts(candidate, workingSongs);
    if (conflicts.length) {
      duplicates++;
      if (conflicts.some(song => normalizeTitle(song.title) === normalizeTitle(title))) duplicateTitleMatches++;
      if (conflicts.some(song => (song.videoId || getVideoId(song.url)) === normalized.videoId)) duplicateVideoMatches++;
      conflicts.forEach(song => conflictingSongs.set(song.id, song));
      continue;
    }
    const song = {
      id: makeId(), title, language: entry.language || '', category: entry.category || '',
      url: normalized.url, videoId: normalized.videoId,
      createdAt: batchCreatedAt - (entry.index - 1), updatedAt: null
    };
    accepted.push(song);
    workingSongs.push(song);
  }

  if (accepted.length) {
    accepted.forEach(song => {
      if (song.language && !state.settings.languages.includes(song.language)) state.settings.languages.push(song.language);
      if (song.category && !state.settings.categories.includes(song.category)) state.settings.categories.push(song.category);
    });
    await commitSongs([...state.songs, ...accepted]);
    state.settings.customOrder = [...accepted.map(song => song.id), ...state.settings.customOrder];
    await persistState();
    render();
    const first = els.songList.querySelector(`[data-id="${CSS.escape(accepted[0].id)}"]`);
    first?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  button.disabled = false;
  button.textContent = 'Add songs';
  const duplicateDetail = duplicates
    ? ` (${duplicateTitleMatches} title match${duplicateTitleMatches === 1 ? '' : 'es'}, ${duplicateVideoMatches} video match${duplicateVideoMatches === 1 ? '' : 'es'})`
    : '';
  const summary = `${entries.length} submitted · ${accepted.length} added · ${duplicates} duplicates skipped${duplicateDetail} · ${invalid} invalid${fetched ? ` · ${fetched} titles fetched` : ''}`;
  showToast(summary, invalid || duplicates ? 'warning' : 'success', 6500);
  if (conflictingSongs.size) highlightConflicts([...conflictingSongs.values()]);
  if (accepted.length || entries.length > 0) {
    els.bulkInput.value = '';
    updateBulkCount();
    if (accepted.length) els.songDialog.close();
  }
}

function updateBulkCount() {
  const count = parseBulkLines(els.bulkInput.value).length;
  els.bulkEntryCount.textContent = `${count} ${count === 1 ? 'entry' : 'entries'}`;
}

function requestDelete(songId) {
  const song = state.songs.find(item => item.id === songId);
  if (!song) return;
  songPendingDeleteId = songId;
  els.confirmMessage.textContent = `“${song.title}” will be removed from your library. This action cannot be undone unless you have a backup.`;
  els.confirmDialog.showModal();
}

async function confirmDelete() {
  if (!songPendingDeleteId) return;
  const song = state.songs.find(item => item.id === songPendingDeleteId);
  state.songs = state.songs.filter(item => item.id !== songPendingDeleteId);
  state.settings.customOrder = state.settings.customOrder.filter(id => id !== songPendingDeleteId);
  await persistState();
  els.confirmDialog.close();
  songPendingDeleteId = null;
  render();
  showToast(song ? `Deleted “${song.title}”.` : 'Song deleted.');
}

async function copyText(text, successMessage) {
  try {
    await navigator.clipboard.writeText(text);
  } catch (_) {
    const temporary = document.createElement('textarea');
    temporary.value = text;
    temporary.style.position = 'fixed';
    temporary.style.opacity = '0';
    document.body.append(temporary);
    temporary.select();
    const success = document.execCommand('copy');
    temporary.remove();
    if (!success) {
      showToast('Clipboard access was blocked by the browser.', 'error');
      return;
    }
  }
  showToast(successMessage || 'Copied to clipboard.');
}

async function exportBackup() {
  const backup = {
    format: 'song-link-manager-backup',
    version: 1,
    exportedAt: new Date().toISOString(),
    songs: state.songs,
    settings: state.settings
  };
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = `song-link-manager-backup-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
  showToast('JSON backup exported.');
  closeBackupPopover();
}

async function importBackupFile(file) {
  if (!file) return;
  try {
    const text = await file.text();
    const parsed = JSON.parse(text);
    const importedSongs = Array.isArray(parsed) ? parsed : parsed?.songs;
    if (!Array.isArray(importedSongs)) throw new Error('This file does not contain a songs array.');
    let added = 0;
    let duplicates = 0;
    let invalid = 0;
    const conflictsFound = new Map();
    const usedIds = new Set(state.songs.map(song => song.id));
    const working = [...state.songs];
    for (const item of importedSongs) {
      if (!item || typeof item.title !== 'string' || typeof item.url !== 'string') {
        invalid++;
        continue;
      }
      const normalized = normalizeYoutubeUrl(item.url);
      const title = item.title.trim();
      if (!normalized || !title) {
        invalid++;
        continue;
      }
      const candidate = { title, url: normalized.url, videoId: normalized.videoId };
      const conflicts = findConflicts(candidate, working);
      if (conflicts.length) {
        duplicates++;
        conflicts.forEach(song => conflictsFound.set(song.id, song));
        continue;
      }
      const createdAt = Number.isFinite(Number(item.createdAt)) ? Number(item.createdAt) : Date.now() + added;
      let importedId = typeof item.id === 'string' && !usedIds.has(item.id) ? item.id : makeId();
      while (usedIds.has(importedId)) importedId = makeId();
      usedIds.add(importedId);
      const song = {
        id: importedId,
        title,
        language: typeof item.language === 'string' ? item.language : '',
        category: typeof item.category === 'string' ? item.category : '',
        url: normalized.url,
        videoId: normalized.videoId,
        createdAt,
        updatedAt: Number.isFinite(Number(item.updatedAt)) ? Number(item.updatedAt) : null
      };
      working.push(song);
      if (song.language && !state.settings.languages.includes(song.language)) state.settings.languages.push(song.language);
      if (song.category && !state.settings.categories.includes(song.category)) state.settings.categories.push(song.category);
      state.songs.push(song);
      state.settings.customOrder.push(song.id);
      added++;
    }
    if (added) {
      await persistState();
      render();
    }
    showToast(`Backup import complete · ${added} added · ${duplicates} duplicates skipped · ${invalid} invalid`, duplicates || invalid ? 'warning' : 'success', 6500);
    if (conflictsFound.size) highlightConflicts([...conflictsFound.values()]);
  } catch (error) {
    showToast(`Import failed: ${error.message || 'Invalid JSON file'}`, 'error', 5000);
  } finally {
    els.importFileInput.value = '';
    closeBackupPopover();
  }
}

function closeBackupPopover() {
  els.backupPopover.hidden = true;
  els.backupMenuButton.setAttribute('aria-expanded', 'false');
}

async function setSortMode(mode) {
  state.settings.sortMode = mode;
  await persistState();
  render();
}

async function moveSong(songId, direction) {
  const order = currentSortedSongs().map(song => song.id);
  const from = order.indexOf(songId);
  const to = from + direction;
  if (from < 0 || to < 0 || to >= order.length) return;
  [order[from], order[to]] = [order[to], order[from]];
  state.settings.customOrder = order;
  await persistState();
  render();
}

async function moveSongBefore(dragId, targetId) {
  if (!dragId || !targetId || dragId === targetId) return;
  const order = currentSortedSongs().map(song => song.id);
  const from = order.indexOf(dragId);
  const to = order.indexOf(targetId);
  if (from < 0 || to < 0) return;
  order.splice(to, 0, order.splice(from, 1)[0]);
  state.settings.customOrder = order;
  await persistState();
  render();
}

function handleSongListClick(event) {
  const button = event.target.closest('[data-action]');
  if (!button) return;
  const card = button.closest('.song-card');
  const song = state.songs.find(item => item.id === card?.dataset.id);
  if (!song) return;
  switch (button.dataset.action) {
    case 'reveal': {
      const visible = card.classList.toggle('url-visible');
      button.innerHTML = icon(visible ? 'eyeoff' : 'eye');
      button.title = visible ? 'Hide YouTube URL' : 'Reveal YouTube URL';
      button.setAttribute('aria-label', button.title);
      break;
    }
    case 'edit': openSongDialog('edit', song); break;
    case 'copy-title': copyText(song.title, 'Song title copied.'); break;
    case 'copy-link': copyText(song.url, 'YouTube link copied.'); break;
    case 'open': window.open(song.url, '_blank', 'noopener,noreferrer'); break;
    case 'delete': requestDelete(song.id); break;
    case 'move-up': moveSong(song.id, -1); break;
    case 'move-down': moveSong(song.id, 1); break;
  }
}

function handleSongListDragStart(event) {
  const card = event.target.closest('.song-card');
  if (state.settings.sortMode !== 'custom' || !card) return;
  pendingDragId = card.dataset.id;
  card.classList.add('dragging');
  event.dataTransfer.effectAllowed = 'move';
  event.dataTransfer.setData('text/plain', pendingDragId);
}

function handleSongListDragOver(event) {
  if (state.settings.sortMode !== 'custom') return;
  const card = event.target.closest('.song-card');
  if (!card || !pendingDragId) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = 'move';
  document.querySelectorAll('.song-card.drop-target').forEach(item => item.classList.remove('drop-target'));
  if (card.dataset.id !== pendingDragId) card.classList.add('drop-target');
}

function handleSongListDrop(event) {
  if (state.settings.sortMode !== 'custom' || !pendingDragId) return;
  const card = event.target.closest('.song-card');
  if (!card) return;
  event.preventDefault();
  const targetId = card.dataset.id;
  const dragId = pendingDragId;
  pendingDragId = null;
  moveSongBefore(dragId, targetId);
}

function handleSongListDragEnd() {
  pendingDragId = null;
  document.querySelectorAll('.song-card.dragging, .song-card.drop-target').forEach(card => card.classList.remove('dragging', 'drop-target'));
}

async function handlePendingCandidates() {
  const isPending = new URLSearchParams(location.search).get('pending') === '1';
  if (!isPending) return;
  const stored = await chrome.storage.local.get(PENDING_KEY);
  const candidates = Array.isArray(stored[PENDING_KEY]) ? stored[PENDING_KEY] : [];
  await chrome.storage.local.remove(PENDING_KEY);
  if (!candidates.length) return;
  if (candidates.length === 1) {
    const candidate = candidates[0];
    openSongDialog('add', candidate);
    els.songTitleInput.value = candidate.title || '';
    els.songUrlInput.value = candidate.url || '';
    lastAutoTitle = candidate.title || '';
    setFetchStatus(candidate.title ? 'Title loaded. Review or edit it, then save.' : 'Could not retrieve the video title. Enter the song title manually.', candidate.title ? 'success' : 'error');
  } else {
    openSongDialog('add', null, 'bulk');
    els.bulkInput.value = candidates.map(candidate => candidate.title ? `${candidate.title} | ${candidate.url}` : candidate.url).join('\n');
    updateBulkCount();
    showToast(`${candidates.length} YouTube links ready to review.`, 'success');
  }
  history.replaceState({}, '', location.pathname);
}

function attachEvents() {
  $('#addSongButton').addEventListener('click', () => openSongDialog('add', null, 'single'));
  $('#pasteLinksButton').addEventListener('click', () => openSongDialog('add', null, 'bulk'));
  $('#emptyAddButton').addEventListener('click', () => openSongDialog('add', null, 'single'));
  $('#closeSongDialog').addEventListener('click', () => els.songDialog.close());
  $('#doneSongButton').addEventListener('click', () => els.songDialog.close());
  $('#cancelBulkButton').addEventListener('click', () => els.songDialog.close());
  els.songForm.addEventListener('submit', event => event.preventDefault());
  els.saveSongButton.addEventListener('click', () => {
    if (els.saveSongButton.disabled) return;
    els.saveSongButton.disabled = true;
    Promise.resolve(addOrUpdateSingleSong())
      .catch(error => {
        console.error('Song Link Manager could not save this song:', error);
        setFetchStatus(`Save failed: ${error?.message || 'Chrome storage unavailable'}`, 'error');
        showToast('Song was not saved. Your entry is still available; check the error message and retry.', 'error', 7000);
      })
      .finally(() => { els.saveSongButton.disabled = false; });
  });
  els.fetchTitleButton.addEventListener('click', fetchAndFillTitle);
  els.songUrlInput.addEventListener('input', scheduleAutoTitleFetch);
  els.bulkInput.addEventListener('input', updateBulkCount);
  $('#processBulkButton').addEventListener('click', () => {
    processBulkSongs().catch(error => {
      console.error('Song Link Manager bulk save failed:', error);
      const button = $('#processBulkButton');
      button.disabled = false;
      button.textContent = 'Add songs';
      showToast('Bulk save failed. Your pasted entries are still in the box; please try again.', 'error', 6000);
    });
  });
  els.dialogTabs.querySelectorAll('[data-tab]').forEach(button => button.addEventListener('click', () => switchDialogTab(button.dataset.tab)));
  $('#cancelDeleteButton').addEventListener('click', () => els.confirmDialog.close());
  $('#confirmDeleteButton').addEventListener('click', confirmDelete);
  els.songList.addEventListener('click', handleSongListClick);
  let virtualScrollFrame = 0;
  els.songList.addEventListener('scroll', () => {
    if (virtualScrollFrame) return;
    virtualScrollFrame = requestAnimationFrame(() => {
      virtualScrollFrame = 0;
      renderVirtualSongs(filteredSongsCache);
    });
  }, { passive: true });
  els.songList.addEventListener('dragstart', handleSongListDragStart);
  els.songList.addEventListener('dragover', handleSongListDragOver);
  els.songList.addEventListener('drop', handleSongListDrop);
  els.songList.addEventListener('dragend', handleSongListDragEnd);
  els.searchInput.addEventListener('input', render);
  [els.languageFilter, els.categoryFilter, els.sortFilter].forEach(control => control.addEventListener('change', render));
  $('#clearFiltersButton').addEventListener('click', () => { els.searchInput.value=''; els.languageFilter.value=''; els.categoryFilter.value=''; els.sortFilter.value='default'; render(); });
  $('#manageOptionsButton').addEventListener('click', () => { renderOptionControls(); els.optionsDialog.showModal(); });
  $('#closeOptionsDialog').addEventListener('click', () => els.optionsDialog.close());
  $('#addLanguageButton').addEventListener('click', () => addOption('language'));
  $('#addCategoryButton').addEventListener('click', () => addOption('category'));
  els.newLanguageInput.addEventListener('keydown', event => { if (event.key === 'Enter') addOption('language'); });
  els.newCategoryInput.addEventListener('keydown', event => { if (event.key === 'Enter') addOption('category'); });
  els.recentSortButton.addEventListener('click', () => setSortMode('recent'));
  els.customSortButton.addEventListener('click', () => setSortMode('custom'));
  els.themeSelect.addEventListener('change', async () => {
    state.settings.theme = els.themeSelect.value;
    applyTheme();
    await persistState();
  });
  $('#copyAllButton').addEventListener('click', () => {
    const visible = filteredSongsCache;
    const text = visible.map((song, index) =>
      `${index + 1}. ${song.title}${song.language ? ` [${song.language}]` : ''}${song.category ? ` [${song.category}]` : ''}\n${song.url}`
    ).join('\n\n');
    if (text) copyText(text, 'Visible songs copied with language and category.');
  });
  els.backupMenuButton.addEventListener('click', () => {
    els.backupPopover.hidden = !els.backupPopover.hidden;
    els.backupMenuButton.setAttribute('aria-expanded', String(!els.backupPopover.hidden));
  });
  $('#exportBackupButton').addEventListener('click', exportBackup);
  $('#importBackupButton').addEventListener('click', () => els.importFileInput.click());
  els.importFileInput.addEventListener('change', event => importBackupFile(event.target.files?.[0]));
  document.addEventListener('click', event => {
    if (!event.target.closest('.backup-menu-wrap')) closeBackupPopover();
  });
  document.addEventListener('keydown', event => {
    if (event.key === '/' && !['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName) && !els.songDialog.open) {
      event.preventDefault();
      els.searchInput.focus();
    }
    if (event.key === 'Escape') closeBackupPopover();
  });
}

async function init() {
  attachEvents();
  await loadState();
  await handlePendingCandidates();
}

init().catch(error => {
  console.error('Song Link Manager failed to start:', error);
  showToast('The library could not be loaded. Reload the extension window.', 'error', 6000);
});
