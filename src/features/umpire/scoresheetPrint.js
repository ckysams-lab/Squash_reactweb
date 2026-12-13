// src/features/umpire/scoresheetPrint.js — 正統 WSF 左右雙欄官方裁判簽名記分紙（A4 列印 / 存 PDF）

import { buildWsfTwoColumnByGame, computeLiveMatchStats, SHOT_TYPES } from './engine';

function esc(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function printWsfOfficialScoresheet({ match, clubName = '正覺壁球校隊' }) {
  if (!match) return false;
  const gamesByCol = buildWsfTwoColumnByGame(match.pointLog || []);
  const stats = computeLiveMatchStats(match.pointLog || []);

  const historyStr = (match.gameHistory || [])
    .map((g, i) => `G${i + 1}: ${g.p1}-${g.p2}`)
    .join('  |  ');

  const endReasonMap = {
    conduct_match: 'CM（違規判負）',
    retired: 'RET（傷退）',
    walkover: 'W/O（棄權）',
  };
  const endTag = match.endReason && endReasonMap[match.endReason] ? ` · ${endReasonMap[match.endReason]}` : '';

  const gameTablesHtml =
    gamesByCol.length === 0
      ? '<p style="text-align:center;color:#64748b;padding:20px 0;">尚無逐分記分紀錄</p>'
      : gamesByCol
          .map(
            (g) => `
        <div class="game-box">
          <div class="game-title">GAME ${g.gameNum}</div>
          <table class="wsf-table">
            <thead>
              <tr>
                <th style="width:36%">${esc(match.player1)}</th>
                <th style="width:28%">區 / 判罰</th>
                <th style="width:36%">${esc(match.player2)}</th>
              </tr>
            </thead>
            <tbody>
              ${g.rows
                .map(
                  (r) => `
                <tr class="${r.handOut ? 'handout-row' : ''}">
                  <td class="score-cell left">${r.leftScore !== '' ? `<strong>${r.leftScore}</strong>` : ''}${r.leftNote ? ` <span class="code">${esc(r.leftNote)}</span>` : ''}${r.scorer === 1 && r.shotLabel ? ` <span class="shot">${esc(r.shotLabel)}</span>` : ''}</td>
                  <td class="mid-cell">${r.handOut ? '<span class="ho">H</span> ' : ''}${r.serveSide ? `<span class="side">${esc(r.serveSide)}</span>` : ''}${r.code && !r.leftNote && !r.rightNote ? ` <span class="code">${esc(r.code)}</span>` : ''}</td>
                  <td class="score-cell right">${r.rightScore !== '' ? `<strong>${r.rightScore}</strong>` : ''}${r.rightNote ? ` <span class="code">${esc(r.rightNote)}</span>` : ''}${r.scorer === 2 && r.shotLabel ? ` <span class="shot">${esc(r.shotLabel)}</span>` : ''}</td>
                </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>`
          )
          .join('');

  const shotRowsHtml = SHOT_TYPES.map(
    (st) => `
    <tr>
      <td>${esc(st.label)} (${esc(st.en)})</td>
      <td class="num">${stats.p1.shots[st.id] || 0}</td>
      <td class="num">${stats.p2.shots[st.id] || 0}</td>
    </tr>`
  ).join('');

  const html = `<!doctype html>
<html lang="zh-Hant">
<head>
  <meta charset="utf-8" />
  <title>WSF 官方記分紙 — ${esc(match.player1)} vs ${esc(match.player2)}</title>
  <style>
    @page { size: A4; margin: 10mm; }
    * { box-sizing: border-box; }
    body { font-family: "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif; color: #0f172a; margin: 0; font-size: 11px; }
    .header { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 2px solid #0f172a; padding-bottom: 8px; margin-bottom: 10px; }
    .club { font-size: 10px; font-weight: 800; color: #1d4ed8; letter-spacing: 0.08em; text-transform: uppercase; }
    .title { font-size: 18px; font-weight: 900; margin: 2px 0 0; }
    .meta { text-align: right; font-size: 10px; color: #475569; line-height: 1.5; }
    .summary-bar { display: flex; justify-content: space-between; align-items: center; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 8px 12px; margin-bottom: 12px; }
    .players { font-size: 14px; font-weight: 900; }
    .games-score { font-size: 16px; font-weight: 900; color: #1d4ed8; }
    .games-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-bottom: 12px; }
    .game-box { border: 1px solid #cbd5e1; border-radius: 6px; overflow: hidden; page-break-inside: avoid; }
    .game-title { background: #0f172a; color: #ffffff; font-weight: 800; font-size: 10px; text-align: center; padding: 4px; letter-spacing: 0.1em; }
    .wsf-table { width: 100%; border-collapse: collapse; font-size: 10px; }
    .wsf-table th { background: #f1f5f9; border-bottom: 1px solid #cbd5e1; padding: 3px 4px; font-weight: 800; text-align: center; }
    .wsf-table td { border-bottom: 1px solid #e2e8f0; padding: 2.5px 4px; }
    .handout-row td { border-top: 1.5px solid #0f172a; }
    .score-cell { text-align: center; font-variant-numeric: tabular-nums; }
    .mid-cell { text-align: center; color: #475569; font-size: 9px; background: #f8fafc; border-left: 1px solid #e2e8f0; border-right: 1px solid #e2e8f0; }
    .ho { font-weight: 900; color: #b45309; }
    .side { font-weight: 800; color: #1d4ed8; }
    .code { font-weight: 900; color: #be123c; font-size: 9px; }
    .shot { font-size: 8.5px; color: #475569; background: #e2e8f0; border-radius: 3px; padding: 0 3px; }
    .stats-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 14px; page-break-inside: avoid; }
    .stat-table { width: 100%; border-collapse: collapse; border: 1px solid #cbd5e1; font-size: 10px; }
    .stat-table th { background: #f1f5f9; padding: 4px 6px; border-bottom: 1px solid #cbd5e1; text-align: left; }
    .stat-table td { padding: 3.5px 6px; border-bottom: 1px solid #e2e8f0; }
    .num { text-align: center; font-weight: 800; font-variant-numeric: tabular-nums; }
    .sigs { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-top: 12px; page-break-inside: avoid; }
    .sig-box { border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px; height: 54px; display: flex; flex-direction: column; justify-content: space-between; }
    .sig-label { font-size: 9px; font-weight: 800; color: #64748b; }
    .sig-line { border-bottom: 1px solid #94a3b8; }
    .legend { font-size: 9px; color: #64748b; margin-top: 8px; }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <div class="club">${esc(clubName)} · WSF OFFICIAL SCORESHEET</div>
      <div class="title">壁球官方裁判雙欄記分紙</div>
    </div>
    <div class="meta">
      <div>場地：${esc(match.court || 'Court 1')} &nbsp;|&nbsp; 賽制：Best of ${esc(match.bestOf || 3)}（${esc(match.format || 11)}分）</div>
      <div>列印日期：${new Date().toLocaleDateString('zh-HK')} ${new Date().toLocaleTimeString('zh-HK', { hour12: false })}</div>
    </div>
  </div>

  <div class="summary-bar">
    <div>
      <div class="players">${esc(match.player1)} &nbsp;VS&nbsp; ${esc(match.player2)}</div>
      <div style="font-size:10px;color:#475569;margin-top:2px;">逐局比分：${esc(historyStr || `進行中 (${match.score1}-${match.score2})`)}${esc(endTag)}</div>
    </div>
    <div class="games-score">局數 ${esc(match.games1 ?? 0)} - ${esc(match.games2 ?? 0)}</div>
  </div>

  <div class="games-grid">${gameTablesHtml}</div>

  <div class="stats-grid">
    <table class="stat-table">
      <thead><tr><th>技術統計</th><th class="num">${esc(match.player1)}</th><th class="num">${esc(match.player2)}</th></tr></thead>
      <tbody>
        <tr><td>致勝球 (Winners)</td><td class="num">${stats.p1.winners}</td><td class="num">${stats.p2.winners}</td></tr>
        <tr><td>非受迫失誤 (Errors)</td><td class="num">${stats.p1.errors}</td><td class="num">${stats.p2.errors}</td></tr>
        <tr><td>判罰得分 (Stroke)</td><td class="num">${stats.p1.strokes}</td><td class="num">${stats.p2.strokes}</td></tr>
        <tr><td>重打 / 不重打 (Let / No Let)</td><td class="num">${stats.p1.lets} / ${stats.p1.noLets}</td><td class="num">${stats.p2.lets} / ${stats.p2.noLets}</td></tr>
        <tr><td>最高連得分 (Max Streak)</td><td class="num">${stats.p1.maxStreak}</td><td class="num">${stats.p2.maxStreak}</td></tr>
        <tr><td>紀律處分 (Warnings / Cards)</td><td class="num">${stats.p1.warnings}</td><td class="num">${stats.p2.warnings}</td></tr>
      </tbody>
    </table>
    <table class="stat-table">
      <thead><tr><th>球路分佈 (Shot Breakdown)</th><th class="num">${esc(match.player1)}</th><th class="num">${esc(match.player2)}</th></tr></thead>
      <tbody>${shotRowsHtml}</tbody>
    </table>
  </div>

  <div class="sigs">
    <div class="sig-box"><span class="sig-label">主裁判簽名 (Referee)</span><div class="sig-line"></div></div>
    <div class="sig-box"><span class="sig-label">記分員簽名 (Marker)</span><div class="sig-line"></div></div>
    <div class="sig-box"><span class="sig-label">選手 A 確認 (${esc(match.player1)})</span><div class="sig-line"></div></div>
    <div class="sig-box"><span class="sig-label">選手 B 確認 (${esc(match.player2)})</span><div class="sig-line"></div></div>
  </div>

  <div class="legend">
    WSF 記號說明：R/L = 右/左發球區 ｜ H = Hand-out 換發球（粗分隔線）｜ L = Yes Let ｜ S = Stroke ｜ NL = No Let ｜ CW = Conduct Warning ｜ CS = Conduct Stroke ｜ CG = Conduct Game ｜ CM = Conduct Match ｜ RET = 傷退 ｜ W/O = 棄權
  </div>

  <script>window.onload = function () { window.print(); };</script>
</body>
</html>`;

  const win = window.open('', '_blank', 'width=960,height=760');
  if (!win) return false;
  win.document.open();
  win.document.write(html);
  win.document.close();
  return true;
}
