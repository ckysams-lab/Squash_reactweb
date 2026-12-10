import { describe, it, expect } from 'vitest';
import {
  getAwardAcademicYear,
  isTeamAwardRecord,
  classifyAwardMedal,
  computeAwardLeaderboard,
  buildAwardsExportCsv,
} from './model';

describe('awards model', () => {
  it('calculates academic year correctly', () => {
    expect(getAwardAcademicYear('2026-10-15')).toBe('2026/2027 學年');
    expect(getAwardAcademicYear('2026-03-20')).toBe('2025/2026 學年');
  });

  it('classifies medals and team awards accurately', () => {
    expect(classifyAwardMedal('冠軍')).toBe('GOLD');
    expect(classifyAwardMedal('男子乙組 亞軍')).toBe('SILVER');
    expect(classifyAwardMedal('季軍')).toBe('BRONZE');
    expect(classifyAwardMedal('優異獎')).toBe('MERIT');
    expect(isTeamAwardRecord({ isTeam: true, studentName: 'A' })).toBe(true);
    expect(isTeamAwardRecord({ studentName: '正覺女子校隊' })).toBe(true);
    expect(isTeamAwardRecord({ studentName: '陳小明' })).toBe(false);
  });

  it('computes individual medal leaderboard including team roster credits', () => {
    const awards = [
      { id: '1', rank: '冠軍', studentName: '陳小明' },
      { id: '2', rank: '亞軍', studentName: '陳小明' },
      { id: '3', rank: '冠軍', studentName: '正覺男隊', isTeam: true, roster: ['陳小明', '李大文'] },
      { id: '4', rank: '季軍', studentName: '李大文' },
    ];
    const board = computeAwardLeaderboard(awards);
    expect(board[0]).toMatchObject({ name: '陳小明', gold: 2, silver: 1, total: 3 });
    expect(board[1]).toMatchObject({ name: '李大文', gold: 1, bronze: 1, total: 2 });
  });

  it('exports sanitized CSV for school annual reports', () => {
    const csv = buildAwardsExportCsv([
      { date: '2026-05-10', title: '=CMD()', rank: '冠軍', studentName: '陳小明', description: '全港學界' },
    ]);
    expect(csv).toContain("'=CMD()");
    expect(csv).toContain('2025/2026 學年');
  });
});
