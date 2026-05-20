# Visual Debugger Architecture

## Purpose

The Visual Debugger lets LLMs **observe and interact with** graphical user interfaces. For native desktop targets, it uses system CLI tools (ImageMagick, wmctrl) for screenshot capture and diffing. For web targets, it uses Playwright (headless Chromium) for screenshot capture, clicking, typing, and key presses — all working natively on Wayland.

The extension fills the gap between "I can only see text" and "show me what's on screen — and click that button."

## Design Principles

1. **No baked-in vision.** The extension captures images, produces diffs, and performs interactions; it does not analyze images. Analysis is delegated to existing tools (`picture-describe` or the `read` tool's image-attachment feature). This keeps each tool's responsibility narrow and lets the user choose their preferred analysis backend.

2. **Interaction scope is explicit.** `gui_interact` only works on **web pages** (Playwright headless Chromium). Native desktop apps cannot be interacted with — only captured. This is by design: Playwright is a browser automation tool, not a desktop automation tool.

2. **Dual backend.** Native targets use ImageMagick (`import`, `compare`) and `wmctrl`. Web targets use Playwright (headless Chromium) — no daemon, no uinput, works on Wayland.

3. **Matches convention.** All captures go to `.debugging/` (the same directory the `debug-with-screenshots` skill uses), so artifacts are consistent and auto-gitignored.

## Components

### Entrypoint: `visual-debugger.ts`

Registers four tools with pi's `registerTool()`. Each tool wraps one backend module.

### `capture.ts` — Capture Backend

| Function | Purpose | Backend |
|----------|---------|---------|
| `captureGui()` | Dispatch to screen/window/region/web | ImageMagick `import` (X11), `spectacle` (Wayland native), Playwright (web) |
| `enumerateWindows()` | List windows | `wmctrl -lG` |
| `findWindow()` | Match by title substring | Parses `wmctrl` output |

**Window matching strategy:**
1. Exact case-insensitive match
2. Longest substring match
3. First available window (if no name given)

### `playwright.ts` — Playwright Backend

| Function | Purpose |
|----------|---------|
| `captureScreenshot()` | Navigate (optionally) and take a full-page screenshot |
| `clickPage()` | Click by CSS selector or viewport coordinates |
| `typeInto()` | Type text into an element by CSS selector |
| `pressKey()` | Press a keyboard key (Enter, Escape, Tab, etc.) |
| `closeBrowser()` | Release browser resources |

The browser instance is **module-level and persistent** — launched once per pi session and reused across tool calls. This avoids the overhead of launching a browser for every interaction.

### `interact.ts` — Interaction Dispatcher

Delegates web interaction actions (click, type, key) to the Playwright backend. This module exists as a separate layer so that:
- The tool definition in `visual-debugger.ts` stays clean
- Testing interaction logic is possible without loading the full tool registry
- Future native interaction backends (e.g., wtype, xdotool on X11) can be added alongside without affecting web interaction code

### `windows.ts` — Window Listing

Thin wrapper around `capture.ts`'s window enumeration. Exists as a separate module to keep the window-listing tool's API surface clean.

### `diff.ts` — Diff Backend

| Function | Purpose | System Command |
|----------|---------|----------------|
| `diffImages()` | Compare two images | `compare -metric AE <before> <after> <output>` |

**Metrics supported:** AE (absolute error count), MAE, MSE, RMSE, PSNR. AE is the default — it counts changed pixels.

The diff image is a visual overlay (ImageMagick default: red pixels for changes) that the LLM can inspect with `describe-this-picture`.

## Data Flow

### Native capture
```
LLM → gui_capture(target:"window", name:"terminal")
  → capture.ts: findWindow("terminal") → window ID
  → import -window 0x12345 .debugging/capture-123.jpg
  → returns { path, geometry }
```

### Web capture
```
LLM → gui_capture(context:"web", url:"https://example.com")
  → capture.ts → playwright.ts: launch(Chromium) → goto(url) → screenshot()
  → .debugging/capture-456.png
  → returns { path, geometry: { title: "Web: https://example.com" } }
```

### Web interaction
```
LLM → gui_interact(action:"click", selector:"button#submit", url:"...")
  → interact.ts → playwright.ts: goto(url) → click(selector)
  → returns { success: true }

LLM → gui_interact(action:"type", selector:"input#search", text:"hello")
  → interact.ts → playwright.ts: fill(selector, text)
  → returns { success: true }
```

### Visual diff (any source)
```
LLM → gui_diff(before, after)
  → diff.ts: compare -metric AE ... → diff.png + pixel stats
  → returns { diff_path, pixel_changes, change_percent }
```

## Error Handling

- **Missing native tools:** Clear error messages with install commands (`sudo apt install imagemagick`, `sudo apt install wmctrl`).
- **No display:** Catches X11/DISPLAY errors and returns a helpful message.
- **Window not found:** Lists available windows as hints.
- **Dimension mismatch:** Explains that diff requires matching sizes and suggests adjusting capture parameters.
- **Playwright errors:** Passed through with context (selector not found, timeout, navigation failure).
- **No URL for web capture:** Explicit error telling the user to provide a `url` parameter.

## Future Directions

- **Wayland native capture** via `grim`/`slurp` fallback when X11 is not detected.
- **Multi-monitor awareness** — capture specific monitors by name/position.
- **Element targeting** — given coordinates from `describe-this-picture`, capture exactly the bounding box of a detected UI element.
- **Native interaction on X11** — add an `xdotool` backend for desktop interaction when running under X11.
- **wtype backend** for text-only typing on Wayland without Playwright.
