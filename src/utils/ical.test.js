import { describe, it, expect } from 'vitest';
import { escapeIcsText, formatHkLocalDateTime, buildSchedulesIcs } from './ical';

describe('ical (.ics) schedule exporter', () => {
  it('escapes special RFC 5545 characters properly', () => {
    expect(escapeIcsText('學校壁球場, A場; 備註\n帶護目鏡')).toBe(
      '學校壁球場\\, A場\\; 備註\\n帶護目鏡'
    );
  });

  it('formats Hong Kong local start and end times with minute offsets', () => {
    expect(formatHkLocalDateTime('2026-10-15', '16:30', 0)).toBe('20261015T163000');
    expect(formatHkLocalDateTime('2026-10-15', '16:30', 120)).toBe('20261015T183000');
    expect(formatHkLocalDateTime('2026-10-15', '', 0)).toBe('20261015T160000');
    expect(formatHkLocalDateTime('TBD', '16:00', 0)).toBeNull();
  });

  it('builds a valid VCALENDAR payload with Asia/Hong_Kong timezone and dual VALARM reminders', () => {
    const ics = buildSchedulesIcs(
      [
        {
          id: 'sched_1',
          date: '2026-11-03',
          time: '16:00',
          trainingClass: '校隊A班',
          location: '學校壁球場',
          coach: '陳教練',
          notes: '重點練習反手直線',
        },
        {
          id: 'invalid_tbd',
          date: 'TBD',
          trainingClass: '未排期',
        },
      ],
      { calendarName: '正覺壁球 A 班課表', now: new Date('2026-10-01T00:00:00Z') }
    );

    expect(ics).toContain('BEGIN:VCALENDAR\r\n');
    expect(ics).toContain('X-WR-CALNAME:正覺壁球 A 班課表\r\n');
    expect(ics).toContain('TZID:Asia/Hong_Kong\r\n');
    expect(ics).toContain('UID:squash-schedule-sched_1@bcklas.squash\r\n');
    expect(ics).toContain('DTSTART;TZID=Asia/Hong_Kong:20261103T160000\r\n');
    expect(ics).toContain('DTEND;TZID=Asia/Hong_Kong:20261103T180000\r\n');
    expect(ics).toContain('SUMMARY:[壁球訓練] 校隊A班\r\n');
    expect(ics).toContain('TRIGGER:-PT24H\r\n');
    expect(ics).toContain('TRIGGER:-PT2H\r\n');
    expect(ics).not.toContain('invalid_tbd');
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
  });
});
