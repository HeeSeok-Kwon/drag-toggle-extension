const STORAGE_KEY = 'dragUrlSettings';
const MAX_URL_COUNT = 10;

const addCurrentBtn = document.getElementById('addCurrentBtn');
const currentUrlEl = document.getElementById('currentUrl');
const emptyMessage = document.getElementById('emptyMessage');
const urlList = document.getElementById('urlList');

let currentTab = null;
let currentUrl = '';

function normalizeUrl(rawUrl) {
  try {
    const url = new URL(rawUrl);
    url.hash = '';
    return url.toString();
  } catch (error) {
    return rawUrl || '';
  }
}

function getStoredSettings(callback) {
  chrome.storage.local.get({ [STORAGE_KEY]: [] }, (data) => {
    const settings = Array.isArray(data[STORAGE_KEY]) ? data[STORAGE_KEY] : [];
    callback(settings);
  });
}

function setStoredSettings(settings, callback) {
  chrome.storage.local.set({ [STORAGE_KEY]: settings }, () => {
    callback?.();
  });
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

function sendToggleMessageToCurrentTab(enabled) {
  if (!currentTab?.id) return;

  chrome.tabs.sendMessage(
    currentTab.id,
    { type: 'SET_DRAG_FOR_CURRENT_URL', enabled },
    () => {
      if (chrome.runtime.lastError) {
        console.warn('content.js 미적용 탭:', chrome.runtime.lastError.message);
      }
    }
  );
}

function isCurrentUrl(url) {
  return currentUrl && normalizeUrl(url) === currentUrl;
}

function render(settings) {
  urlList.innerHTML = '';
  emptyMessage.style.display = settings.length === 0 ? 'block' : 'none';

  settings.forEach((item, index) => {
    const li = document.createElement('li');
    const isCurrent = isCurrentUrl(item.url);
    li.className = `url-item${isCurrent ? ' current' : ''}`;

    const checked = item.enabled ? 'checked' : '';
    const activeClass = item.enabled ? ' active' : '';
    const currentBadge = isCurrent ? '<span class="current-badge">현재 탭</span>' : '';

    li.innerHTML = `
      <div class="url-info">
        <span class="url-text${activeClass}" title="${escapeHtml(item.url)}">${escapeHtml(item.url)}</span>
        ${currentBadge}
      </div>
      <label class="switch" aria-label="드래그 활성화 토글">
        <input type="checkbox" data-index="${index}" ${checked}>
        <span class="slider"></span>
      </label>
      <button class="delete-btn" type="button" data-index="${index}" aria-label="URL 삭제">×</button>
    `;

    urlList.appendChild(li);
  });
}

function refresh() {
  getStoredSettings(render);
}

function activateCurrentUrl() {
  if (!currentUrl) {
    alert('현재 탭의 URL을 확인할 수 없습니다.');
    return;
  }

  getStoredSettings((settings) => {
    const index = settings.findIndex((item) => normalizeUrl(item.url) === currentUrl);

    if (index === -1 && settings.length >= MAX_URL_COUNT) {
      alert('URL은 최대 10개까지 저장할 수 있습니다. 기존 URL을 삭제한 뒤 다시 시도해주세요.');
      return;
    }

    let nextSettings;
    if (index >= 0) {
      nextSettings = settings.map((item, itemIndex) => (
        itemIndex === index ? { ...item, enabled: true } : item
      ));
    } else {
      nextSettings = [
        ...settings,
        {
          url: currentUrl,
          enabled: true,
          createdAt: Date.now()
        }
      ];
    }

    setStoredSettings(nextSettings, () => {
      render(nextSettings);
      sendToggleMessageToCurrentTab(true);
    });
  });
}

addCurrentBtn.addEventListener('click', activateCurrentUrl);

urlList.addEventListener('change', (event) => {
  const checkbox = event.target.closest('input[type="checkbox"]');
  if (!checkbox) return;

  const index = Number(checkbox.dataset.index);

  getStoredSettings((settings) => {
    if (!settings[index]) return;

    const enabled = checkbox.checked;
    const changedUrl = normalizeUrl(settings[index].url);
    const nextSettings = settings.map((item, itemIndex) => (
      itemIndex === index ? { ...item, enabled } : item
    ));

    setStoredSettings(nextSettings, () => {
      render(nextSettings);
      if (changedUrl === currentUrl) {
        sendToggleMessageToCurrentTab(enabled);
      }
    });
  });
});

urlList.addEventListener('click', (event) => {
  const deleteBtn = event.target.closest('.delete-btn');
  if (!deleteBtn) return;

  const index = Number(deleteBtn.dataset.index);

  getStoredSettings((settings) => {
    if (!settings[index]) return;

    const deletedUrl = normalizeUrl(settings[index].url);
    const nextSettings = settings.filter((_, itemIndex) => itemIndex !== index);

    setStoredSettings(nextSettings, () => {
      render(nextSettings);
      if (deletedUrl === currentUrl) {
        sendToggleMessageToCurrentTab(false);
      }
    });
  });
});

document.addEventListener('DOMContentLoaded', () => {
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    currentTab = tabs[0];
    currentUrl = normalizeUrl(currentTab?.url || '');
    currentUrlEl.textContent = currentUrl ? `현재 URL: ${currentUrl}` : '현재 URL을 확인할 수 없습니다.';
    refresh();
  });
});
