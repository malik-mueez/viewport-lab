<div align="center">

# 📱💻 Viewport Lab

**See your website on every screen at once.**
Find layout bugs automatically, compare two versions, test every breakpoint and capture pixel-exact screenshots.

![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-7-646CFF?logo=vite&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?logo=tailwindcss&logoColor=white)
![Puppeteer](https://img.shields.io/badge/Puppeteer-optional-40B5A4?logo=puppeteer&logoColor=white)

<img src="docs/screenshots/devices.png" alt="Viewport Lab: Devices view showing a page on iPhone, iPad and MacBook at once" width="100%" />

</div>

---

## ✨ Preview

<table>
  <tr>
    <td width="50%">
      <img src="docs/screenshots/compare.png" alt="Compare view: two URLs side by side" />
      <p align="center"><b>Compare</b>: two URLs side by side, overlay, difference or swipe</p>
    </td>
    <td width="50%">
      <img src="docs/screenshots/breakpoints.png" alt="Breakpoints view with Tailwind ruler" />
      <p align="center"><b>Breakpoints</b>: drag the ruler and see the page's own media queries</p>
    </td>
  </tr>
  <tr>
    <td colspan="2">
      <img src="docs/screenshots/devices-dark.png" alt="Devices view in dark theme" />
      <p align="center"><b>Dark theme</b>, plus the automatic <i>Scrolls sideways</i> warning on the phone</p>
    </td>
  </tr>
</table>

---

## 🚀 Quick start

```bash
npm install          # also installs puppeteer + Chrome for screenshots (optional)
npm run dev          # http://localhost:5180
```

Click **Try the demo page** to see every feature working. That page has a table that overflows on phones on purpose.

Production:

```bash
npm run build
npm start            # http://localhost:5180  (PORT, HOST, CHROME_PATH env vars supported)
```

---

## 🧩 Features

### 📱 Devices view
- 23 built-in devices (phones, foldables, tablets, laptops, desktops, ultrawide), each with its exact CSS size and pixel ratio
- **Custom sizes**: any width × height, pixel ratio, touch/mobile on or off. Saved in your browser
- Rotate each device, change the order, show or hide device frames, use one row or wrap, zoom to fit or 25–100%
- **Automatic checks on every screen:**
  - *Scrolls sideways*: the page is wider than the screen. Click the chip to list the exact elements and outline them in the page
  - *Cut off*: elements are wider than the screen but hidden by `overflow-x: hidden`
  - *No viewport meta*: phones will render at 980px and shrink the page
- **Sync scroll**: scrolling one screen scrolls all of them to the same position
- **Sync clicks**: clicking a link in one screen opens it in all screens

### 🔀 Compare view
- Load two URLs (production vs staging, before vs after, you vs a competitor) on the same device
- **Side by side**, **Overlay** (opacity slider), **Difference** (identical pixels turn black, changes light up) and **Swipe** (draggable divider)
- Scrolling and clicks stay in sync between A and B

### 📏 Breakpoints view
- Ruler with breakpoint sets for Tailwind, Bootstrap 5, Material 3, Chakra and Foundation, or your own custom values
- **Breakpoints taken from the page's own CSS**: the tool reads its media queries and marks them as pink dots on the ruler
- Drag the ruler, the frame's edges or the corner, or type the size. Arrow keys move 1px (Shift + arrow moves 10px)
- Buttons jump straight to each breakpoint or to 1px below it
- **Sweep widths** animates the screen from 320px to wide so you can watch the layout change
- **Test every edge in Devices** adds every breakpoint and the size 1px below it as devices, so you can check both sides of each edge at once

### 📸 Screenshots
- With puppeteer installed: a real headless Chrome captures each device at its exact size and pixel ratio. Optional full page, choice of pixel ratio and a wait after load
- Without puppeteer: captures what is on screen from the browser tab (the browser asks permission once)
- **Capture all** devices in one click, then download one or all as a .zip

### ⚙️ Other
- Shareable links: the URL bar of the tool keeps the address, view, devices and URL B
- Light and dark theme, recent URLs

### ⌨️ Keyboard shortcuts

| Key | Action |
|---|---|
| `R` | Reload all screens |
| `1` `2` `3` | Devices, Compare, Breakpoints |
| `+` / `−` | Zoom in Devices view |
| `/` | Focus the URL bar |

---

## 🌐 How pages load

| Mode | When | What it does |
|---|---|---|
| **Proxy** | other websites (Auto picks it) | Loads the page through the tool: removes the headers that block embedding, rewrites CSS links and injects the inspector. All checks and sync work |
| **Direct** | local apps such as `localhost:3000` (Auto picks it) | Loads your app as it is, so hot reload and client-side routing keep working |

For checks and sync in **Direct** mode, add this to your app's HTML while you develop:

```html
<script src="http://localhost:5180/__rdt/inject.js"></script>
```

Some limitations of Proxy mode: pages that need you to be logged in, single-page apps that read `location.pathname` on start, and sites with strict bot protection may not load correctly. Use Direct mode for those.

---

## 🖼️ Screenshots setup

`puppeteer` is an optional dependency. If Chrome didn't download during install:

```bash
npx puppeteer browsers install chrome
# or use your own Chrome:
CHROME_PATH="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" npm run dev
```

---

## 🔒 Security

The proxy and screenshot endpoints fetch any URL they're given. `npm start` only listens on `127.0.0.1`. Don't expose it to the internet (`HOST=0.0.0.0`) without adding authentication. If the tool is deployed as static files only, the proxy and Chrome screenshots switch off and pages load in Direct mode.

---

## 📁 Project structure

```
server/
  handlers.mjs    proxy, screenshot, health and inject endpoints (+ Vite plugin)
  inject.mjs      inspector that runs inside each previewed page (overflow, breakpoints, scroll, navigation)
  serve.mjs       production server
src/
  data/           devices and breakpoint presets
  lib/            store (zustand), message bus, screenshots, URL helpers
  components/     TopBar, DevicesView, CompareView, BreakpointView, DeviceFrame, panels
public/demo.html  demo page with a deliberate overflow bug
docs/screenshots  images used in this README
```

To rename the tool, edit `src/brand.ts`. To add devices, edit `src/data/devices.ts`.
