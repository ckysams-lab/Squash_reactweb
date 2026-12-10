import { describe, it, expect } from 'vitest';
import {
  parsePrimaryClass,
  buildPromotionPlan,
  parseReStreamingOverrides,
} from './model';

describe('promotion model', () => {
  it('parses primary school class strings accurately', () => {
    expect(parsePrimaryClass('1A')).toEqual({ grade: 1, section: 'A', raw: '1A' });
    expect(parsePrimaryClass('p5c')).toEqual({ grade: 5, section: 'C', raw: 'P5C' });
    expect(parsePrimaryClass('6D')).toEqual({ grade: 6, section: 'D', raw: '6D' });
    expect(parsePrimaryClass('特訓組').grade).toBeNull();
  });

  it('auto-promotes P1-P5 and graduates P6 to alumni', () => {
    const students = [
      { id: 's1', name: '陳一', class: '1A', classNo: '3', badge: '銅章', points: 120, authEmail: '1a3@bcklas.squash' },
      { id: 's2', name: '李五', class: '5B', classNo: '10', badge: '銀章', points: 240 },
      { id: 's3', name: '張六', class: '6A', classNo: '1', badge: '金章', points: 380 },
      { id: 's4', name: '王特', class: 'EXT', classNo: '0', badge: '無', points: 50 },
    ];

    const plan = buildPromotionPlan(students, { graduationYear: '2026' });
    expect(plan.summary).toEqual({
      total: 4,
      promotingCount: 2,
      graduatingCount: 1,
      retainingCount: 1,
      authAttentionCount: 1,
    });

    const p1 = plan.items.find((i) => i.student.id === 's1');
    expect(p1.action).toBe('promote');
    expect(p1.nextClass).toBe('2A');
    expect(p1.authEmailChanged).toBe(true);

    const p6 = plan.items.find((i) => i.student.id === 's3');
    expect(p6.action).toBe('graduate');
    expect(p6.graduationYear).toBe('2026');
    expect(p6.alumniAchievement).toContain('6A 畢業生');
    expect(p6.alumniAchievement).toContain('金章');
  });

  it('applies re-streaming CSV overrides cleanly', () => {
    const students = [
      { id: 's1', name: '陳小明', class: '3A', classNo: '5' },
      { id: 's2', name: '林美欣', class: '3B', classNo: '12' },
    ];
    const csv = '姓名,舊班別,新班別,新班號\n陳小明,3A,4C,08\n不存在,3A,4A,1';
    const { overrides, matchedCount, unmatchedNames } = parseReStreamingOverrides(csv, students);

    expect(matchedCount).toBe(1);
    expect(unmatchedNames).toEqual(['不存在']);
    expect(overrides.s1).toEqual({ action: 'promote', nextClass: '4C', nextClassNo: '08' });
  });
});
