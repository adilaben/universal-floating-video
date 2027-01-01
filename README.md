<div align="center">

<a href="https://floatvideo.adilaben.com"><img src="icons/icon128.svg" width="72" height="72" alt=""></a>

# Universal Floating Video

**Keep the video. Lose the tab.**

A browser extension that pops any HTML5 video into a small floating window<br>that stays on top while you keep working.

[**Website →**](https://floatvideo.adilaben.com) &nbsp;·&nbsp; [**Download the .zip**](https://github.com/adilaben/universal-floating-video/archive/refs/heads/main.zip)

<sub>Free and open source · Chrome · Edge · Brave · Opera · Manifest V3</sub>

<br>

<a href="https://floatvideo.adilaben.com"><img src="docs/hero.jpg" alt="The Floating Video website: 'Keep the video. Lose the tab.' above a browser playing a night-time city timelapse" width="100%"></a>

</div>

## What it does

You're watching a talk, a tutorial or a match, and you need another tab. Press **Alt + P** and the video floats in its own window in the corner of your screen. Switch tabs, open your email, write your notes: the video stays with you.

## Features

| | |
|:--|:--|
| **Native picture-in-picture** | Uses the browser's own floating window, so it works with most players, including DRM-protected ones. |
| **One click or Alt + P** | A small button appears when you hover a video. `Alt + P` floats the largest video on the page. |
| **Speed** | 1×, 1.25×, 1.5× or 2× from the popup. It changes the video on the page right away, and every video you float starts at that speed. The floating player has its own speed button. |
| **Auto-float** | Optional: the video floats by itself when you switch away from its tab, and comes back when you return. |
| **A player you can shape** | If a site blocks native PiP, a built-in floating player takes over: drag it, resize it, use its controls. It remembers its size and corner. Dark or light. |
| **Site rules** | Allow it only on some sites, or turn it off on others. |
| **Works on any site** | YouTube, Twitch, Vimeo, news sites, course platforms. Single-page apps like YouTube are re-scanned after every navigation. |
| **Private** | No account, no analytics, no servers. Settings are stored in your browser. |

<p align="center"><img src="docs/popup.png" alt="The extension popup: auto picture-in-picture, custom floating player, dark player, site rules and the Float current video button" width="280"><br><sub>The popup, with the new speed control</sub></p>

## Install

**Chrome Web Store and Edge Add-ons:** coming soon.

**From GitHub, today:**

1. [Download the .zip](https://github.com/adilaben/universal-floating-video/archive/refs/heads/main.zip) and unzip it.
2. Open `chrome://extensions` (or `edge://extensions`, `brave://extensions`, `opera://extensions`) and turn on **Developer mode**.
3. Click **Load unpacked** and pick the unzipped folder.

Then open any page with a video and press **Alt + P**.

## Permissions

| Permission | Why |
|:--|:--|
| `storage` | Save your settings and site rules |
| `activeTab` | The popup's **Float this video** button |
| `tabs` | Auto-float when you switch tabs |
| all sites | Find videos on any page you visit |

Nothing you watch leaves your browser. Read the [privacy policy](https://floatvideo.adilaben.com/privacy).

## How it works

```
universal-floating-video/
├── manifest.json     Manifest V3: popup, service worker, content script, Alt + P command
├── background.js     Service worker: routes the shortcut, handles auto-float on tab switch
├── content.js        Finds videos, adds the hover button, native PiP and the fallback player
├── content.css       Hover button and floating player styles (all prefixed ufv-)
├── popup/            The toolbar popup: toggles, speed, site rules, Float button
├── icons/            Extension icons
└── site/             The website at floatvideo.adilaben.com (deployed on Cloudflare)
```

- A **`MutationObserver`** notices videos added after the page loads, and YouTube's own navigation events trigger a re-scan.
- The hover button uses `position: fixed`, so a parent with `overflow: hidden` can never clip it.
- Native PiP uses `video.requestPictureInPicture()`. When a site blocks it, the fallback player mirrors the video with `captureStream()` and controls the original element, so the page keeps playing normally.
- Settings sync through `chrome.storage.sync` and are sent to open tabs right away.

## Troubleshooting

| Problem | Fix |
|:--|:--|
| No button on a video | Check your site rules, then refresh the page. |
| Native PiP doesn't start | The site may disable it. Turn on **Custom floating player** in the popup. |
| "Preview unavailable" in the custom player | DRM content blocks `captureStream()`. Use native PiP for those sites. |

## Credits

Designed and built by **[Aâdila Bendahou](https://www.adilaben.com)**.
