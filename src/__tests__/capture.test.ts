import { describe, it, expect } from 'vitest';

// Pure helper functions extracted from capture.ts logic
function parseTarget(target?: string): { mode: string; context?: string } {
  if (target === 'screen') return { mode: 'screen' };
  if (target === 'window') return { mode: 'window' };
  if (target === 'region') return { mode: 'region' };
  if (target === 'web') return { mode: 'web', context: 'web' };
  return { mode: 'screen' }; // default
}

function inferContext(target?: string, context?: string, url?: string): string {
  if (url) return 'web';
  if (context === 'web') return 'web';
  if (target === 'web') return 'web';
  return 'native';
}

function sanitizeFilename(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '');
}

describe('capture helpers', () => {
  describe('parseTarget()', () => {
    it('parses "screen"', () => {
      expect(parseTarget('screen')).toEqual({ mode: 'screen' });
    });

    it('parses "window"', () => {
      expect(parseTarget('window')).toEqual({ mode: 'window' });
    });

    it('parses "region"', () => {
      expect(parseTarget('region')).toEqual({ mode: 'region' });
    });

    it('defaults to screen when undefined', () => {
      expect(parseTarget(undefined)).toEqual({ mode: 'screen' });
    });

    it('parses "web" with context', () => {
      expect(parseTarget('web')).toEqual({ mode: 'web', context: 'web' });
    });
  });

  describe('inferContext()', () => {
    it('returns web when url is provided', () => {
      expect(inferContext('screen', 'native', 'https://example.com')).toBe('web');
    });

    it('returns web when context is web', () => {
      expect(inferContext('screen', 'web')).toBe('web');
    });

    it('returns web when target is web', () => {
      expect(inferContext('web')).toBe('web');
    });

    it('defaults to native', () => {
      expect(inferContext()).toBe('native');
    });
  });

  describe('sanitizeFilename()', () => {
    it('replaces special chars with underscores', () => {
      expect(sanitizeFilename('hello:world?test')).toBe('hello_world_test');
    });

    it('collapses consecutive underscores', () => {
      expect(sanitizeFilename('a!!!b???c')).toBe('a_b_c');
    });

    it('trims leading/trailing underscores', () => {
      expect(sanitizeFilename('__hello__')).toBe('hello');
    });

    it('preserves valid characters', () => {
      expect(sanitizeFilename('capture-2026-05-15.png')).toBe('capture-2026-05-15.png');
    });
  });
});
