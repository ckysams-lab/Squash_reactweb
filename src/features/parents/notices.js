// src/features/parents/notices.js — 家長通告 / WhatsApp 訊息生成器與缺席跟進分析

/** 生成訓練提醒家長通告（支援中英雙語與 WhatsApp 格式） */
export const buildTrainingNotice = ({ schedule, schoolName = '正覺壁球校隊 (BCKLAS Squash)', bilingual = true }) => {
  if (!schedule) return '';
  const zh = [
    `【${schoolName} — 訓練提醒】`,
    `📅 日期：${schedule.date || '待定'}`,
    `⏰ 時間：${schedule.time || '待定'}`,
    `🏫 班別：${schedule.trainingClass || '壁球訓練班'}`,
    `📍 地點：${schedule.location || '學校壁球場'}`,
    schedule.coach ? `👨‍🏫 負責教練：${schedule.coach}` : null,
    schedule.notes ? `📝 備註：${schedule.notes}` : null,
    '請家長提醒子女帶備球拍、無痕運動鞋、護目鏡及充足飲用水。如需請假，請提前於系統登記或通知教練。謝謝！',
  ]
    .filter(Boolean)
    .join('\n');

  if (!bilingual) return zh;

  const en = [
    '',
    `[${schoolName} — Training Reminder]`,
    `Date: ${schedule.date || 'TBD'} | Time: ${schedule.time || 'TBD'}`,
    `Class: ${schedule.trainingClass || 'Squash Training'} | Venue: ${schedule.location || 'School Squash Court'}`,
    'Please remind your child to bring their racket, non-marking court shoes, protective eyewear, and water. Kindly submit leave requests in advance if absent. Thank you!',
  ].join('\n');

  return `${zh}\n${en}`;
};

/** 生成惡劣天氣（八號風球 / 紅黑雨）取消訓練通告 */
export const buildWeatherCancelNotice = ({
  schedule,
  weatherSignal = '八號熱帶氣旋警告訊號 / 黑色暴雨警告',
  schoolName = '正覺壁球校隊 (BCKLAS Squash)',
  bilingual = true,
}) => {
  const dateStr = schedule?.date || new Date().toISOString().split('T')[0];
  const classStr = schedule?.trainingClass || '所有壁球訓練班';
  const zh = [
    `⚠️ 【${schoolName} — 惡劣天氣取消訓練通告】`,
    `由於天文台現正懸掛 / 預告「${weatherSignal}」，為保障學生安全，以下訓練將會取消：`,
    `📅 日期：${dateStr}`,
    `🏫 班別：${classStr}`,
    schedule?.time ? `⏰ 原定時間：${schedule.time}` : null,
    '學生無須回校／前往球場。有關補堂安排將另行通知，敬請留意。',
  ]
    .filter(Boolean)
    .join('\n');

  if (!bilingual) return zh;

  const en = [
    '',
    `[Weather Cancellation Notice]`,
    `Due to inclement weather (${weatherSignal}), the ${classStr} session on ${dateStr} is cancelled for student safety. Make-up details will be announced later.`,
  ].join('\n');

  return `${zh}\n${en}`;
};

/** 生成比賽出賽與家長接送通告 */
export const buildCompetitionNotice = ({
  competition,
  rosterNames = [],
  schoolName = '正覺壁球校隊 (BCKLAS Squash)',
  bilingual = true,
}) => {
  if (!competition) return '';
  const zh = [
    `🏆 【${schoolName} — 比賽資訊與出賽通知】`,
    `賽事名稱：${competition.title}`,
    `📅 比賽日期：${competition.date || '待定'}`,
    competition.url ? `🔗 詳情連結：${competition.url}` : null,
    rosterNames.length > 0 ? `👥 報名／出賽名單（${rosterNames.length}人）：${rosterNames.join('、')}` : null,
    '請家長協助留意比賽報到時間，並讓隊員穿著整齊校隊隊服及佩戴護目鏡出賽。加油！',
  ]
    .filter(Boolean)
    .join('\n');

  if (!bilingual) return zh;

  const en = [
    '',
    `[Competition Notice — ${competition.title}]`,
    `Date: ${competition.date || 'TBD'}`,
    rosterNames.length > 0 ? `Players (${rosterNames.length}): ${rosterNames.join(', ')}` : null,
    'Please ensure players wear team uniform and protective eyewear on match day. Good luck!',
  ]
    .filter(Boolean)
    .join('\n');

  return `${zh}\n${en}`;
};

/**
 * 統計學員出席狀況（出席/遲到/請假）並找出需要家長跟進的缺席/低出席學員
 */
export const computeAttendanceAlerts = ({ students = [], schedules = [], attendanceLogs = [], minRateThreshold = 60 }) => {
  const today = new Date().toISOString().split('T')[0];
  const pastSchedules = schedules.filter((s) => s.date && s.date <= today);

  return students
    .map((student) => {
      const studentClasses = String(student.squashClass || '')
        .split(/[,，、/]/)
        .map((c) => c.trim())
        .filter(Boolean);

      const relevantSessions = pastSchedules.filter(
        (s) => studentClasses.length > 0 && studentClasses.includes(s.trainingClass)
      );
      const studentLogs = attendanceLogs.filter((l) => l.studentId === student.id);

      const presentCount = studentLogs.filter((l) => !l.status || l.status === 'present').length;
      const lateCount = studentLogs.filter((l) => l.status === 'late').length;
      const excusedCount = studentLogs.filter((l) => l.status === 'excused').length;

      const totalSessions = relevantSessions.length;
      const attendedCount = presentCount + lateCount;
      const rate = totalSessions > 0 ? Math.min(100, Math.round((attendedCount / totalSessions) * 100)) : null;

      // 計算最近連續缺席次數（針對已過去且排定該班的課堂）
      const attendedDates = new Set(studentLogs.map((l) => l.date));
      const sortedPast = [...relevantSessions].sort((a, b) => b.date.localeCompare(a.date));
      let consecutiveAbsences = 0;
      for (const session of sortedPast) {
        if (!attendedDates.has(session.date)) {
          consecutiveAbsences += 1;
        } else {
          break;
        }
      }

      const needsFollowUp =
        consecutiveAbsences >= 2 || (rate !== null && totalSessions >= 3 && rate < minRateThreshold);

      return {
        student,
        totalSessions,
        presentCount,
        lateCount,
        excusedCount,
        rate,
        consecutiveAbsences,
        needsFollowUp,
      };
    })
    .filter((entry) => entry.needsFollowUp)
    .sort((a, b) => b.consecutiveAbsences - a.consecutiveAbsences || (a.rate ?? 100) - (b.rate ?? 100));
};
