import { describe, it, expect } from 'vitest';
import {
  computeHomographyMatrix,
  projectPointHomography,
  computePlayerCourtMetrics,
  detectActiveRallies,
  applyKalman2DSmoothing,
  computeAdvancedSquashAnalytics,
  buildDemoHawkEyeTrack,
} from './courtVision';

describe('Mobile PSA Hawk-Eye Court Vision & Auto-Rally Engine', () => {
  it('computes exact projective Homography from trapezoid video corners to WSF 100x152 court', () => {
    // 模擬後牆玻璃攝影機看到的梯形地板：前牆較窄 (0.30..0.70, y=0.35)，後牆較寬 (0.10..0.90, y=0.90)
    const src = [
      { x: 0.30, y: 0.35 }, // 前左
      { x: 0.70, y: 0.35 }, // 前右
      { x: 0.90, y: 0.90 }, // 後右
      { x: 0.10, y: 0.90 }, // 後左
    ];
    const H = computeHomographyMatrix(src);
    expect(H).toHaveLength(9);

    // 驗證 4 個角落精準對應回 (0,0), (100,0), (100,152), (0,152)
    const fl = projectPointHomography(H, 0.30, 0.35);
    const br = projectPointHomography(H, 0.90, 0.90);
    expect(fl.x).toBeCloseTo(0, 1);
    expect(fl.y).toBeCloseTo(0, 1);
    expect(br.x).toBeCloseTo(100, 1);
    expect(br.y).toBeCloseTo(152, 1);

    // 驗證中線中點必落在 x = 50
    const mid = projectPointHomography(H, 0.50, 0.625);
    expect(mid.x).toBeCloseTo(50, 1);
    expect(mid.y).toBeGreaterThan(50);
    expect(mid.y).toBeLessThan(120);
  });

  it('computes real distance in meters, T-control %, and 9-zone heatmap', () => {
    const pts = [
      { x: 50, y: 85 }, // T 點
      { x: 50, y: 85 },
      { x: 50, y: 115 }, // 向後移動 ~1.92m
      { x: 50, y: 85 },  // 回到 T 點 ~1.92m
    ];
    const stats = computePlayerCourtMetrics(pts);
    expect(stats.tControlPct).toBe(75);
    expect(stats.distanceMeters).toBeGreaterThan(3.5);
    expect(stats.distanceMeters).toBeLessThan(4.2);
    expect(stats.heatmapCells[4]).toBe(75); // 中宮格 (T-Zone)
  });

  it('extracts active rallies and calculates dead-time saved percentage', () => {
    const samples = [];
    for (let t = 0; t <= 30; t += 0.5) {
      // 兩段活躍回合：4s..10s 與 20s..26s，其餘為撿球死球
      const active = (t >= 4 && t <= 10) || (t >= 20 && t <= 26);
      samples.push({ tSec: t, energy: active ? 22 : 1.5 });
    }
    const res = detectActiveRallies(samples, { totalDurationSec: 30 });
    expect(res.rallies).toHaveLength(2);
    expect(res.rallies[0].start).toBeLessThanOrEqual(4);
    expect(res.rallies[0].end).toBeGreaterThanOrEqual(10);
    expect(res.deadTimeSavedPct).toBeGreaterThan(40);
  });

  it('smooths trajectory jitter with 2D Kalman filter and computes Time-to-T & shot analytics', () => {
    const demo = buildDemoHawkEyeTrack();
    expect(demo.frames.length).toBeGreaterThan(50);
    expect(demo.shots.length).toBeGreaterThanOrEqual(5);

    const smoothed = applyKalman2DSmoothing([
      { t: 0, p1: { x: 50, y: 85 }, p2: { x: 20, y: 120 } },
      { t: 0.2, p1: { x: 52, y: 86 }, p2: { x: 22, y: 118 } },
      { t: 0.4, p1: { x: 95, y: 10 }, p2: { x: 24, y: 116 } }, // 模擬異常跳幀
    ]);
    // 卡爾曼阻尼應抑制單幀瞬移，不會直接跳到 x=95
    expect(smoothed[2].p1.x).toBeLessThan(85);

    const analytics = computeAdvancedSquashAnalytics(demo.frames, demo.shots);
    expect(analytics.p1.peakSpeedMs).toBeGreaterThan(0);
    expect(analytics.p1.shots.total).toBeGreaterThan(0);
    expect(analytics.p2.shots.total).toBeGreaterThan(0);
  });
});
