// src/features/accounts/utils.test.js
import { describe, it, expect } from 'vitest';
import {
  generateRandomPin6,
  normalizeClassNo,
  buildStudentAuthEmail,
  buildLoginDirectoryKey,
  getCandidateStudentAuthEmails,
  buildCredentialsCsv,
} from './utils';

describe('accounts utils', () => {
  it('generateRandomPin6 produces 6-digit numeric strings from 100000 to 999999', () => {
    for (let i = 0; i < 30; i += 1) {
      const pin = generateRandomPin6();
      expect(pin).toMatch(/^[1-9]\d{5}$/);
    }
  });

  it('normalizeClassNo strips leading zeros for numeric class numbers', () => {
    expect(normalizeClassNo('01')).toBe('1');
    expect(normalizeClassNo(' 09 ')).toBe('9');
    expect(normalizeClassNo('12')).toBe('12');
    expect(normalizeClassNo('')).toBe('');
  });

  it('buildStudentAuthEmail normalizes class and classNo consistently', () => {
    expect(buildStudentAuthEmail('6A', '01')).toBe('6a1@bcklas.squash');
    expect(buildStudentAuthEmail(' 5B ', 7)).toBe('5b7@bcklas.squash');
    expect(buildStudentAuthEmail('', '1')).toBe('');
  });

  it('getCandidateStudentAuthEmails includes normalized, padded, and promoted previous-grade forms without duplicates', () => {
    const c1 = getCandidateStudentAuthEmails('6A', '01');
    expect(c1.slice(0, 2)).toEqual(['6a1@bcklas.squash', '6a01@bcklas.squash']);
    expect(c1).toContain('5a1@bcklas.squash');
    expect(c1).toContain('1a1@bcklas.squash');
    expect(new Set(c1).size).toBe(c1.length);

    const c2 = getCandidateStudentAuthEmails('1A', '15');
    expect(c2).toEqual(['1a15@bcklas.squash']);

    expect(buildLoginDirectoryKey('4B', '05')).toBe('4b_5');
  });

  it('buildCredentialsCsv formats BOM CSV safely', () => {
    const csv = buildCredentialsCsv([
      {
        name: '陳小明',
        class: '6A',
        classNo: '1',
        squashClass: '校隊A班',
        authEmail: '6a1@bcklas.squash',
        password: '482910',
        statusLabel: '新建成功',
      },
    ]);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('陳小明');
    expect(csv).toContain('482910');
  });
});
