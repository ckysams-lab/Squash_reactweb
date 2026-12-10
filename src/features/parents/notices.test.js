import { describe, it, expect } from 'vitest';
import {
  buildTrainingNotice,
  buildWeatherCancelNotice,
  buildCompetitionNotice,
  computeAttendanceAlerts,
} from './notices';

describe('parent notices & attendance alerts', () => {
  it('builds bilingual training notice with schedule details', () => {
    const text = buildTrainingNotice({
      schedule: { date: '2026-12-12', time: '15:30', trainingClass: '精英A班', location: '學校壁球場', coach: '徐教練' },
      bilingual: true,
    });
    expect(text).toContain('精英A班');
    expect(text).toContain('2026-12-12');
    expect(text).toContain('Training Reminder');
    expect(text).toContain('護目鏡');
  });

  it('builds weather cancellation notice', () => {
    const text = buildWeatherCancelNotice({
      schedule: { date: '2026-12-12', trainingClass: '預備組' },
      weatherSignal: '八號風球',
    });
    expect(text).toContain('八號風球');
    expect(text).toContain('預備組');
    expect(text).toContain('Weather Cancellation Notice');
  });

  it('builds competition notice with roster', () => {
    const text = buildCompetitionNotice({
      competition: { title: '全港小學壁球賽', date: '2026-12-20' },
      rosterNames: ['陳小明', '李美玲'],
    });
    expect(text).toContain('全港小學壁球賽');
    expect(text).toContain('陳小明、李美玲');
  });

  it('flags students with consecutive absences or low attendance rate', () => {
    const students = [
      { id: 's1', name: '小明', squashClass: '精英A班' },
      { id: 's2', name: '美玲', squashClass: '精英A班' },
    ];
    const schedules = [
      { date: '2026-01-01', trainingClass: '精英A班' },
      { date: '2026-01-08', trainingClass: '精英A班' },
      { date: '2026-01-15', trainingClass: '精英A班' },
    ];
    const logs = [
      { studentId: 's1', date: '2026-01-01', status: 'present' },
      { studentId: 's2', date: '2026-01-01', status: 'present' },
      { studentId: 's2', date: '2026-01-08', status: 'present' },
      { studentId: 's2', date: '2026-01-15', status: 'late' },
    ];

    const alerts = computeAttendanceAlerts({ students, schedules, attendanceLogs: logs });
    expect(alerts).toHaveLength(1);
    expect(alerts[0].student.id).toBe('s1');
    expect(alerts[0].consecutiveAbsences).toBe(2);
    expect(alerts[0].rate).toBe(33);
  });
});
