import { describe, it, expect } from 'vitest';
import {
  getGradeLevel,
  calculateDirectMatchElo,
  calculateMatchEloSettlement,
} from './elo';

describe('getGradeLevel', () => {
  it('解析年級數字', () => {
    expect(getGradeLevel('6A')).toBe(6);
    expect(getGradeLevel('3B')).toBe(3);
    expect(getGradeLevel('')).toBe(0);
  });
});

describe('calculateDirectMatchElo', () => {
  it('兩位同積分選手 (1000 vs 1000) 險勝 2-1 時，即使總小分較少，勝方仍固定獲得 +16、負方 -16', () => {
    const res = calculateDirectMatchElo({
      playerRating: 1000,
      oppRating: 1000,
      playerGames: 2,
      oppGames: 1,
      playerTotalPoints: 24, // 11-9, 2-11, 11-9
      oppTotalPoints: 29,
      weight: 1.0,
    });
    expect(res.isPlayerWinner).toBe(true);
    expect(res.playerDelta).toBe(16);
    expect(res.oppDelta).toBe(-16);
  });

  it('同積分選手 3-0 完勝時給予淨勝加成 (+20 / -20)', () => {
    const res = calculateDirectMatchElo({
      playerRating: 1000,
      oppRating: 1000,
      playerGames: 3,
      oppGames: 0,
      playerTotalPoints: 33,
      oppTotalPoints: 20,
      weight: 1.0,
    });
    expect(res.playerDelta).toBe(20);
    expect(res.oppDelta).toBe(-20);
  });

  it('高分選手擊敗低分選手仍保證最低 +4 / -4 變動', () => {
    const res = calculateDirectMatchElo({
      playerRating: 1500,
      oppRating: 900,
      playerGames: 3,
      oppGames: 2,
      playerTotalPoints: 50,
      oppTotalPoints: 48,
      weight: 1.0,
    });
    expect(res.playerDelta).toBeGreaterThanOrEqual(4);
    expect(res.oppDelta).toBeLessThanOrEqual(-4);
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

  it('依據局數而非總小分判斷勝方', () => {
    const equalStudents = [
      { id: 'a', name: 'A', class: '5A', totalPoints: 1000 },
      { id: 'b', name: 'B', class: '5B', totalPoints: 1000 },
    ];
    const res = calculateMatchEloSettlement({
      match: { player1Id: 'a', player2Id: 'b' },
      totalP1: 24,
      totalP2: 29,
      score1: 2,
      score2: 1,
      students: equalStudents,
      achievements: [],
    });
    expect(res.winnerId).toBe('a');
    expect(res.winnerDelta).toBe(16);
    expect(res.loserDelta).toBe(-16);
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
