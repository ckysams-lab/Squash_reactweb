import { describe, it, expect } from 'vitest';
import {
  addMins, getEarliestCourt, getMaxTime, groupMatchesBy,
  computeTournamentStandings, computeTeamLineupResult, buildSeedOrder, bracketSizeFor,
  computeTournamentProgress, parseGameScoresSummary, buildHeadToHeadMatrix, buildOrderOfPlay, buildTournamentExportCsv,
  computeAllLeagueTables, detectScheduleConflicts, autoScheduleMatches, buildTournamentWhatsAppSummary,
  buildKnockoutSeedsFromPools, computePairwiseH2H,
} from './model';

describe('addMins', () => {
  it('加 20 分鐘', () => expect(addMins('16:00', 20)).toBe('16:20'));
  it('跨小時', () => expect(addMins('16:50', 20)).toBe('17:10'));
  it('空值回傳 00:00', () => expect(addMins('', 20)).toBe('00:00'));
});

describe('getEarliestCourt / getMaxTime', () => {
  it('找出最早場地', () => expect(getEarliestCourt(['17:00', '15:00', '16:00'])).toBe(1));
  it('找出最晚時間', () => expect(getMaxTime(['17:00', '15:00', '16:00'])).toBe('17:00'));
});

describe('groupMatchesBy', () => {
  it('依 groupName 分組', () => {
    const g = groupMatchesBy([{ groupName: 'A' }, { groupName: 'A' }, { groupName: 'B' }]);
    expect(g.A).toHaveLength(2);
    expect(g.B).toHaveLength(1);
  });
  it('無 groupName 落入預設組', () => {
    const g = groupMatchesBy([{ id: 1 }], '所有比賽');
    expect(g['所有比賽']).toHaveLength(1);
  });
});

describe('computeTournamentStandings', () => {
  it('勝方 3 分、負方 0 分，並依積分排序', () => {
    const matches = [
      { status: 'completed', groupName: 'A', player1Id: 'a', player1Name: 'A', player2Id: 'b', player2Name: 'B', score1: 3, score2: 1 },
      { status: 'completed', groupName: 'A', player1Id: 'a', player1Name: 'A', player2Id: 'c', player2Name: 'C', score1: 3, score2: 0 },
    ];
    const s = computeTournamentStandings(matches).A;
    expect(s[0].id).toBe('a');
    expect(s[0].leaguePoints).toBe(6);
    expect(s[0].wins).toBe(2);
  });
  it('未完成賽事不計分', () => {
    const s = computeTournamentStandings([{ status: 'scheduled', groupName: 'A', player1Id: 'a', player2Id: 'b' }]);
    expect(s).toEqual({});
  });
});

describe('computeTeamLineupResult', () => {
  const match = { player1Id: 't1', player2Id: 't2' };
  it('3 場中贏 2 場 → 完成且 t1 勝', () => {
    const rubbers = [
      { score1: 3, score2: 1 }, { score1: 3, score2: 2 }, { score1: 1, score2: 3 },
    ];
    const r = computeTeamLineupResult(rubbers, 3, match);
    expect(r.status).toBe('completed');
    expect(r.score1).toBe(2);
    expect(r.winnerId).toBe('t1');
  });
  it('有 0:0 未打 → 未完成', () => {
    const rubbers = [{ score1: 3, score2: 1 }, { score1: 0, score2: 0 }, { score1: 0, score2: 0 }];
    expect(computeTeamLineupResult(rubbers, 3, match).status).toBe('scheduled');
  });
});

describe('buildSeedOrder / bracketSizeFor', () => {
  it('符合國際標準 WSF / PSA 種子序（1、2 號分居上下半區）', () => {
    expect(buildSeedOrder(4)).toEqual([1, 4, 3, 2]);
    expect(buildSeedOrder(8)).toEqual([1, 8, 5, 4, 3, 6, 7, 2]);
    const order16 = buildSeedOrder(16);
    expect(order16).toHaveLength(16);
    expect(order16[0]).toBe(1);
    expect(order16[15]).toBe(2);
    expect([...order16].sort((a, b) => a - b)).toEqual(Array.from({ length: 16 }, (_, i) => i + 1));
  });
  it('bracket 大小對應', () => {
    expect(bracketSizeFor(3)).toBe(4);
    expect(bracketSizeFor(5)).toBe(8);
    expect(bracketSizeFor(9)).toBe(16);
    expect(bracketSizeFor(17)).toBe(32);
  });
});

describe('Pro tournament helpers', () => {
  it('computes tournament progress accurately', () => {
    const matches = [
      { id: 'm1', status: 'completed', player1Id: 'a', player2Id: 'b' },
      { id: 'm2', status: 'scheduled', player1Id: 'a', player2Id: 'c' },
      { id: 'm3', status: 'scheduled', player1Id: 'b', player2Id: 'c' },
      { id: 'm4', status: 'completed', player1Id: 'a', player2Id: 'BYE' },
    ];
    const progress = computeTournamentProgress(matches, [{ leagueMatchId: 'm2' }]);
    expect(progress).toEqual({ total: 3, completed: 1, live: 1, remaining: 2, percent: 33 });
  });

  it('summarizes game-by-game squash scores', () => {
    const res = parseGameScoresSummary([
      { p1: '11', p2: '7' },
      { p1: '9', p2: '11' },
      { p1: '11', p2: '5' },
      { p1: '11', p2: '8' },
      { p1: '', p2: '' },
    ]);
    expect(res.score1).toBe(3);
    expect(res.score2).toBe(1);
    expect(res.totalPoints1).toBe(42);
    expect(res.totalPoints2).toBe(31);
    expect(res.gameScoresStr).toBe('11-7, 9-11, 11-5, 11-8');
    expect(res.winnerSlot).toBe('player1');
  });

  it('builds head-to-head matrix and court order of play', () => {
    const matches = [
      { id: 'm1', venue: 'Court 2', date: '2026-05-01', time: '10:00', status: 'completed', player1Id: 'a', player1Name: '小明', player2Id: 'b', player2Name: '大文', score1: 3, score2: 1 },
      { id: 'm2', venue: 'Court 1', date: '2026-05-01', time: '09:30', status: 'scheduled', player1Id: 'a', player1Name: '小明', player2Id: 'c', player2Name: '美玲' },
    ];
    const matrix = buildHeadToHeadMatrix(matches);
    expect(matrix.players).toHaveLength(3);
    expect(matrix.cells.a.b.result).toBe('W');
    expect(matrix.cells.b.a.result).toBe('L');
    expect(matrix.cells.a.c.result).toBe('PENDING');

    const oop = buildOrderOfPlay(matches);
    expect(oop.map((c) => c.court)).toEqual(['Court 1', 'Court 2']);
    expect(buildTournamentExportCsv('校慶盃', matches)).toContain('校慶盃');
  });

  it('builds comparable league tables for every created league including 0-match leagues', () => {
    const allMatches = [
      { id: '1', tournamentName: 'A班聯賽', groupName: 'Group A', matchType: 'internal', status: 'completed', player1Id: 'p1', player1Name: '小明', player2Id: 'p2', player2Name: '大文', score1: 3, score2: 1 },
      { id: '2', tournamentName: 'B班聯賽', groupName: 'Group 1', matchType: 'internal', status: 'scheduled', player1Id: 'p3', player1Name: '美玲', player2Id: 'p4', player2Name: '小芳', score1: 0, score2: 0 },
    ];
    const tables = computeAllLeagueTables(allMatches);
    expect(tables).toHaveLength(2);
    const leagueA = tables.find((t) => t.tournamentName === 'A班聯賽');
    const leagueB = tables.find((t) => t.tournamentName === 'B班聯賽');
    expect(leagueA.groups[0].rows[0].name).toBe('小明');
    expect(leagueA.groups[0].rows[0].winRate).toBe(100);
    expect(leagueB.groups[0].rows).toHaveLength(2);
    expect(leagueB.progressPercent).toBe(0);
  });

  it('applies WSF 2-way Head-to-Head tie-breaker when league points are equal', () => {
    const matches = [
      { status: 'completed', groupName: 'A', player1Id: 'a', player1Name: 'A', player2Id: 'b', player2Name: 'B', score1: 3, score2: 2 },
      { status: 'completed', groupName: 'A', player1Id: 'b', player1Name: 'B', player2Id: 'c', player2Name: 'C', score1: 3, score2: 0 },
      { status: 'completed', groupName: 'A', player1Id: 'c', player1Name: 'C', player2Id: 'a', player2Name: 'A', score1: 3, score2: 0 },
    ];
    // 三方同分 (3分) 不走 2-way H2H，看局差：B (+2) > C (0) > A (-2)
    const s3 = computeTournamentStandings(matches).A;
    expect(s3.map((x) => x.id)).toEqual(['b', 'c', 'a']);

    // 兩方同分 (3分) 走 WSF H2H：A 贏過 B，即使 B 局差較高，A 仍排前面
    const twoWay = [
      { status: 'completed', groupName: 'A', player1Id: 'a', player1Name: 'A', player2Id: 'b', player2Name: 'B', score1: 3, score2: 2 },
      { status: 'completed', groupName: 'A', player1Id: 'b', player1Name: 'B', player2Id: 'c', player2Name: 'C', score1: 3, score2: 0 },
      { status: 'completed', groupName: 'A', player1Id: 'd', player1Name: 'D', player2Id: 'a', player2Name: 'A', score1: 3, score2: 0 },
      { status: 'completed', groupName: 'A', player1Id: 'd', player1Name: 'D', player2Id: 'c', player2Name: 'C', score1: 3, score2: 0 },
    ];
    const s2 = computeTournamentStandings(twoWay).A;
    expect(s2[0].id).toBe('d');
    expect(s2[1].id).toBe('a');
    expect(s2[2].id).toBe('b');
  });

  it('detects player schedule conflicts and resolves them with autoScheduleMatches', () => {
    const rawMatches = [
      { id: 'm1', status: 'scheduled', date: '2026-06-01', time: '09:00', venue: 'Court 1', player1Id: 'p1', player1Name: '小明', player2Id: 'p2', player2Name: '大文' },
      { id: 'm2', status: 'scheduled', date: '2026-06-01', time: '09:10', venue: 'Court 2', player1Id: 'p1', player1Name: '小明', player2Id: 'p3', player2Name: '美玲' },
      { id: 'm3', status: 'scheduled', date: '2026-06-01', time: '09:00', venue: 'Court 3', player1Id: 'p2', player1Name: '大文', player2Id: 'p3', player2Name: '美玲' },
    ];
    const before = detectScheduleConflicts(rawMatches, 25);
    expect(before.conflictCount).toBe(3);

    const updates = autoScheduleMatches(rawMatches, { startDate: '2026-06-01', startTime: '09:00', numCourts: 2, durationMins: 25 });
    const rescheduled = rawMatches.map((m) => ({ ...m, ...updates.find((u) => u.id === m.id) }));
    const after = detectScheduleConflicts(rescheduled, 25);
    expect(after.conflictCount).toBe(0);

    const wa = buildTournamentWhatsAppSummary('校慶盃', rescheduled, {});
    expect(wa).toContain('校慶盃');
    expect(wa).toContain('接下來賽程');

    // WSF 小組前 2 名交叉晉級測試
    const seeds = buildKnockoutSeedsFromPools({
      'Group A': [{ id: 'a1', name: 'A1', leaguePoints: 6, pointsDiff: 5 }, { id: 'a2', name: 'A2', leaguePoints: 3, pointsDiff: 1 }],
      'Group B': [{ id: 'b1', name: 'B1', leaguePoints: 6, pointsDiff: 4 }, { id: 'b2', name: 'B2', leaguePoints: 3, pointsDiff: 0 }],
    }, 2);
    expect(seeds.map((s) => s.id)).toEqual(['a1', 'b1', 'a2', 'b2']);

    const h2h = computePairwiseH2H([
      { status: 'completed', player1Id: 'a1', player2Id: 'b2', winnerId: 'a1' },
      { status: 'completed', player1Id: 'b2', player2Id: 'a1', winnerId: 'b2' },
      { status: 'completed', player1Id: 'a1', player2Id: 'b2', winnerId: 'a1' },
    ], 'a1', 'b2');
    expect(h2h).toEqual({ total: 3, p1Wins: 2, p2Wins: 1 });
  });
});
