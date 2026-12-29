import { describe, it, expect } from 'vitest';
import { normalizeHomeBannerConfig, getBannerAspectClass } from './pdfBanner';

describe('pdfBanner helpers', () => {
  describe('normalizeHomeBannerConfig', () => {
    it('returns null when no banner or imageDataUrl is provided', () => {
      expect(normalizeHomeBannerConfig(null)).toBeNull();
      expect(normalizeHomeBannerConfig({})).toBeNull();
      expect(normalizeHomeBannerConfig({ title: 'Only Title' })).toBeNull();
    });

    it('normalizes valid PDF banner config with safe defaults', () => {
      const cfg = normalizeHomeBannerConfig({
        imageDataUrl: 'data:image/jpeg;base64,abc',
        sourceType: 'pdf',
        fileName: 'squash-open-2026.pdf',
        pageNumber: 2,
        totalPages: 4,
        title: '  校隊迎新盃 2026  ',
        subtitle: '  歡迎家長蒞臨打氣 ',
        linkUrl: ' https://drive.google.com/file/d/123 ',
        aspectMode: 'wide',
      });
      expect(cfg).toEqual({
        imageDataUrl: 'data:image/jpeg;base64,abc',
        sourceType: 'pdf',
        fileName: 'squash-open-2026.pdf',
        pageNumber: 2,
        totalPages: 4,
        title: '校隊迎新盃 2026',
        subtitle: '歡迎家長蒞臨打氣',
        linkUrl: 'https://drive.google.com/file/d/123',
        aspectMode: 'wide',
        updatedAt: '',
      });
    });

    it('falls back to auto aspectMode and image sourceType on unknown values', () => {
      const cfg = normalizeHomeBannerConfig({
        imageDataUrl: 'data:image/jpeg;base64,xyz',
        sourceType: 'unknown',
        aspectMode: 'invalid',
        pageNumber: 0,
      });
      expect(cfg.sourceType).toBe('image');
      expect(cfg.aspectMode).toBe('auto');
      expect(cfg.pageNumber).toBe(1);
    });
  });

  describe('getBannerAspectClass', () => {
    it('returns matching layout classes for wide, standard, and auto modes', () => {
      expect(getBannerAspectClass('wide')).toContain('aspect-[21/9]');
      expect(getBannerAspectClass('standard')).toContain('aspect-[16/9]');
      expect(getBannerAspectClass('auto')).toContain('object-contain');
    });
  });
});
