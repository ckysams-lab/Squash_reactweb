// src/features/competitions/entryExport.js — 學界／香港壁球總會賽事報名 CSV 與帶隊點名表純函式
import { sanitizeCsvCell } from '../../utils/helpers';
import { extractBirthYear } from '../classes/model';

/**
 * 依出生年份自動推算香港青少年壁球常見組別（U9 / U11 / U13 / U15 / U17 / U19）
 */
export function inferSquashAgeGroup(birthYear, refYear = new Date().getFullYear()) {
  const y = parseInt(String(birthYear || '').trim(), 10);
  if (Number.isNaN(y) || y < 2000 || y > refYear) return '待確認';
  const age = refYear - y;
  if (age <= 9) return 'U9';
  if (age <= 11) return 'U11';
  if (age <= 13) return 'U13';
  if (age <= 15) return 'U15';
  if (age <= 17) return 'U17';
  return 'U19';
}

/**
 * 將比賽已報名 RSVP 名單結合隊員檔案，整理成學界／港壁總報名資料列
 */
export function buildCompetitionEntryRows({ competition, rsvpList = [], students = [] }) {
  const byId = new Map((students || []).map((s) => [s.id, s]));
  const byName = new Map((students || []).map((s) => [String(s.name || '').trim(), s]));
  const compYear = parseInt(String(competition?.date || '').slice(0, 4), 10) || new Date().getFullYear();

  return (rsvpList || [])
    .map((r) => {
      const stu = byId.get(r.studentId) || byName.get(String(r.name || '').trim()) || null;
      const birthYear = stu ? extractBirthYear(stu.dob || stu.birthYear || stu.birthday || '') : '';
      const ageGroup = inferSquashAgeGroup(birthYear, compYear);
      return {
        name: stu?.name || r.name || '未命名',
        classStr: stu?.class || r.class || '',
        classNo: stu?.classNo ?? r.classNo ?? '',
        birthYear: birthYear || '未填寫',
        ageGroup,
        squashClass: stu?.squashClass || '',
        badge: stu?.badge || '無',
        points: Number(stu?.totalPoints ?? stu?.points) || 0,
        parentPhone: stu?.parentPhone || stu?.phone || '',
      };
    })
    .sort(
      (a, b) =>
        a.ageGroup.localeCompare(b.ageGroup) ||
        a.classStr.localeCompare(b.classStr) ||
        Number(a.classNo || 0) - Number(b.classNo || 0) ||
        a.name.localeCompare(b.name)
    );
}

/**
 * 產生可直接用 Excel 開啟的學界／港壁總比賽報名 CSV（含 UTF-8 BOM 與防公式注入）
 */
export function buildCompetitionEntryCsv({ competition, rsvpList = [], students = [] }) {
  const rows = buildCompetitionEntryRows({ competition, rsvpList, students });
  const header = ['賽事名稱', '比賽日期', '建議年齡組別', '隊員姓名', '班別', '學號', '出生年份', '校隊訓練班', '壁球章別', '校內積分', '緊急聯絡電話'];
  const lines = [
    header.map((h) => sanitizeCsvCell(h)).join(','),
    ...rows.map((r) =>
      [
        competition?.title || '',
        competition?.date || '',
        r.ageGroup,
        r.name,
        r.classStr,
        r.classNo,
        r.birthYear,
        r.squashClass,
        r.badge,
        r.points,
        r.parentPhone,
      ]
        .map(sanitizeCsvCell)
        .join(',')
    ),
  ];
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

/**
 * 開啟可列印的 A4「比賽日帶隊點名與組別確認表」
 */
export function printCompetitionEntrySheet({ competition, rsvpList = [], students = [] }) {
  if (typeof window === 'undefined') return false;
  const rows = buildCompetitionEntryRows({ competition, rsvpList, students });
  const esc = (s) =>
    String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

  const win = window.open('', '_blank', 'width=900,height=720');
  if (!win) return false;
  win.document.write(`<!DOCTYPE html>
<html lang="zh-Hant">
<head>
  <meta charset="utf-8" />
  <title>${esc(competition?.title || '壁球比賽')} — 帶隊點名與報名表</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Noto Sans TC", sans-serif; color: #0f172a; margin: 20px; }
    header { border-bottom: 2px solid #0f172a; padding-bottom: 10px; margin-bottom: 16px; display: flex; justify-content: space-between; align-items: baseline; }
    h1 { font-size: 18px; margin: 0; }
    .meta { font-size: 12px; color: #475569; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; }
    th, td { border: 1px solid #cbd5e1; padding: 7px 8px; text-align: left; }
    th { background: #f1f5f9; font-weight: 800; }
    .center { text-align: center; }
    @media print { body { margin: 10mm; } }
  </style>
</head>
<body>
  <header>
    <h1>🏆 ${esc(competition?.title || '校隊比賽')} — 報名與帶隊點名表</h1>
    <div class="meta">日期：${esc(competition?.date || 'TBD')}｜共 ${rows.length} 人</div>
  </header>
  <table>
    <thead>
      <tr>
        <th class="center" style="width:6%">#</th>
        <th class="center" style="width:10%">組別</th>
        <th style="width:18%">姓名</th>
        <th class="center" style="width:12%">班別/學號</th>
        <th class="center" style="width:10%">出生年</th>
        <th style="width:14%">章別</th>
        <th class="center" style="width:15%">去程點名</th>
        <th class="center" style="width:15%">回程點名</th>
      </tr>
    </thead>
    <tbody>
      ${rows
        .map(
          (r, i) => `<tr>
        <td class="center">${i + 1}</td>
        <td class="center"><b>${esc(r.ageGroup)}</b></td>
        <td><b>${esc(r.name)}</b></td>
        <td class="center">${esc(r.classStr)} ${esc(r.classNo)}</td>
        <td class="center">${esc(r.birthYear)}</td>
        <td>${esc(r.badge)}</td>
        <td class="center">☐</td>
        <td class="center">☐</td>
      </tr>`
        )
        .join('')}
    </tbody>
  </table>
  <script>window.onload = function () { window.print(); };</script>
</body>
</html>`);
  win.document.close();
  return true;
}
