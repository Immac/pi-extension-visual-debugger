/**
 * GUI Interaction — mouse and keyboard input via Playwright (web context only).
 *
 * For web-based targets, uses Playwright's built-in input simulation which works
 * reliably on Wayland without any daemon or uinput dependency.
 *
 * Native (desktop) interaction is not supported on Wayland due to security
 * restrictions — use the capture→describe→manual workflow instead.
 */

import { clickPage, typeInto, pressKey } from "./playwright.js";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface InteractParams {
  /** Interaction context: "web" only (native not available on Wayland) */
  context: "web";
  /**
   * Action to perform:
   * - "click"      — click an element by CSS selector or viewport coordinates
   * - "type"       — type text into an element by CSS selector
   * - "key"        — press a keyboard key (Enter, Escape, Tab, ArrowDown, etc.)
   */
  action: "click" | "type" | "key";
  /** URL to navigate to before the interaction (optional) */
  url?: string;
  /** CSS selector for click/type targets */
  selector?: string;
  /** Absolute X coordinate within the viewport (click action) */
  x?: number;
  /** Absolute Y coordinate within the viewport (click action) */
  y?: number;
  /** Text to type (type action) */
  text?: string;
  /** Key name to press (key action) — Playwright key names */
  key?: string;
}

export interface InteractResult {
  success: boolean;
  error?: string;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Perform a GUI interaction on a web page via Playwright.
 *
 * Works on Wayland natively — no daemon, no uinput device grabbing.
 */
export async function interact(params: InteractParams): Promise<InteractResult> {
  try {
    switch (params.action) {
      // ── Click ───────────────────────────────────────────────────────
      case "click": {
        if (!params.selector && (params.x === undefined || params.y === undefined)) {
          return {
            success: false,
            error:
              "Click requires either a `selector` (CSS) or `x`/`y` coordinates",
          };
        }
        await clickPage({
          url: params.url,
          selector: params.selector,
          x: params.x,
          y: params.y,
        });
        return { success: true };
      }

      // ── Type text ───────────────────────────────────────────────────
      case "type": {
        if (!params.selector) {
          return {
            success: false,
            error: "Type action requires a `selector` (CSS selector for the input element)",
          };
        }
        if (params.text === undefined) {
          return {
            success: false,
            error: "Type action requires `text` parameter",
          };
        }
        await typeInto({ url: params.url, selector: params.selector, text: params.text });
        return { success: true };
      }

      // ── Key press ───────────────────────────────────────────────────
      case "key": {
        if (!params.key) {
          return {
            success: false,
            error: "Key action requires a `key` parameter (e.g. Enter, Escape, Tab, ArrowDown)",
          };
        }
        await pressKey({ url: params.url, key: params.key });
        return { success: true };
      }

      default:
        return {
          success: false,
          error: `Unknown action "${(params as any).action}". Use click, type, or key.`,
        };
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { success: false, error: `Interaction failed: ${message}` };
  }
}
