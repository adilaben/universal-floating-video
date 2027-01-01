# Universal Floating Video

A Manifest V3 browser extension that lets you watch **any HTML5 video** in a
floating Picture-in-Picture player while you continue browsing.

Works on **Microsoft Edge**, **Google Chrome**, **Brave**, and **Opera**.

**Website & download:** https://floatvideo.adilaben.com

---

## Features

| Feature | Details |
|---|---|
| Native PiP | Uses the browser's built-in `video.requestPictureInPicture()` |
| Custom Floating Player | Draggable, resizable mini-player with full controls (fallback) |
| Auto-PiP | Automatically enters PiP when you switch tabs |
| Keyboard shortcut | `Alt+P` toggles PiP for the largest active video |
| YouTube support | Handles SPA navigation — re-detects videos after page changes |
| Dynamic video detection | `MutationObserver` catches videos added after page load |
| Site whitelist / blacklist | Per-domain opt-in or opt-out rules |
| Dark floating player | Optional dark theme for the custom player |
| Remembers position/size | Floating player restores to its last spot on every visit |

---

## Installing as an unpacked extension

### Microsoft Edge
1. Open **edge://extensions**
2. Enable **Developer mode** (top-right toggle)
3. Click **Load unpacked**
4. Select this folder (`universal-floating-video/`)
5. The extension icon appears in the toolbar

### Google Chrome
1. Open **chrome://extensions**
2. Enable **Developer mode**
3. Click **Load unpacked** → select this folder

### Brave
1. Open **brave://extensions** → follow the Chrome steps above

### Opera
1. Open **opera://extensions** → enable Developer mode → Load unpacked

---

## How to test

### Basic video (any site)
1. Open a page with an HTML5 video (e.g. a news article, a direct `.mp4` URL)
2. Hover over the video — the **Float Video** button appears in the top-right corner
3. Click it (or press `Alt+P`) — the video enters native PiP

### YouTube
1. Open any YouTube video
2. Hover the player → click the Float Video button  
   *or* press `Alt+P`
3. A native browser PiP window appears — you can now browse other tabs

### Custom floating player
1. Open the extension popup
2. Enable **Custom Floating Player**
3. Hover a video → click the button  
   The built-in mini-player opens — drag the header to move it, drag the
   bottom-right corner to resize it

### Auto-PiP
1. Open the popup → enable **Auto Picture-in-Picture**
2. Start a video on any tab
3. Switch to a different tab — the video automatically enters PiP
4. Switch back — PiP closes

### Keyboard shortcut
- Press `Alt+P` on any page with a video to toggle PiP for the largest video

### Whitelist / Blacklist
1. Open the popup → **Site Rules**
2. Add `example.com` to the **Blacklist** — the extension will ignore that site
3. Add `news.site.com` to the **Whitelist** (with the list non-empty) — the
   extension will only run on that site

---

## Browser compatibility

| Browser | Native PiP | Custom Player | Notes |
|---|---|---|---|
| Edge 90+ | ✅ | ✅ | Full support |
| Chrome 70+ | ✅ | ✅ | Full support |
| Brave | ✅ | ✅ | Based on Chromium |
| Opera | ✅ | ✅ | Based on Chromium |
| Firefox | ⚠️ | ✅ | Needs MV2 manifest, not provided |

**Netflix / DRM content:** Native PiP generally works because the browser
handles decryption. The custom player's video preview (`captureStream`) is
blocked by DRM — it will show "Preview unavailable" but controls still
work on the original video.

---

## Permissions explained

| Permission | Why it is needed |
|---|---|
| `storage` | Save your settings (toggles, whitelist, blacklist) |
| `activeTab` | Send the toggle-PiP command to the current tab from the popup |
| `tabs` | Detect tab switches for the Auto-PiP feature |
| `host_permissions: <all_urls>` | Inject the content script on every site so videos on any page are detected |

No data is sent anywhere. Everything runs locally in your browser.

---

## File structure

```
universal-floating-video/
├── manifest.json          Extension manifest (MV3)
├── background.js          Service worker — keyboard commands, auto-PiP relay
├── content.js             Content script — video detection, PiP button, floating player
├── content.css            Styles for the hover button and floating player
├── popup/
│   ├── popup.html         Extension popup markup
│   ├── popup.js           Popup logic — settings, site lists, quick-action
│   └── popup.css          Popup styles
└── icons/
    ├── icon16.svg         Toolbar icon (16 px)
    ├── icon48.svg         Extension management icon (48 px)
    └── icon128.svg        Chrome Web Store icon (128 px)
```

---

## How each file works

### `manifest.json`
Declares the extension to the browser: name, icons, popup, background service
worker, content script injection rules (`<all_urls>`, all frames), the `Alt+P`
keyboard command, and required permissions.

### `background.js`
A **Manifest V3 service worker** (no persistent background page).  
- Caches settings from `chrome.storage.sync` and keeps them in sync.  
- Routes the `toggle-pip` command (keyboard shortcut) to the active tab's
  content script.  
- On tab activation, sends `auto-pip-enter` / `auto-pip-exit` messages to
  implement the "enter PiP when leaving a tab" feature.

### `content.js`
The main script, injected into every frame of every page.  
- Uses a **`MutationObserver`** to detect `<video>` elements added to the DOM
  at any point (handles SPAs, lazy-loaded content).  
- Injects a hover-triggered PiP button using **`position: fixed`** so it is
  never clipped by a parent `overflow: hidden`.  
- Calls `video.requestPictureInPicture()` for native PiP.  
- Falls back to a **custom floating player** that mirrors the video via
  `captureStream()` — the original video stays in place; controls in the
  mini-player control the source video.  
- The floating player is **draggable** (`pointerdown` on header) and
  **resizable** (bottom-right handle), with position/size persisted to
  `localStorage`.  
- Patches `history.pushState` / `history.replaceState` and listens for
  YouTube-specific events (`yt-navigate-finish`) to re-scan after SPA
  navigation.  
- Listens for the `Alt+P` keydown to toggle PiP without using the button.  
- Listens for `visibilitychange` to implement automatic PiP on tab switch.

### `content.css`
Pure CSS — no runtime injection required.  
- `.ufv-pip-wrapper` / `.ufv-pip-btn` — the hover button and its tooltip,
  animated with CSS transitions.  
- `.ufv-fp` and children — the custom floating mini-player, including the
  seek bar, volume slider, resize handle, and entry/exit animations.  
- All names are prefixed `ufv-` to avoid conflicts with page styles.

### `popup/popup.html` + `popup.js` + `popup.css`
The browser-action popup (320 px wide).  
- Three toggle switches: Auto-PiP, Custom Player, Dark Mode.  
- A main enable/disable switch in the header with a disabled-state overlay.  
- Whitelist / blacklist tab panel — enter a domain and press `+` or Enter.  
- "Float Current Video" button — sends `toggle-pip` to the active tab and
  closes the popup.  
- Settings are saved with `chrome.storage.sync` (synced across devices) and
  immediately relayed to the active tab via `chrome.tabs.sendMessage`.

---

## Publishing to the Chrome Web Store (or Edge Add-ons)

1. **Prepare icons in PNG format**  
   Open each `.svg` file in a browser, screenshot at the correct size, or
   use a tool like Inkscape / ImageMagick:
   ```
   inkscape icon128.svg -w 128 -h 128 -o icon128.png
   ```
   Update `manifest.json` to reference the `.png` files.

2. **Zip the extension folder** (do not include the folder itself — zip its
   contents directly).

3. **Chrome Web Store**  
   - Go to <https://chrome.google.com/webstore/devconsole>  
   - Pay the one-time $5 developer fee  
   - Click **New Item** → upload the zip  
   - Fill in the store listing (description, screenshots, privacy policy)  
   - Submit for review (usually 1–3 business days)

4. **Microsoft Edge Add-ons**  
   - Go to <https://partner.microsoft.com/en-us/dashboard/microsoftedge>  
   - Create a submission and upload the same zip  
   - Edge accepts Chrome extensions without modification

---

## Troubleshooting

| Symptom | Fix |
|---|---|
| Button does not appear | Check if the site is in your blacklist. Refresh the page after installing. |
| Native PiP fails | The site may block PiP via `disablePictureInPicture` attribute. Enable **Custom Floating Player** in the popup. |
| YouTube button disappears after navigation | Normal — it reappears within 1–3 seconds as the content script re-scans. |
| "Preview unavailable" in custom player | DRM content (Netflix, etc.) blocks `captureStream()`. Use native PiP instead. |
| Extension icon is blank | SVG icons may not render on older Chrome builds. Convert icons to PNG (see publishing steps). |
