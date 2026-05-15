/**
 * Visual Debugger — pi extension for capturing, comparing, and interacting with GUIs.
 *
 * Registers four tools:
 *   - gui_capture       Capture screen, window, region, or web page to an image file
 *   - gui_list_windows  Enumerate visible X11 windows with geometry
 *   - gui_diff          Compare two UI screenshots and produce a diff image
 *   - gui_interact      Click, type, or press keys on a web page via Playwright
 *
 * The LLM can then use picture-describe or describe-this-picture on the
 * captured/diff images for AI-powered visual analysis.
 */

import { Type } from "typebox";
import {
  defineTool,
  type AgentToolResult,
  type ExtensionAPI,
  type ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import { captureGui } from "./capture.js";
import { listWindows } from "./windows.js";
import { diffImages } from "./diff.js";
import { interact } from "./interact.js";

// ---------------------------------------------------------------------------
// Tool: gui_capture
// ---------------------------------------------------------------------------

const guiCaptureTool = defineTool({
  name: "gui_capture",
  label: "GUI Capture",
  description:
    "Capture the screen, a specific window, a screen region, or a web page to an image file. " +
    "Use context=\"web\" with a url to capture a web page via Playwright (works on Wayland). " +
    "Use gui_list_windows first to discover available windows and their geometry. " +
    "After capture, use picture-describe or describe-this-picture for AI-powered " +
    "visual analysis of the captured image. " +
    "Captures are saved to .debugging/ by default (auto-gitignored).",
  promptSnippet: "Capture a screenshot of the screen, a window, a region, or a web page",
  promptGuidelines: [
    "Use gui_capture when you need to visually inspect the current state of a GUI — a web page, desktop app, settings panel, or any on-screen element.",
    "For web page captures, pass context=\"web\" and url=\"https://...\" — this uses Playwright and works on Wayland.",
    "Use gui_list_windows first to discover available windows and their window IDs, geometry, and titles.",
    "After capturing, use picture-describe or describe-this-picture to analyze the screenshot for UI elements, text content, layout issues, or visual regressions.",
    "Use gui_diff to compare two captured states (before/after) and generate a visual diff image, then describe-this-picture on the diff for a semantic change summary.",
  ],
  parameters: Type.Object({
    target: Type.Optional(
      Type.String({
        description:
          'Capture target: "screen" (entire display, default), "window" (named window), "region" (screen region), or "web" (web page via Playwright)',
      }),
    ),
    context: Type.Optional(
      Type.String({
        description:
          'Capture context: "native" (desktop, default) or "web" (Playwright browser). When "web", provide a url.',
      }),
    ),
    url: Type.Optional(
      Type.String({
        description:
          'URL to capture (required when target="web" or context="web"). Example: url="https://example.com"',
      }),
    ),
    name: Type.Optional(
      Type.String({
        description:
          "Window title substring for window capture. Use gui_list_windows to discover available windows.",
      }),
    ),
    region: Type.Optional(
      Type.Object(
        {
          x: Type.Number({ description: "Left edge of region (pixels)" }),
          y: Type.Number({ description: "Top edge of region (pixels)" }),
          width: Type.Number({ description: "Width of region (pixels)" }),
          height: Type.Number({ description: "Height of region (pixels)" }),
        },
        {
          description:
            "Screen region for region capture: { x, y, width, height } in absolute screen coordinates",
        },
      ),
    ),
    path: Type.Optional(
      Type.String({
        description:
          "Output path for the captured image. Defaults to .debugging/capture-{timestamp}.{ext}",
      }),
    ),
  }),
  execute: async (
    _toolCallId: string,
    params: {
      target?: string;
      context?: string;
      url?: string;
      name?: string;
      region?: { x: number; y: number; width: number; height: number };
      path?: string;
    },
    signal: AbortSignal | undefined,
    onUpdate:
      | ((result: AgentToolResult<object>) => void)
      | undefined,
    ctx: ExtensionContext,
  ) => {
    if (signal?.aborted) return { content: [{ type: 'text', text: 'Aborted by caller' }], details: {} as any, isError: true };
    if (onUpdate) {
      onUpdate({
        content: [{ type: "text", text: "Capturing GUI..." }],
        details: {},
      });
    }

    const isWeb = params.target === "web" || params.context === "web";

    const result = await captureGui(
      {
        target: (params.target as "screen" | "window" | "region" | "web") ?? (isWeb ? "web" : "screen"),
        context: (params.context as "native" | "web") ?? "native",
        url: params.url,
        name: params.name,
        region: params.region,
        path: params.path,
      },
      ctx.cwd,
    );

    if (result.error) {
      return {
        content: [{ type: "text", text: `❌ ${result.error}` }],
        details: {} as any,
        isError: true,
      };
    }

    const geometryDesc = result.geometry
      ? `\n${result.geometry.title.startsWith("Web:") ? "URL" : "Window"}: "${result.geometry.title}"`
      : "";

    const analyzeHint = result.path.endsWith(".png") || result.path.endsWith(".jpg") || result.path.endsWith(".jpeg")
      ? `\n\nTo analyze this image:\n  describe-this-picture on "${result.path}"`
      : "";

    return {
      content: [
        {
          type: "text",
          text:
            `✅ GUI captured to \`${result.path}\`\n` +
            `Target: ${params.target || (isWeb ? "web" : "screen")}${geometryDesc}${analyzeHint}`,
        },
      ],
      details: result as any,
    };
  },
});

// ---------------------------------------------------------------------------
// Tool: gui_list_windows
// ---------------------------------------------------------------------------

const guiListWindowsTool = defineTool({
  name: "gui_list_windows",
  label: "GUI List Windows",
  description:
    "List all visible X11 windows with their window ID, desktop number, screen position, size, and title. " +
    "Use this before gui_capture(target:'window', name:'...') to find the right window to capture.",
  promptSnippet: "List open windows and their screen positions",
  parameters: Type.Object({}),
  execute: async (
    _toolCallId: string,
    _params: object,
    signal: AbortSignal | undefined,
    _onUpdate:
      | ((result: AgentToolResult<object>) => void)
      | undefined,
    ctx: ExtensionContext,
  ) => {
    if (signal?.aborted) return { content: [{ type: 'text', text: 'Aborted by caller' }], details: {} as any, isError: true };
    const result = listWindows();

    if (result.error) {
      return {
        content: [{ type: "text", text: `❌ ${result.error}` }],
        details: {} as any,
        isError: true,
      };
    }

    if (result.count === 0) {
      return {
        content: [
          {
            type: "text",
            text: "No visible windows found. Ensure you have an active graphical session with open windows.",
          },
        ],
        details: { windows: [], count: 0 } as any,
      };
    }

    // Format as a table for readability
    const header = "Window ID        Desktop    X      Y     Width  Height  Title";
    const separator = "─".repeat(header.length);
    const rows = result.windows.map((w) => {
      const id = w.id.padEnd(16);
      const desk = String(w.desktop).padStart(7);
      const x = String(w.x).padStart(5);
      const y = String(w.y).padStart(6);
      const width = String(w.width).padStart(6);
      const height = String(w.height).padStart(6);
      return `${id} ${desk} ${x} ${y} ${width} ${height}  ${w.title}`;
    });

    const text = [
      `Found ${result.count} visible window(s):`,
      "",
      header,
      separator,
      ...rows,
      "",
      "To capture one of these windows:",
      `  gui_capture(target="window", name="<partial title>")`,
    ].join("\n");

    return {
      content: [{ type: "text", text }],
      details: {
        windows: result.windows,
        count: result.count,
      } as any,
    };
  },
});

// ---------------------------------------------------------------------------
// Tool: gui_diff
// ---------------------------------------------------------------------------

const guiDiffTool = defineTool({
  name: "gui_diff",
  label: "GUI Diff",
  description:
    "Compare two GUI screenshots (before/after) and produce a visual diff image using ImageMagick compare. " +
    "Returns pixel-change statistics and the path to the diff image. " +
    "Use describe-this-picture on the diff image for a semantic description of what changed.",
  promptSnippet:
    "Compare two UI screenshots and produce a visual diff",
  promptGuidelines: [
    "Use gui_diff after capturing both a before-state and after-state screenshot to visualize what changed in the UI.",
    "Both images must have the same dimensions. If they differ, adjust capture regions to match.",
    "After diffing, use describe-this-picture on the diff image to get a semantic description of the visual changes.",
  ],
  parameters: Type.Object({
    before: Type.String({
      description:
        "Path to the before/baseline screenshot (e.g. .debugging/capture-123.jpg)",
    }),
    after: Type.String({
      description:
        "Path to the after/changed screenshot (e.g. .debugging/capture-456.jpg)",
    }),
    output: Type.Optional(
      Type.String({
        description:
          "Output path for the diff image. Defaults to .debugging/diff-{timestamp}.png",
      }),
    ),
    metric: Type.Optional(
      Type.String({
        description:
          "Comparison metric: AE (absolute error count, default), MAE, MSE, RMSE, PSNR",
      }),
    ),
  }),
  execute: async (
    _toolCallId: string,
    params: {
      before: string;
      after: string;
      output?: string;
      metric?: string;
    },
    signal: AbortSignal | undefined,
    onUpdate:
      | ((result: AgentToolResult<object>) => void)
      | undefined,
    ctx: ExtensionContext,
  ) => {
    if (signal?.aborted) return { content: [{ type: 'text', text: 'Aborted by caller' }], details: {} as any, isError: true };
    if (onUpdate) {
      onUpdate({
        content: [{ type: "text", text: "Comparing images..." }],
        details: {},
      });
    }

    const result = diffImages(
      {
        before: params.before,
        after: params.after,
        output: params.output,
        metric: params.metric,
      },
      ctx.cwd,
    );

    if (result.error) {
      return {
        content: [{ type: "text", text: `❌ ${result.error}` }],
        details: {} as any,
        isError: true,
      };
    }

    const lines: string[] = [];
    lines.push(`✅ Diff image: \`${result.diff_path}\``);
    lines.push(`Dimensions match: ${result.dimensions_match ? "✓" : "✗"}`);

    if (result.pixel_changes !== undefined) {
      lines.push(
        `Pixel changes: ${result.pixel_changes.toLocaleString()} of ${(result.total_pixels ?? 0).toLocaleString()} total pixels`,
      );
    }
    if (result.change_percent !== undefined) {
      lines.push(`Change: ${result.change_percent}% of pixels differ`);
    }

    lines.push("");
    lines.push("To understand what changed visually:");
    lines.push(
      `  describe-this-picture on "${result.diff_path}" (ask what changed)`,
    );
    lines.push(
      `  picture-describe on "${result.diff_path}" (get structured change data)`,
    );

    return {
      content: [{ type: "text", text: lines.join("\n") }],
      details: {
        diff_path: result.diff_path,
        pixel_changes: result.pixel_changes,
        total_pixels: result.total_pixels,
        change_percent: result.change_percent,
        dimensions_match: result.dimensions_match,
      } as any,
    };
  },
});

// ---------------------------------------------------------------------------
// Tool: gui_interact
// ---------------------------------------------------------------------------

const guiInteractTool = defineTool({
  name: "gui_interact",
  label: "GUI Interact",
  description:
    "Interact with a web page via Playwright: click elements, type text, or press keyboard keys. " +
    "Uses Playwright (headless Chromium) — works on Wayland natively with no daemon. " +
    "Target elements by CSS selector or viewport coordinates. " +
    "Combine with gui_capture: capture before, interact, then capture after for visual diff.",
  promptSnippet:
    "Click, type, or press keys on a web page via Playwright",
  promptGuidelines: [
    "Use gui_interact to test web UI behavior: click buttons, type into fields, press keyboard shortcuts.",
    "For clicking, provide a CSS selector found from describe-this-picture analysis, OR use x/y viewport coordinates.",
    "Always capture the page state before and after interaction using gui_capture(context='web', url='...') to see what changed.",
    "The interaction is done via Playwright in headless mode — you won't see a browser window on screen.",
  ],
  parameters: Type.Object({
    action: Type.String({
      description:
        'Action: "click" (click an element), "type" (type text into an input), or "key" (press a keyboard key)',
    }),
    url: Type.Optional(
      Type.String({
        description:
          "URL to navigate to before the interaction (optional if already on the right page)",
      }),
    ),
    selector: Type.Optional(
      Type.String({
        description:
          'CSS selector for the target element (required for click and type). Example: "button#submit", "input[name=email]"',
      }),
    ),
    x: Type.Optional(
      Type.Number({
        description:
          "Absolute X coordinate within the viewport (alternative to selector for click action)",
      }),
    ),
    y: Type.Optional(
      Type.Number({
        description:
          "Absolute Y coordinate within the viewport (alternative to selector for click action)",
      }),
    ),
    text: Type.Optional(
      Type.String({
        description:
          'Text to type — for "type" action. Clears existing content before typing.',
      }),
    ),
    key: Type.Optional(
      Type.String({
        description:
          'Key name to press — for "key" action. Playwright key names: Enter, Escape, Tab, ArrowDown, ArrowUp, ArrowLeft, ArrowRight, Backspace, Delete, Space, etc.',
      }),
    ),
  }),
  execute: async (
    _toolCallId: string,
    params: {
      action: string;
      url?: string;
      selector?: string;
      x?: number;
      y?: number;
      text?: string;
      key?: string;
    },
    signal: AbortSignal | undefined,
    onUpdate:
      | ((result: AgentToolResult<object>) => void)
      | undefined,
    ctx: ExtensionContext,
  ) => {
    if (signal?.aborted) return { content: [{ type: 'text', text: 'Aborted by caller' }], details: {} as any, isError: true };
    if (onUpdate) {
      onUpdate({
        content: [{ type: "text", text: `Performing ${params.action} on web page...` }],
        details: {},
      });
    }

    const result = await interact({
      context: "web",
      action: params.action as "click" | "type" | "key",
      url: params.url,
      selector: params.selector,
      x: params.x,
      y: params.y,
      text: params.text,
      key: params.key,
    });

    if (!result.success) {
      return {
        content: [{ type: "text", text: `❌ ${result.error}` }],
        details: {} as any,
        isError: true,
      };
    }

    return {
      content: [
        {
          type: "text",
          text: `✅ ${params.action} performed successfully.` +
            (params.url ? `\nNavigated to: ${params.url}` : "") +
            `\n\nCapture the result with:\n  gui_capture(context="web", url="${params.url || "<current page>"}")` +
            `\nThen diff with describe-this-picture`,
        },
      ],
      details: { action: params.action, url: params.url } as any,
    };
  },
});

// ---------------------------------------------------------------------------
// Entrypoint
// ---------------------------------------------------------------------------

export default function (pi: ExtensionAPI) {
  pi.registerTool(guiCaptureTool);
  pi.registerTool(guiListWindowsTool);
  pi.registerTool(guiDiffTool);
  pi.registerTool(guiInteractTool);
}
