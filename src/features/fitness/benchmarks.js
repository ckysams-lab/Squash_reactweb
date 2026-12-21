// src/features/fitness/benchmarks.js — 壁球專項體能測試基準、PB 破紀錄判定、隊內排行榜與未回覆名單催促純函式

export const FITNESS_BENCHMARKS = [
  {
    id: 'ghosting_10',
    label: '6 角空揮 10 趟 (Ghosting)',
    shortLabel: '6 角空揮',
    unit: '秒',
    direction: 'lower', // 越小越好
    placeholder: '例如：38.5',
    desc: '從 T 點出發依序模擬擊打前左、前右、中左、中右、後左、後右共 10 趟的總秒數',
  },
  {
    id: 'beep_test',
    label: '多階段折返跑 (Beep Test)',
    shortLabel: '折返跑',
    unit: '級',
    direction: 'higher', // 越大越好
    placeholder: '例如：9.4',
    desc: '20 公尺漸進式有氧耐力折返跑最終完成級數',
  },
  {
    id: 'wall_volleys_60s',
    label: '60 秒連續對牆截擊',
    shortLabel: '對牆截擊',
    unit: '球',
    direction: 'higher',
    placeholder: '例如：68',
    desc: '站於短線附近 60 秒內不落地連續正反手對牆截擊次數',
  },
  {
    id: 'court_sprints',
    label: '前後牆折返 10 趟',
    shortLabel: '球場折返',
    unit: '秒',
    direction: 'lower',
    placeholder: '例如：24.2',
    desc: '後牆起跑觸摸前牆折返共 10 趟的爆發敏捷總秒數',
  },
  {
    id: 'plank_hold',
    label: '核心平板支撐 (Plank)',
    shortLabel: '平板支撐',
    unit: '秒',
    direction: 'higher',
    placeholder: '例如：120',
    desc: '標準核心平板支撐維持秒數',
  },
];

export function getBenchmarkById(id) {
  return FITNESS_BENCHMARKS.find((b) => b.id === id) || FITNESS_BENCHMARKS[0];
}

/**
 * 判斷新成績 newVal 是否優於舊成績 prevVal
 */
export function isBetterResult(metricId, newVal, prevVal) {
  const b = getBenchmarkById(metricId);
  const n = Number(newVal);
  const p = Number(prevVal);
  if (Number.isNaN(n) || Number.isNaN(p)) return false;
  return b.direction === 'lower' ? n < p : n > p;
}

/**
 * 建構特定體能項目的「全隊 PB 排行榜」（每位學員取個人最佳紀錄並計算進步幅度）
 */
export function buildBenchmarkLeaderboard(records = [], metricId = 'ghosting_10') {
  const b = getBenchmarkById(metricId);
  const byStudent = new Map();

  (records || [])
    .filter((r) => r && r.metricId === metricId && r.studentId && !Number.isNaN(Number(r.value)))
    .sort((a, bRec) => (a.createdAtMs || 0) - (bRec.createdAtMs || 0))
    .forEach((r) => {
      const val = Number(r.value);
      const existing = byStudent.get(r.studentId);
      if (!existing) {
        byStudent.set(r.studentId, {
          studentId: r.studentId,
          studentName: r.studentName || '未知',
          studentClass: r.studentClass || '',
          bestValue: val,
          bestDate: r.date || '',
          firstValue: val,
          latestValue: val,
          attempts: 1,
          latestRecordId: r.id,
        });
      } else {
        existing.attempts += 1;
        existing.latestValue = val;
        existing.latestRecordId = r.id;
        if (isBetterResult(metricId, val, existing.bestValue)) {
          existing.bestValue = val;
          existing.bestDate = r.date || '';
        }
      }
    });

  return Array.from(byStudent.values())
    .map((entry) => {
      // 進步量：對 lower 項目（如秒數）負數代表變快；對 higher 項目正數代表變強
      const deltaFromFirst = +(entry.bestValue - entry.firstValue).toFixed(2);
      return { ...entry, deltaFromFirst };
    })
    .sort((a, bRow) =>
      b.direction === 'lower' ? a.bestValue - bRow.bestValue : bRow.bestValue - a.bestValue
    );
}

/**
 * 找出尚未回覆特定訓練或比賽報名的學員名單（對標 Spond / TeamSnap 未回覆催促）
 */
export function findUnrespondedStudents(targetStudents = [], rsvpsMap = {}) {
  const respondedIds = new Set();
  const respondedNames = new Set();
  Object.values(rsvpsMap || {}).forEach((entry) => {
    if (!entry) return;
    if (entry.studentId) respondedIds.add(String(entry.studentId));
    if (entry.name) respondedNames.add(String(entry.name).trim());
  });

  return (targetStudents || []).filter(
    (s) => s && !respondedIds.has(String(s.id)) && !respondedNames.has(String(s.name || '').trim())
  );
}

/**
 * 產生可直接貼到 WhatsApp 家長／隊員群的「未回覆點名催促」訊息
 */
export function buildRsvpReminderWhatsApp({ title, date, time = '', location = '', unrespondedStudents = [] }) {
  const names = (unrespondedStudents || [])
    .map((s) => (s.class ? `${s.name}(${s.class})` : s.name))
    .join('、');

  return [
    `📣 報名／出席回覆提醒：${title}`,
    `🗓 日期：${date || 'TBD'}${time ? ` ${time}` : ''}`,
    location ? `📍 地點：${location}` : '',
    '',
    `以下 ${unrespondedStudents.length} 位隊員尚未於系統回覆，請儘快登入點選「出席／報名」或「請假」：`,
    names,
  ]
    .filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''))
    .join('\n');
}
