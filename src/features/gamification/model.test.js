import { describe, it, expect } from 'vitest';
import { computeStudentGamification } from './model';

describe('gamification model', () => {
  it('calculates XP, level, attendance streak, and skill quests accurately', () => {
    const student = { id: 's1', name: '陳小明', seasonGoal: '今年想升上銀章！' };
    const attendanceLogs = [
      { studentId: 's1', date: '2026-10-01', status: 'present' },
      { studentId: 's1', date: '2026-10-08', status: 'present' },
      { studentId: 's1', date: '2026-10-15', status: 'late' },
      { studentId: 's1', date: '2026-10-22', status: 'excused' },
    ];
    const leagueMatches = [
      { status: 'completed', player1Id: 's1', player2Id: 's2', winnerId: 's1' },
      { status: 'completed', player1Id: 's1', player2Id: 's3', winnerId: 's3' },
    ];
    const achievements = [{ studentId: 's1', badgeId: 'giant_killer', level: 1 }];
    const playerJournals = [{ studentId: 's1', studentReply: '我會多練反手！' }];
    const assessments = [{ studentId: 's1', date: '2026-10-10', fhDrive: 9, bhDrive: 6 }];

    const res = computeStudentGamification({
      student,
      attendanceLogs,
      leagueMatches,
      achievements,
      playerJournals,
      assessments,
    });

    // XP: 3*25 (75) + 2*30 (60) + 1*20 (20) + 1*60 (60) + 1*20 (20) + 1*40 (40) = 275 -> Level 2
    expect(res.xp).toBe(275);
    expect(res.level).toBe(2);
    expect(res.attendanceStreak).toBe(3);
    expect(res.completedQuestsCount).toBe(2); // drive_8 + seasonGoal
  });

  it('returns safe defaults when student is missing', () => {
    const res = computeStudentGamification({ student: null });
    expect(res.level).toBe(1);
    expect(res.xp).toBe(0);
    expect(res.quests).toEqual([]);
  });
});
