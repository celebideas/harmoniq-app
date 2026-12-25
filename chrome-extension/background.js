const LISPHERE_TAB_PATTERNS = [
  'https://lisphere.app/*',
  'https://*.lisphere.app/*',
  'https://harmoniq-app-fawn.vercel.app/*',
  'https://lisphere*.vercel.app/*',
  'http://localhost/*',
  'https://*.run.app/*',
];

const YOUTUBE_TAB_PATTERNS = [
  'https://music.youtube.com/*',
  'https://www.youtube.com/*',
];

const ALLOWED_CONTROL_ACTIONS = new Set(['play', 'pause', 'seek', 'mute', 'unmute']);

const SESSION_PLAYBACK_KEY = 'lisphere_last_playback_payload';
const SESSION_YT_TAB_KEY = 'lisphere_last_youtube_tab_id';

let lastPlaybackPayload = null;
let lastYoutubeTabId = null;

function persistSessionState(payload, tabId) {
  try {
    if (chrome.storage && chrome.storage.session) {
      const data = {};
      if (payload !== undefined) data[SESSION_PLAYBACK_KEY] = payload;
      if (typeof tabId === 'number') data[SESSION_YT_TAB_KEY] = tabId;
      chrome.storage.session.set(data).catch(() => {
        // Ignore transient session storage errors
      });
    }
  } catch {
    // chrome.storage.session unavailable
  }
}

async function restoreSessionState() {
  if (lastPlaybackPayload !== null && typeof lastYoutubeTabId === 'number') {
    return { payload: lastPlaybackPayload, tabId: lastYoutubeTabId };
  }
  try {
    if (chrome.storage && chrome.storage.session) {
      const stored = await chrome.storage.session.get([
        SESSION_PLAYBACK_KEY,
        SESSION_YT_TAB_KEY,
      ]);
      if (lastPlaybackPayload === null && stored && stored[SESSION_PLAYBACK_KEY]) {
        lastPlaybackPayload = stored[SESSION_PLAYBACK_KEY];
      }
      if (typeof lastYoutubeTabId !== 'number' && stored && typeof stored[SESSION_YT_TAB_KEY] === 'number') {
        lastYoutubeTabId = stored[SESSION_YT_TAB_KEY];
      }
    }
  } catch {
    // Ignore session restore errors
  }
  return { payload: lastPlaybackPayload, tabId: lastYoutubeTabId };
}

function broadcastToLisphereTabs(message) {
  chrome.tabs.query({ url: LISPHERE_TAB_PATTERNS }, (tabs) => {
    if (chrome.runtime.lastError || !Array.isArray(tabs)) return;
    for (const tab of tabs) {
      if (typeof tab.id !== 'number') continue;
      chrome.tabs.sendMessage(tab.id, message).catch(() => {
        // Ignore tabs without active receiver
      });
    }
  });
}

function broadcastControlToYouTubeTabs(action, time) {
  const sentIds = new Set();
  const payload = {
    type: 'LISPHERE_CONTROL_EXTERNAL',
    action,
    ...(typeof time === 'number' && Number.isFinite(time) ? { time } : {}),
  };

  const sendToTab = (tabId) => {
    if (typeof tabId !== 'number' || sentIds.has(tabId)) return;
    sentIds.add(tabId);
    chrome.tabs.sendMessage(tabId, payload).catch(() => {
      // Ignore tabs that were closed or navigated away
    });
  };

  restoreSessionState()
    .then(({ tabId }) => {
      if (typeof tabId === 'number') {
        sendToTab(tabId);
      }
    })
    .finally(() => {
      chrome.tabs.query({ url: YOUTUBE_TAB_PATTERNS }, (tabs) => {
        if (chrome.runtime.lastError || !Array.isArray(tabs)) return;
        for (const tab of tabs) {
          sendToTab(tab.id);
        }
      });
    });
}

// Warm RAM cache on service worker wake-up
void restoreSessionState();

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || typeof message !== 'object') return false;

  if (message.type === 'YT_PLAYBACK_UPDATE' && message.payload) {
    lastPlaybackPayload = message.payload;
    if (sender && sender.tab && typeof sender.tab.id === 'number') {
      lastYoutubeTabId = sender.tab.id;
    }
    persistSessionState(lastPlaybackPayload, lastYoutubeTabId);
    broadcastToLisphereTabs({
      type: 'LISPHERE_EXT_PLAYBACK',
      payload: message.payload,
    });
    sendResponse({ ok: true });
    return false;
  }

  if (
    message.type === 'LISPHERE_CONTROL_EXTERNAL' &&
    ALLOWED_CONTROL_ACTIONS.has(message.action)
  ) {
    const safeTime =
      message.action === 'seek' && typeof message.time === 'number' && Number.isFinite(message.time)
        ? Math.max(0, message.time)
        : undefined;
    broadcastControlToYouTubeTabs(message.action, safeTime);
    sendResponse({ ok: true });
    return false;
  }

  if (message.type === 'LISPHERE_EXT_HELLO') {
    if (lastPlaybackPayload !== null) {
      sendResponse({
        ok: true,
        connected: true,
        lastPayload: lastPlaybackPayload,
      });
      return false;
    }
    restoreSessionState()
      .then(({ payload }) => {
        sendResponse({
          ok: true,
          connected: true,
          lastPayload: payload,
        });
      })
      .catch(() => {
        sendResponse({
          ok: true,
          connected: true,
          lastPayload: lastPlaybackPayload,
        });
      });
    return true;
  }

  return false;
});
