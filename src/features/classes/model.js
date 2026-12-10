// src/features/classes/model.js — 全校學生名冊匯入與訓練班編班純函式模型
import { parseCsvRow, sanitizeCsvCell } from '../../utils/helpers';

/** 正規化班別（例如 " 6a " -> "6A"） */
export const normalizeClass = (value) => String(value || '').trim().toUpperCase();

/** 正規化班號（去除多餘空白與前導零，例如 "01" -> "1"） */
export const normalizeClassNo = (value) => {
  const trimmed = String(value || '').trim();
  if (!trimmed) return '';
  if (/^\d+$/.test(trimmed)) return String(parseInt(trimmed, 10));
  return trimmed;
};

/** 產生學生唯一去重鍵（班別 + 班號 + 姓名） */
export const getStudentIdentityKey = (student) => {
  const cls = normalizeClass(student?.class);
  const no = normalizeClassNo(student?.classNo);
  const name = String(student?.name || '').trim();
  return `${cls}#${no}#${name}`;
};

/** 將 squashClass 字串解析為陣列（支援逗號、頓號、斜線分隔） */
export const parseSquashClasses = (squashClassStr) => {
  if (!squashClassStr) return [];
  return String(squashClassStr)
    .split(/[,，、/]/)
    .map((s) => s.trim())
    .filter(Boolean);
};

/** 將訓練班陣列序列化回 squashClass 字串（去重） */
export const formatSquashClasses = (classList) => {
  const unique = [...new Set((classList || []).map((s) => String(s || '').trim()).filter(Boolean))];
  return unique.join(', ');
};

/** 判斷學生是否屬於指定訓練班 */
export const isStudentInTrainingClass = (student, className) => {
  if (!student || !className) return false;
  return parseSquashClasses(student.squashClass).includes(className.trim());
};

/** 智慧偵測全校學生名單 CSV 欄位並解析 */
export const parseMasterStudentCsv = (csvText) => {
  const lines = String(csvText || '')
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .filter((line) => line.trim() !== '');

  if (lines.length === 0) return [];

  const firstCols = parseCsvRow(lines[0]).map((c) => c.trim().toLowerCase());
  const hasHeader = firstCols.some((c) =>
    ['姓名', 'name', '學生姓名', '班別', 'class', '班號', 'classno', 'no'].some((k) => c.includes(k))
  );

  const findCol = (keywords, fallbackIdx) => {
    if (!hasHeader) return fallbackIdx;
    const idx = firstCols.findIndex((h) => keywords.some((k) => h === k || h.includes(k)));
    return idx >= 0 ? idx : -1;
  };

  const colName = findCol(['姓名', '學生姓名', 'name'], 0);
  const colClass = findCol(['班別', '班級', 'class'], 1);
  const colClassNo = findCol(['班號', '學號', 'classno', 'class no', 'no'], 2);
  const colGender = findCol(['性別', 'gender', 'sex'], 3);
  const colDob = findCol(['出生日期', '生日', 'dob', 'birth'], 4);
  const colPhone = findCol(['電話', '聯絡電話', '家長電話', 'phone', 'tel'], 5);
  const colParent = findCol(['家長', '監護人', 'parent', 'guardian'], 6);

  const dataLines = hasHeader ? lines.slice(1) : lines;
  const parsed = [];

  dataLines.forEach((line) => {
    const cols = parseCsvRow(line);
    const name = (colName >= 0 ? cols[colName] : cols[0] || '').trim();
    if (!name || name === '姓名' || name.toLowerCase() === 'name') return;

    const cls = normalizeClass(colClass >= 0 ? cols[colClass] : cols[1]);
    const classNo = normalizeClassNo(colClassNo >= 0 ? cols[colClassNo] : cols[2]);
    const gender = (colGender >= 0 ? cols[colGender] : '').trim();
    const dob = (colDob >= 0 ? cols[colDob] : '').trim();
    const phone = (colPhone >= 0 ? cols[colPhone] : '').trim();
    const parentName = (colParent >= 0 ? cols[colParent] : '').trim();

    parsed.push({
      name,
      class: cls || '1A',
      classNo: classNo || '0',
      gender,
      dob,
      phone,
      parentName,
    });
  });

  return parsed;
};

/** 比對既有全校名冊與新匯入資料，回傳需新增與需更新的清單 */
export const mergeMasterStudents = (existingList = [], parsedRows = []) => {
  const existingMap = new Map();
  existingList.forEach((item) => {
    existingMap.set(getStudentIdentityKey(item), item);
  });

  const seenInBatch = new Set();
  const toCreate = [];
  const toUpdate = [];
  let skipped = 0;

  parsedRows.forEach((row) => {
    const key = getStudentIdentityKey(row);
    if (seenInBatch.has(key)) {
      skipped += 1;
      return;
    }
    seenInBatch.add(key);

    const existing = existingMap.get(key);
    if (existing) {
      const patch = {};
      if (row.gender && row.gender !== existing.gender) patch.gender = row.gender;
      if (row.dob && row.dob !== existing.dob) patch.dob = row.dob;
      if (row.phone && row.phone !== existing.phone) patch.phone = row.phone;
      if (row.parentName && row.parentName !== existing.parentName) patch.parentName = row.parentName;
      if (Object.keys(patch).length > 0) {
        toUpdate.push({ id: existing.id, patch });
      } else {
        skipped += 1;
      }
    } else {
      toCreate.push(row);
    }
  });

  return { toCreate, toUpdate, skipped };
};

/**
 * 計算編班儲存時，需要同步更新 squashClass 的學員變更清單。
 * 確保同時支援一名學生報讀多個訓練班。
 */
export const computeClassRosterSync = ({ className, selectedStudentIds = [], allStudents = [] }) => {
  const targetName = String(className || '').trim();
  if (!targetName) return [];

  const selectedSet = new Set(selectedStudentIds);
  const updates = [];

  allStudents.forEach((student) => {
    const currentClasses = parseSquashClasses(student.squashClass);
    const hasClass = currentClasses.includes(targetName);
    const shouldHaveClass = selectedSet.has(student.id);

    if (shouldHaveClass && !hasClass) {
      updates.push({
        studentId: student.id,
        nextSquashClass: formatSquashClasses([...currentClasses, targetName]),
      });
    } else if (!shouldHaveClass && hasClass) {
      updates.push({
        studentId: student.id,
        nextSquashClass: formatSquashClasses(currentClasses.filter((c) => c !== targetName)),
      });
    }
  });

  return updates;
};

/** 匯出指定訓練班名單 CSV（含防公式注入保護） */
export const buildClassRosterCsv = (trainingClass, members = []) => {
  const header = ['訓練班', '班別', '班號', '姓名', '章別', '聯絡電話', '家長姓名'];
  const sorted = [...members].sort(
    (a, b) => (a.class || '').localeCompare(b.class || '') || Number(a.classNo || 0) - Number(b.classNo || 0)
  );
  const rows = sorted.map((m) =>
    [
      trainingClass?.name || '',
      m.class || '',
      m.classNo || '',
      m.name || '',
      m.badge || '無',
      m.phone || '',
      m.parentName || '',
    ]
      .map(sanitizeCsvCell)
      .join(',')
  );
  return `\uFEFF${header.join(',')}\n${rows.join('\n')}\n`;
};
