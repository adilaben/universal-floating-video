// popup.js — Universal Floating Video · Popup Logic
'use strict';

const DEFAULTS = {
  enabled: true,
  autoPip: false,
  useCustomPlayer: false,
  darkMode: false,
  speed: 1,
  whitelist: [],
  blacklist: []
};

let state = { ...DEFAULTS };

// ─── DOM refs ────────────────────────────────────────────────────────────────

const $ = (id) => document.getElementById(id);

const ctlEnabled      = $('ctl-enabled');
const ctlAutoPip      = $('ctl-auto-pip');
const ctlCustomPlayer = $('ctl-custom-player');
const ctlDarkMode     = $('ctl-dark-mode');
const overlay         = $('overlay');

const wlInput = $('wl-input');
const wlAdd   = $('wl-add');
const wlList  = $('wl-list');
const blInput = $('bl-input');
const blAdd   = $('bl-add');
const blList  = $('bl-list');

const btnFloat  = $('btn-float');
const speedBtns = document.querySelectorAll('.speed');
const speedHint = $('speed-hint');
const lnkReport = $('lnk-report');

// ─── Init ────────────────────────────────────────────────────────────────────

async function init() {
  const stored = await chrome.storage.sync.get(DEFAULTS);
  state = { ...DEFAULTS, ...stored };
  renderAll();
  bindEvents();
}

function renderAll() {
  ctlEnabled.checked      = state.enabled;
  ctlAutoPip.checked      = state.autoPip;
  ctlCustomPlayer.checked = state.useCustomPlayer;
  ctlDarkMode.checked     = state.darkMode;

  renderSpeed(state.speed);
  setOverlay(!state.enabled);
  renderChips(wlList, state.whitelist, 'whitelist');
  renderChips(blList, state.blacklist, 'blacklist');
}

// ─── Event binding ───────────────────────────────────────────────────────────

function bindEvents() {
  // ── Toggle switches ──
  ctlEnabled.addEventListener('change', () => {
    state.enabled = ctlEnabled.checked;
    setOverlay(!state.enabled);
    persist();
  });

  ctlAutoPip.addEventListener('change', () => {
    state.autoPip = ctlAutoPip.checked;
    persist();
  });

  ctlCustomPlayer.addEventListener('change', () => {
    state.useCustomPlayer = ctlCustomPlayer.checked;
    persist();
  });

  ctlDarkMode.addEventListener('change', () => {
    state.darkMode = ctlDarkMode.checked;
    persist();
  });

  // ── Speed ──
  speedBtns.forEach((btn) => {
    btn.addEventListener('click', async () => {
      const rate = parseFloat(btn.dataset.speed);
      state.speed = rate;
      renderSpeed(rate);
      await chrome.storage.sync.set({ speed: rate });
      try {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (tab?.id) {
          const res = await chrome.tabs.sendMessage(tab.id, { action: 'set-speed', rate }).catch(() => null);
          speedHint.textContent = res?.found
            ? `Playing at ${btn.textContent} here, and on every video you float`
            : `Saved. Every video you float will play at ${btn.textContent}`;
        }
      } catch (_) {}
    });
  });

  // ── Tabs ──
  document.querySelectorAll('.tab').forEach((tab) => {
    tab.addEventListener('click', () => switchTab(tab.dataset.tab));
  });

  // ── Whitelist ──
  wlAdd.addEventListener('click',          () => addSite('whitelist'));
  wlInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') addSite('whitelist'); });

  // ── Blacklist ──
  blAdd.addEventListener('click',          () => addSite('blacklist'));
  blInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') addSite('blacklist'); });

  // ── Float current video ──
  btnFloat.addEventListener('click', async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) return;
    chrome.tabs.sendMessage(tab.id, { action: 'toggle-pip' }, () => {
      // Close popup after triggering so the user can see the effect.
      window.close();
    });
  });

  // ── Help link ──
  lnkReport.addEventListener('click', (e) => {
    e.preventDefault();
    chrome.tabs.create({ url: 'https://www.adilaben.com/' });
  });
}

// ─── Tab switching ───────────────────────────────────────────────────────────

function switchTab(name) {
  document.querySelectorAll('.tab').forEach((t) => {
    const active = t.dataset.tab === name;
    t.classList.toggle('active', active);
    t.setAttribute('aria-selected', active);
  });
  document.querySelectorAll('.tab-panel').forEach((p) => {
    p.classList.toggle('hidden', p.id !== `panel-${name}`);
  });
}

// ─── Site list management ────────────────────────────────────────────────────

function addSite(listKey) {
  const input = listKey === 'whitelist' ? wlInput : blInput;
  let raw = input.value.trim().toLowerCase();
  if (!raw) return;

  // Strip protocol / path to keep just the hostname.
  try {
    if (raw.includes('://')) raw = new URL(raw).hostname;
    else if (raw.startsWith('www.')) raw = raw.slice(4);
  } catch (_) {}

  if (!raw || state[listKey].includes(raw)) {
    input.value = '';
    return;
  }

  state[listKey] = [...state[listKey], raw];
  input.value = '';
  renderChips(listKey === 'whitelist' ? wlList : blList, state[listKey], listKey);
  persist();
}

function removeSite(listKey, domain) {
  state[listKey] = state[listKey].filter((d) => d !== domain);
  renderChips(listKey === 'whitelist' ? wlList : blList, state[listKey], listKey);
  persist();
}

function renderChips(container, items, listKey) {
  container.innerHTML = '';
  items.forEach((domain) => {
    const li = document.createElement('li');
    li.className = 'chip';

    const name = document.createElement('span');
    name.className = 'chip-name';
    name.textContent = domain;

    const btn = document.createElement('button');
    btn.className = 'chip-remove';
    btn.textContent = '×';
    btn.setAttribute('aria-label', `Remove ${domain}`);
    btn.addEventListener('click', () => removeSite(listKey, domain));

    li.appendChild(name);
    li.appendChild(btn);
    container.appendChild(li);
  });
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function renderSpeed(rate) {
  speedBtns.forEach((b) => {
    b.setAttribute('aria-pressed', String(Math.abs(parseFloat(b.dataset.speed) - rate) < 0.001));
  });
}

function setOverlay(show) {
  overlay.classList.toggle('hidden', !show);
}

async function persist() {
  await chrome.storage.sync.set(state);

  // Notify the active tab so settings take effect immediately.
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.id) {
      chrome.tabs.sendMessage(tab.id, {
        action: 'settings-updated',
        settings: state
      }).catch(() => {}); // tab may not have the content script
    }
  } catch (_) {}
}

// ─── Start ───────────────────────────────────────────────────────────────────

init();
