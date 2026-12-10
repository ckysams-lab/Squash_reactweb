import { describe, it, expect } from 'vitest';
import {
  normalizeClass,
  normalizeClassNo,
  parseSquashClasses,
  formatSquashClasses,
  parseMasterStudentCsv,
  mergeMasterStudents,
  computeClassRosterSync,
  buildClassRosterCsv,
  findMatchingStudent,
  findDuplicateStudentGroups,
  generateRecurringScheduleDates,
} from './model';

describe('classes model', () => {
  it('normalizes class and classNo cleanly', () => {
    expect(normalizeClass(' 5b ')).toBe('5B');
    expect(normalizeClassNo('01')).toBe('1');
    expect(normalizeClassNo(' 12 ')).toBe('12');
  });

  it('parses and formats multi-class squashClass strings', () => {
    expect(parseSquashClasses('精英A班, 星期六加操班、預備組')).toEqual(['精英A班', '星期六加操班', '預備組']);
    expect(formatSquashClasses(['精英A班', '精英A班', '預備組'])).toBe('精英A班, 預備組');
  });

  it('parses master school CSV with Chinese headers', () => {
    const csv = [
      '姓名,班別,班號,性別,出生日期,聯絡電話,家長姓名',
      '陳小明,3a,04,男,2017-05-12,91234567,陳太',
      '李美玲,6B,12,女,2014-11-02,98765432,李生',
    ].join('\n');

    const rows = parseMasterStudentCsv(csv);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toEqual({
      name: '陳小明',
      class: '3A',
      classNo: '4',
      gender: '男',
      dob: '2017-05-12',
      phone: '91234567',
      parentName: '陳太',
    });
  });

  it('deduplicates and merges master students against existing records', () => {
    const existing = [
      { id: 's1', name: '陳小明', class: '3A', classNo: '4', phone: '' },
    ];
    const parsed = [
      { name: '陳小明', class: '3A', classNo: '4', phone: '91234567', gender: '男', dob: '', parentName: '' },
      { name: '陳小明', class: '3A', classNo: '4', phone: '91234567', gender: '男', dob: '', parentName: '' },
      { name: '王大文', class: '2C', classNo: '8', phone: '', gender: '男', dob: '', parentName: '' },
    ];

    const res = mergeMasterStudents(existing, parsed);
    expect(res.toCreate).toHaveLength(1);
    expect(res.toCreate[0].name).toBe('王大文');
    expect(res.toUpdate).toHaveLength(1);
    expect(res.toUpdate[0]).toEqual({ id: 's1', patch: { gender: '男', phone: '91234567' } });
    expect(res.skipped).toBe(1);
  });

  it('computes minimal multi-class roster sync updates', () => {
    const allStudents = [
      { id: 'a', name: 'A', squashClass: '精英A班' },
      { id: 'b', name: 'B', squashClass: '精英A班, 星期六加操班' },
      { id: 'c', name: 'C', squashClass: '' },
    ];

    const updates = computeClassRosterSync({
      className: '精英A班',
      selectedStudentIds: ['b', 'c'],
      allStudents,
    });

    expect(updates).toEqual([
      { studentId: 'a', nextSquashClass: '' },
      { studentId: 'c', nextSquashClass: '精英A班' },
    ]);
  });

  it('sanitizes formula characters when exporting class roster CSV', () => {
    const csv = buildClassRosterCsv(
      { name: '精英A班' },
      [{ class: '4A', classNo: '2', name: '=CMD()', badge: '銅章', phone: '90001111', parentName: '張太' }]
    );
    expect(csv).toContain("'=CMD()");
  });

  it('detects duplicate students and merges classes, points, badges and authEmail safely', () => {
    const list = [
      { id: 'd1', name: '陳小明', class: '3a', classNo: '01', points: 120, badge: '銅章', squashClass: '校隊A班', phone: '91112222' },
      { id: 'd2', name: '陳小明', class: '3A', classNo: '1', points: 180, badge: '銀章', squashClass: '星期六加操班', authEmail: '3a01@bcklas.squash' },
      { id: 'd3', name: '李大文', class: '4B', classNo: '5', points: 100, badge: '無', squashClass: '預備組' },
    ];

    const groups = findDuplicateStudentGroups(list);
    expect(groups).toHaveLength(1);
    expect(groups[0].primary.id).toBe('d2');
    expect(groups[0].duplicates.map((d) => d.id)).toEqual(['d1']);
    expect(groups[0].mergedPatch.points).toBe(180);
    expect(groups[0].mergedPatch.badge).toBe('銀章');
    expect(groups[0].mergedPatch.phone).toBe('91112222');
    expect(groups[0].mergedPatch.squashClass).toBe('星期六加操班, 校隊A班');
    expect(findMatchingStudent(list, { name: '陳小明', class: '3A', classNo: '01' })?.id).toBe('d1');
  });

  it('generates recurring weekly schedule dates and skips holidays', () => {
    const dates = generateRecurringScheduleDates({
      dayOfWeek: '星期二',
      startDate: '2026-09-01',
      endDate: '2026-09-29',
      excludedDates: ['2026-09-15'],
    });
    expect(dates).toEqual(['2026-09-01', '2026-09-08', '2026-09-22', '2026-09-29']);
  });
});
