import { describe, it, expect } from 'vitest';
import { isRemoteMediaUrl, sanitizeUploadFolder, parseImageDataUrl } from './mediaUpload';

describe('mediaUpload helpers', () => {
  it('identifies remote http/https media URLs vs base64 data URLs', () => {
    expect(isRemoteMediaUrl('https://abc.public.blob.vercel-storage.com/bcklas/banners/hero.jpg')).toBe(true);
    expect(isRemoteMediaUrl('http://example.com/a.png')).toBe(true);
    expect(isRemoteMediaUrl('data:image/jpeg;base64,/9j/4AAQ')).toBe(false);
    expect(isRemoteMediaUrl('')).toBe(false);
  });

  it('sanitizes allowed upload folders and defaults unknown values to general', () => {
    expect(sanitizeUploadFolder('banners')).toBe('banners');
    expect(sanitizeUploadFolder('AWARDS')).toBe('awards');
    expect(sanitizeUploadFolder('../etc')).toBe('general');
    expect(sanitizeUploadFolder('')).toBe('general');
  });

  it('parses valid JPEG/PNG/WebP data URLs and rejects unsupported types', () => {
    const parsed = parseImageDataUrl('data:image/jpeg;base64,AAAA');
    expect(parsed).toEqual({
      contentType: 'image/jpeg',
      base64Length: 4,
      approxBytes: 3,
    });
    expect(parseImageDataUrl('data:text/html;base64,AAAA')).toBeNull();
    expect(parseImageDataUrl('https://example.com/a.jpg')).toBeNull();
  });
});
