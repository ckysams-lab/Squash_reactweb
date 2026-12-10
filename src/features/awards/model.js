// src/features/awards/model.js — 獎項成就統計、隊史獎牌王與校務報表純函式模型
import { sanitizeCsvCell } from '../../utils/helpers';

/** 依日期計算學年（8 月起為新學年，例如 2026-10-15 -> "2026/2027 學年"） */
export const getAwardAcademicYear = (dateString) => {
  if (!dateString) return '未知';
  const d = new Date(dateString);
  if (Number.isNaN(d.getTime())) return '未知';
  const year = d.getFullYear();
  const month = d.getMonth() + 1;
  return month >= 8 ? `${year}/${year + 1} 學年` : `${year - 1}/${year} 學年`;
};

/** 判斷獎項是否為團體榮譽 */
export const isTeamAwardRecord = (award) => {
  if (!award) return false;
  if (typeof award.isTeam === 'boolean') return award.isTeam;
  if (Array.isArray(award.roster) && award.roster.length > 1) return true;
  const name = String(award.studentName || '');
  return ['隊', 'Team', '團體', 'BCKLAS', '正覺'].some((k) => name.includes(k));
};

/** 依名次文字歸類獎牌等級 */
export const classifyAwardMedal = (rank = '') => {
  const r = String(rank || '');
  if (r.includes('冠') || r.includes('金') || r.includes('1st') || r.toLowerCase().includes('champion')) return 'GOLD';
  if (r.includes('亞') || r.includes('銀') || r.includes('2nd')) return 'SILVER';
  if (r.includes('季') || r.includes('殿') || r.includes('銅') || r.includes('3rd') || r.includes('4th')) return 'BRONZE';
  return 'MERIT';
};

/**
 * 計算隊史個人獲獎獎牌榜（Top 獲獎王）：
 * 支援單人獎項與團體獎項的 roster 名單計入個人榮譽。
 */
export const computeAwardLeaderboard = (awards = []) => {
  const map = new Map();

  const credit = (rawName, medal) => {
    const name = String(rawName || '').trim();
    if (!name) return;
    if (['隊', 'Team', '團體', 'BCKLAS', '正覺'].some((k) => name.includes(k))) return;
    if (!map.has(name)) {
      map.set(name, { name, gold: 0, silver: 0, bronze: 0, merit: 0, total: 0 });
    }
    const entry = map.get(name);
    if (medal === 'GOLD') entry.gold += 1;
    else if (medal === 'SILVER') entry.silver += 1;
    else if (medal === 'BRONZE') entry.bronze += 1;
    else entry.merit += 1;
    entry.total += 1;
  };

  (awards || []).forEach((award) => {
    const medal = classifyAwardMedal(award.rank);
    if (Array.isArray(award.roster) && award.roster.length > 0) {
      award.roster.forEach((memberName) => credit(memberName, medal));
    } else if (!isTeamAwardRecord(award)) {
      credit(award.studentName, medal);
    }
  });

  return Array.from(map.values()).sort(
    (a, b) =>
      b.gold - a.gold ||
      b.silver - a.silver ||
      b.bronze - a.bronze ||
      b.total - a.total ||
      a.name.localeCompare(b.name)
  );
};

/** 匯出校隊獲獎紀錄表 CSV（供學校年度校務報告 / 升中 Portfolio 使用） */
export const buildAwardsExportCsv = (awards = []) => {
  const header = ['獲獎日期', '學年', '賽事名稱', '類型', '名次', '獲獎學生/隊伍', '出賽隊員名單', '備註'];
  const sorted = [...(awards || [])].sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  const rows = sorted.map((a) => {
    const isTeam = isTeamAwardRecord(a);
    const rosterStr = Array.isArray(a.roster) ? a.roster.join('、') : '';
    return [
      a.date || '',
      getAwardAcademicYear(a.date),
      a.title || '',
      isTeam ? '校隊團體' : '個人單打',
      a.rank || '',
      a.studentName || '',
      rosterStr,
      a.description || '',
    ]
      .map(sanitizeCsvCell)
      .join(',');
  });
  return `\uFEFF${header.join(',')}\n${rows.join('\n')}\n`;
};
