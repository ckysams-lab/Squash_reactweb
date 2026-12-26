// src/features/admin/annualReport.js — 體育科主任專用：學期／周年校隊成效一鍵統計純函式
import { sanitizeCsvCell } from '../../utils/helpers';

/**
 * 依指定日期區間 [startDate, endDate]（YYYY-MM-DD）計算校隊運作與全方位學習成效指標
 */
export function computeTermEffectivenessReport({
  schedules = [],
  attendanceLogs = [],
  competitions = [],
  awards = [],
  students = [],
  startDate = '',
  endDate = '',
}) {
  const inRange = (d) => {
    const s = String(d || '').slice(0, 10);
    if (!s) return false;
    if (startDate && s < startDate) return false;
    if (endDate && s > endDate) return false;
    return true;
  };

  const rangeSchedules = (schedules || []).filter((s) => inRange(s.date));
  const rangeLogs = (attendanceLogs || []).filter((l) => inRange(l.date));
  const rangeCompetitions = (competitions || []).filter((c) => inRange(c.date));
  const rangeAwards = (awards || []).filter((a) => inRange(a.date));

  const presentCount = rangeLogs.filter((l) => !l.status || l.status === 'present').length;
  const lateCount = rangeLogs.filter((l) => l.status === 'late').length;
  const excusedCount = rangeLogs.filter((l) => l.status === 'excused').length;
  const attendedCount = presentCount + lateCount;
  const totalLogged = rangeLogs.length;
  const avgAttendanceRate = totalLogged > 0 ? Math.round((attendedCount / totalLogged) * 100) : 0;

  // 統計有實際訓練紀錄的不重複場次（取排程數與實點名不重複「日期+班別」較大者）
  const loggedSessionKeys = new Set(rangeLogs.map((l) => `${l.date}__${l.trainingClass || ''}`));
  const totalSessions = Math.max(rangeSchedules.length, loggedSessionKeys.size);

  const competitionEntries = rangeCompetitions.reduce(
    (sum, c) => sum + Object.keys(c.rsvps || {}).length,
    0
  );

  return {
    startDate,
    endDate,
    activeRosterCount: (students || []).length,
    totalSessions,
    attendedCount,
    presentCount,
    lateCount,
    excusedCount,
    avgAttendanceRate,
    competitionCount: rangeCompetitions.length,
    competitionEntries,
    awardCount: rangeAwards.length,
    awardsList: rangeAwards.map((a) => ({
      date: a.date || '',
      title: a.competition || a.title || '',
      award: a.award || a.rank || '',
      studentName: a.studentName || '',
    })),
  };
}

/**
 * 產生可直接貼入學校體育科務報告／全方位學習津貼檢討表的繁體中文摘要
 */
export function buildAnnualReportText(report) {
  if (!report) return '';
  const lines = [
    `【壁球校隊成效統計摘要】（${report.startDate || '起'} 至 ${report.endDate || '止'}）`,
    `• 在籍校隊隊員：${report.activeRosterCount} 人`,
    `• 總訓練節數：${report.totalSessions} 節`,
    `• 總受訓出席人次：${report.attendedCount} 人次（準時 ${report.presentCount}｜遲到 ${report.lateCount}｜請假 ${report.excusedCount}）`,
    `• 平均出席率：${report.avgAttendanceRate}%`,
    `• 參與校外／校內賽事：${report.competitionCount} 項（共 ${report.competitionEntries} 參賽人次）`,
    `• 期內獲獎總數：${report.awardCount} 項`,
  ];
  if (report.awardsList.length > 0) {
    lines.push('', '🏆 期內獲獎紀錄：');
    report.awardsList.slice(0, 15).forEach((a, idx) => {
      lines.push(`${idx + 1}. [${a.date}] ${a.title} — ${a.award}${a.studentName ? `（${a.studentName}）` : ''}`);
    });
  }
  return lines.join('\n');
}

/**
 * 匯出校隊成效統計 CSV（供 Excel 留檔或呈交校務行政）
 */
export function buildAnnualReportCsv(report) {
  const rows = [
    ['統計項目', '數值'],
    ['統計日期區間', `${report.startDate} 至 ${report.endDate}`],
    ['在籍校隊人數', report.activeRosterCount],
    ['總訓練節數', report.totalSessions],
    ['總受訓出席人次', report.attendedCount],
    ['準時出席人次', report.presentCount],
    ['遲到人次', report.lateCount],
    ['請假人次', report.excusedCount],
    ['平均出席率 (%)', `${report.avgAttendanceRate}%`],
    ['參與賽事數目', report.competitionCount],
    ['總參賽人次', report.competitionEntries],
    ['期內獲獎總數', report.awardCount],
  ];
  const lines = rows.map((r) => r.map(sanitizeCsvCell).join(','));
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}
