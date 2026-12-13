(() => {
  'use strict';

  const MENU_ID = 'slm-youtube-context-action';
  let menuElement = null;
  let toastElement = null;
  let hideTimer = null;

  function isPlayerContext(event) {
    const path = typeof event.composedPath === 'function' ? event.composedPath() : [event.target];
    return path.some(node => {
      if (!(node instanceof Element)) return false;
      return node instanceof HTMLVideoElement ||
        node.id === 'movie_player' ||
        Boolean(node.closest('#movie_player, .html5-video-container'));
    });
  }

  function ensureMenu() {
    if (menuElement?.isConnected) return menuElement;
    menuElement = document.createElement('button');
    menuElement.id = MENU_ID;
    menuElement.type = 'button';
    menuElement.textContent = '♫  Save to Song Link Manager';
    menuElement.setAttribute('aria-label', 'Save this YouTube video to Song Link Manager');
    Object.assign(menuElement.style, {
      position: 'fixed',
      zIndex: '2147483647',
      display: 'none',
      maxWidth: '280px',
      padding: '11px 15px',
      border: '1px solid rgba(255,255,255,.16)',
      borderRadius: '10px',
      background: '#202124',
      color: '#fff',
      boxShadow: '0 8px 28px rgba(0,0,0,.38)',
      font: '600 13px/1.3 Arial, sans-serif',
      textAlign: 'left',
      cursor: 'pointer'
    });
    menuElement.addEventListener('pointerdown', event => event.stopPropagation());
    menuElement.addEventListener('click', async event => {
      event.preventDefault();
      event.stopPropagation();
      hideMenu();
      showToast('Preparing video…');
      try {
        const response = await chrome.runtime.sendMessage({
          type: 'SLM_SAVE_CURRENT_VIDEO',
          url: location.href,
          title: document.title
        });
        if (response?.ok) showToast('Ready to review in Song Link Manager.');
        else showToast(response?.error || 'Could not save this video.');
      } catch (_) {
        showToast('Could not contact Song Link Manager. Reload the extension.');
      }
    });
    (document.documentElement || document).append(menuElement);
    return menuElement;
  }

  function showMenu(x, y) {
    const menu = ensureMenu();
    menu.style.display = 'block';
    const maxX = Math.max(8, window.innerWidth - 292);
    const maxY = Math.max(8, window.innerHeight - 58);
    menu.style.left = `${Math.min(Math.max(8, x), maxX)}px`;
    menu.style.top = `${Math.min(Math.max(8, y), maxY)}px`;
    clearTimeout(hideTimer);
    hideTimer = setTimeout(hideMenu, 7000);
  }

  function hideMenu() {
    if (menuElement) menuElement.style.display = 'none';
    clearTimeout(hideTimer);
  }

  function showToast(message) {
    if (!toastElement?.isConnected) {
      toastElement = document.createElement('div');
      Object.assign(toastElement.style, {
        position: 'fixed',
        right: '18px',
        bottom: '18px',
        zIndex: '2147483647',
        maxWidth: '300px',
        padding: '11px 14px',
        borderRadius: '10px',
        background: '#202124',
        color: '#fff',
        boxShadow: '0 8px 28px rgba(0,0,0,.35)',
        font: '500 13px/1.4 Arial, sans-serif'
      });
      (document.documentElement || document).append(toastElement);
    }
    toastElement.textContent = message;
    toastElement.style.display = 'block';
    clearTimeout(toastElement._slmTimer);
    toastElement._slmTimer = setTimeout(() => {
      if (toastElement) toastElement.style.display = 'none';
    }, 2600);
  }

  document.addEventListener('contextmenu', event => {
    if (!isPlayerContext(event)) return;
    // YouTube replaces the browser context menu inside its player. Offer an equivalent
    // extension action in-page instead of relying on the suppressed Chrome menu.
    event.preventDefault();
    event.stopImmediatePropagation();
    showMenu(event.clientX, event.clientY);
  }, true);

  document.addEventListener('pointerdown', event => {
    if (menuElement && !menuElement.contains(event.target)) hideMenu();
  }, true);

  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') hideMenu();
  }, true);
})();
