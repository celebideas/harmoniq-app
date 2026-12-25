(() => {
  const EXTENSION_VERSION = '1.1.0';
  const ALLOWED_CONTROL_ACTIONS = new Set(['play', 'pause', 'seek', 'mute', 'unmute']);

  function sendPingToApp() {
    window.postMessage(
      {
        type: 'LISPHERE_EXT_PING',
        version: EXTENSION_VERSION,
      },
      window.location.origin
    );
  }

  function forwardPlaybackToApp(payload) {
    if (!payload || typeof payload !== 'object') return;
    window.postMessage(
      {
        type: 'LISPHERE_EXT_PLAYBACK',
        payload,
      },
      window.location.origin
    );
  }

  // Announce extension presence immediately and keep heartbeat fresh
  sendPingToApp();
  setInterval(sendPingToApp, 30000);

  // Pull latest known playback state on tab load
  try {
    chrome.runtime.sendMessage({ type: 'LISPHERE_EXT_HELLO' }, (response) => {
      if (chrome.runtime.lastError) return;
      sendPingToApp();
      if (response && response.lastPayload) {
        forwardPlaybackToApp(response.lastPayload);
      }
    });
  } catch {
    // ignore startup errors
  }

  // Bidirectional control: catch play/pause/seek/mute/unmute commands from Lisphere app and forward to background worker
  window.addEventListener('message', (event) => {
    if (event.source !== window || event.origin !== window.location.origin) return;
    const data = event.data;
    if (!data || data.type !== 'LISPHERE_CONTROL_EXTERNAL') return;
    if (!ALLOWED_CONTROL_ACTIONS.has(data.action)) return;

    const outgoing = {
      type: 'LISPHERE_CONTROL_EXTERNAL',
      action: data.action,
    };

    if (data.action === 'seek') {
      const numericTime = Number(data.time);
      if (!Number.isFinite(numericTime) || numericTime < 0) return;
      outgoing.time = numericTime;
    }

    try {
      chrome.runtime.sendMessage(outgoing);
    } catch {
      // ignore if extension worker is waking up
    }
  });

  // Relay live playback updates from background service worker to Lisphere page
  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || typeof message !== 'object') return false;

    if (
      (message.type === 'LISPHERE_EXT_PLAYBACK' || message.type === 'YT_PLAYBACK_UPDATE') &&
      message.payload
    ) {
      forwardPlaybackToApp(message.payload);
      sendResponse({ ok: true });
    }

    return false;
  });
})();
