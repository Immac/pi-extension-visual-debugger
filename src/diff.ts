/**
 * GUI diff — compare two UI screenshots using ImageMagick `compare`.
 *
 * Produces a difference image and pixel-change statistics.
 */

import { execSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface DiffParams {
  /** Path to the "before" / baseline image */
  before: string;
  /** Path to the "after" / changed image */
  after: string;
  /** Output path for the diff visualization (default: .debugging/diff-{ts}.png) */
  output?: string;
  /**
   * Comparison metric (passed to `compare -metric`).
   * Common values: AE (absolute error count, default), MAE, MSE, RMSE, PSNR.
   */
  metric?: string;
}

export interface DiffResult {
  /** Path to the generated diff image */
  diff_path: string;
  /** Pixel change count (absolute error for AE metric) */
  pixel_changes?: number;
  /** Total pixel count in the image */
  total_pixels?: number;
  /** Change percentage (pixel_changes / total_pixels * 100) */
  change_percent?: number;
  /** Whether both images have the same dimensions */
  dimensions_match: boolean;
  /** Error message if diff failed */
  error?: string;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function hasCommand(cmd: string): boolean {
  try {
    execSync(`which "${cmd}"`, { stdio: "pipe" });
    return true;
  } catch {
    return false;
  }
}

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

/** Get image dimensions using `identify` (ImageMagick). */
function getImageDimensions(
  path: string,
): { width: number; height: number } | null {
  try {
    const out = execSync(`magick identify -format "%w %h" "${path}" 2>/dev/null`, {
      encoding: "utf-8",
      stdio: "pipe",
    });
    const [w, h] = out
      .trim()
      .split(/\s+/)
      .map(Number);
    if (!isNaN(w) && !isNaN(h) && w > 0 && h > 0) return { width: w, height: h };
    return null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Compare two UI screenshots and produce a diff image + change metrics.
 *
 * The diff image highlights pixel-level differences.  Use `describe-this-picture`
 * on the diff image for a semantic description of what changed.
 */
export function diffImages(params: DiffParams, cwd: string): DiffResult {
  // Resolve paths
  const before = resolvePath(params.before, cwd);
  const after = resolvePath(params.after, cwd);
  const metric = params.metric?.trim() || "AE";

  // Validate input files
  if (!existsSync(before)) {
    return {
      diff_path: "",
      pixel_changes: undefined,
      dimensions_match: true,
      error: `Before file not found: ${before}`,
    };
  }
  if (!existsSync(after)) {
    return {
      diff_path: "",
      pixel_changes: undefined,
      dimensions_match: true,
      error: `After file not found: ${after}`,
    };
  }

  // Check dimensions
  const dimsBefore = getImageDimensions(before);
  const dimsAfter = getImageDimensions(after);
  const dimensionsMatch =
    dimsBefore !== null &&
    dimsAfter !== null &&
    dimsBefore.width === dimsAfter.width &&
    dimsBefore.height === dimsAfter.height;

  if (!dimensionsMatch) {
    const bDesc = dimsBefore
      ? `${dimsBefore.width}x${dimsBefore.height}`
      : "unknown";
    const aDesc = dimsAfter
      ? `${dimsAfter.width}x${dimsAfter.height}`
      : "unknown";
    return {
      diff_path: "",
      pixel_changes: undefined,
      dimensions_match: false,
      error: `Image dimensions differ: before=${bDesc}, after=${aDesc}. Diff requires matching dimensions.`,
    };
  }

  // Resolve output path
  let diffPath = params.output;
  if (!diffPath) {
    const debugDir = join(cwd, ".debugging");
    ensureDir(debugDir);
    diffPath = join(debugDir, `diff-${timestamp()}.png`);
  } else {
    diffPath = resolvePath(diffPath, cwd);
    ensureDir(dirname(diffPath));
  }

  // Check for ImageMagick `compare`
  if (!hasCommand("compare") && !hasCommand("magick")) {
    return {
      diff_path: "",
      pixel_changes: undefined,
      total_pixels: dimsBefore ? dimsBefore.width * dimsBefore.height : undefined,
      dimensions_match: true,
      error:
        "Image comparison requires ImageMagick. " +
        "Install with: sudo apt install imagemagick",
    };
  }

  try {
    // Run compare: stderr contains the metric value, stdout is empty
    // We capture both and redirect stderr to get the metric
    const compareCmd = hasCommand("compare") ? "compare" : "magick compare";
    const cmd = `${compareCmd} -metric ${metric} "${before}" "${after}" "${diffPath}" 2>&1 || true`;
    const output = execSync(cmd, { encoding: "utf-8", stdio: "pipe" }).trim();

    // Parse the numeric metric output
    const metricValue = parseFloat(output);
    const pixelChanges = !isNaN(metricValue) ? Math.round(metricValue) : undefined;

    const totalPixels =
      dimsBefore ? dimsBefore.width * dimsBefore.height : undefined;
    const changePercent =
      pixelChanges !== undefined && totalPixels !== undefined && totalPixels > 0
        ? Math.round((pixelChanges / totalPixels) * 10000) / 100
        : undefined;

    return {
      diff_path: diffPath,
      pixel_changes: pixelChanges,
      total_pixels: totalPixels,
      change_percent: changePercent,
      dimensions_match: true,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      diff_path: diffPath,
      pixel_changes: undefined,
      total_pixels: dimsBefore ? dimsBefore.width * dimsBefore.height : undefined,
      dimensions_match: true,
      error: `Diff failed: ${message}`,
    };
  }
}
