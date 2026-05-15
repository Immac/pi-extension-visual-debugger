/**
 * Playwright backend — browser automation for web capture and interaction.
 *
 * Manages a persistent Chromium instance (launched once, reused across tool calls).
 * Provides screenshot, click, type, and keypress operations.
 *
 * Works on Wayland natively — no daemon, no uinput grabbing.
 */

import { chromium, type Browser, type Page } from "playwright";

// ---------------------------------------------------------------------------
// Module-level browser instance (persists for the pi session)
// ---------------------------------------------------------------------------

let browser: Browser | null = null;
let page: Page | null = null;
let activeUrl: string | null = null;

async function getBrowser(): Promise<Browser> {
  if (!browser || !browser.isConnected()) {
    browser = await chromium.launch({ headless: true });
  }
  return browser;
}

/**
 * Get or create a page. If a URL is provided (and differs from the current page),
 * navigate there first.
 */
async function getPage(url?: string): Promise<Page> {
  const b = await getBrowser();
  if (!page || page.isClosed()) {
    page = await b.newPage();
    await page.setViewportSize({ width: 1280, height: 720 });
    activeUrl = null;
  }
  if (url && url !== activeUrl) {
    await page.goto(url, { waitUntil: "networkidle", timeout: 30_000 });
    activeUrl = url;
  }
  return page;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export interface ScreenshotParams {
  /** URL to navigate to (optional — reuses current page if omitted) */
  url?: string;
  /** Output file path */
  path: string;
  /** Capture full page (scrollable) instead of viewport only */
  fullPage?: boolean;
}

/**
 * Navigate (if URL given) and capture a screenshot.
 */
export async function captureScreenshot(params: ScreenshotParams): Promise<void> {
  const p = await getPage(params.url);
  await p.screenshot({
    path: params.path,
    fullPage: params.fullPage ?? true,
  });
}

export interface ClickParams {
  /** URL to navigate to first (optional) */
  url?: string;
  /** CSS selector to click */
  selector?: string;
  /** Absolute X coordinate within the viewport */
  x?: number;
  /** Absolute Y coordinate within the viewport */
  y?: number;
}

/**
 * Click an element by CSS selector or at viewport coordinates.
 */
export async function clickPage(params: ClickParams): Promise<void> {
  const p = await getPage(params.url);

  if (params.selector) {
    await p.click(params.selector, { timeout: 10_000 });
  } else if (params.x !== undefined && params.y !== undefined) {
    await p.mouse.click(params.x, params.y);
  } else {
    throw new Error("Click requires either a selector or x/y coordinates");
  }
}

export interface TypeParams {
  /** URL to navigate to first (optional) */
  url?: string;
  /** CSS selector for the input element */
  selector: string;
  /** Text to type */
  text: string;
}

/**
 * Type text into an input element identified by CSS selector.
 */
export async function typeInto(params: TypeParams): Promise<void> {
  const p = await getPage(params.url);
  await p.fill(params.selector, params.text, { timeout: 10_000 });
}

export interface KeyPressParams {
  /** URL to navigate to first (optional) */
  url?: string;
  /**
   * Key name to press. Accepts Playwright key names:
   * Enter, Escape, Tab, ArrowUp, ArrowDown, ArrowLeft, ArrowRight,
   * Backspace, Delete, Home, End, PageUp, PageDown, F1-F12,
   * Space, Shift, Control, Alt, Meta, etc.
   */
  key: string;
}

/**
 * Press a keyboard key.
 */
export async function pressKey(params: KeyPressParams): Promise<void> {
  const p = await getPage(params.url);
  await p.keyboard.press(params.key);
}

/**
 * Close the browser and release resources.
 */
export async function closeBrowser(): Promise<void> {
  try {
    if (page) {
      await page.close();
    }
  } catch { /* ignore */ }
  page = null;
  activeUrl = null;

  try {
    if (browser) {
      await browser.close();
    }
  } catch { /* ignore */ }
  browser = null;
}
