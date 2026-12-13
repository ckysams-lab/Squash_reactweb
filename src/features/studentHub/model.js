// src/features/studentHub/model.js — 學員端「今日行動中樞」、自主練習打卡連勝與近期戰績純函式

import { isStudentInTrainingClass } from '../classes/model';

export const HOME_PRACTICE_DRILLS = [
  { id: 'ghosting', label: '米字步', desc: '15 分鐘步法移動', xp: 15 },
  { id: 'solo_wall', label: '牆球基本功', desc: '15 分鐘控球練習', xp: 15 },
  { id: 'swing', label: '揮拍定型', desc: '10 分鐘空揮姿勢', xp: 10 },
  { id: 'skipping', label: '跳繩體能', desc: '15 分鐘心肺核心', xp: 15 },
];

export const DRILL_MAP = HOME_PRACTICE_DRILLS.reduce((acc, d) => {
  acc[d.id] = d;
  return acc;
}, {});

function toIsoDate(d) {
  const yr = d.getFullYear();
  const mo = String(d.getMonth() + 1).padStart(2, '0');
  const da = String(d.getDate()).padStart(2, '0');
  return `${yr}-${mo}-${da}`;
}

/**
 * 計算學員每日自主練習的連續天數（Streak）、今日是否已打卡、總次數與總獎勵 XP
 */
export function computePracticeStats(practiceLogs = [], todayStr = toIsoDate(new Date())) {
  const safeLogs = Array.isArray(practiceLogs) ? practiceLogs.filter((l) => l && l.date) : [];
  const uniqueDates = [...new Set(safeLogs.map((l) => String(l.date).slice(0, 10)))].sort((a, b) =>
    b.localeCompare(a)
  );

  const practicedToday = uniqueDates.includes(todayStr);
  const totalSessions = safeLogs.length;
  const totalPracticeXp = safeLogs.reduce((sum, l) => sum + (Number(l.xp) || DRILL_MAP[l.drillId]?.xp || 10), 0);

  let streakDays = 0;
  if (uniqueDates.length > 0) {
    const dateSet = new Set(uniqueDates);
    const cursor = new Date(`${todayStr}T00:00:00`);
    // 若今天尚未打卡，但昨天有打卡，從昨天往回算連勝（避免剛過午夜就歸零）
    if (!dateSet.has(todayStr)) {
      cursor.setDate(cursor.getDate() - 1);
    }
    while (dateSet.has(toIsoDate(cursor))) {
      streakDays += 1;
      cursor.setDate(cursor.getDate() - 1);
    }
  }

  return {
    practicedToday,
    streakDays,
    totalSessions,
    totalPracticeXp,
    todayDrills: safeLogs.filter((l) => String(l.date).slice(0, 10) === todayStr).map((l) => l.drillId),
  };
}

/**
 * 找出距離今天最近的一堂「屬於該學員所報名班別」的未來訓練課表
 */
export function getNextStudentSchedule(schedules = [], student = null, todayStr = toIsoDate(new Date())) {
  if (!Array.isArray(schedules) || !student) return null;
  const upcoming = schedules
    .filter((s) => {
      if (!s?.date || String(s.date) < todayStr) return false;
      if (!s.trainingClass) return true;
      return isStudentInTrainingClass(student, s.trainingClass);
    })
    .sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.time || '').localeCompare(String(b.time || '')));

  return upcoming[0] || null;
}

/**
 * 找出學員待進行的下一場聯賽／淘汰賽
 */
export function getUpcomingStudentMatches(leagueMatches = [], student = null) {
  if (!Array.isArray(leagueMatches) || !student) return [];
  return leagueMatches
    .filter((m) => {
      if (!m || m.status === 'completed') return false;
      const isP1 = m.player1Id === student.id || (student.name && m.player1Name === student.name);
      const isP2 = m.player2Id === student.id || (student.name && m.player2Name === student.name);
      if (!isP1 && !isP2) return false;
      // 過濾輪空或尚未產生的對手
      const oppName = isP1 ? m.player2Name : m.player1Name;
      return Boolean(oppName && oppName !== 'TBD' && oppName !== '待定' && oppName !== '輪空');
    })
    .map((m) => {
      const isP1 = m.player1Id === student.id || (student.name && m.player1Name === student.name);
      return {
        id: m.id,
        opponentName: isP1 ? m.player2Name : m.player1Name,
        tournamentName: m.tournamentName || m.leagueName || '校隊聯賽',
        court: m.court || '',
        date: m.date || m.scheduledDate || '',
        time: m.scheduledTime || '',
      };
    });
}

/**
 * 整理學員最近 N 場已完賽戰績（供手機版戰績卡片使用）
 */
export function getRecentStudentMatches(leagueMatches = [], student = null, limit = 5) {
  if (!Array.isArray(leagueMatches) || !student) return [];
  return leagueMatches
    .filter((m) => {
      if (!m || m.status !== 'completed') return false;
      return (
        m.player1Id === student.id ||
        m.player2Id === student.id ||
        (student.name && (m.player1Name === student.name || m.player2Name === student.name))
      );
    })
    .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')))
    .slice(0, limit)
    .map((m) => {
      const isP1 = m.player1Id === student.id || (student.name && m.player1Name === student.name);
      const myGames = isP1 ? Number(m.score1 ?? 0) : Number(m.score2 ?? 0);
      const oppGames = isP1 ? Number(m.score2 ?? 0) : Number(m.score1 ?? 0);
      const isWin =
        m.winnerId === student.id ||
        (isP1 && m.winnerId === m.player1Id) ||
        (!isP1 && m.winnerId === m.player2Id) ||
        myGames > oppGames;
      return {
        id: m.id,
        opponentName: isP1 ? m.player2Name : m.player1Name,
        myGames,
        oppGames,
        isWin,
        date: m.date || '',
        tournamentName: m.tournamentName || m.leagueName || '聯賽',
        gameScoresStr: m.gameScoresStr || '',
      };
    });
}
