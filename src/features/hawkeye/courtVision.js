// src/features/hawkeye/courtVision.js — 手機版 PSA 鷹眼核心演算法（純函式，可獨立單元測試）
// 1. 精準 2D 透視變換矩陣 (Homography 8x8 高斯消去法)：將手機影片任意角度的 4 個球場地板角映射到 WSF 100x152 (6.4m x 9.75m)
// 2. 實戰場地追蹤分析：計算真實跑動距離 (公尺)、T 點控制率 (%) 與 9 宮格熱區
// 3. SwingVision 級自動回合偵測：依畫面動態能量切出所有真實對打回合，過濾撿球與發呆死球時間

export const WSF_COURT_W_M = 6.4;
export const WSF_COURT_L_M = 9.75;
export const WSF_LOGICAL_W = 100;
export const WSF_LOGICAL_H = 152;
export const WSF_T_LOGICAL = { x: 50, y: 85 };

export const WSF_DST_CORNERS = [
  { x: 0, y: 0 },       // 1. 前左角 (Front-Left)
  { x: 100, y: 0 },     // 2. 前右角 (Front-Right)
  { x: 100, y: 152 },   // 3. 後右角 (Back-Right)
  { x: 0, y: 152 },     // 4. 後左角 (Back-Left)
];

/**
 * 以部分選主元高斯消去法求解 n×n 線性方程組 A*x = b
 */
function solveLinearSystem(A, b) {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);

  for (let col = 0; col < n; col += 1) {
    let pivotRow = col;
    for (let r = col + 1; r < n; r += 1) {
      if (Math.abs(M[r][col]) > Math.abs(M[pivotRow][col])) pivotRow = r;
    }
    if (Math.abs(M[pivotRow][col]) < 1e-10) return null;
    if (pivotRow !== col) {
      const tmp = M[col];
      M[col] = M[pivotRow];
      M[pivotRow] = tmp;
    }

    const pivot = M[col][col];
    for (let j = col; j <= n; j += 1) M[col][j] /= pivot;

    for (let r = 0; r < n; r += 1) {
      if (r === col) continue;
      const factor = M[r][col];
      for (let j = col; j <= n; j += 1) {
        M[r][j] -= factor * M[col][j];
      }
    }
  }
  return M.map((row) => row[n]);
}

/**
 * 計算由 4 個影片畫面點 src4 -> 4 個 WSF 球場座標點 dst4 的 3×3 透視變換矩陣 H (長度 9 陣列)
 */
export function computeHomographyMatrix(src4, dst4 = WSF_DST_CORNERS) {
  if (!Array.isArray(src4) || src4.length !== 4 || !Array.isArray(dst4) || dst4.length !== 4) {
    return null;
  }
  const A = [];
  const b = [];
  for (let i = 0; i < 4; i += 1) {
    const { x, y } = src4[i];
    const { x: u, y: v } = dst4[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
    b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
    b.push(v);
  }
  const h = solveLinearSystem(A, b);
  if (!h) return null;
  return [...h, 1];
}

/**
 * 使用 Homography 矩陣 H 將任意點 (x, y) 投影至目標座標空間
 */
export function projectPointHomography(H, x, y) {
  if (!H || H.length !== 9) return null;
  const w = H[6] * x + H[7] * y + H[8];
  if (Math.abs(w) < 1e-8) return null;
  const px = (H[0] * x + H[1] * y + H[2]) / w;
  const py = (H[3] * x + H[4] * y + H[5]) / w;
  return { x: +px.toFixed(2), y: +py.toFixed(2) };
}

/**
 * 將 WSF 邏輯座標差轉換為真實公尺距離
 */
export function logicalDistToMeters(a, b) {
  if (!a || !b) return 0;
  const dxM = ((a.x - b.x) / WSF_LOGICAL_W) * WSF_COURT_W_M;
  const dyM = ((a.y - b.y) / WSF_LOGICAL_H) * WSF_COURT_L_M;
  return Math.hypot(dxM, dyM);
}

/**
 * 彙整單一球員的真實鷹眼場地追蹤統計：
 * - distanceMeters: 累計跑動距離 (公尺)
 * - tControlPct: 距離 T 點 <= 1.85 公尺的佔比 (%)
 * - zones: 3×3 九宮格分佈百分比
 */
export function computePlayerCourtMetrics(points = []) {
  const valid = (points || []).filter(
    (p) => p && p.x >= -10 && p.x <= 110 && p.y >= -10 && p.y <= 162
  );
  if (valid.length === 0) {
    return {
      sampleCount: 0,
      distanceMeters: 0,
      tControlPct: 0,
      frontPct: 0,
      midPct: 0,
      backPct: 0,
      heatmapCells: Array.from({ length: 9 }, () => 0),
    };
  }

  let distM = 0;
  let nearT = 0;
  let front = 0;
  let mid = 0;
  let back = 0;
  const cells = Array.from({ length: 9 }, () => 0);

  for (let i = 0; i < valid.length; i += 1) {
    const pt = valid[i];
    if (i > 0) {
      const step = logicalDistToMeters(valid[i - 1], pt);
      // 過濾異常跳幀 (> 2.2m 單幀瞬移視為遮擋換人)
      if (step <= 2.2) distM += step;
    }
    if (logicalDistToMeters(pt, WSF_T_LOGICAL) <= 1.85) nearT += 1;

    const cx = Math.max(0, Math.min(2, Math.floor((Math.max(0, Math.min(99.9, pt.x)) / 100) * 3)));
    const cy = Math.max(0, Math.min(2, Math.floor((Math.max(0, Math.min(151.9, pt.y)) / 152) * 3)));
    cells[cy * 3 + cx] += 1;
    if (cy === 0) front += 1;
    else if (cy === 1) mid += 1;
    else back += 1;
  }

  const n = valid.length;
  return {
    sampleCount: n,
    distanceMeters: +distM.toFixed(1),
    tControlPct: Math.round((nearT / n) * 100),
    frontPct: Math.round((front / n) * 100),
    midPct: Math.round((mid / n) * 100),
    backPct: Math.round((back / n) * 100),
    heatmapCells: cells.map((c) => Math.round((c / n) * 100)),
  };
}

/**
 * SwingVision 級自動去死球・純精華回合切分引擎
 * 依時間軸畫面動態能量陣列 [{ tSec, energy }] 自動切出所有活躍對打回合
 */
export function detectActiveRallies(
  samples = [],
  { minDurationSec = 2.0, mergeGapSec = 1.6, padSec = 0.6, totalDurationSec = 0 } = {}
) {
  if (!Array.isArray(samples) || samples.length < 3) {
    return { rallies: [], activeSec: 0, deadTimeSavedPct: 0 };
  }

  // 以中位數＋動態係數自動適應不同場館光線與拍攝距離（避免寫死絕對門檻）
  const energies = samples.map((s) => Number(s.energy) || 0).sort((a, b) => a - b);
  const median = energies[Math.floor(energies.length * 0.5)] || 0;
  const p85 = energies[Math.floor(energies.length * 0.85)] || median;
  const threshold = Math.max(median * 1.35, median + (p85 - median) * 0.35, 2.5);

  const rawSegments = [];
  let inRally = false;
  let startT = 0;

  for (let i = 0; i < samples.length; i += 1) {
    const { tSec, energy } = samples[i];
    const active = energy >= threshold;
    if (active && !inRally) {
      inRally = true;
      startT = tSec;
    } else if (!active && inRally) {
      inRally = false;
      rawSegments.push({ start: startT, end: samples[i - 1].tSec });
    }
  }
  if (inRally) {
    rawSegments.push({ start: startT, end: samples[samples.length - 1].tSec });
  }

  // 合併相隔小於 mergeGapSec 的短停頓（例如高吊球瞬間或短暫停頓）
  const merged = [];
  rawSegments.forEach((seg) => {
    if (merged.length > 0 && seg.start - merged[merged.length - 1].end <= mergeGapSec) {
      merged[merged.length - 1].end = seg.end;
    } else {
      merged.push({ ...seg });
    }
  });

  const maxT = totalDurationSec || samples[samples.length - 1].tSec || 1;
  const rallies = merged
    .filter((s) => s.end - s.start >= minDurationSec)
    .map((s, idx) => {
      const start = +Math.max(0, s.start - padSec).toFixed(1);
      const end = +Math.min(maxT, s.end + padSec).toFixed(1);
      return {
        id: `rally_${idx + 1}`,
        index: idx + 1,
        start,
        end,
        duration: +(end - start).toFixed(1),
      };
    });

  const activeSec = +rallies.reduce((acc, r) => acc + r.duration, 0).toFixed(1);
  const deadTimeSavedPct = maxT > 0 ? Math.max(0, Math.min(95, Math.round(((maxT - activeSec) / maxT) * 100))) : 0;

  return { rallies, activeSec, deadTimeSavedPct };
}
