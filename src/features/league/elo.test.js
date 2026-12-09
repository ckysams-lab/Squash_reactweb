import { describe, it, expect } from 'vitest';
import { getGradeLevel, calculateMatchEloSettlement } from './elo';

describe('getGradeLevel', () => {
  it('解析年級數字', () => {
    expect(getGradeLevel('6A')).toBe(6);
    expect(getGradeLevel('3B')).toBe(3);
    expect(getGradeLevel('')).toBe(0);
  });
});

describe('calculateMatchEloSettlement', () => {
  const students = [
    { id: 's1', name: '陳小明', class: '4A', totalPoints: 900 },
    { id: 's2', name: '李大文', class: '6B', totalPoints: 1050 },
  ];

  it('低年級擊敗高積分高年級時給予越級加成並解鎖越級打怪徽章', () => {
    const res = calculateMatchEloSettlement({
      match: { player1Id: 's1', player1Name: '陳小明', player2Id: 's2', player2Name: '李大文' },
      totalP1: 33,
      totalP2: 9,
      score1: 3,
      score2: 0,
      students,
      achievements: [],
    });

    expect(res.bothExternal).toBe(false);
    expect(res.winnerId).toBe('s1');
    expect(res.winnerDelta).toBeGreaterThan(Math.abs(res.loserDelta));
    expect(res.autoBadgesToAward.map((b) => b.badgeId)).toContain('giant_killer');
    expect(res.autoBadgesToAward.map((b) => b.badgeId)).toContain('flawless_victory');
  });

  it('雙方皆為外校選手時標記 bothExternal', () => {
    const res = calculateMatchEloSettlement({
      match: { player1Id: 'ext1', player2Id: 'ext2' },
      totalP1: 33,
      totalP2: 20,
      score1: 3,
      score2: 0,
      students,
      achievements: [],
    });
    expect(res.bothExternal).toBe(true);
  });
});
