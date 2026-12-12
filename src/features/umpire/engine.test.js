import { describe, it, expect } from 'vitest';
import { getBallPointStatus, buildWsfCallScript, computeLiveMatchStats } from './engine';

describe('WSF umpire engine', () => {
  it('detects Game Ball and Match Ball accurately', () => {
    expect(getBallPointStatus(10, 8, 11, 0, 3)).toBe('GAME BALL');
    expect(getBallPointStatus(10, 8, 11, 1, 3)).toBe('MATCH BALL');
    expect(getBallPointStatus(10, 10, 11, 1, 3)).toBeNull();
    expect(getBallPointStatus(11, 10, 11, 1, 3)).toBe('MATCH BALL');
  });

  it('builds official WSF call scripts with server score first', () => {
    const start = buildWsfCallScript({
      score1: 0, score2: 0, server: 1, serveSide: 'R', player1: '小明', player2: '大文',
    });
    expect(start.en).toContain('Love-all, Play');

    const handOut = buildWsfCallScript({
      score1: 4, score2: 6, server: 2, serveSide: 'R', player1: '小明', player2: '大文',
      lastAction: { actionBy: 2, type: 'normal_win', handOut: true },
    });
    expect(handOut.en).toContain('Hand out.');
    expect(handOut.en).toContain('6-4');
  });

  it('computes live match analytics and max streaks from pointLog', () => {
    const log = [
      { actionBy: 1, type: 'normal_win', cause: 'winner' },
      { actionBy: 1, type: 'normal_win', cause: 'error' },
      { actionBy: 1, type: 'stroke', cause: 'stroke' },
      { actionBy: 2, type: 'let', cause: 'let' },
      { actionBy: 2, type: 'no_let', cause: 'no_let' }, // P1 scores
      { actionBy: 2, type: 'conduct_warning', cause: 'conduct_warning' },
    ];
    const stats = computeLiveMatchStats(log);
    expect(stats.p1.winners).toBe(1);
    expect(stats.p2.errors).toBe(1);
    expect(stats.p1.strokes).toBe(1);
    expect(stats.p2.lets).toBe(1);
    expect(stats.p2.noLets).toBe(1);
    expect(stats.p2.warnings).toBe(1);
    expect(stats.p1.pointsWon).toBe(4);
    expect(stats.p1.maxStreak).toBe(4);
  });
});
