import { describe, it, expect } from 'vitest';
import {
  getBallPointStatus,
  buildWsfCallScript,
  computeLiveMatchStats,
  buildWsfTwoColumnByGame,
} from './engine';

describe('Pro Umpire WSF Engine v6.0', () => {
  it('detects GAME BALL and MATCH BALL accurately', () => {
    expect(getBallPointStatus(10, 8, 11, 0, 3)).toBe('GAME BALL');
    expect(getBallPointStatus(10, 8, 11, 1, 3)).toBe('MATCH BALL');
    expect(getBallPointStatus(10, 10, 11, 1, 3)).toBeNull();
    expect(getBallPointStatus(12, 11, 11, 2, 5)).toBe('MATCH BALL');
  });

  it('calls server score first and handles WSF Rule 14/15 conduct & retirement scripts', () => {
    const call = buildWsfCallScript({
      score1: 4,
      score2: 5,
      server: 2,
      serveSide: 'R',
      player1: 'Alex',
      player2: 'Ben',
      lastAction: { type: 'normal_win', actionBy: 2, handOut: true },
    });
    expect(call.en).toContain('Hand out.');
    expect(call.en).toContain('5-4');

    const cg = buildWsfCallScript({
      player1: 'Alex',
      player2: 'Ben',
      lastAction: { type: 'conduct_game', actionBy: 1 },
    });
    expect(cg.badge).toBe('CONDUCT GAME');
    expect(cg.en).toContain('Game to Ben');

    const ret = buildWsfCallScript({
      player1: 'Alex',
      player2: 'Ben',
      lastAction: { type: 'retired', actionBy: 2 },
    });
    expect(ret.badge).toBe('RETIRED');
    expect(ret.en).toContain('Match to Alex');
  });

  it('computes shot-type analytics and WSF two-column scoresheet rows per game', () => {
    const log = [
      { gameNum: 1, type: 'normal_win', actionBy: 1, cause: 'winner', shotType: 'drop', s1: 1, s2: 0, serveSide: 'R', handOut: false },
      { gameNum: 1, type: 'normal_win', actionBy: 1, cause: 'error', shotType: 'tin', s1: 2, s2: 0, serveSide: 'L', handOut: false },
      { gameNum: 1, type: 'conduct_warning', actionBy: 2, s1: 2, s2: 0 },
      { gameNum: 1, type: 'stroke', actionBy: 2, s1: 2, s2: 1, serveSide: 'R', handOut: true },
    ];

    const stats = computeLiveMatchStats(log);
    expect(stats.p1.shots.drop).toBe(1);
    expect(stats.p2.shots.tin).toBe(1);
    expect(stats.totalTaggedShots).toBe(2);
    expect(stats.p2.warnings).toBe(1);
    expect(stats.p2.strokes).toBe(1);

    const games = buildWsfTwoColumnByGame(log);
    expect(games).toHaveLength(1);
    expect(games[0].rows[0].leftScore).toBe(1);
    expect(games[0].rows[0].shotLabel).toBe('放短');
    expect(games[0].rows[3].rightScore).toBe(1);
    expect(games[0].rows[3].handOut).toBe(true);
    expect(games[0].rows[3].code).toBe('S');
  });
});
