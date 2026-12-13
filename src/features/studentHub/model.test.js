import { describe, it, expect } from 'vitest';
import {
  computePracticeStats,
  getNextStudentSchedule,
  getUpcomingStudentMatches,
  getRecentStudentMatches,
} from './model';

describe('studentHub model', () => {
  it('computes home practice streak and XP accurately', () => {
    const logs = [
      { date: '2026-12-14', drillId: 'ghosting', xp: 15 },
      { date: '2026-12-13', drillId: 'solo_wall', xp: 15 },
      { date: '2026-12-12', drillId: 'swing', xp: 10 },
      { date: '2026-12-10', drillId: 'skipping', xp: 15 },
    ];
    const stats = computePracticeStats(logs, '2026-12-14');
    expect(stats.practicedToday).toBe(true);
    expect(stats.streakDays).toBe(3);
    expect(stats.totalSessions).toBe(4);
    expect(stats.totalPracticeXp).toBe(55);
    expect(stats.todayDrills).toEqual(['ghosting']);
  });

  it('finds nearest upcoming training matching the student class only', () => {
    const student = { id: 's1', name: '小明', squashClass: '校隊A班' };
    const schedules = [
      { id: '1', date: '2026-12-13', trainingClass: '校隊A班' },
      { id: '2', date: '2026-12-15', trainingClass: '初階班' },
      { id: '3', date: '2026-12-16', trainingClass: '校隊A班', time: '16:00' },
    ];
    const next = getNextStudentSchedule(schedules, student, '2026-12-14');
    expect(next?.id).toBe('3');
  });

  it('extracts upcoming and recent completed matches cleanly', () => {
    const student = { id: 's1', name: '小明' };
    const matches = [
      { id: 'm1', status: 'scheduled', player1Id: 's1', player1Name: '小明', player2Id: 's2', player2Name: '大文', tournamentName: '校內聯賽' },
      { id: 'm2', status: 'completed', player1Id: 's2', player1Name: '大文', player2Id: 's1', player2Name: '小明', score1: 1, score2: 3, winnerId: 's1', date: '2026-12-12' },
    ];
    const upcoming = getUpcomingStudentMatches(matches, student);
    expect(upcoming).toHaveLength(1);
    expect(upcoming[0].opponentName).toBe('大文');

    const recent = getRecentStudentMatches(matches, student, 5);
    expect(recent).toHaveLength(1);
    expect(recent[0].isWin).toBe(true);
    expect(recent[0].myGames).toBe(3);
  });
});
