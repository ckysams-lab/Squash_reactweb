import { describe, it, expect } from 'vitest';
import { angleBetween3Points, analyzeSquashSwingFrame, summarizeSwingSession } from './biomechanics';

function makeMockPose(overrides = {}) {
  const pts = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0 }));
  // 軀幹參考：肩 y=0.30, 髖 y=0.60 (torsoLen = 0.30)
  pts[11] = { x: 0.44, y: 0.30 }; // 左肩
  pts[12] = { x: 0.54, y: 0.30 }; // 右肩 (width=0.10 -> side-on!)
  pts[14] = { x: 0.62, y: 0.32 }; // 右肘
  pts[16] = { x: 0.66, y: 0.22 }; // 右腕（高過肩線）
  pts[23] = { x: 0.45, y: 0.60 }; // 左髖
  pts[24] = { x: 0.53, y: 0.60 }; // 右髖
  pts[25] = { x: 0.42, y: 0.78 }; // 左膝
  pts[26] = { x: 0.64, y: 0.74 }; // 右膝（前腳弓箭步彎曲）
  pts[27] = { x: 0.40, y: 0.95 }; // 左踝
  pts[28] = { x: 0.62, y: 0.94 }; // 右踝
  Object.entries(overrides).forEach(([idx, val]) => {
    pts[Number(idx)] = val;
  });
  return pts;
}

describe('Squash Swing Biomechanics Engine', () => {
  it('computes 90-degree and 180-degree joint angles accurately', () => {
    expect(angleBetween3Points({ x: 0, y: 1 }, { x: 0, y: 0 }, { x: 1, y: 0 })).toBe(90);
    expect(angleBetween3Points({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 })).toBe(180);
  });

  it('scores a textbook side-on high-prep lunge swing as good', () => {
    const pose = makeMockPose();
    const res = analyzeSquashSwingFrame(pose, {
      handedness: 'right',
      prevWrist: { x: 0.50, y: 0.32 },
      dtMs: 33,
    });
    expect(res.prepStatus).toBe('good');
    expect(res.stanceStatus).toBe('good');
    expect(res.lungeStatus).toBe('good');
    expect(res.wristSpeed).toBeGreaterThan(4);
  });

  it('flags upright square-on low-prep posture with actionable tips', () => {
    const badPose = makeMockPose({
      11: { x: 0.38, y: 0.30 },
      12: { x: 0.62, y: 0.30 }, // 正面站姿
      16: { x: 0.64, y: 0.50 }, // 持拍手低於肩線許多
      26: { x: 0.53, y: 0.78 },
      28: { x: 0.53, y: 0.96 }, // 膝蓋幾乎全直
    });
    const frame = analyzeSquashSwingFrame(badPose, { handedness: 'right' });
    expect(frame.prepStatus).toBe('bad');
    expect(frame.stanceStatus).toBe('bad');
    expect(frame.lungeStatus).toBe('bad');

    const report = summarizeSwingSession([frame]);
    expect(report.score).toBeLessThan(65);
    expect(report.tips.length).toBeGreaterThanOrEqual(3);
  });
});
