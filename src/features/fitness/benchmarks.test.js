import { describe, it, expect } from 'vitest';
import {
  isBetterResult,
  buildBenchmarkLeaderboard,
  findUnrespondedStudents,
  buildRsvpReminderWhatsApp,
} from './benchmarks';

describe('Squash Fitness Benchmarks & Spond-style RSVP Reminder', () => {
  it('evaluates lower-is-better (ghosting) and higher-is-better (volleys) correctly', () => {
    expect(isBetterResult('ghosting_10', 36.2, 38.5)).toBe(true);
    expect(isBetterResult('ghosting_10', 40.0, 38.5)).toBe(false);
    expect(isBetterResult('wall_volleys_60s', 72, 60)).toBe(true);
  });

  it('builds PB leaderboard sorted by best result and tracks improvement delta', () => {
    const records = [
      { id: '1', metricId: 'ghosting_10', studentId: 's1', studentName: '小明', value: 42.0, date: '2026-09-01', createdAtMs: 100 },
      { id: '2', metricId: 'ghosting_10', studentId: 's1', studentName: '小明', value: 37.5, date: '2026-10-01', createdAtMs: 200 },
      { id: '3', metricId: 'ghosting_10', studentId: 's2', studentName: '大文', value: 39.0, date: '2026-10-01', createdAtMs: 150 },
    ];
    const board = buildBenchmarkLeaderboard(records, 'ghosting_10');
    expect(board.map((r) => r.studentName)).toEqual(['小明', '大文']);
    expect(board[0].bestValue).toBe(37.5);
    expect(board[0].deltaFromFirst).toBe(-4.5);
    expect(board[0].attempts).toBe(2);
  });

  it('finds unresponded students and builds WhatsApp reminder message', () => {
    const roster = [
      { id: 's1', name: '小明', class: '4A' },
      { id: 's2', name: '大文', class: '4B' },
      { id: 's3', name: '美玲', class: '5A' },
    ];
    const rsvps = {
      uid1: { studentId: 's1', name: '小明', status: 'attending' },
    };
    const missing = findUnrespondedStudents(roster, rsvps);
    expect(missing.map((s) => s.id)).toEqual(['s2', 's3']);

    const msg = buildRsvpReminderWhatsApp({
      title: '精英班訓練',
      date: '2026-12-22',
      time: '16:00',
      location: '學校壁球場',
      unrespondedStudents: missing,
    });
    expect(msg).toContain('大文(4B)');
    expect(msg).toContain('美玲(5A)');
    expect(msg).not.toContain('小明');
  });
});
