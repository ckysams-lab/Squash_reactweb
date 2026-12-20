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
 * 依球路類型與飛行進度 t (0..1) 估算真實 3D 離地高度 z
 */
export function computeBallZ(shotType = 'drive', t = 0) {
  const clamped = Math.max(0, Math.min(1, t));
  if (shotType === 'lob') {
    // 高吊球：高拋弧線最高達 z=58，越過對手頭頂
    return +(8 + Math.sin(Math.PI * clamped) * 52).toFixed(2);
  }
  if (shotType === 'drop' || shotType === 'kill') {
    // 放短與絕殺：低平貼近紅色 Tin（z=8~14）後迅速貼地
    return +(5 + Math.sin(Math.PI * clamped) * 9).toFixed(2);
  }
  if (shotType === 'boast') {
    // 側牆球：中段撞側牆再撞前牆，高度約 z=14~26
    return +(6 + Math.sin(Math.PI * clamped) * 19).toFixed(2);
  }
  if (shotType === 'volley') {
    // 截擊：高點起拍 (z=22)，平快壓向地板
    return +(22 * (1 - clamped) + 4 * clamped + Math.sin(Math.PI * clamped) * 8).toFixed(2);
  }
  // 標準直線／斜線：擊球撞中前牆 (z=26~32) 後平緩下墜
  return +(8 + Math.sin(Math.PI * clamped) * 24).toFixed(2);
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
