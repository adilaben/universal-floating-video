// content.js — Universal Floating Video · Content Script
// Runs in every frame on every page. Detects <video> elements, injects a
// hover-triggered PiP button, and manages the custom floating mini-player.

(function () {
  'use strict';

  // Guard against double-injection (e.g. script re-runs in same frame).
  if (window.__UFV_INIT__) return;
  window.__UFV_INIT__ = true;

  // ─── Constants ────────────────────────────────────────────────────────────

  const MIN_VIDEO_SIZE   = 60;   // px — ignore thumbnails smaller than this
  const SCAN_DEBOUNCE_MS = 350;
  const HIDE_BUTTON_MS   = 600;

  // ─── State ────────────────────────────────────────────────────────────────

  let settings = {
    enabled: true,
    autoPip: false,
    useCustomPlayer: false,
    darkMode: false,
    speed: 1,
    whitelist: [],
    blacklist: []
  };

  // Track which videos have already been processed so we never double-inject.
  const processedVideos = new WeakSet();

  // Map video element → its injected wrapper div (for cleanup).
  const videoButtons = new WeakMap();

  // Custom floating player state.
  let floatingPlayer    = null;
  let floatingSourceVid = null; // original <video> being mirrored
  let floatingMirrorVid = null; // <video> playing the captureStream

  // Debounce timer for DOM scan.
  let scanTimer = null;

  // Site flags for special-case handling.
  const hostname    = location.hostname;
  const isYouTube   = hostname.includes('youtube.com');
  const isTwitch    = hostname.includes('twitch.tv');
  const isNetflix   = hostname.includes('netflix.com');

  // ─── Boot ─────────────────────────────────────────────────────────────────

  async function init() {
    await loadSettings();
    if (!settings.enabled || isSiteBlocked()) return;

    observeDOM();
    scanForVideos();
    listenForMessages();
    listenForKeyboard();
    listenForVisibility();

    if (isYouTube) patchYouTubeNavigation();
  }

  // ─── Settings ─────────────────────────────────────────────────────────────

  function loadSettings() {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage({ action: 'get-settings' }, (response) => {
          if (chrome.runtime.lastError) { resolve(); return; }
          if (response) settings = { ...settings, ...response };
          resolve();
        });
      } catch (_) {
        resolve();
      }
    });
  }

  function isSiteBlocked() {
    const h = hostname;
    if (settings.blacklist.some((b) => h.includes(b))) return true;
    if (settings.whitelist.length > 0 && !settings.whitelist.some((w) => h.includes(w))) return true;
    return false;
  }

  // ─── DOM Observer ─────────────────────────────────────────────────────────

  function observeDOM() {
    const observer = new MutationObserver((mutations) => {
      let needsScan = false;
      for (const mut of mutations) {
        if (mut.type !== 'childList') continue;
        for (const node of mut.addedNodes) {
          if (node.nodeType !== Node.ELEMENT_NODE) continue;
          if (node.tagName === 'VIDEO' || node.querySelector?.('video')) {
            needsScan = true;
            break;
          }
        }
        if (needsScan) break;
      }
      if (needsScan) debouncedScan();
    });

    observer.observe(document.documentElement, { childList: true, subtree: true });
  }

  function debouncedScan() {
    clearTimeout(scanTimer);
    scanTimer = setTimeout(scanForVideos, SCAN_DEBOUNCE_MS);
  }

  // ─── Video Discovery ───────────────────────────────────────────────────────

  function scanForVideos() {
    document.querySelectorAll('video').forEach(processVideo);
  }

  function processVideo(video) {
    if (processedVideos.has(video)) return;
    if (!isVideoWorthProcessing(video)) {
      // Retry later — video may not have dimensions yet.
      setTimeout(() => {
        if (!processedVideos.has(video) && isVideoWorthProcessing(video)) {
          processedVideos.add(video);
          injectButton(video);
        }
      }, 1500);
      return;
    }

    processedVideos.add(video);
    injectButton(video);

    // Watch for the video being removed from the DOM.
    const ro = new MutationObserver(() => {
      if (!document.contains(video)) {
        cleanupVideo(video);
        ro.disconnect();
      }
    });
    ro.observe(document.documentElement, { childList: true, subtree: true });
  }

  function isVideoWorthProcessing(video) {
    if (!video.offsetParent && !isFullscreenVideo(video)) return false;
    if (video.offsetWidth  < MIN_VIDEO_SIZE) return false;
    if (video.offsetHeight < MIN_VIDEO_SIZE) return false;
    const cs = getComputedStyle(video);
    if (cs.display === 'none' || cs.visibility === 'hidden') return false;
    return true;
  }

  function isFullscreenVideo(video) {
    return document.fullscreenElement === video ||
           document.fullscreenElement?.contains(video);
  }

  // ─── Button Injection ──────────────────────────────────────────────────────

  function injectButton(video) {
    const wrapper = document.createElement('div');
    wrapper.className = 'ufv-pip-wrapper';
    wrapper.setAttribute('data-ufv', 'true');

    const btn = document.createElement('button');
    btn.className = 'ufv-pip-btn';
    btn.type = 'button';
    btn.title = 'Float Video  (Alt+P)';
    btn.setAttribute('aria-label', 'Picture in Picture');
    btn.innerHTML = ICON.pip;

    const tip = document.createElement('span');
    tip.className = 'ufv-tooltip';
    tip.textContent = 'Float Video';

    wrapper.appendChild(btn);
    wrapper.appendChild(tip);

    // Attach to <html> so nothing can clip it via overflow:hidden.
    document.documentElement.appendChild(wrapper);
    videoButtons.set(video, wrapper);

    // ── hover show/hide ──
    let hideTimer = null;
    const show = () => {
      clearTimeout(hideTimer);
      repositionButton(video, wrapper);
      wrapper.classList.add('ufv-visible');
    };
    const hide = () => {
      hideTimer = setTimeout(() => wrapper.classList.remove('ufv-visible'), HIDE_BUTTON_MS);
    };

    video.addEventListener('mouseenter', show);
    video.addEventListener('mouseleave', hide);
    wrapper.addEventListener('mouseenter', show);
    wrapper.addEventListener('mouseleave', hide);

    // ── click ──
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      togglePip(video);
    });

    // ── PiP state feedback ──
    video.addEventListener('enterpictureinpicture', () => {
      btn.classList.add('ufv-active');
      btn.title = 'Exit Picture in Picture';
      btn.innerHTML = ICON.exitPip;
    });
    video.addEventListener('leavepictureinpicture', () => {
      btn.classList.remove('ufv-active');
      btn.title = 'Float Video  (Alt+P)';
      btn.innerHTML = ICON.pip;
    });

    // ── keep position fresh on resize ──
    const ro = new ResizeObserver(() => {
      if (wrapper.classList.contains('ufv-visible')) repositionButton(video, wrapper);
    });
    ro.observe(video);

    // ── hide button when video is fullscreen (site handles controls) ──
    document.addEventListener('fullscreenchange', () => {
      wrapper.style.display = document.fullscreenElement ? 'none' : '';
    });
  }

  function repositionButton(video, wrapper) {
    const r = video.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return;
    // Fixed position — immune to parent overflow/clipping.
    wrapper.style.top   = (r.top  + 12) + 'px';
    wrapper.style.right = (window.innerWidth - r.right + 12) + 'px';
  }

  function cleanupVideo(video) {
    const wrapper = videoButtons.get(video);
    if (wrapper) {
      wrapper.remove();
      videoButtons.delete(video);
    }
  }

  // ─── PiP Toggle ────────────────────────────────────────────────────────────

  async function togglePip(video) {
    // If no specific video, use the largest visible one.
    if (!video) video = findLargestVideo();
    if (!video) return;

    // ── Exit cases ──
    if (document.pictureInPictureElement === video) {
      await document.exitPictureInPicture().catch(() => {});
      return;
    }
    if (document.pictureInPictureElement) {
      await document.exitPictureInPicture().catch(() => {});
    }

    // If our custom player already shows this video, close it.
    if (floatingSourceVid === video && floatingPlayer) {
      destroyFloatingPlayer();
      return;
    }

    // ── Prefer native PiP unless user explicitly chose custom player ──
    if (!settings.useCustomPlayer && document.pictureInPictureEnabled) {
      try {
        // Some browsers require the video to be playing to enter PiP.
        if (video.paused) await video.play().catch(() => {});
        await video.requestPictureInPicture();
        applySavedSpeed(video);
        return;
      } catch (err) {
        console.info('[UFV] Native PiP unavailable, falling back to custom player.', err.message);
      }
    }

    // ── Custom floating player ──
    applySavedSpeed(video);
    createFloatingPlayer(video);
  }

  function findLargestVideo() {
    let best = null;
    let bestArea = 0;
    document.querySelectorAll('video').forEach((v) => {
      if (v.readyState < 1) return;
      const area = v.offsetWidth * v.offsetHeight;
      if (area > bestArea) { bestArea = area; best = v; }
    });
    return best;
  }

  // ─── Playback speed ───────────────────────────────────────────────────────

  const SPEEDS = [1, 1.25, 1.5, 2];
  const fmtSpeed = (r) => `${Number(r.toFixed(2))}×`;

  /** The video the speed controls act on: the floating one first, else the largest. */
  function speedTarget() {
    return document.pictureInPictureElement || floatingSourceVid || findLargestVideo();
  }

  function applySpeed(video, rate) {
    if (!video || !isFinite(rate) || rate <= 0) return;
    try { video.playbackRate = rate; } catch (_) { /* some players lock the rate */ }
  }

  /** When a video starts floating, use the saved speed (1× leaves the site's own speed alone). */
  function applySavedSpeed(video) {
    if (settings.speed && settings.speed !== 1) applySpeed(video, settings.speed);
  }

  function saveSpeed(rate) {
    settings.speed = rate;
    try { chrome.storage.sync.set({ speed: rate }); } catch (_) {}
  }

  // ─── Custom Floating Player ────────────────────────────────────────────────

  function createFloatingPlayer(sourceVideo) {
    if (floatingPlayer) destroyFloatingPlayer();

    floatingSourceVid = sourceVideo;

    // ── Try captureStream so we never touch the source video's DOM position ──
    let stream = null;
    try {
      stream = sourceVideo.captureStream?.() ?? sourceVideo.mozCaptureStream?.();
    } catch (_) { /* DRM or unsupported — graceful degradation */ }

    // ── Build player markup ──
    const dark = settings.darkMode ? 'ufv-dark' : '';
    const el = document.createElement('div');
    el.id = 'ufv-fp';
    el.className = `ufv-fp ${dark}`;
    el.setAttribute('data-ufv', 'true');
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', 'Floating Video Player');

    el.innerHTML = `
      <div class="ufv-fp-header" id="ufv-fp-header">
        <div class="ufv-fp-drag-hint"></div>
        <span class="ufv-fp-title">Floating Video</span>
        <div class="ufv-fp-hbtns">
          <button class="ufv-fp-hbtn ufv-fp-native-pip" title="Open in native Picture-in-Picture" aria-label="Native PiP">
            ${ICON.pip}
          </button>
          <button class="ufv-fp-hbtn ufv-fp-close-btn" title="Close" aria-label="Close">
            ${ICON.close}
          </button>
        </div>
      </div>
      <div class="ufv-fp-body" id="ufv-fp-body">
        ${stream
          ? `<video class="ufv-fp-video" id="ufv-fp-video" autoplay playsinline muted></video>`
          : `<div class="ufv-fp-no-preview">${ICON.videoOff}<span>Preview unavailable<br><small>(DRM or cross-origin)</small></span></div>`
        }
      </div>
      <div class="ufv-fp-controls">
        <div class="ufv-fp-seek-row">
          <div class="ufv-fp-bar">
            <div class="ufv-fp-fill" id="ufv-fp-fill"></div>
          </div>
          <input id="ufv-fp-seek" class="ufv-fp-range ufv-fp-seek-range" type="range"
                 min="0" max="1000" value="0" step="1" aria-label="Seek">
        </div>
        <div class="ufv-fp-row">
          <div class="ufv-fp-left">
            <button class="ufv-fp-cbtn" id="ufv-fp-play" aria-label="Play/Pause">${ICON.play}</button>
            <div class="ufv-fp-vol-wrap">
              <button class="ufv-fp-cbtn" id="ufv-fp-mute" aria-label="Mute">${ICON.volumeHigh}</button>
              <input id="ufv-fp-vol" class="ufv-fp-range ufv-fp-vol-range" type="range"
                     min="0" max="1" step="0.02" value="1" aria-label="Volume">
            </div>
            <span class="ufv-fp-time" id="ufv-fp-time">0:00 / 0:00</span>
          </div>
          <div class="ufv-fp-right">
            <button class="ufv-fp-cbtn ufv-fp-speed" id="ufv-fp-speed" title="Playback speed" aria-label="Playback speed">1×</button>
            <button class="ufv-fp-cbtn" id="ufv-fp-fs" title="Fullscreen" aria-label="Fullscreen">${ICON.fullscreen}</button>
          </div>
        </div>
      </div>
      <div class="ufv-fp-resize" id="ufv-fp-resize" title="Resize"></div>
    `;

    document.documentElement.appendChild(el);
    floatingPlayer = el;

    // Attach stream to mirror video element.
    if (stream) {
      const mirrorVid = el.querySelector('#ufv-fp-video');
      mirrorVid.srcObject = stream;
      floatingMirrorVid = mirrorVid;
    }

    restorePosition(el);
    wireControls(el, sourceVideo);

    // Animate in.
    requestAnimationFrame(() => {
      requestAnimationFrame(() => el.classList.add('ufv-fp-open'));
    });
  }

  function wireControls(player, src) {
    const header   = player.querySelector('#ufv-fp-header');
    const closeBtn = player.querySelector('.ufv-fp-close-btn');
    const nativePip= player.querySelector('.ufv-fp-native-pip');
    const playBtn  = player.querySelector('#ufv-fp-play');
    const muteBtn  = player.querySelector('#ufv-fp-mute');
    const seekEl   = player.querySelector('#ufv-fp-seek');
    const volEl    = player.querySelector('#ufv-fp-vol');
    const fillEl   = player.querySelector('#ufv-fp-fill');
    const timeEl   = player.querySelector('#ufv-fp-time');
    const fsBtn    = player.querySelector('#ufv-fp-fs');
    const speedBtn = player.querySelector('#ufv-fp-speed');
    const resizeEl = player.querySelector('#ufv-fp-resize');

    // ── Close ──
    closeBtn.addEventListener('click', destroyFloatingPlayer);

    // ── Try native PiP from within the custom player ──
    nativePip.addEventListener('click', async () => {
      if (!document.pictureInPictureEnabled) return;
      try {
        await src.requestPictureInPicture();
        destroyFloatingPlayer();
      } catch (_) {}
    });

    // ── Play / Pause ──
    const refreshPlayIcon = () => {
      playBtn.innerHTML = src.paused ? ICON.play : ICON.pause;
    };
    playBtn.addEventListener('click', () => {
      src.paused ? src.play().catch(() => {}) : src.pause();
    });
    src.addEventListener('play',  refreshPlayIcon);
    src.addEventListener('pause', refreshPlayIcon);
    refreshPlayIcon();

    // ── Mute / Volume ──
    const refreshVolIcon = () => {
      muteBtn.innerHTML = (src.muted || src.volume === 0) ? ICON.volumeOff : ICON.volumeHigh;
      volEl.value = src.muted ? 0 : src.volume;
    };
    muteBtn.addEventListener('click', () => {
      src.muted = !src.muted;
      refreshVolIcon();
    });
    volEl.addEventListener('input', () => {
      src.volume = parseFloat(volEl.value);
      src.muted  = src.volume === 0;
      refreshVolIcon();
    });
    src.addEventListener('volumechange', refreshVolIcon);
    refreshVolIcon();

    // ── Seek ──
    let seeking = false;
    seekEl.addEventListener('pointerdown', () => { seeking = true; });
    seekEl.addEventListener('pointerup', () => {
      seeking = false;
      if (isFinite(src.duration)) {
        src.currentTime = (parseInt(seekEl.value, 10) / 1000) * src.duration;
      }
    });
    src.addEventListener('timeupdate', () => {
      if (seeking || !isFinite(src.duration) || src.duration === 0) return;
      const pct = (src.currentTime / src.duration) * 1000;
      seekEl.value = pct;
      fillEl.style.width = (pct / 10) + '%';
      timeEl.textContent = `${fmtTime(src.currentTime)} / ${fmtTime(src.duration)}`;
    });

    // ── Speed: click to cycle 1× → 1.25× → 1.5× → 2× ──
    const refreshSpeed = () => {
      speedBtn.textContent = fmtSpeed(src.playbackRate || 1);
      speedBtn.classList.toggle('ufv-fp-speed-on', (src.playbackRate || 1) !== 1);
    };
    speedBtn.addEventListener('click', () => {
      const cur = src.playbackRate || 1;
      const next = SPEEDS.find((s) => s > cur + 0.001) ?? SPEEDS[0];
      applySpeed(src, next);
      saveSpeed(next);
      refreshSpeed();
    });
    src.addEventListener('ratechange', refreshSpeed);
    refreshSpeed();

    // ── Fullscreen ──
    fsBtn.addEventListener('click', () => {
      const body = player.querySelector('#ufv-fp-body');
      if (document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
      } else {
        body.requestFullscreen().catch(() => {
          src.requestFullscreen().catch(() => {});
        });
      }
    });

    // ── Drag ──
    makeDraggable(player, header);

    // ── Resize ──
    makeResizable(player, resizeEl);
  }

  // ─── Drag ──────────────────────────────────────────────────────────────────

  function makeDraggable(panel, handle) {
    let startX, startY, originLeft, originTop, dragging = false;

    handle.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      dragging  = true;
      startX    = e.clientX;
      startY    = e.clientY;
      const r   = panel.getBoundingClientRect();
      originLeft = r.left;
      originTop  = r.top;
      panel.classList.add('ufv-dragging');
      handle.setPointerCapture(e.pointerId);
      e.preventDefault();
    });

    handle.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const pw = panel.offsetWidth;
      const ph = panel.offsetHeight;
      const left = clamp(originLeft + dx, 0, vw - pw);
      const top  = clamp(originTop  + dy, 0, vh - ph);
      panel.style.left   = left + 'px';
      panel.style.top    = top  + 'px';
      panel.style.right  = 'auto';
      panel.style.bottom = 'auto';
    });

    handle.addEventListener('pointerup', () => {
      if (!dragging) return;
      dragging = false;
      panel.classList.remove('ufv-dragging');
      savePosition(panel);
    });
  }

  // ─── Resize ────────────────────────────────────────────────────────────────

  function makeResizable(panel, handle) {
    let startX, startY, startW, startH, resizing = false;

    handle.addEventListener('pointerdown', (e) => {
      resizing = true;
      startX   = e.clientX;
      startY   = e.clientY;
      startW   = panel.offsetWidth;
      startH   = panel.offsetHeight;
      panel.classList.add('ufv-resizing');
      handle.setPointerCapture(e.pointerId);
      e.preventDefault();
      e.stopPropagation();
    });

    handle.addEventListener('pointermove', (e) => {
      if (!resizing) return;
      const w = Math.max(300, startW + (e.clientX - startX));
      const h = Math.max(220, startH + (e.clientY - startY));
      panel.style.width  = w + 'px';
      panel.style.height = h + 'px';
    });

    handle.addEventListener('pointerup', () => {
      if (!resizing) return;
      resizing = false;
      panel.classList.remove('ufv-resizing');
      saveSize(panel);
    });
  }

  // ─── Floating player persistence ──────────────────────────────────────────

  function savePosition(panel) {
    try {
      localStorage.setItem('ufv-pos', JSON.stringify({
        left: parseInt(panel.style.left, 10),
        top:  parseInt(panel.style.top,  10)
      }));
    } catch (_) {}
  }

  function saveSize(panel) {
    try {
      localStorage.setItem('ufv-size', JSON.stringify({
        w: panel.offsetWidth,
        h: panel.offsetHeight
      }));
    } catch (_) {}
  }

  function restorePosition(panel) {
    try {
      const pos  = JSON.parse(localStorage.getItem('ufv-pos')  || 'null');
      const size = JSON.parse(localStorage.getItem('ufv-size') || 'null');
      if (pos) {
        panel.style.left   = clamp(pos.left, 0, window.innerWidth  - 300) + 'px';
        panel.style.top    = clamp(pos.top,  0, window.innerHeight - 220) + 'px';
        panel.style.right  = 'auto';
        panel.style.bottom = 'auto';
      }
      if (size) {
        panel.style.width  = Math.max(300, size.w) + 'px';
        panel.style.height = Math.max(220, size.h) + 'px';
      }
    } catch (_) {}
  }

  // ─── Destroy floating player ───────────────────────────────────────────────

  function destroyFloatingPlayer() {
    if (!floatingPlayer) return;

    // Stop the mirror stream to free resources.
    if (floatingMirrorVid) {
      floatingMirrorVid.srcObject = null;
      floatingMirrorVid = null;
    }

    floatingPlayer.classList.remove('ufv-fp-open');
    const el = floatingPlayer;
    floatingPlayer    = null;
    floatingSourceVid = null;

    // Wait for CSS transition before removing from DOM.
    el.addEventListener('transitionend', () => el.remove(), { once: true });
    // Safety fallback if transition never fires.
    setTimeout(() => el.remove(), 400);
  }

  // ─── YouTube SPA Navigation ────────────────────────────────────────────────

  function patchYouTubeNavigation() {
    // YouTube uses history.pushState for navigation without full reloads.
    const patch = (method) => {
      const orig = history[method];
      history[method] = function (...args) {
        orig.apply(this, args);
        setTimeout(scanForVideos, 1200);
        setTimeout(scanForVideos, 2800);
      };
    };
    patch('pushState');
    patch('replaceState');
    window.addEventListener('popstate', () => setTimeout(scanForVideos, 800));

    // YouTube fires these custom events too.
    document.addEventListener('yt-navigate-finish',    () => setTimeout(scanForVideos, 1000));
    document.addEventListener('yt-page-data-updated',  () => setTimeout(scanForVideos,  600));
  }

  // ─── Message Listener ──────────────────────────────────────────────────────

  function listenForMessages() {
    chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
      switch (msg.action) {
        case 'toggle-pip':
          togglePip(null);
          reply({ ok: true });
          break;

        case 'auto-pip-enter': {
          const v = findLargestVideo();
          if (v && !v.paused && document.pictureInPictureEnabled) {
            v.requestPictureInPicture().then(() => applySavedSpeed(v)).catch(() => {});
          }
          reply({ ok: true });
          break;
        }

        case 'auto-pip-exit':
          if (document.pictureInPictureElement) {
            document.exitPictureInPicture().catch(() => {});
          }
          reply({ ok: true });
          break;

        case 'set-speed': {
          settings.speed = msg.rate;
          const v = speedTarget();
          applySpeed(v, msg.rate);
          reply({ ok: true, found: !!v });
          break;
        }

        case 'get-speed': {
          const v = speedTarget();
          reply({ ok: true, rate: v ? v.playbackRate : null });
          break;
        }

        case 'settings-updated':
          settings = { ...settings, ...msg.settings };
          if (!settings.enabled) {
            removeAllButtons();
            destroyFloatingPlayer();
          } else {
            debouncedScan();
          }
          reply({ ok: true });
          break;
      }
      return true; // keep message channel open
    });
  }

  // ─── Keyboard Shortcut ─────────────────────────────────────────────────────

  function listenForKeyboard() {
    document.addEventListener('keydown', (e) => {
      // Alt+P — skip if user is typing in an input.
      if (!e.altKey || e.key.toLowerCase() !== 'p') return;
      if (e.ctrlKey || e.metaKey || e.shiftKey) return;
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || document.activeElement?.isContentEditable) return;
      e.preventDefault();
      togglePip(null);
    });
  }

  // ─── Tab Visibility / Auto-PiP ────────────────────────────────────────────

  function listenForVisibility() {
    document.addEventListener('visibilitychange', () => {
      if (!settings.autoPip || !settings.enabled) return;

      if (document.hidden) {
        const v = findLargestVideo();
        if (v && !v.paused && document.pictureInPictureEnabled) {
          v.requestPictureInPicture().then(() => applySavedSpeed(v)).catch(() => {});
        }
      } else {
        if (document.pictureInPictureElement) {
          document.exitPictureInPicture().catch(() => {});
        }
      }
    });
  }

  // ─── Cleanup ───────────────────────────────────────────────────────────────

  function removeAllButtons() {
    document.querySelectorAll('[data-ufv="true"]').forEach((el) => el.remove());
  }

  // ─── Utilities ─────────────────────────────────────────────────────────────

  function clamp(n, lo, hi) { return Math.max(lo, Math.min(hi, n)); }

  function fmtTime(s) {
    if (!isFinite(s) || s < 0) return '0:00';
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = Math.floor(s % 60);
    if (h > 0) return `${h}:${pad(m)}:${pad(sec)}`;
    return `${m}:${pad(sec)}`;
  }
  function pad(n) { return String(n).padStart(2, '0'); }

  // ─── SVG Icon Library ──────────────────────────────────────────────────────

  const ICON = {
    pip: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none"
               stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <rect x="2" y="4" width="14" height="10" rx="1.5"/>
            <rect x="12" y="11" width="10" height="7" rx="1.5"/>
          </svg>`,

    exitPip: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none"
                  stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
               <rect x="2" y="4" width="20" height="14" rx="1.5"/>
               <rect x="12" y="11" width="10" height="7" rx="1.5" fill="currentColor"/>
             </svg>`,

    close: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none"
                stroke="currentColor" stroke-width="2.5" stroke-linecap="round">
              <line x1="18" y1="6" x2="6" y2="18"/>
              <line x1="6"  y1="6" x2="18" y2="18"/>
            </svg>`,

    play: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor">
             <polygon points="5,3 19,12 5,21"/>
           </svg>`,

    pause: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor">
              <rect x="6" y="4" width="4" height="16" rx="1"/>
              <rect x="14" y="4" width="4" height="16" rx="1"/>
            </svg>`,

    volumeHigh: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none"
                     stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                   <polygon points="11,5 6,9 2,9 2,15 6,15 11,19"/>
                   <path d="M19.07 4.93a10 10 0 0 1 0 14.14"/>
                   <path d="M15.54 8.46a5 5 0 0 1 0 7.07"/>
                 </svg>`,

    volumeOff: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none"
                    stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <polygon points="11,5 6,9 2,9 2,15 6,15 11,19"/>
                  <line x1="23" y1="9" x2="17" y2="15"/>
                  <line x1="17" y1="9" x2="23" y2="15"/>
                </svg>`,

    fullscreen: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none"
                     stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                   <polyline points="15,3 21,3 21,9"/>
                   <polyline points="9,21 3,21 3,15"/>
                   <line x1="21" y1="3" x2="14" y2="10"/>
                   <line x1="3"  y1="21" x2="10" y2="14"/>
                 </svg>`,

    videoOff: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none"
                   stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
                 <line x1="1" y1="1" x2="23" y2="23"/>
                 <path d="M7 3H4a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-1"/>
                 <polygon points="16,3 23,8 23,16 16,21"/>
               </svg>`
  };

  // ─── Start ─────────────────────────────────────────────────────────────────

  init();

})();
