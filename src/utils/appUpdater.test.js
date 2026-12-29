import { describe, it, expect } from 'vitest';
import { shouldReloadForBuild, isChunkLoadError } from './appUpdater';

describe('appUpdater', () => {
  describe('shouldReloadForBuild', () => {
    it('returns true when remote build differs from current build and was not already reloaded', () => {
      expect(shouldReloadForBuild('abc12345-1000', 'def67890-2000', '')).toBe(true);
    });

    it('returns false when build IDs match', () => {
      expect(shouldReloadForBuild('abc12345-1000', 'abc12345-1000', '')).toBe(false);
    });

    it('returns false when already reloaded for the same remote build (prevents infinite reload loop)', () => {
      expect(shouldReloadForBuild('abc12345-1000', 'def67890-2000', 'def67890-2000')).toBe(false);
    });

    it('returns false in dev mode or when build IDs are missing', () => {
      expect(shouldReloadForBuild('dev', 'def67890-2000', '')).toBe(false);
      expect(shouldReloadForBuild('', 'def67890-2000', '')).toBe(false);
      expect(shouldReloadForBuild('abc12345-1000', '', '')).toBe(false);
    });
  });

  describe('isChunkLoadError', () => {
    it('detects Vite / Safari dynamic import chunk failures', () => {
      expect(isChunkLoadError(new Error('Failed to fetch dynamically imported module: /assets/LeaguePage-123.js'))).toBe(true);
      expect(isChunkLoadError(new Error('Importing a module script failed.'))).toBe(true);
      expect(isChunkLoadError(new Error('ChunkLoadError: Loading chunk 42 failed.'))).toBe(true);
    });

    it('ignores normal application errors', () => {
      expect(isChunkLoadError(new Error('Cannot read properties of undefined'))).toBe(false);
      expect(isChunkLoadError(null)).toBe(false);
    });
  });
});
