// background.js — Service Worker
// Handles keyboard commands, auto-PiP tab switching, and settings relay.

'use strict';

const DEFAULT_SETTINGS = {
  enabled: true,
  autoPip: false,
  useCustomPlayer: false,
  darkMode: false,
  speed: 1,
  whitelist: [],
  blacklist: []
};

// ─── Settings cache ──────────────────────────────────────────────────────────

let cachedSettings = { ...DEFAULT_SETTINGS };

async function loadSettings() {
  const stored = await chrome.storage.sync.get(DEFAULT_SETTINGS);
  cachedSettings = { ...DEFAULT_SETTINGS, ...stored };
}

loadSettings();

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'sync') return;
  for (const [key, { newValue }] of Object.entries(changes)) {
    if (key in cachedSettings) cachedSettings[key] = newValue;
  }
});

// ─── Keyboard command ────────────────────────────────────────────────────────

chrome.commands.onCommand.addListener(async (command) => {
  if (command !== 'toggle-pip') return;

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return;

  chrome.tabs.sendMessage(tab.id, { action: 'toggle-pip' }).catch(() => {
    // Content script not yet injected — silently ignore.
  });
});

// ─── Auto-PiP on tab switch ──────────────────────────────────────────────────

let leavingTabId = null;

chrome.tabs.onActivated.addListener(async ({ tabId }) => {
  const { autoPip, enabled } = cachedSettings;
  if (!enabled || !autoPip) return;

  // Tell the tab we are LEAVING to enter PiP (if it has a playing video).
  if (leavingTabId !== null && leavingTabId !== tabId) {
    chrome.tabs.sendMessage(leavingTabId, { action: 'auto-pip-enter' }).catch(() => {});
  }

  // Tell the tab we are ARRIVING to exit PiP (user is now watching here).
  chrome.tabs.sendMessage(tabId, { action: 'auto-pip-exit' }).catch(() => {});

  leavingTabId = tabId;
});

// ─── Message relay ────────────────────────────────────────────────────────────

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === 'get-settings') {
    chrome.storage.sync.get(DEFAULT_SETTINGS).then((stored) => {
      sendResponse({ ...DEFAULT_SETTINGS, ...stored });
    });
    return true; // keep channel open for async response
  }

  if (message.action === 'save-settings') {
    chrome.storage.sync.set(message.settings).then(() => {
      cachedSettings = { ...cachedSettings, ...message.settings };
      sendResponse({ success: true });
    });
    return true;
  }
});
