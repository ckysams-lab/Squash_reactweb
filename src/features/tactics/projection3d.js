// src/features/tactics/projection3d.js — 3D 立體透視玻璃壁球場投影引擎與學員落點熱區映射（純函式）

import { COURT_W, COURT_H } from './patterns';

export const VIEW3D_W = 220;
export const VIEW3D_H = 215;

// 牆面標準高度（對應 WSF 4.57m 前牆 Out Line、1.78m 發球線、0.48m Tin 板）
export const WALL_OUT_Z = 68;
export const WALL_SERVICE_Z = 27;
export const WALL_TIN_Z = 7.5;
export const BACK_WALL_Z = 30;

/**
 * 將 WSF 3D 座標 (x: 0..100, y: 0..152, z: 0..70) 投影至 PSA 後場轉播攝影機 2D 畫面座標 (px, py)
 * y = 0 為前牆，y = 152 為後牆；z = 0 為地板，z > 0 為離地高度
 */
export function projectCourt3D(x = 50, y = 85, z = 0) {
  const depth = Math.max(0, Math.min(1, y / COURT_H)); // 0 = 前牆, 1 = 後牆
  // 透視縮放：越靠近後牆（攝影機）寬度越寬
  const scale = 0.68 + depth * 0.44; // 前牆 0.68 ~ 後牆 1.12
  const halfWidth = 84 * scale;
  const centerX = VIEW3D_W / 2;

  const normX = (x - COURT_W / 2) / (COURT_W / 2); // -1 .. +1
  const px = centerX + normX * halfWidth;

  // 地板 Y 座標（前牆底線 y=78，後牆底線 y=202），z 高度向上偏移
  const floorY = 78 + Math.pow(depth, 0.92) * 124;
  const py = floorY - z * (0.95 * scale);

  return { x: +px.toFixed(2), y: +py.toFixed(2), scale: +scale.toFixed(3) };
}

/**
 * 3D 地板反投影：將使用者點擊／懸停在 3D SVG 地板上的座標 (px, py) 精準還原為 WSF 球場座標 (x: 0..100, y: 0..152)
 */
export function unprojectFloor3D(px = VIEW3D_W / 2, py = 140) {
  const depthPow = Math.max(0, Math.min(1, (py - 78) / 124));
  const depth = Math.pow(depthPow, 1 / 0.92);
  const scale = 0.68 + depth * 0.44;
  const halfWidth = 84 * scale;
  const normX = Math.max(-1, Math.min(1, (px - VIEW3D_W / 2) / halfWidth));

  return {
    x: Math.max(4, Math.min(96, Math.round((normX * 0.5 + 0.5) * COURT_W))),
    y: Math.max(8, Math.min(148, Math.round(depth * COURT_H))),
  };
}

/**
 * 計算 ballPath 折線實際撞擊前牆 (y <= 4) 時的累積路徑進度比例 (0..1)
 */
export function findFrontWallProgress(ballPath) {
  if (!Array.isArray(ballPath) || ballPath.length < 2) return null;
  const segLens = [];
  let total = 0;
  for (let i = 0; i < ballPath.length - 1; i += 1) {
    const d = Math.hypot(ballPath[i + 1].x - ballPath[i].x, ballPath[i + 1].y - ballPath[i].y);
    segLens.push(d);
    total += d;
  }
  if (total < 0.001) return null;

  let acc = 0;
  for (let i = 1; i < ballPath.length; i += 1) {
    acc += segLens[i - 1];
    if (ballPath[i].y <= 4) {
      return Math.max(0.08, Math.min(0.92, acc / total));
    }
  }
  return null;
}

/**
 * 依球路類型、飛行進度 t (0..1) 與實際 ballPath 計算真實 PSA 壁球 3D 物理高度 z (0..68，對應 0..4.57m)
 * 嚴格對齊實際撞牆時刻 tWall：起拍擊球 -> 精準撞擊前牆高度 -> 重力拋物線落地第一彈點 (z=0) -> 二次彈跳衰減
 */
export function computeBallZ(shotType = 'drive', t = 0, ballPath = null) {
  const c = Math.max(0, Math.min(1, t));

  // 各球路真實 WSF 物理參數（z=7.5 為 0.48m Tin、z=27 為 1.78m 發球線、z=68 為 4.57m Out Line）
  const profiles = {
    lob:        { z0: 5,  tWall: 0.28, zWall: 54,   arcBoost: 10,  bounceRatio: 0.78, zBounce2: 9.5 },
    drop:       { z0: 7,  tWall: 0.45, zWall: 10.5, arcBoost: 1.0, bounceRatio: 0.56, zBounce2: 3.0 },
    kill:       { z0: 11, tWall: 0.45, zWall: 9.2,  arcBoost: 0.8, bounceRatio: 0.55, zBounce2: 3.8 },
    tin:        { z0: 9,  tWall: 0.65, zWall: 4.2,  arcBoost: 0.2, bounceRatio: 0.55, zBounce2: 1.2 },
    boast:      { z0: 8,  tWall: 0.54, zWall: 14.5, arcBoost: 3.2, bounceRatio: 0.62, zBounce2: 4.5 },
    volley:     { z0: 24, tWall: 0.36, zWall: 18.5, arcBoost: 1.8, bounceRatio: 0.68, zBounce2: 7.2 },
    serve:      { z0: 14, tWall: 0.42, zWall: 37,   arcBoost: 4.5, bounceRatio: 0.74, zBounce2: 10.5 },
    crosscourt: { z0: 10, tWall: 0.42, zWall: 33,   arcBoost: 4.8, bounceRatio: 0.74, zBounce2: 11.0 },
    cross:      { z0: 10, tWall: 0.42, zWall: 33,   arcBoost: 4.8, bounceRatio: 0.74, zBounce2: 11.0 },
    drive:      { z0: 10, tWall: 0.44, zWall: 29,   arcBoost: 3.2, bounceRatio: 0.72, zBounce2: 10.0 },
  };
  const p = profiles[shotType] || profiles.drive;

  // 若提供 ballPath，以實際前牆撞擊距離比例作為 tWall，杜絕「還沒撞牆就下墜」的假物理
  const exactWallT = findFrontWallProgress(ballPath);
  const tWall = exactWallT ?? p.tWall;
  const tBounce = Math.min(0.96, tWall + (1 - tWall) * p.bounceRatio);

  // 階段 1：起拍 -> 精準撞擊前牆
  if (c <= tWall) {
    const u = c / Math.max(0.001, tWall);
    const base = p.z0 + (p.zWall - p.z0) * u;
    const lift = Math.sin(Math.PI * u) * (p.arcBoost * 0.35);
    return +Math.max(0.8, Math.min(64, base + lift)).toFixed(2);
  }

  // 階段 2：前牆反彈 -> 地板第一落點 (z = 0)
  if (c <= tBounce) {
    const u = (c - tWall) / Math.max(0.001, tBounce - tWall);
    const fall = p.zWall * (1 - u * u);
    const carry = Math.sin(Math.PI * u) * p.arcBoost;
    return +Math.max(0, Math.min(65, fall + carry)).toFixed(2);
  }

  // 階段 3：地板第一落點反彈 -> 二次彈跳衰減
  const u = (c - tBounce) / Math.max(0.001, 1 - tBounce);
  const bounceArc = Math.sin(Math.PI * u) * p.zBounce2;
  return +Math.max(0.5, bounceArc).toFixed(2);
}

/**
 * 產生高密度 3D 物理軌跡點陣列（含精準牆面轉折點，避免 3D 軌跡管過度平滑穿牆）
 */
export function buildDense3DBallTrail(ballPath, shotType = 'drive', progress = 1, samplePolylineFn = null, segments = 28) {
  if (!Array.isArray(ballPath) || ballPath.length < 2 || !samplePolylineFn || progress <= 0.005) return [];
  const wallT = findFrontWallProgress(ballPath);
  const ts = [];
  for (let i = 0; i <= segments; i += 1) {
    ts.push((i / segments) * progress);
  }
  if (wallT && wallT < progress) {
    ts.push(wallT);
    ts.sort((a, b) => a - b);
  }

  const pts = [];
  for (let i = 0; i < ts.length; i += 1) {
    if (i > 0 && Math.abs(ts[i] - ts[i - 1]) < 0.001) continue;
    const s = samplePolylineFn(ballPath, ts[i]);
    pts.push({
      x: s.x,
      y: s.y,
      z: computeBallZ(shotType, ts[i], ballPath),
    });
  }
  return pts;
}

const ZONE_TO_COURT_XY = {
  'Front-Left': { x: 18, y: 26, label: '前左' },
  'Front-Center': { x: 50, y: 26, label: '前中' },
  'Front-Right': { x: 82, y: 26, label: '前右' },
  'Mid-Left': { x: 18, y: 80, label: '中左' },
  'T-Zone': { x: 50, y: 85, label: 'T字位' },
  'Mid-Right': { x: 82, y: 80, label: '中右' },
  'Back-Left': { x: 18, y: 132, label: '後左' },
  'Back-Center': { x: 50, y: 132, label: '後中' },
  'Back-Right': { x: 82, y: 132, label: '後右' },
};

/**
 * 將資料庫 tactical_shots 彙整為特定學員的 9 宮格真實比賽落點熱區（致勝球 vs 失誤）
 */
export function buildPlayerHeatmap(tacticalShots = [], playerName = '') {
  if (!playerName || !Array.isArray(tacticalShots)) return [];
  const target = playerName.trim().toLowerCase();
  const buckets = {};

  tacticalShots.forEach((s) => {
    if (!s || String(s.player || '').trim().toLowerCase() !== target) return;
    const coord = ZONE_TO_COURT_XY[s.zone];
    if (!coord) return;
    if (!buckets[s.zone]) {
      buckets[s.zone] = { zone: s.zone, ...coord, winners: 0, errors: 0, neutral: 0, total: 0 };
    }
    buckets[s.zone].total += 1;
    if (s.shotResult === 'winner') buckets[s.zone].winners += 1;
    else if (s.shotResult === 'error') buckets[s.zone].errors += 1;
    else buckets[s.zone].neutral += 1;
  });

  return Object.values(buckets).sort((a, b) => b.total - a.total);
}
