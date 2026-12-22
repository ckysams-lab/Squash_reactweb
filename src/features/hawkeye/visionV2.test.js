import { describe, it, expect } from 'vitest';
import { computeHomographyMatrix } from './courtVision';
import {
  buildMedianBackground,
  detectTwoPlayersFromForeground,
  detectAudioHitPeaksFromPcm,
  buildV2DeepAnalysis,
} from './visionV2';

describe('Hawk-Eye V2 Background Subtraction & Audio Hit Engine', () => {
  it('computes clean empty-court median background ignoring transient moving players', () => {
    const w = 4;
    const h = 4;
    const makeFrame = (r, g, b) => {
      const arr = new Uint8ClampedArray(w * h * 4);
      for (let i = 0; i < w * h; i += 1) {
        arr[i * 4] = r;
        arr[i * 4 + 1] = g;
        arr[i * 4 + 2] = b;
        arr[i * 4 + 3] = 255;
      }
      return arr;
    };
    const frames = [
      makeFrame(200, 200, 200),
      makeFrame(20, 20, 20), // moving player occluding
      makeFrame(200, 200, 200),
      makeFrame(200, 200, 200),
      makeFrame(198, 198, 198),
    ];
    const bg = buildMedianBackground(frames, w, h);
    expect(bg[0]).toBe(200);
    expect(bg[1]).toBe(200);
    expect(bg[2]).toBe(200);
  });

  it('detects two separate player silhouettes with feet projection and jersey RGB', () => {
    const w = 40;
    const h = 30;
    const bg = new Uint8ClampedArray(w * h * 3).fill(210);
    const rgba = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i += 1) {
      rgba[i * 4] = 210;
      rgba[i * 4 + 1] = 210;
      rgba[i * 4 + 2] = 210;
      rgba[i * 4 + 3] = 255;
    }

    const paintRect = (x0, y0, rw, rh, r, g, b) => {
      for (let y = y0; y < y0 + rh; y += 1) {
        for (let x = x0; x < x0 + rw; x += 1) {
          const idx = (y * w + x) * 4;
          rgba[idx] = r;
          rgba[idx + 1] = g;
          rgba[idx + 2] = b;
        }
      }
    };
    // 左方紫衣球員 (x=6..11, y=10..20) & 右方橘衣球員 (x=28..33, y=12..22)
    paintRect(6, 10, 5, 10, 110, 40, 210);
    paintRect(28, 12, 5, 10, 240, 110, 20);

    const corners = [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 1, y: 1 },
      { x: 0, y: 1 },
    ];
    const H = computeHomographyMatrix(corners);
    const { players } = detectTwoPlayersFromForeground({
      rgba,
      bgRgb: bg,
      width: w,
      height: h,
      corners,
      homographyH: H,
    });

    expect(players).toHaveLength(2);
    const sorted = [...players].sort((a, b) => a.pos.x - b.pos.x);
    expect(sorted[0].pos.x).toBeLessThan(35);
    expect(sorted[1].pos.x).toBeGreaterThan(60);
    expect(sorted[0].color.b).toBeGreaterThan(sorted[1].color.b); // purple has higher B
  });

  it('detects sharp percussive squash hit timestamps from PCM audio', () => {
    const sr = 8000;
    const pcm = new Float32Array(sr * 4);
    // 模擬兩聲清脆高頻擊球脈衝（t = 1.0s 與 t = 2.5s）
    const injectPop = (sec) => {
      const start = Math.round(sec * sr);
      for (let i = 0; i < 120; i += 1) {
        pcm[start + i] = (i % 2 === 0 ? 1 : -1) * 0.7 * Math.exp(-i / 35);
      }
    };
    injectPop(1.0);
    injectPop(2.5);

    const hits = detectAudioHitPeaksFromPcm(pcm, sr);
    expect(hits).toHaveLength(2);
    expect(Math.abs(hits[0] - 1.0)).toBeLessThan(0.08);
    expect(Math.abs(hits[1] - 2.5)).toBeLessThan(0.08);
  });

  it('reconstructs 3D shot trajectory aimed at the opponent actual next-hit position', () => {
    const frames = [
      { t: 0.8, p1: { x: 14, y: 144 }, p2: { x: 50, y: 84 } },
      { t: 1.0, p1: { x: 14, y: 144 }, p2: { x: 52, y: 80 } },
      { t: 1.6, p1: { x: 32, y: 132 }, p2: { x: 76, y: 40 } },
      { t: 2.2, p1: { x: 46, y: 92 }, p2: { x: 86, y: 20 } },
    ];
    const res = buildV2DeepAnalysis(frames, [1.0, 2.2]);
    expect(res.hitSource).toBe('audio');
    expect(res.shots).toHaveLength(2);
    expect(res.shots[0].hitter).toBe(1);
    expect(res.shots[0].shotType).toBe('Drop');
    expect(res.shots[0].bounce.y).toBeLessThan(52);
  });
});
