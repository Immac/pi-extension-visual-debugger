/**
 * Window listing — enumerate visible X11 windows with geometry.
 *
 * Uses `wmctrl -lG` under the hood.  Reuses the parsing helpers from
 * `capture.ts` since window matching is shared.
 */

import { enumerateWindows, findWindow, type WindowInfo } from "./capture.js";

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export interface ListWindowsResult {
  windows: WindowInfo[];
  count: number;
  active?: WindowInfo | null;
  error?: string;
}

/**
 * List all visible X11 windows with their geometry and titles.
 *
 * The `active` field points to the currently focused window (heuristically
 * determined as the most recently focused / topmost window, approximated
 * by the first window in wmctrl's output order).
 */
export function listWindows(): ListWindowsResult {
  try {
    const windows = enumerateWindows();

    if (windows.length === 0) {
      return {
        windows: [],
        count: 0,
        error:
          "No windows found. Ensure you have an active graphical session " +
          "and that wmctrl is installed (sudo apt install wmctrl).",
      };
    }

    // wmctrl lists windows in stacking order; the first visible window
    // with a valid title is a reasonable heuristic for the "active" one.
    const active = windows[0] ?? null;

    return { windows, count: windows.length, active };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      windows: [],
      count: 0,
      error: `Failed to list windows: ${message}`,
    };
  }
}

/**
 * Find a single window by title substring.
 * Returns the first match or null.
 */
export function lookupWindow(name: string): WindowInfo | null {
  return findWindow(name);
}
