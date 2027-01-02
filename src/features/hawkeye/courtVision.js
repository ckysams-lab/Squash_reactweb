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

/**
 * 依擊球瞬間雙方站位與揮拍速度，重建 Two Dots AI 風格 3D 前牆反彈球路與球種標籤
 */
export function reconstructShot3D({
  hitterPos,
  oppPos,
  isServe = false,
  wristSpeed = 0,
}) {
  const from = hitterPos || { x: 50, y: 95 };
  const opp = oppPos || { x: 50, y: 85 };

  // 依站位與發球盒判斷球種
  const inServiceBox =
    from.y >= 82 && from.y <= 116 && (from.x <= 28 || from.x >= 72);

  let shotType = 'Drive';
  let bounce = { x: from.x < 50 ? 12 : 88, y: 136 };
  let wallZ = 1.95;

  if (isServe || (inServiceBox && wristSpeed < 0.14)) {
    shotType = 'Serve';
    bounce = { x: from.x < 50 ? 86 : 14, y: 130 };
    wallZ = 2.85;
  } else if (from.y < 52) {
    shotType = 'Drop';
    bounce = { x: from.x < 50 ? 12 : 88, y: 26 };
    wallZ = 0.85;
  } else if (from.y >= 52 && from.y <= 92 && wristSpeed >= 0.15) {
    shotType = 'Volley';
    bounce = { x: opp.x < 50 ? 86 : 14, y: 126 };
    wallZ = 1.45;
  } else if (Math.abs(from.x - opp.x) > 32) {
    shotType = 'Cross-Court';
    bounce = { x: from.x < 50 ? 88 : 12, y: 132 };
    wallZ = 2.15;
  } else if (wristSpeed < 0.1) {
    shotType = 'Lob';
    bounce = { x: from.x < 50 ? 88 : 12, y: 140 };
    wallZ = 3.55;
  } else {
    shotType = 'Drive';
    bounce = { x: from.x < 50 ? 10 : 90, y: 138 };
    wallZ = 1.85;
  }

  // 嚴格鏡像反射公式求前牆精準撞擊點
  const dy1 = Math.max(1, from.y - 2);
  const dy2 = Math.max(1, bounce.y - 2);
  const wallX = Math.max(6, Math.min(94, (from.x * dy2 + bounce.x * dy1) / (dy1 + dy2)));

  return {
    id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    createdAt: typeof performance !== 'undefined' ? performance.now() : Date.now(),
    shotType,
    from: { x: from.x, y: from.y, z: shotType === 'Volley' ? 1.35 : 0.95 },
    wall: { x: wallX, y: 2, z: wallZ },
    bounce: { x: bounce.x, y: bounce.y, z: 0.06 },
  };
}

/**
 * 計算由 WSF 邏輯球場座標 (0..100, 0..152) 反向投影回影片畫面 (0..1, 0..1) 的逆向透視矩陣，
 * 用於在影片上即時疊加「短線、中線、左右發球格」紅線對齊網格！
 */
export function computeInverseHomographyMatrix(src4) {
  return computeHomographyMatrix(WSF_DST_CORNERS, src4);
}

/**
 * 取得標準 WSF 球場紅線線段（投影回影片後供教練拖曳 4 角精準對齊地板紅線）
 */
export function getProjectedCourtGridLines(invH) {
  if (!invH) return [];
  const rawSegments = [
    // 短線 Short Line
    [{ x: 0, y: 85 }, { x: 100, y: 85 }],
    // 中線 Half-Court Line
    [{ x: 50, y: 85 }, { x: 50, y: 152 }],
    // 左發球格
    [{ x: 0, y: 110 }, { x: 25, y: 110 }],
    [{ x: 25, y: 85 }, { x: 25, y: 110 }],
    // 右發球格
    [{ x: 75, y: 110 }, { x: 100, y: 110 }],
    [{ x: 75, y: 85 }, { x: 75, y: 110 }],
  ];
  return rawSegments
    .map(([a, b]) => {
      const pa = projectPointHomography(invH, a.x, a.y);
      const pb = projectPointHomography(invH, b.x, b.y);
      if (!pa || !pb) return null;
      return { x1: pa.x * 100, y1: pa.y * 100, x2: pb.x * 100, y2: pb.y * 100 };
    })
    .filter(Boolean);
}

/**
 * 結合「空間距離」與「球衣 RGB 顏色相似度」配對雙球員，防止在 T 點交叉換位時紫方與橘方互換 ID！
 */
export function matchPlayersWithJerseyColor(tracked = [], lastP1, lastP2, p1Color, p2Color) {
  const colorDist = (c1, c2) => {
    if (!c1 || !c2) return 0;
    return Math.hypot(c1.r - c2.r, c1.g - c2.g, c1.b - c2.b) / 442; // 0..1
  };
  const pairCost = (det, prevPos, refColor) => {
    const posCost = prevPos
      ? Math.hypot(det.pos.x - prevPos.x, det.pos.y - prevPos.y) / 60
      : 0;
    const colCost = det.color && refColor ? colorDist(det.color, refColor) * 2.2 : 0;
    return posCost + colCost;
  };

  if (tracked.length === 0) return { nextP1: null, nextP2: null };
  if (tracked.length === 1) {
    if (lastP1 || lastP2 || p1Color || p2Color) {
      const c1 = pairCost(tracked[0], lastP1, p1Color);
      const c2 = pairCost(tracked[0], lastP2, p2Color);
      return c1 <= c2 ? { nextP1: tracked[0], nextP2: null } : { nextP1: null, nextP2: tracked[0] };
    }
    return { nextP1: tracked[0], nextP2: null };
  }

  const [a, b] = tracked;
  if (lastP1 || lastP2 || p1Color || p2Color) {
    const keepCost = pairCost(a, lastP1, p1Color) + pairCost(b, lastP2, p2Color);
    const swapCost = pairCost(b, lastP1, p1Color) + pairCost(a, lastP2, p2Color);
    return keepCost <= swapCost ? { nextP1: a, nextP2: b } : { nextP1: b, nextP2: a };
  }
  return a.pos.x <= b.pos.x ? { nextP1: a, nextP2: b } : { nextP1: b, nextP2: a };
}

/**
 * 將兩幀之間的 13 點歸一化骨架關節做 60fps 線性插值，使 3D 真人動作自然流暢
 */
export function interpolatePose(poseA, poseB, frac = 0) {
  if (!Array.isArray(poseA) && !Array.isArray(poseB)) return null;
  if (!Array.isArray(poseA)) return poseB;
  if (!Array.isArray(poseB)) return poseA;
  const len = Math.max(poseA.length, poseB.length);
  const out = new Array(len);
  for (let i = 0; i < len; i += 1) {
    const a = poseA[i];
    const b = poseB[i];
    if (Array.isArray(a) && Array.isArray(b)) {
      out[i] = [a[0] + (b[0] - a[0]) * frac, a[1] + (b[1] - a[1]) * frac];
    } else {
      out[i] = a || b || null;
    }
  }
  return out;
}

/**
 * 將兩幀之間的真實 3D 壁球座標 [x, y, z] 做平滑插值（過濾過長漏檢間隔避免飛線）
 */
export function interpolateBall3D(ballA, ballB, frac = 0, dtSec = 0.1) {
  const toObj = (b) => {
    if (!b) return null;
    if (Array.isArray(b) && b.length >= 3) {
      return { x: Number(b[0]), y: Number(b[1]), z: Number(b[2]) };
    }
    if (typeof b === 'object' && Number.isFinite(b.x) && Number.isFinite(b.y)) {
      return { x: b.x, y: b.y, z: Number.isFinite(b.z) ? b.z : 0.6 };
    }
    return null;
  };
  const a = toObj(ballA);
  const b = toObj(ballB);
  if (a && b && dtSec <= 0.35) {
    return {
      x: a.x + (b.x - a.x) * frac,
      y: a.y + (b.y - a.y) * frac,
      z: a.z + (b.z - a.z) * frac,
    };
  }
  return frac < 0.5 ? a : b;
}

/**
 * 對預掃描時間軸做前後雙向平滑（Zero-Phase Bidirectional Smoothing）並依「真實壁球軌跡／對手下一拍真實接球位置」重建 3D 球路，
 * 同時嚴格過濾「發球前低手拍波落地」與「雙方靜止死球」誤判！
 */
export function buildDeepAnalysisFromTimeline(rawTimeline = []) {
  if (!Array.isArray(rawTimeline) || rawTimeline.length === 0) {
    return { frames: [], shots: [] };
  }

  // 1. 前向＋反向雙向平滑，消除抖動且不產生時間延遲
  const smoothSeries = (getter) => {
    const pts = rawTimeline.map(getter);
    const fwd = [];
    let prev = null;
    for (let i = 0; i < pts.length; i += 1) {
      const p = pts[i];
      if (p) {
        prev = prev ? { x: prev.x * 0.55 + p.x * 0.45, y: prev.y * 0.55 + p.y * 0.45 } : p;
        fwd.push(prev);
      } else {
        fwd.push(prev);
      }
    }
    const out = new Array(pts.length).fill(null);
    let next = null;
    for (let i = pts.length - 1; i >= 0; i -= 1) {
      const p = fwd[i];
      if (p) {
        next = next ? { x: next.x * 0.55 + p.x * 0.45, y: next.y * 0.55 + p.y * 0.45 } : p;
        out[i] = { x: +next.x.toFixed(2), y: +next.y.toFixed(2) };
      }
    }
    return out;
  };

  const p1Smooth = smoothSeries((f) => f.p1);
  const p2Smooth = smoothSeries((f) => f.p2);

  const frames = rawTimeline.map((f, i) => ({
    ...f,
    t: f.t,
    p1: p1Smooth[i],
    p2: p2Smooth[i],
    s1: f.s1 || 0,
    s2: f.s2 || 0,
  }));

  // 輔助函式：檢查某時刻之後 windowSec 內，雙方是否真有實戰跑動（過濾發球前原地拍地／死球）
  const hasActiveRallyMotionAfter = (startIdx, windowSec = 1.25) => {
    const startT = frames[startIdx]?.t || 0;
    const p1Start = frames[startIdx]?.p1;
    const p2Start = frames[startIdx]?.p2;
    let maxMoveM = 0;
    for (let j = startIdx + 1; j < frames.length; j += 1) {
      const fj = frames[j];
      if (fj.t - startT > windowSec) break;
      if (p1Start && fj.p1) maxMoveM = Math.max(maxMoveM, logicalDistToMeters(p1Start, fj.p1));
      if (p2Start && fj.p2) maxMoveM = Math.max(maxMoveM, logicalDistToMeters(p2Start, fj.p2));
    }
    return maxMoveM >= 1.15;
  };

  // 輔助函式：檢查某時刻之後 1.0 秒內，真實壁球是否真有飛向前牆（y <= 32）
  const hasRealBallFrontWallFlight = (startIdx) => {
    const startT = frames[startIdx]?.t || 0;
    let sawBall = false;
    let reachedFront = false;
    for (let j = startIdx; j < frames.length; j += 1) {
      const fj = frames[j];
      if (fj.t - startT > 1.05) break;
      const b = fj.b;
      if (Array.isArray(b) && b.length >= 3) {
        sawBall = true;
        if (b[1] <= 34) {
          reachedFront = true;
          break;
        }
      }
    }
    return { sawBall, reachedFront };
  };

  // 2. 尋找真實擊球時間點（局部峰值＋最小冷卻 0.95 秒＋發球前拍地嚴格過濾）
  const rawHits = [];
  const SWING_THRESH = 4.6;
  let lastHitT = -99;
  let lastHitter = null;

  for (let i = 1; i < frames.length - 1; i += 1) {
    const f = frames[i];
    if (f.t - lastHitT < 0.95) continue;
    const isP1Peak = f.s1 >= SWING_THRESH && f.s1 >= frames[i - 1].s1 && f.s1 >= frames[i + 1].s1;
    const isP2Peak = f.s2 >= SWING_THRESH && f.s2 >= frames[i - 1].s2 && f.s2 >= frames[i + 1].s2;
    if (!isP1Peak && !isP2Peak) continue;

    const hitter = isP1Peak && (!isP2Peak || f.s1 >= f.s2) ? 1 : 2;
    const peakSpeed = hitter === 1 ? f.s1 : f.s2;
    if (lastHitter === hitter && peakSpeed < SWING_THRESH * 1.45) continue;

    const fromPos = hitter === 1 ? f.p1 : f.p2;
    if (!fromPos) continue;

    // 過濾 1：發球前低手拍波落地（手腕低於髖部下緣且雙方沒有實戰跑動）
    const wristHeightRatio = hitter === 1 ? f.wh1 : f.wh2;
    const activeMotion = hasActiveRallyMotionAfter(i, 1.25);
    if (typeof wristHeightRatio === 'number' && wristHeightRatio < 0.50 && !activeMotion) {
      continue;
    }

    // 過濾 2：死球靜止過濾（若揮拍後 1.25 秒雙方完全沒跑動，且也沒有真實壁球飛向前牆，視為死球／熱身拍波）
    const ballFlight = hasRealBallFrontWallFlight(i);
    if (!activeMotion && !ballFlight.reachedFront) {
      continue;
    }
    // 若此段有偵測到真實壁球，但球完全留在中後場拍地沒飛向前牆，直接濾除假球路
    if (ballFlight.sawBall && !ballFlight.reachedFront) {
      continue;
    }

    rawHits.push({ idx: i, t: f.t, hitter, fromPos, speed: peakSpeed });
    lastHitT = f.t;
    lastHitter = hitter;
  }

  // 3. 依「真實壁球前牆撞擊點」與「下一拍對手真實接球位置」精準重建每一拍的 3D 球路與球種！
  const shots = rawHits.map((hit, k) => {
    const nextHit = rawHits[k + 1];
    let targetPos = null;

    if (nextHit && nextHit.hitter !== hit.hitter && nextHit.t - hit.t <= 3.5) {
      targetPos = nextHit.fromPos;
    } else {
      const lookFrame = frames.find((fr) => fr.t >= hit.t + 0.85) || frames[frames.length - 1];
      targetPos = hit.hitter === 1 ? lookFrame?.p2 : lookFrame?.p1;
    }

    // 嘗試從真實壁球偵測中找出此拍最貼近前牆的撞擊高度與橫向位置
    let realWallBall = null;
    for (let j = hit.idx; j < frames.length; j += 1) {
      const fj = frames[j];
      if (fj.t - hit.t > 1.1) break;
      if (Array.isArray(fj.b) && fj.b.length >= 3 && fj.b[1] <= 24) {
        if (!realWallBall || fj.b[1] < realWallBall[1]) {
          realWallBall = fj.b;
        }
      }
    }

    const from = hit.fromPos;
    const bounce = targetPos || { x: from.x < 50 ? 14 : 86, y: 132 };
    const isServe = k === 0 && from.y >= 80 && from.y <= 118 && (from.x <= 30 || from.x >= 70);

    let shotType = 'Drive';
    let wallZ = realWallBall ? Math.max(0.55, Math.min(4.3, realWallBall[2])) : 1.9;
    if (isServe) {
      shotType = 'Serve';
      if (!realWallBall) wallZ = 2.85;
    } else if (bounce.y < 52 || (realWallBall && realWallBall[2] < 1.05)) {
      shotType = 'Drop';
      if (!realWallBall) wallZ = 0.85;
    } else if (Math.abs(from.x - bounce.x) > 34) {
      shotType = 'Cross-Court';
      if (!realWallBall) wallZ = 2.15;
    } else if (from.y >= 52 && from.y <= 92 && hit.speed >= 6.5) {
      shotType = 'Volley';
      if (!realWallBall) wallZ = 1.45;
    } else if ((realWallBall && realWallBall[2] > 3.1) || (bounce.y > 125 && hit.speed < 5.5)) {
      shotType = 'Lob';
      if (!realWallBall) wallZ = 3.45;
    }

    const dy1 = Math.max(1, from.y - 2);
    const dy2 = Math.max(1, bounce.y - 2);
    const fallbackWallX = Math.max(6, Math.min(94, (from.x * dy2 + bounce.x * dy1) / (dy1 + dy2)));
    const wallX = realWallBall ? Math.max(4, Math.min(96, realWallBall[0])) : fallbackWallX;

    return {
      id: `deep_${k}_${Math.round(hit.t * 100)}`,
      t: hit.t,
      endT: nextHit ? Math.min(hit.t + 1.8, nextHit.t) : hit.t + 1.6,
      hitter: hit.hitter,
      shotType,
      from: { x: from.x, y: from.y, z: shotType === 'Volley' ? 1.35 : 0.95 },
      wall: { x: wallX, y: 2, z: wallZ },
      bounce: { x: bounce.x, y: bounce.y, z: 0.06 },
    };
  });

  return { frames, shots };
}

/**
 * 借鏡 kalman-filter：輕量常速度 2D 卡爾曼濾波器，針對球員座標時間軸平滑去噪並過濾遮擋瞬移
 */
export function applyKalman2DSmoothing(frames = [], { processNoise = 0.35, measurementNoise = 1.6 } = {}) {
  if (!Array.isArray(frames) || frames.length < 2) return frames || [];

  const filterSeries = (getter) => {
    let x = null;
    let y = null;
    let vx = 0;
    let vy = 0;
    let pPos = 1;
    let lastT = null;

    return frames.map((f) => {
      const obs = getter(f);
      const t = Number(f?.t) || 0;
      if (!obs || !Number.isFinite(obs.x) || !Number.isFinite(obs.y)) {
        return x !== null ? { x: +x.toFixed(2), y: +y.toFixed(2) } : null;
      }
      if (x === null) {
        x = obs.x;
        y = obs.y;
        lastT = t;
        return { x: +x.toFixed(2), y: +y.toFixed(2) };
      }

      const dt = Math.max(0.016, Math.min(0.5, t - (lastT ?? t)));
      lastT = t;

      // 1. 預測步（依上一幀速度推估目前慣性位置）
      const predX = x + vx * dt;
      const predY = y + vy * dt;
      const predP = pPos + processNoise * dt;

      // 2. 異常瞬移阻尼（若單幀跳動 > 2.4m，降低觀測權重以防遮擋誤跳）
      const jumpM = logicalDistToMeters({ x: predX, y: predY }, obs);
      const effectiveR = jumpM > 2.4 ? measurementNoise * 6 : measurementNoise;

      // 3. 卡爾曼增益與更新步
      const K = predP / (predP + effectiveR);
      const nextX = predX + K * (obs.x - predX);
      const nextY = predY + K * (obs.y - predY);
      vx = vx * 0.55 + ((nextX - x) / dt) * 0.45;
      vy = vy * 0.55 + ((nextY - y) / dt) * 0.45;
      x = Math.max(-5, Math.min(105, nextX));
      y = Math.max(-5, Math.min(157, nextY));
      pPos = (1 - K) * predP;

      return { x: +x.toFixed(2), y: +y.toFixed(2) };
    });
  };

  const p1Filtered = filterSeries((f) => f.p1);
  const p2Filtered = filterSeries((f) => f.p2);

  return frames.map((f, idx) => ({
    ...f,
    p1: p1Filtered[idx],
    p2: p2Filtered[idx],
  }));
}

/**
 * 借鏡 Cross-Court-Analytics / Squash-Video-Analysis-Project：
 * 計算壁球專屬進階戰術指標（平均回 T 點時間、最高衝刺速度 m/s、球種分佈統計）
 */
export function computeAdvancedSquashAnalytics(frames = [], shots = []) {
  const safeFrames = Array.isArray(frames) ? frames : [];
  const safeShots = Array.isArray(shots) ? shots : [];

  const computeMovementSpeed = (getter) => {
    let peakSpeed = 0;
    let totalDist = 0;
    let totalDt = 0;

    for (let i = 1; i < safeFrames.length; i += 1) {
      const prev = getter(safeFrames[i - 1]);
      const curr = getter(safeFrames[i]);
      const dt = (Number(safeFrames[i].t) || 0) - (Number(safeFrames[i - 1].t) || 0);
      if (!prev || !curr || dt <= 0.02 || dt > 1.0) continue;
      const dist = logicalDistToMeters(prev, curr);
      const speed = dist / dt;
      // 人類壁球場內合理衝刺上限約 7.5 m/s，過濾異常跳幀
      if (speed <= 7.5) {
        totalDist += dist;
        totalDt += dt;
        if (speed > peakSpeed) peakSpeed = speed;
      }
    }

    return {
      peakSpeedMs: +peakSpeed.toFixed(1),
      avgSpeedMs: totalDt > 0 ? +(totalDist / totalDt).toFixed(1) : 0,
    };
  };

  const computeAvgTimeToT = (playerNum) => {
    const getter = playerNum === 1 ? (f) => f.p1 : (f) => f.p2;
    const playerShots = safeShots.filter((s) => Number(s.hitter) === playerNum);
    const recoveries = [];

    playerShots.forEach((shot) => {
      const hitT = Number(shot.t) || 0;
      // 擊球後 4 秒內尋找第一次回到距 T 點 <= 1.85m 的時間差
      for (let i = 0; i < safeFrames.length; i += 1) {
        const f = safeFrames[i];
        const ft = Number(f.t) || 0;
        if (ft <= hitT + 0.15) continue;
        if (ft > hitT + 4.0) break;
        const pos = getter(f);
        if (pos && logicalDistToMeters(pos, WSF_T_LOGICAL) <= 1.85) {
          recoveries.push(ft - hitT);
          break;
        }
      }
    });

    if (recoveries.length === 0) return null;
    const avg = recoveries.reduce((a, b) => a + b, 0) / recoveries.length;
    return +avg.toFixed(2);
  };

  const computeShotBreakdown = (playerNum) => {
    const counts = { Drive: 0, 'Cross-Court': 0, Drop: 0, Volley: 0, Lob: 0, Serve: 0 };
    let total = 0;
    safeShots.forEach((s) => {
      if (Number(s.hitter) !== playerNum) return;
      const key = counts[s.shotType] !== undefined ? s.shotType : 'Drive';
      counts[key] += 1;
      total += 1;
    });
    return { total, counts };
  };

  return {
    p1: {
      ...computeMovementSpeed((f) => f.p1),
      avgTimeToTSec: computeAvgTimeToT(1),
      shots: computeShotBreakdown(1),
    },
    p2: {
      ...computeMovementSpeed((f) => f.p2),
      avgTimeToTSec: computeAvgTimeToT(2),
      shots: computeShotBreakdown(2),
    },
  };
}

/**
 * 產生一段 18 秒真實感壁球對打示範時間軸（供教練無須先跑 Colab 即可即時示範 3D 球場＋高斯熱力圖＋戰術指標）
 */
export function buildDemoHawkEyeTrack() {
  const frames = [];
  const dt = 0.2;
  for (let i = 0; i <= 90; i += 1) {
    const t = +(i * dt).toFixed(2);
    const phase = t * 1.15;
    // P1 偏重 T 點主導與前場小球壓迫；P2 偏重後場防守救球
    const p1 = {
      x: +(50 + Math.sin(phase) * 28 + Math.cos(phase * 0.5) * 8).toFixed(2),
      y: +(78 + Math.cos(phase * 1.3) * 32).toFixed(2),
    };
    const p2 = {
      x: +(50 - Math.sin(phase * 0.95) * 34).toFixed(2),
      y: +(102 + Math.sin(phase * 1.2) * 34).toFixed(2),
    };
    frames.push({ t, p1, p2 });
  }

  const shots = [
    { id: 'demo_1', t: 0.6, endT: 2.2, hitter: 1, shotType: 'Serve', from: { x: 82, y: 98, z: 1.0 }, wall: { x: 46, y: 2, z: 2.8 }, bounce: { x: 14, y: 132, z: 0.06 } },
    { id: 'demo_2', t: 2.3, endT: 4.0, hitter: 2, shotType: 'Drive', from: { x: 16, y: 134, z: 0.9 }, wall: { x: 13, y: 2, z: 1.85 }, bounce: { x: 12, y: 136, z: 0.06 } },
    { id: 'demo_3', t: 4.2, endT: 5.8, hitter: 1, shotType: 'Volley', from: { x: 22, y: 80, z: 1.35 }, wall: { x: 54, y: 2, z: 1.4 }, bounce: { x: 86, y: 128, z: 0.06 } },
    { id: 'demo_4', t: 6.0, endT: 7.7, hitter: 2, shotType: 'Cross-Court', from: { x: 84, y: 128, z: 0.95 }, wall: { x: 48, y: 2, z: 2.15 }, bounce: { x: 16, y: 126, z: 0.06 } },
    { id: 'demo_5', t: 8.0, endT: 9.6, hitter: 1, shotType: 'Drop', from: { x: 24, y: 58, z: 0.9 }, wall: { x: 18, y: 2, z: 0.8 }, bounce: { x: 14, y: 24, z: 0.06 } },
    { id: 'demo_6', t: 9.8, endT: 11.8, hitter: 2, shotType: 'Lob', from: { x: 18, y: 28, z: 0.85 }, wall: { x: 52, y: 2, z: 3.5 }, bounce: { x: 86, y: 142, z: 0.06 } },
    { id: 'demo_7', t: 12.1, endT: 13.8, hitter: 1, shotType: 'Drive', from: { x: 86, y: 138, z: 0.95 }, wall: { x: 88, y: 2, z: 1.85 }, bounce: { x: 88, y: 136, z: 0.06 } },
    { id: 'demo_8', t: 14.2, endT: 16.0, hitter: 2, shotType: 'Drive', from: { x: 86, y: 132, z: 0.95 }, wall: { x: 84, y: 2, z: 1.9 }, bounce: { x: 82, y: 128, z: 0.06 } },
    { id: 'demo_9', t: 16.2, endT: 17.8, hitter: 1, shotType: 'Drop', from: { x: 74, y: 66, z: 1.1 }, wall: { x: 82, y: 2, z: 0.78 }, bounce: { x: 86, y: 22, z: 0.06 } },
  ];

  return {
    frames: applyKalman2DSmoothing(frames),
    shots,
    sourceLabel: 'PSA 示範比賽數據 (Demo)',
  };
}
