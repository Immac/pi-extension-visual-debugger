# Visual Debugger 🔍

[![TypeScript](https://img.shields.io/badge/TypeScript-5.3-blue?style=flat-square)]()
[![Pi Extension](https://img.shields.io/badge/pi-extension-purple?style=flat-square)]()
[![License](https://img.shields.io/badge/License-MIT-green?style=flat-square)]()

**Let your LLM see — and interact with — what it's working on.** Capture and compare any GUI (desktop apps, web pages, settings panels, or the full screen), then feed the results to `picture-describe` for AI-powered visual analysis. For **web-based targets only**, also click, type, and press keys via Playwright (`gui_interact`).

> The LLM doesn't need built-in vision. It captures screenshots using system tools or Playwright, then delegates analysis to existing vision tools (`picture-describe`).

## Features ✨

| Tool | Purpose |
|------|---------|
| **`gui_capture`** | Capture screen, window, region, or **web page** → saves to `.debugging/` |
| **`gui_list_windows`** | Enumerate visible X11 windows with ID, geometry, position, and title |
| **`gui_diff`** | Compare two UI screenshots (before/after) → diff image + pixel-change statistics |
| **`gui_interact`** | **Click, type, or press keys on a web page** via Playwright (works on Wayland) |

## Quick Start 🚀

```bash
# Install the extension
pi install /path/to/visual-debugger

# Capture a web page (works on Wayland — no X11 needed)
gui_capture(context="web", url="https://example.com")

# Interact with a web page (click, type, key press)
gui_interact(action="click", selector="button#submit", url="https://example.com")
```

### Requirements

- **Native capture:** ImageMagick (`import` + `compare`) + `wmctrl` — `sudo apt install imagemagick wmctrl`
- **Web capture + interaction:** Playwright (installed automatically as an npm dependency; browser downloaded on first use)
- **Works on Wayland** for web targets; X11 needed for native window targeting

## Usage 📖

### gui_capture — "Show me what's on screen"

```
gui_capture(target="screen")
  → ✅ GUI captured to .debugging/capture-1747057843012.jpg
  → Target: screen

gui_capture(target="window", name="Firefox")
  → Captures just the Firefox window
  → Returns window geometry: position + size

gui_capture(context="web", url="https://example.com")
  → Captures a full-page screenshot of the web page via Playwright
  → Works on Wayland natively
```

### gui_list_windows — "What windows are open?"

```
gui_list_windows()
  → Found 5 visible window(s):
    
    Window ID        Desktop    X      Y     Width  Height  Title
    ────────────────────────────────────────────────────────────────
    0x01234567            0    0     0   1920   1080  firefox
    0x089abcde            0  100   200    800    600  Terminal
    
    To capture: gui_capture(target="window", name="firefox")
```

### gui_diff — "Show me what changed"

```
gui_diff(before=".debugging/capture-before.jpg", after=".debugging/capture-after.jpg")
  → ✅ Diff image: .debugging/diff-1747057843012.png
  → Dimensions match: ✓
  → Pixel changes: 1,234 of 2,073,600 total pixels
  → Change: 0.06% of pixels differ
```

### gui_interact — "Click that button"

> **Scope:** Web pages only (Playwright headless Chromium). Does NOT work on native desktop apps.

```
gui_interact(action="click", selector="button#submit", url="https://example.com")
  → ✅ click performed successfully.

gui_interact(action="type", selector="input#search", text="hello world")
  → ✅ type performed successfully.

gui_interact(action="click", x=400, y=300, url="https://example.com")
  → ✅ click at viewport coordinates performed successfully.

gui_interact(action="key", key="Enter")
  → ✅ key performed successfully.
```

## Debug Workflow 🔄

### Web debugging (Playwright — works on Wayland)

Playwright can capture AND interact with web pages:

1. **`gui_capture(context="web", url="...")`** — screenshot the page
2. **`picture-describe images="..." focus="ui-ux"`** — find UI issues
3. **`gui_interact(action="click", selector="...")`** — interact
4. **`gui_capture(context="web", ...)`** — capture the new state
5. **`gui_diff`** — compare before/after
6. **`picture-describe images="..." focus="diff"`** — "what changed?"

### Native desktop debugging (X11)

Desktop apps can only be captured, not interacted with:

1. **`gui_capture(target="screen")`** or **`gui_capture(target="window", name="...")`** — screenshot
2. **`picture-describe images="..." focus="ui-ux"`** or **`picture-describe images="..." focus="state"`** — analyze
3. **Make a change** manually (edit code, tweak settings), or ask the user to reproduce the buggy state
4. **`gui_capture`** again — screenshot the new state
5. **`gui_diff`** + **`picture-describe images="..." focus="diff"`** — verify the fix

## Architecture 🏗️

```
visual-debugger/
├── package.json              # pi package manifest
├── tsconfig.json             # TypeScript config
├── src/
│   ├── visual-debugger.ts    # Entrypoint — registers all 4 tools
│   ├── capture.ts            # Screen/window/region capture via import/spectacle + web via Playwright
│   ├── playwright.ts         # Playwright backend — browser lifecycle, screenshot, click, type, key
│   ├── interact.ts           # Web interaction dispatcher (calls Playwright)
│   ├── windows.ts            # Window enumeration via wmctrl
│   └── diff.ts               # Image comparison via compare
├── README.md
└── ARCHITECTURE.md
```

## Development 🛠️

```bash
# Validate TypeScript
npm run validate

# Install locally for testing
pi install . --local
```

## Limitations ⚠️

- **gui_interact is web-only** — it uses Playwright (headless Chromium). Native desktop apps (Electron, GTK, Qt, games) cannot be interacted with programmatically — only captured via `gui_capture`.
- **Native interaction** not supported on Wayland (Wayland security model prevents OS-level input injection).
- **Window targeting** (gui_capture window mode) is X11-only via wmctrl. On Wayland, only XWayland apps are listed.
- **Web interaction** requires Playwright to have installed its browser (~175MB Chromium download on first `npm install`).
- **No built-in OCR** — delegate to `picture-describe` for text extraction and element detection.

## License

MIT
