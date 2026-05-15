/**
 * GUI Capture — screen, window, region, and web capture.
 *
 * Backend detection:
 *   1. `import` (ImageMagick) — X11 native, supports window/region capture
 *   2. `spectacle` (KDE) — Wayland-compatible, full-screen & active-window only
 *   3. Playwright (chromium) — web page capture, works on Wayland natively
 *
 * On Wayland systems window capture via wmctrl only finds XWayland apps.
 */

import { execSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { captureScreenshot as webScreenshot } from "./playwright.js";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface WindowInfo {
  id: string;
  desktop: number;
  x: number;
  y: number;
  width: number;
  height: number;
  title: string;
}

export type CaptureTarget = "screen" | "window" | "region" | "web";

export type CaptureContext = "native" | "web";

export interface CaptureParams {
  /** Target type: "screen" (default), "window", "region", or "web" */
  target?: CaptureTarget;
  /** Window title substring for "window" target (use gui_list_windows) */
  name?: string;
  /** Screen region for "region" target */
  region?: { x: number; y: number; width: number; height: number };
  /** Output path (default: .debugging/capture-{timestamp}.{ext}) */
  path?: string;
  /** Capture context: "native" (desktop, default) or "web" (Playwright) */
  context?: CaptureContext;
  /** URL to navigate to for web capture */
  url?: string;
}

export interface CaptureResult {
  /** Path to the captured image (empty on error) */
  path: string;
  /** Window geometry if target was "window" */
  geometry?: WindowInfo;
  /** Error message if capture failed */
  error?: string;
}

// ---------------------------------------------------------------------------
// Environment detection
// ---------------------------------------------------------------------------

function hasCommand(cmd: string): boolean {
  try {
    execSync(`which "${cmd}"`, { stdio: "pipe" });
    return true;
  } catch {
    return false;
  }
}

/** True when running under a Wayland compositor. */
function isWayland(): boolean {
  return (
    process.env.WAYLAND_DISPLAY !== undefined ||
    process.env.XDG_SESSION_TYPE === "wayland"
  );
}

/** Detect capture backends and return the preferred one. */
type CaptureBackend = "import" | "spectacle" | null;

function detectBackend(): CaptureBackend {
  // import works on X11 (and sometimes Xwayland)
  if (hasCommand("import") && !isWayland()) return "import";
  // spectacle works on both Wayland and X11
  if (hasCommand("spectacle")) return "spectacle";
  // On X11 without spectacle, try import anyway
  if (hasCommand("import")) return "import";
  return null;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function ensureDir(dir: string): void {
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
}

function resolvePath(p: string, cwd: string): string {
  if (isAbsolute(p)) return p;
  return resolve(cwd, p);
}

function timestamp(): string {
  return Date.now().toString();
}

/** Determine the file extension to use based on the backend. */
function pickExtension(backend: CaptureBackend, path?: string): string {
  if (path) {
    const ext = path.split(".").pop()?.toLowerCase();
    if (ext === "png" || ext === "jpg" || ext === "jpeg") return ext;
  }
  return backend === "import" ? "jpg" : "png";
}

// ---------------------------------------------------------------------------
// Capture implementations — import (X11)
// ---------------------------------------------------------------------------

function captureScreenImport(path: string): void {
  execSync(`import -window root -quality 70 "${path}"`, { stdio: "pipe" });
}

function captureWindowImport(windowId: string, path: string): void {
  execSync(`import -window ${windowId} -quality 70 "${path}"`, { stdio: "pipe" });
}

function captureRegionImport(
  region: { x: number; y: number; width: number; height: number },
  path: string,
): void {
  const { x, y, width, height } = region;
  execSync(
    `import -window root -crop ${width}x${height}+${x}+${y} -quality 70 "${path}"`,
    { stdio: "pipe" },
  );
}

// ---------------------------------------------------------------------------
// Capture implementations — spectacle (Wayland + KDE)
// ---------------------------------------------------------------------------

function captureScreenSpectacle(path: string): void {
  execSync(`spectacle -b -n -o "${path}"`, { stdio: "pipe" });
}

/**
 * On Wayland spectacle can only capture the *active* window, not a named one.
 * We approximate by focusing the target window first (via wmctrl) then
 * capturing the active window.
 */
function captureActiveWindowSpectacle(path: string): void {
  execSync(`spectacle -b -n -a -o "${path}"`, { stdio: "pipe" });
}

/**
 * Region capture on Wayland: capture full screen with spectacle, then crop
 * with ImageMagick `magick convert`.
 */
function captureRegionSpectacle(
  region: { x: number; y: number; width: number; height: number },
  tmpFull: string,
  output: string,
): void {
  captureScreenSpectacle(tmpFull);
  const { x, y, width, height } = region;
  execSync(
    `magick convert "${tmpFull}" -crop ${width}x${height}+${x}+${y} -quality 70 "${output}"`,
    { stdio: "pipe" },
  );
  // Clean up temp file (best-effort)
  try {
    execSync(`rm -f "${tmpFull}"`, { stdio: "pipe" });
  } catch { /* ignore */ }
}

// ---------------------------------------------------------------------------
// Window matching (used by capture and windows module)
// ---------------------------------------------------------------------------

/**
 * Parse wmctrl -lG output into structured WindowInfo array.
 */
export function parseWindowList(raw: string): WindowInfo[] {
  return raw
    .trim()
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const parts = line.split(/\s+/);
      return {
        id: parts[0],
        desktop: parseInt(parts[1], 10),
        x: parseInt(parts[2], 10),
        y: parseInt(parts[3], 10),
        width: parseInt(parts[4], 10),
        height: parseInt(parts[5], 10),
        title: parts.slice(6).join(" "),
      };
    })
    .filter((w) => w.title.length > 0 && !w.title.startsWith("_"));
}

export function enumerateWindows(): WindowInfo[] {
  try {
    const raw = execSync("wmctrl -lG", { encoding: "utf-8", stdio: "pipe" });
    return parseWindowList(raw);
  } catch {
    return [];
  }
}

/**
 * Find a window by title substring. Case-insensitive.
 * Returns the best match (exact > longest substring > first window).
 */
export function findWindow(name?: string): WindowInfo | null {
  const windows = enumerateWindows();
  if (windows.length === 0) return null;

  if (!name || name.trim() === "") return windows[0] ?? null;

  const lower = name.trim().toLowerCase();

  const exact = windows.find((w) => w.title.toLowerCase() === lower);
  if (exact) return exact;

  const candidates = windows
    .filter((w) => w.title.toLowerCase().includes(lower))
    .sort((a, b) => b.title.length - a.title.length);
  if (candidates.length > 0) return candidates[0]!;

  return null;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Capture a GUI target (screen, window, region, or web).
 *
 * For native targets, auto-detects the best available backend (ImageMagick `import`
 * on X11, KDE `spectacle` on Wayland). For web targets, uses Playwright (headless
 * Chromium) — works on Wayland natively.
 * Returns the captured image path, optional window geometry, or an error.
 */
export async function captureGui(
  params: CaptureParams,
  cwd: string,
): Promise<CaptureResult> {
  // Resolve output path
  const isWeb = params.target === "web" || params.context === "web";

  let outputPath = params.path;
  if (!outputPath) {
    const debugDir = join(cwd, ".debugging");
    ensureDir(debugDir);
    const ext = isWeb ? "png" : pickExtension(detectBackend());
    outputPath = join(debugDir, `capture-${timestamp()}.${ext}`);
  } else {
    outputPath = resolvePath(outputPath, cwd);
    ensureDir(dirname(outputPath));
  }

  const backend = detectBackend();
  const useImport = () => backend === "import";
  const useSpectacle = () => backend === "spectacle";

  if (!isWeb && !backend) {
    return {
      path: "",
      error:
        "No screen capture tool found. Install ImageMagick " +
        "(sudo apt install imagemagick) or Spectacle (sudo apt install spectacle).",
    };
  }

  try {
    // ── Web page capture (via Playwright) ─────────────────────────────
    if (isWeb) {
      if (!params.url) {
        return {
          path: "",
          error: "Web capture requires a `url` parameter (e.g. url=\"https://example.com\")",
        };
      }
      await webScreenshot({ url: params.url, path: outputPath });
      return {
        path: outputPath,
        geometry: {
          id: "", desktop: 0, x: 0, y: 0, width: 0, height: 0,
          title: `Web: ${params.url}`,
        },
      };
    }

    switch (params.target || "screen") {

      // ── Screen capture ──────────────────────────────────────────────
      case "screen": {
        if (useImport()) {
          captureScreenImport(outputPath);
        } else {
          captureScreenSpectacle(outputPath);
        }
        return { path: outputPath };
      }

      // ── Window capture ──────────────────────────────────────────────
      case "window": {
        if (!hasCommand("wmctrl")) {
          return {
            path: "",
            error:
              "Window listing/capture requires `wmctrl`. " +
              "Install with: sudo apt install wmctrl",
          };
        }

        const win = findWindow(params.name);
        if (!win) {
          const allWins = enumerateWindows();
          const hint =
            allWins.length > 0
              ? ` Available windows: ${allWins.map((w) => JSON.stringify(w.title)).join(", ")}`
              : " No windows with visible titles found.";
          return {
            path: "",
            error: `No window found matching "${params.name ?? "(any)"}".${hint}` +
              (isWayland()
                ? " Note: On Wayland, wmctrl only lists XWayland apps. Native Wayland windows won't appear."
                : ""),
          };
        }

        // On X11, window capture via import is precise.
        // On Wayland, try import anyway (works for XWayland windows),
        // or fall back to active-window capture via spectacle.
        if (useImport() || (hasCommand("import") && !isWayland())) {
          captureWindowImport(win.id, outputPath);
        } else {
          // Focus the target window then capture active window
          execSync(`wmctrl -ia "${win.id}"`, { stdio: "pipe" });
          captureActiveWindowSpectacle(outputPath);
        }
        return { path: outputPath, geometry: win };
      }

      // ── Region capture ──────────────────────────────────────────────
      case "region": {
        if (!params.region) {
          return {
            path: "",
            error:
              "Region target requires `region` parameter: { x, y, width, height }",
          };
        }
        const { x, y, width, height } = params.region;
        if (width <= 0 || height <= 0) {
          return {
            path: "",
            error: "Region width and height must be positive numbers",
          };
        }

        if (useImport()) {
          captureRegionImport(params.region, outputPath);
        } else {
          // Wayland: full-screen capture → crop with ImageMagick convert
          const tmpPath = join(
            dirname(outputPath),
            `.tmp-full-${timestamp()}.png`,
          );
          captureRegionSpectacle(params.region, tmpPath, outputPath);
        }
        return { path: outputPath };
      }

      default:
        return {
          path: "",
          error: `Unknown target "${params.target}". Use "screen", "window", or "region".`,
        };
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);

    if (message.includes("display") || message.includes("DISPLAY")) {
      return {
        path: "",
        error:
          "No display available (DISPLAY not set or X server not running). " +
          "GUI capture requires an active graphical session.",
      };
    }
    if (message.includes("import") && isWayland()) {
      return {
        path: "",
        error:
          "ImageMagick `import` does not support window capture on Wayland. " +
          "Try target=\"screen\" with spectacle, or switch to an X11 session for window-level captures.",
      };
    }
    return {
      path: "",
      error: `Capture failed: ${message}`,
    };
  }
}
