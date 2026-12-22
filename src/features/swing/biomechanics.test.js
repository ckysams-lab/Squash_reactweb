import { describe, it, expect } from 'vitest';
import {
  angleBetween3Points,
  smoothLandmarksEMA,
  analyzeSquashSwingFrame,
  summarizeSwingSession,
} from './biomechanics';

function makeMockPose(overrides = {}) {
  const pts = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0.95 }));
  pts[11] = { x: 0.44, y: 0.30, z: -0.12, visibility: 0.95 }; // 左肩
  pts[12] = { x: 0.54, y: 0.30, z: 0.12, visibility: 0.95 };  // 右肩 (3D 明顯側身)
  pts[14] = { x: 0.62, y: 0.32, z: 0.05, visibility: 0.95 };
  pts[16] = { x: 0.66, y: 0.22, z: 0.02, visibility: 0.95 };  // 右腕高過肩線
  pts[23] = { x: 0.45, y: 0.60, z: -0.05, visibility: 0.95 };
  pts[24] = { x: 0.53, y: 0.60, z: 0.05, visibility: 0.95 };
  pts[25] = { x: 0.42, y: 0.78, z: 0, visibility: 0.95 };
  pts[26] = { x: 0.64, y: 0.74, z: 0, visibility: 0.95 };     // 前腳弓箭步彎曲
  pts[27] = { x: 0.40, y: 0.95, z: 0, visibility: 0.95 };
  pts[28] = { x: 0.62, y: 0.94, z: 0, visibility: 0.95 };
  Object.entries(overrides).forEach(([idx, val]) => {
    pts[Number(idx)] = { visibility: 0.95, z: 0, ...val };
  });
  return pts;
}

describe('High-Precision Squash Swing Biomechanics Engine', () => {
  it('computes 90-degree and 180-degree joint angles accurately', () => {
    expect(angleBetween3Points({ x: 0, y: 1 }, { x: 0, y: 0 }, { x: 1, y: 0 })).toBe(90);
    expect(angleBetween3Points({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 })).toBe(180);
  });

  it('smooths noisy landmarks via EMA while keeping wrist responsive', () => {
    const prev = makeMockPose();
    const raw = makeMockPose({ 16: { x: 0.76, y: 0.22 } });
    const smoothed = smoothLandmarksEMA(prev, raw, 0.5);
    expect(smoothed[16].x).toBeGreaterThan(0.73); // 手腕高權重不延遲
    expect(smoothed[16].x).toBeLessThan(0.76);
  });

  it('scores a textbook side-on high-prep lunge swing and builds 3-phase breakdown', () => {
    const pose = makeMockPose();
    const res = analyzeSquashSwingFrame(pose, {
      handedness: 'right',
      shotMode: 'fh',
      prevWrist: { x: 0.50, y: 0.32 },
      dtMs: 33,
    });
    expect(res.prepStatus).toBe('good');
    expect(res.stanceStatus).toBe('good');
    expect(res.lungeStatus).toBe('good');
    expect(res.wristSpeed).toBeGreaterThan(4);

    const report = summarizeSwingSession([res], 'fh');
    expect(report.score).toBe(100);
    expect(report.grade).toBe('S');
    expect(report.phases.prepOk).toBe(true);
    expect(report.phases.followOk).toBe(true);
    expect(report.speedCurve).toHaveLength(1);
  });

  it('applies higher stance tolerance in volley mode compared to forehand drive', () => {
    const uprightVolleyPose = makeMockPose({
      26: { x: 0.58, y: 0.77 },
      28: { x: 0.54, y: 0.95 }, // 膝角 ~151°（落在截擊 120–162° 內，超出正手 92–138°）
    });
    const volleyRes = analyzeSquashSwingFrame(uprightVolleyPose, { handedness: 'right', shotMode: 'volley' });
    const driveRes = analyzeSquashSwingFrame(uprightVolleyPose, { handedness: 'right', shotMode: 'fh' });
    expect(volleyRes.lungeStatus).toBe('good');
    expect(driveRes.lungeStatus).not.toBe('good');
  });

  it('rejects heavily occluded low-confidence frames cleanly', () => {
    const badVisPose = makeMockPose({
      11: { x: 0.44, y: 0.3, visibility: 0.1 },
      12: { x: 0.54, y: 0.3, visibility: 0.1 },
      14: { x: 0.62, y: 0.32, visibility: 0.1 },
      16: { x: 0.66, y: 0.22, visibility: 0.1 },
    });
    expect(analyzeSquashSwingFrame(badVisPose)).toBeNull();
  });
});
