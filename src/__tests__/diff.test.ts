import { describe, it, expect } from 'vitest';

// Pure helpers extracted from diff.ts
function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  if (ms < 60000) return `${(ms / 1000).toFixed(1)}s`;
  const minutes = Math.floor(ms / 60000);
  const seconds = ((ms % 60000) / 1000).toFixed(0);
  return `${minutes}m ${seconds}s`;
}

function summarizePixelChanges(totalPixels: number, changedPixels: number): string {
  const pct = totalPixels > 0 ? ((changedPixels / totalPixels) * 100).toFixed(2) : '0.00';
  if (changedPixels === 0) return 'No changes detected';
  return `${changedPixels} pixels changed (${pct}%)`;
}

describe('diff helpers', () => {
  describe('formatDuration()', () => {
    it('formats milliseconds', () => {
      expect(formatDuration(500)).toBe('500ms');
    });

    it('formats seconds', () => {
      expect(formatDuration(1500)).toBe('1.5s');
    });

    it('formats minutes and seconds', () => {
      expect(formatDuration(125000)).toBe('2m 5s');
    });
  });

  describe('summarizePixelChanges()', () => {
    it('reports no changes', () => {
      expect(summarizePixelChanges(1000, 0)).toBe('No changes detected');
    });

    it('calculates percentage', () => {
      expect(summarizePixelChanges(1000, 50)).toBe('50 pixels changed (5.00%)');
    });

    it('handles zero total', () => {
      expect(summarizePixelChanges(0, 0)).toBe('No changes detected');
    });
  });
});
