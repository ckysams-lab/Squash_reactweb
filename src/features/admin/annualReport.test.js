import { describe, it, expect } from 'vitest';
import { getHkTodayStr } from '../../utils/helpers';
import { inferSquashAgeGroup, buildCompetitionEntryCsv } from '../competitions/entryExport';
import {
  computeTermEffectivenessReport,
  buildAnnualReportText,
  buildAnnualReportCsv,
} from './annualReport';

describe('HK Timezone, Competition Entry Export & PE Panel Annual Report', () => {
  it('getHkTodayStr returns HK UTC+8 date even during 00:00–07:59 HKT (UTC previous day)', () => {
    // 2026-09-01 23:30 UTC = 2026-09-02 07:30 HKT（香港早訓時間）
    const hkMorning = new Date('2026-09-01T23:30:00Z');
    expect(getHkTodayStr(hkMorning)).toBe('2026-09-02');
  });

  it('infers Hong Kong junior squash age divisions and builds BOM entry CSV', () => {
    expect(inferSquashAgeGroup('2018', 2026)).toBe('U9');
    expect(inferSquashAgeGroup('2016', 2026)).toBe('U11');
    expect(inferSquashAgeGroup('2014', 2026)).toBe('U13');

    const csv = buildCompetitionEntryCsv({
      competition: { title: '全港學界壁球賽', date: '2026-11-15' },
      rsvpList: [{ studentId: 's1', name: '陳小明', class: '5A', classNo: '3' }],
      students: [{ id: 's1', name: '陳小明', class: '5A', classNo: '3', dob: '2016-05-12', badge: '銅章', totalPoints: 1080 }],
    });
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('全港學界壁球賽');
    expect(csv).toContain('U11');
    expect(csv).toContain('陳小明');
  });

  it('computes PE panel term effectiveness metrics and exports report text/CSV', () => {
    const report = computeTermEffectivenessReport({
      startDate: '2026-09-01',
      endDate: '2026-12-31',
      students: [{ id: 's1' }, { id: 's2' }],
      schedules: [
        { date: '2026-09-10', trainingClass: '精英班' },
        { date: '2026-09-17', trainingClass: '精英班' },
        { date: '2026-07-01', trainingClass: '舊學年' }, // 區間外
      ],
      attendanceLogs: [
        { date: '2026-09-10', trainingClass: '精英班', status: 'present' },
        { date: '2026-09-10', trainingClass: '精英班', status: 'late' },
        { date: '2026-09-17', trainingClass: '精英班', status: 'present' },
        { date: '2026-09-17', trainingClass: '精英班', status: 'excused' },
      ],
      competitions: [
        { date: '2026-10-20', title: '學界盃', rsvps: { u1: {}, u2: {} } },
      ],
      awards: [
        { date: '2026-10-20', competition: '學界盃', award: '男子組亞軍', studentName: '陳小明' },
      ],
    });

    expect(report.totalSessions).toBe(2);
    expect(report.attendedCount).toBe(3);
    expect(report.avgAttendanceRate).toBe(75);
    expect(report.competitionCount).toBe(1);
    expect(report.competitionEntries).toBe(2);
    expect(report.awardCount).toBe(1);

    const text = buildAnnualReportText(report);
    expect(text).toContain('總訓練節數：2 節');
    expect(text).toContain('平均出席率：75%');
    expect(buildAnnualReportCsv(report)).toContain('總受訓出席人次,3');
  });
});
