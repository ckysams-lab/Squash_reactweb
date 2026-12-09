import { describe, it, expect } from 'vitest';
import {
  getAcademicYear,
  getYouTubeEmbedUrl,
  sanitizeHttpUrl,
  sanitizeCsvCell,
  parseCsvRow,
  parseTimestamp,
} from './helpers';

describe('getAcademicYear', () => {
  it('9 月之後屬新學年', () => expect(getAcademicYear('2026-09-01')).toBe('2026-27'));
  it('8 月仍屬上一學年', () => expect(getAcademicYear('2026-08-31')).toBe('2025-26'));
  it('1 月屬上一學年', () => expect(getAcademicYear('2026-01-15')).toBe('2025-26'));
  it('12 月屬新學年', () => expect(getAcademicYear('2026-12-31')).toBe('2026-27'));
});

describe('getYouTubeEmbedUrl', () => {
  it('解析標準 watch 連結', () =>
    expect(getYouTubeEmbedUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBe('https://www.youtube.com/embed/dQw4w9WgXcQ'));
  it('解析短連結', () =>
    expect(getYouTubeEmbedUrl('https://youtu.be/dQw4w9WgXcQ')).toBe('https://www.youtube.com/embed/dQw4w9WgXcQ'));
  it('非影片連結回傳 null', () => expect(getYouTubeEmbedUrl('https://example.com')).toBeNull());
});

describe('sanitizeHttpUrl', () => {
  it('允許合法的 https 與 http 網址', () => {
    expect(sanitizeHttpUrl('https://drive.google.com/file/d/123')).toBe('https://drive.google.com/file/d/123');
    expect(sanitizeHttpUrl(' http://example.com/test ')).toBe('http://example.com/test');
  });

  it('攔截危險或非 http(s) 協定', () => {
    expect(sanitizeHttpUrl('javascript:alert(1)')).toBeNull();
    expect(sanitizeHttpUrl('data:text/html,<script>alert(1)</script>')).toBeNull();
    expect(sanitizeHttpUrl('not a url')).toBeNull();
    expect(sanitizeHttpUrl('')).toBeNull();
  });
});

describe('sanitizeCsvCell', () => {
  it('為試算表危險字首加上單引號防護', () => {
    expect(sanitizeCsvCell('=CMD()')).toBe("'=CMD()");
    expect(sanitizeCsvCell('+12345')).toBe("'+12345");
    expect(sanitizeCsvCell('-1+1')).toBe("'-1+1");
    expect(sanitizeCsvCell('@SUM(A1:A2)')).toBe("'@SUM(A1:A2)");
  });

  it('妥善包裹含逗號、雙引號或換行的內容', () => {
    expect(sanitizeCsvCell('陳大文, 隊長')).toBe('"陳大文, 隊長"');
    expect(sanitizeCsvCell('A "Pro" Player')).toBe('"A ""Pro"" Player"');
    expect(sanitizeCsvCell('6A')).toBe('6A');
  });
});

describe('parseCsvRow', () => {
  it('支援引號內逗號與跳脫雙引號', () => {
    expect(parseCsvRow('精英A班,2026-09-05,16:00,學校壁球場,徐教練,"請準時出席, 帶球拍"')).toEqual([
      '精英A班',
      '2026-09-05',
      '16:00',
      '學校壁球場',
      '徐教練',
      '請準時出席, 帶球拍',
    ]);
  });
});

describe('parseTimestamp', () => {
  it('支援 Firestore Timestamp 物件、seconds 結構與 ISO 字串', () => {
    const now = new Date('2026-10-01T08:00:00Z');
    expect(parseTimestamp({ toDate: () => now })).toEqual(now);
    expect(parseTimestamp({ seconds: 1700000000 })?.getTime()).toBe(1700000000 * 1000);
    expect(parseTimestamp('2026-10-01T08:00:00Z')?.toISOString()).toBe('2026-10-01T08:00:00.000Z');
    expect(parseTimestamp(null)).toBeNull();
  });
});
