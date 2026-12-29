import { describe, it, expect } from 'vitest';
import {
  createEmptyFriendlyRubbers,
  computeFriendlyTieSummary,
  buildFriendlyWhatsAppMessage,
} from './model';

describe('Inter-School Friendly Match Model', () => {
  it('creates default empty singles rubbers cleanly', () => {
    const rubbers = createEmptyFriendlyRubbers(5);
    expect(rubbers).toHaveLength(5);
    expect(rubbers[0].label).toBe('第 1 號單打');
    expect(rubbers[4].order).toBe(5);
  });

  it('computes tie score, winner side, and MVP accurately', () => {
    const rubbers = [
      { order: 1, label: '第 1 號單打', homePlayerName: '陳小明', awayPlayerName: '友校一號', homeGames: 3, awayGames: 0, status: 'completed' },
      { order: 2, label: '第 2 號單打', homePlayerName: '李大文', awayPlayerName: '友校二號', homeGames: 1, awayGames: 3, status: 'completed' },
      { order: 3, label: '第 3 號單打', homePlayerName: '張美玲', awayPlayerName: '友校三號', homeGames: 3, awayGames: 1, status: 'completed' },
    ];
    const summary = computeFriendlyTieSummary(rubbers);
    expect(summary.homeWins).toBe(2);
    expect(summary.awayWins).toBe(1);
    expect(summary.overallStatus).toBe('completed');
    expect(summary.winnerSide).toBe('home');
    expect(summary.mvp?.name).toBe('陳小明');

    const msg = buildFriendlyWhatsAppMessage(
      {
        homeSchool: '正覺壁球',
        awaySchool: '聖保羅小學',
        date: '2026-12-30',
        time: '15:30',
        venue: '香港壁球中心',
        rubbers,
      },
      'https://example.com/friendly/abc123'
    );
    expect(msg).toContain('正覺壁球  2 - 1  聖保羅小學');
    expect(msg).toContain('https://example.com/friendly/abc123');
    expect(msg).toContain('陳小明');
  });
});
