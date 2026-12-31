// src/utils/ical.js — RFC 5545 iCalendar (.ics) 匯出工具（支援 iPhone / Google Calendar / Outlook 香港時區與雙重提醒）

export function escapeIcsText(value = '') {
  return String(value ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

export function formatUtcTimestamp(date = new Date()) {
  const d = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return (
    `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}` +
    `T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`
  );
}

/**
 * 將 YYYY-MM-DD 與 HH:MM（預設 16:00）加上分鐘位移後，輸出為 YYYYMMDDTHHMMSS（Asia/Hong_Kong 本地時間字串）
 */
export function formatHkLocalDateTime(dateStr, timeStr = '16:00', offsetMinutes = 0) {
  const dateMatch = String(dateStr || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!dateMatch) return null;

  const year = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const day = Number(dateMatch[3]);

  const timeMatch = String(timeStr || '').trim().match(/^(\d{1,2}):(\d{2})/);
  const hour = timeMatch ? Math.min(23, Math.max(0, Number(timeMatch[1]))) : 16;
  const minute = timeMatch ? Math.min(59, Math.max(0, Number(timeMatch[2]))) : 0;

  // 利用 UTC 時間戳做純日曆加減，避免執行環境本地時區干擾
  const baseUtcMs = Date.UTC(year, month - 1, day, hour, minute, 0) + offsetMinutes * 60 * 1000;
  const dt = new Date(baseUtcMs);
  if (Number.isNaN(dt.getTime())) return null;

  const pad = (n) => String(n).padStart(2, '0');
  return (
    `${dt.getUTCFullYear()}${pad(dt.getUTCMonth() + 1)}${pad(dt.getUTCDate())}` +
    `T${pad(dt.getUTCHours())}${pad(dt.getUTCMinutes())}00`
  );
}

/**
 * 由訓練日程陣列產生符合 RFC 5545 標準的 .ics 內容（含前 24 小時與前 2 小時雙重提醒）
 */
export function buildSchedulesIcs(
  schedules = [],
  {
    calendarName = '正覺壁球校隊訓練日程',
    durationMinutes = 120,
    now = new Date(),
  } = {}
) {
  const validSchedules = (Array.isArray(schedules) ? schedules : []).filter((s) =>
    /^\d{4}-\d{2}-\d{2}$/.test(String(s?.date || '').trim())
  );

  const dtStamp = formatUtcTimestamp(now);
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//BCKLAS Squash Academy//Training Schedule//ZH',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcsText(calendarName)}`,
    'X-WR-TIMEZONE:Asia/Hong_Kong',
    'BEGIN:VTIMEZONE',
    'TZID:Asia/Hong_Kong',
    'BEGIN:STANDARD',
    'TZOFFSETFROM:+0800',
    'TZOFFSETTO:+0800',
    'TZNAME:HKT',
    'DTSTART:19700101T000000',
    'END:STANDARD',
    'END:VTIMEZONE',
  ];

  validSchedules.forEach((s, idx) => {
    const dtStart = formatHkLocalDateTime(s.date, s.time || '16:00', 0);
    const dtEnd = formatHkLocalDateTime(s.date, s.time || '16:00', durationMinutes);
    if (!dtStart || !dtEnd) return;

    const className = s.trainingClass || '壁球校隊訓練';
    const location = s.location || '學校壁球場';
    const descParts = [
      `訓練班別：${className}`,
      s.coach ? `負責教練：${s.coach}` : '',
      s.notes ? `備註：${s.notes}` : '',
      '裝備提醒：請自備壁球拍、護目鏡、無痕運動鞋及足夠飲用水；如需請假請提前於系統通知教練。',
    ].filter(Boolean);

    const rawUid = String(s.id || `${s.date}-${s.time || '1600'}-${idx}`).replace(/[^a-zA-Z0-9_-]/g, '');

    lines.push(
      'BEGIN:VEVENT',
      `UID:squash-schedule-${rawUid}@bcklas.squash`,
      `DTSTAMP:${dtStamp}`,
      `DTSTART;TZID=Asia/Hong_Kong:${dtStart}`,
      `DTEND;TZID=Asia/Hong_Kong:${dtEnd}`,
      `SUMMARY:${escapeIcsText(`[壁球訓練] ${className}`)}`,
      `LOCATION:${escapeIcsText(location)}`,
      `DESCRIPTION:${escapeIcsText(descParts.join('\n'))}`,
      'STATUS:CONFIRMED',
      'BEGIN:VALARM',
      'TRIGGER:-PT24H',
      'ACTION:DISPLAY',
      `DESCRIPTION:${escapeIcsText(`明日壁球訓練提醒：${className}（${s.time || '16:00'} @ ${location}）`)}`,
      'END:VALARM',
      'BEGIN:VALARM',
      'TRIGGER:-PT2H',
      'ACTION:DISPLAY',
      `DESCRIPTION:${escapeIcsText(`2 小時後壁球訓練：${className}（請帶齊球拍、護目鏡及無痕運動鞋）`)}`,
      'END:VALARM',
      'END:VEVENT'
    );
  });

  lines.push('END:VCALENDAR');
  return `${lines.join('\r\n')}\r\n`;
}

export function downloadIcsFile(icsContent, fileName = '正覺壁球訓練日程.ics') {
  if (!icsContent || typeof window === 'undefined' || typeof document === 'undefined') return false;
  const safeName = fileName.endsWith('.ics') ? fileName : `${fileName}.ics`;
  const blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = safeName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 2500);
  return true;
}
