// src/features/promotion/model.js — 小學年度升班與小六畢業升校友純函式模型
import { parseCsvRow } from '../../utils/helpers';

/** 解析香港小學班別（支援 1A、6B、P3C 等格式） */
export const parsePrimaryClass = (classStr) => {
  const raw = String(classStr || '').trim().toUpperCase();
  const match = raw.match(/^P?([1-6])\s*([A-Z]?)$/);
  if (!match) return { grade: null, section: '', raw };
  return {
    grade: parseInt(match[1], 10),
    section: match[2] || '',
    raw,
  };
};

/** 產生學生預設的畢業校友成就摘要 */
export const buildDefaultAlumniAchievement = (student) => {
  const parts = [];
  if (student.class) parts.push(`${student.class} 畢業生`);
  if (student.badge && student.badge !== '無') parts.push(`最高章別：${student.badge}`);
  const pts = Number(student.totalPoints ?? student.points) || 0;
  if (pts > 0) parts.push(`離隊積分：${pts}`);
  return parts.join(' · ') || '正覺壁球校隊畢業隊員';
};

/**
 * 產生年度升班與畢業預覽計劃（純函式，方便預覽與測試）。
 * @param {Array} students 現有隊員陣列
 * @param {Object} options { graduationYear, overrides }
 */
export const buildPromotionPlan = (students = [], options = {}) => {
  const graduationYear = String(options.graduationYear || new Date().getFullYear());
  const overrides = options.overrides || {};

  const items = students.map((student) => {
    const parsed = parsePrimaryClass(student.class);
    const override = overrides[student.id] || {};

    let action = override.action;
    if (!action) {
      if (parsed.grade === 6) action = 'graduate';
      else if (parsed.grade >= 1 && parsed.grade <= 5) action = 'promote';
      else action = 'retain';
    }

    const defaultNextClass =
      action === 'promote' && parsed.grade >= 1 && parsed.grade <= 5
        ? `${parsed.grade + 1}${parsed.section}`
        : student.class || '';

    const nextClass = (override.nextClass ?? defaultNextClass).trim().toUpperCase();
    const nextClassNo = String(override.nextClassNo ?? student.classNo ?? '').trim();
    const expectedAuthEmail =
      action === 'promote' && nextClass && nextClassNo
        ? `${nextClass.toLowerCase()}${nextClassNo}@bcklas.squash`
        : null;

    const authEmailChanged =
      Boolean(student.authEmail) &&
      Boolean(expectedAuthEmail) &&
      student.authEmail.toLowerCase() !== expectedAuthEmail;

    return {
      student,
      currentClass: student.class || '',
      currentClassNo: student.classNo || '',
      grade: parsed.grade,
      action, // 'promote' | 'graduate' | 'retain'
      nextClass: action === 'graduate' ? '畢業校友' : nextClass,
      nextClassNo: action === 'graduate' ? '' : nextClassNo,
      graduationYear,
      alumniAchievement: override.alumniAchievement || buildDefaultAlumniAchievement(student),
      authEmailChanged,
      expectedAuthEmail,
    };
  });

  const promoting = items.filter((i) => i.action === 'promote');
  const graduating = items.filter((i) => i.action === 'graduate');
  const retaining = items.filter((i) => i.action === 'retain');

  return {
    items,
    summary: {
      total: items.length,
      promotingCount: promoting.length,
      graduatingCount: graduating.length,
      retainingCount: retaining.length,
      authAttentionCount: promoting.filter((i) => i.authEmailChanged).length,
    },
  };
};

/**
 * 解析分班對照 CSV（格式：姓名,舊班別,新班別,新班號），回傳以 studentId 為鍵的 overrides Map
 */
export const parseReStreamingOverrides = (csvText, students = []) => {
  const lines = String(csvText || '')
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .filter((l) => l.trim() !== '');

  if (lines.length === 0) return { overrides: {}, matchedCount: 0, unmatchedNames: [] };

  const first = parseCsvRow(lines[0]).map((c) => c.trim().toLowerCase());
  const hasHeader = first.some((h) => h.includes('姓名') || h.includes('name') || h.includes('新班'));
  const dataLines = hasHeader ? lines.slice(1) : lines;

  const overrides = {};
  let matchedCount = 0;
  const unmatchedNames = [];

  dataLines.forEach((line) => {
    const [rawName, rawOldClass, rawNewClass, rawNewNo] = parseCsvRow(line);
    const name = (rawName || '').trim();
    const oldClass = (rawOldClass || '').trim().toUpperCase();
    const newClass = (rawNewClass || '').trim().toUpperCase();
    const newNo = (rawNewNo || '').trim();
    if (!name || !newClass) return;

    const match = students.find(
      (s) =>
        (s.name || '').trim() === name &&
        (!oldClass || (s.class || '').trim().toUpperCase() === oldClass)
    );

    if (match) {
      overrides[match.id] = {
        action: newClass === '畢業' || newClass === 'GRADUATE' ? 'graduate' : 'promote',
        nextClass: newClass,
        ...(newNo ? { nextClassNo: newNo } : {}),
      };
      matchedCount += 1;
    } else {
      unmatchedNames.push(name);
    }
  });

  return { overrides, matchedCount, unmatchedNames };
};
