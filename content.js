const STORAGE_KEY = 'dragUrlSettings';

let originalStyles = new WeakMap();
let isDragEnabled = false;
let mutationObserver = null;

const blockEvents = [
  'copy',
  'cut',
  'paste',
  'selectstart',
  'mousedown',
  'mouseup',
  'contextmenu',
  'dragstart'
];

function normalizeUrl(rawUrl) {
  try {
    const url = new URL(rawUrl);
    url.hash = '';
    return url.toString();
  } catch (error) {
    return rawUrl || '';
  }
}

function isEnabledForCurrentUrl(settings = []) {
  const currentUrl = normalizeUrl(window.location.href);
  return settings.some((item) => normalizeUrl(item.url) === currentUrl && item.enabled === true);
}

function unlockElement(el) {
  if (!el || el.nodeType !== Node.ELEMENT_NODE) return;

  if (!originalStyles.has(el)) {
    originalStyles.set(el, {
      userSelect: el.style.userSelect,
      webkitUserSelect: el.style.webkitUserSelect,
      msUserSelect: el.style.msUserSelect,
      pointerEvents: el.style.pointerEvents
    });
  }

  el.style.userSelect = 'auto';
  el.style.webkitUserSelect = 'auto';
  el.style.msUserSelect = 'auto';
  el.style.pointerEvents = 'auto';
}

function unlockDocument(doc) {
  if (!doc) return;

  unlockElement(doc.documentElement);
  unlockElement(doc.body);
  doc.querySelectorAll('*').forEach(unlockElement);

  if (!doc._dragToggleStopPropagation) {
    const stopPropagation = (event) => event.stopPropagation();
    doc._dragToggleStopPropagation = stopPropagation;
    blockEvents.forEach((eventName) => {
      doc.addEventListener(eventName, stopPropagation, true);
    });
  }
}

function restoreElement(el) {
  const original = originalStyles.get(el);
  if (!original) return;

  el.style.userSelect = original.userSelect || '';
  el.style.webkitUserSelect = original.webkitUserSelect || '';
  el.style.msUserSelect = original.msUserSelect || '';
  el.style.pointerEvents = original.pointerEvents || '';
}

function restoreDocument(doc) {
  if (!doc) return;

  doc.querySelectorAll('*').forEach(restoreElement);
  restoreElement(doc.documentElement);
  restoreElement(doc.body);

  if (doc._dragToggleStopPropagation) {
    blockEvents.forEach((eventName) => {
      doc.removeEventListener(eventName, doc._dragToggleStopPropagation, true);
    });
    delete doc._dragToggleStopPropagation;
  }
}

function unlockIframe(iframe) {
  try {
    const doc = iframe.contentDocument || iframe.contentWindow.document;
    unlockDocument(doc);
  } catch (error) {
    console.warn('iframe 접근 불가', error);
  }
}

function restoreIframe(iframe) {
  try {
    const doc = iframe.contentDocument || iframe.contentWindow.document;
    restoreDocument(doc);
  } catch (error) {
    console.warn('iframe 접근 불가', error);
  }
}

function startMutationObserver() {
  if (mutationObserver) return;

  mutationObserver = new MutationObserver((mutations) => {
    mutations.forEach((mutation) => {
      mutation.addedNodes.forEach((node) => {
        if (node.nodeType !== Node.ELEMENT_NODE) return;

        unlockElement(node);
        node.querySelectorAll?.('*').forEach(unlockElement);

        if (node.tagName === 'IFRAME') {
          node.addEventListener('load', () => unlockIframe(node));
          unlockIframe(node);
        }

        node.querySelectorAll?.('iframe').forEach((iframe) => {
          iframe.addEventListener('load', () => unlockIframe(iframe));
          unlockIframe(iframe);
        });
      });
    });
  });

  mutationObserver.observe(document.documentElement, {
    childList: true,
    subtree: true
  });
}

function stopMutationObserver() {
  if (!mutationObserver) return;
  mutationObserver.disconnect();
  mutationObserver = null;
}

function enableAllDrags() {
  isDragEnabled = true;
  unlockDocument(document);

  document.querySelectorAll('iframe').forEach((iframe) => {
    iframe.addEventListener('load', () => unlockIframe(iframe));
    unlockIframe(iframe);
  });

  startMutationObserver();
}

function disableAllDrags() {
  isDragEnabled = false;
  stopMutationObserver();
  restoreDocument(document);

  document.querySelectorAll('iframe').forEach((iframe) => {
    restoreIframe(iframe);
  });
}

function applyDragState(enabled) {
  if (enabled) {
    enableAllDrags();
  } else {
    disableAllDrags();
  }
}

function syncStateFromStorage() {
  chrome.storage.local.get({ [STORAGE_KEY]: [] }, (data) => {
    const settings = Array.isArray(data[STORAGE_KEY]) ? data[STORAGE_KEY] : [];
    applyDragState(isEnabledForCurrentUrl(settings));
  });
}

chrome.runtime.onMessage.addListener((message) => {
  if (message?.type === 'SET_DRAG_FOR_CURRENT_URL') {
    applyDragState(message.enabled === true);
  }

  // 이전 버전 호환
  if (typeof message?.toggle === 'boolean') {
    applyDragState(message.toggle);
  }
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== 'local' || !changes[STORAGE_KEY]) return;
  const nextSettings = Array.isArray(changes[STORAGE_KEY].newValue)
    ? changes[STORAGE_KEY].newValue
    : [];
  applyDragState(isEnabledForCurrentUrl(nextSettings));
});

syncStateFromStorage();
