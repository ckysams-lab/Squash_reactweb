// src/features/accounts/utils.js — 學員帳號標準化、隨機 6 位數密碼產生與 CSV 匯出純函式

import { sanitizeCsvCell } from '../../utils/helpers';

export const STUDENT_EMAIL_DOMAIN = 'bcklas.squash';

/**
 * 產生加密安全的 6 位數隨機數字密碼（100000 ~ 999999）
 * 首位不為 0，避免匯出 CSV 用 Excel 開啟時前導零被自動截斷。
 */
export function generateRandomPin6() {
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.getRandomValues) {
    const arr = new Uint32Array(1);
    globalThis.crypto.getRandomValues(arr);
    const num = 100000 + (arr[0] % 900000);
    return String(num);
  }
  const num = 100000 + Math.floor(Math.random() * 900000);
  return String(num);
}

/**
 * 標準化班號（去除空白與數字前導零，例如 "01" -> "1"）
 */
export function normalizeClassNo(classNo) {
  const raw = String(classNo ?? '').trim();
  if (!raw) return '';
  if (/^\d+$/.test(raw)) {
    return String(parseInt(raw, 10));
  }
  return raw.toLowerCase();
}

/**
 * 依班別與班號建立標準學員登入信箱（供新建帳號與標準化比對）
 */
export function buildStudentAuthEmail(classStr, classNo) {
  const cls = String(classStr ?? '').trim().toLowerCase().replace(/\s+/g, '');
  const no = normalizeClassNo(classNo);
  if (!cls || !no) return '';
  return `${cls}${no}@${STUDENT_EMAIL_DOMAIN}`;
}

/**
 * 產生 login_directory 文件鍵值（例如 "4B", "05" -> "4b_5"），用於升班／重新分班後仍能以新班別學號登入。
 */
export function buildLoginDirectoryKey(classStr, classNo) {
  const cls = String(classStr ?? '').trim().toLowerCase().replace(/\s+/g, '');
  const no = normalizeClassNo(classNo);
  if (!cls || !no) return '';
  return `${cls}_${no}`;
}

/**
 * 登入時產生所有可能匹配的學員信箱候選（相容舊帳號 "01"、標準化 "1" 及同組升班前舊年級帳號）
 */
export function getCandidateStudentAuthEmails(classStr, classNo) {
  const cls = String(classStr ?? '').trim().toLowerCase().replace(/\s+/g, '');
  const rawNo = String(classNo ?? '').trim().toLowerCase();
  if (!cls || !rawNo) return [];

  const candidates = [];
  const add = (c, no) => {
    if (!c || !no) return;
    const email = `${c}${no}@${STUDENT_EMAIL_DOMAIN}`;
    if (!candidates.includes(email)) candidates.push(email);
  };

  // 1. 優先嘗試去前導零的標準格式（例如 6a1@bcklas.squash）
  const normalized = normalizeClassNo(rawNo);
  add(cls, normalized);
  // 2. 嘗試原始輸入（例如 6a01@bcklas.squash）
  add(cls, rawNo);
  // 3. 若為個位數字，也補嘗試兩位補零格式（相容舊資料）
  if (/^\d$/.test(normalized)) {
    add(cls, `0${normalized}`);
  }

  // 4. 升班後備相容：若為小二至小六（如 4a / p4a），自動向下相容舊年級同組同號（3a, 2a, 1a）
  const gradeMatch = cls.match(/^(p?)([2-6])([a-z]*)$/);
  if (gradeMatch) {
    const [, prefix, gradeStr, section] = gradeMatch;
    const grade = parseInt(gradeStr, 10);
    for (let g = grade - 1; g >= 1; g -= 1) {
      add(`${prefix}${g}${section}`, normalized);
      if (/^\d$/.test(normalized)) {
        add(`${prefix}${g}${section}`, `0${normalized}`);
      }
    }
  }
  return candidates;
}

/**
 * 產生匯出給教練派發的 CSV 內容（含 UTF-8 BOM 與公式注入防禦）
 */
export function buildCredentialsCsv(rows = []) {
  const header = ['姓名', '班別', '班號', '訓練班', '登入帳號', '初始6位數密碼', '建立狀態'];
  const lines = [
    header.map((h) => `"${sanitizeCsvCell(h)}"`).join(','),
    ...rows.map((r) =>
      [
        r.name || '',
        r.class || '',
        r.classNo ?? '',
        r.squashClass || '',
        r.authEmail || '',
        r.password || '',
        r.statusLabel || '',
      ]
        .map((cell) => `"${sanitizeCsvCell(cell).replace(/"/g, '""')}"`)
        .join(',')
    ),
  ];
  return `\uFEFF${lines.join('\r\n')}`;
}
