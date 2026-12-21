// src/features/tactics/videoExport.js — 瀏覽器原生 Offscreen Canvas + MediaRecorder 錄製匯出戰術動畫短片 (.webm)

import {
  COURT_W,
  COURT_H,
  SHORT_LINE_Y,
  T_POINT,
  SHOT_STYLE_META,
  interpolateRallyFrame,
  getStepDurationMs,
  buildSmoothCurvePoints,
} from './patterns';
import {
  VIEW3D_W,
  VIEW3D_H,
  WALL_OUT_Z,
  WALL_SERVICE_Z,
  WALL_TIN_Z,
  BACK_WALL_Z,
  projectCourt3D,
  computeBallZ,
} from './projection3d';

/**
 * 將任意戰術 Pattern 錄製成流暢 HD 戰術短片（.webm）並自動觸發下載
 */
export async function exportPatternToVideo({ pattern, is3D = true, courtSkin = 'psa' }) {
  if (typeof window === 'undefined' || typeof MediaRecorder === 'undefined') {
    throw new Error('目前瀏覽器不支援原生影片錄製（建議使用 Chrome / Edge / Android 瀏覽器）。');
  }
  const steps = pattern?.steps || [];
  if (steps.length === 0) {
    throw new Error('此戰術尚無球路步驟可供錄製。');
  }

  const W = 720;
  const H = 920;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  const stream = canvas.captureStream(30);
  const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
    ? 'video/webm;codecs=vp9'
    : 'video/webm';
  const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 2_500_000 });
  const chunks = [];
  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };

  const donePromise = new Promise((resolve, reject) => {
    recorder.onstop = () => {
      const blob = new Blob(chunks, { type: 'video/webm' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const safeTitle = (pattern.title || 'squash_tactic').replace(/[^\w\u4e00-\u9fff-]+/g, '_');
      a.href = url;
      a.download = `PSA戰術動畫_${safeTitle}.webm`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      resolve(true);
    };
    recorder.onerror = (err) => reject(err);
  });

  const isPsa = courtSkin === 'psa';
  const fps = 30;

  const drawFrame = (stepIdx, t) => {
    const frame = interpolateRallyFrame(pattern, stepIdx, t);
    const shotMeta = SHOT_STYLE_META[frame.step?.shotType] || SHOT_STYLE_META.drive;

    // 背景
    ctx.fillStyle = '#020617';
    ctx.fillRect(0, 0, W, H);

    // 頂部標題欄
    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 16px sans-serif';
    ctx.fillText('SQUASH PRO · PSA TACTICAL STUDIO', 36, 44);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 30px sans-serif';
    ctx.fillText(pattern.title || '壁球戰術動畫', 36, 82);
    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 18px sans-serif';
    ctx.fillText(`第 ${stepIdx + 1} / ${steps.length} 拍 · ${frame.step?.shotName || shotMeta.label}`, 36, 114);

    if (is3D) {
      const ox = 40;
      const oy = 140;
      const sx = (W - 80) / VIEW3D_W;
      const sy = 620 / VIEW3D_H;
      const map3 = (x, y, z = 0) => {
        const p = projectCourt3D(x, y, z);
        return { x: ox + p.x * sx, y: oy + p.y * sy, scale: p.scale };
      };

      const drawPoly = (pts, fill, stroke = null, lw = 2) => {
        ctx.beginPath();
        pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
        ctx.closePath();
        if (fill) {
          ctx.fillStyle = fill;
          ctx.fill();
        }
        if (stroke) {
          ctx.strokeStyle = stroke;
          ctx.lineWidth = lw;
          ctx.stroke();
        }
      };

      // 前牆、左右玻璃側牆與地板
      drawPoly([map3(0, 0, WALL_OUT_Z), map3(100, 0, WALL_OUT_Z), map3(100, 0, 0), map3(0, 0, 0)], isPsa ? '#0f2547' : '#e2e8f0', '#334155', 2);
      drawPoly([map3(0, 0, WALL_TIN_Z), map3(100, 0, WALL_TIN_Z), map3(100, 0, 0), map3(0, 0, 0)], '#be123c');
      drawPoly([map3(0, 0, WALL_OUT_Z), map3(0, COURT_H, BACK_WALL_Z), map3(0, COURT_H, 0), map3(0, 0, 0)], isPsa ? 'rgba(30,58,138,0.35)' : 'rgba(203,213,225,0.45)', '#475569', 1.5);
      drawPoly([map3(100, 0, WALL_OUT_Z), map3(100, COURT_H, BACK_WALL_Z), map3(100, COURT_H, 0), map3(100, 0, 0)], isPsa ? 'rgba(30,58,138,0.35)' : 'rgba(203,213,225,0.45)', '#475569', 1.5);
      drawPoly([map3(0, 0, 0), map3(100, 0, 0), map3(100, COURT_H, 0), map3(0, COURT_H, 0)], isPsa ? '#0b1930' : '#f3d7a4', '#475569', 2);

      // 紅線（發球線、短線、中線）
      const drawLine3 = (a, b, color = '#f43f5e', lw = 2.2) => {
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.strokeStyle = color;
        ctx.lineWidth = lw;
        ctx.stroke();
      };
      drawLine3(map3(0, 0, WALL_SERVICE_Z), map3(100, 0, WALL_SERVICE_Z));
      drawLine3(map3(0, SHORT_LINE_Y, 0), map3(100, SHORT_LINE_Y, 0));
      drawLine3(map3(50, SHORT_LINE_Y, 0), map3(50, COURT_H, 0));

      // 若此拍有自訂雙人跑動路線，在地板繪製平滑導引弧線
      const drawFloorPath3 = (pts, strokeColor) => {
        if (!Array.isArray(pts) || pts.length < 2) return;
        const smooth = buildSmoothCurvePoints(pts, 4);
        ctx.save();
        ctx.setLineDash([7, 5]);
        ctx.beginPath();
        smooth.forEach((pt, idx) => {
          const p = map3(pt.x, pt.y, 0);
          if (idx === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        });
        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = 3.5;
        ctx.stroke();
        ctx.restore();
      };
      drawFloorPath3(frame.step?.p1Path, 'rgba(59,130,246,0.75)');
      drawFloorPath3(frame.step?.p2Path, 'rgba(244,63,94,0.75)');

      // 3D 球路尾跡
      const trail = frame.ball.trail || [];
      if (trail.length > 1) {
        ctx.beginPath();
        trail.forEach((pt, idx) => {
          const frac = (idx / Math.max(1, trail.length - 1)) * t;
          const p3 = map3(pt.x, pt.y, computeBallZ(frame.step?.shotType, frac));
          if (idx === 0) ctx.moveTo(p3.x, p3.y);
          else ctx.lineTo(p3.x, p3.y);
        });
        ctx.strokeStyle = shotMeta.color;
        ctx.lineWidth = 5;
        ctx.lineCap = 'round';
        ctx.stroke();
      }

      // 球員 A & B
      const drawPlayer3 = (pos, color, label) => {
        const p = map3(pos.x, pos.y, 0);
        ctx.beginPath();
        ctx.arc(p.x, p.y - 12 * p.scale, 16 * p.scale, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#ffffff';
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 16px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(label, p.x, p.y - 7 * p.scale);
        ctx.textAlign = 'left';
      };
      drawPlayer3(frame.p1, '#2563eb', 'A');
      drawPlayer3(frame.p2, '#e11d48', 'B');

      // 3D 球體與陰影
      const ballZ = computeBallZ(frame.step?.shotType, t);
      const bShadow = map3(frame.ball.x, frame.ball.y, 0);
      const bPos = map3(frame.ball.x, frame.ball.y, ballZ);
      ctx.beginPath();
      ctx.ellipse(bShadow.x, bShadow.y, 8, 4, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(bPos.x, bPos.y, 8.5, 0, Math.PI * 2);
      ctx.fillStyle = '#fde047';
      ctx.fill();
    } else {
      const cw = 420;
      const ch = 638;
      const ox = (W - cw) / 2;
      const oy = 145;
      const map2 = (pt) => ({ x: ox + (pt.x / COURT_W) * cw, y: oy + (pt.y / COURT_H) * ch });

      ctx.fillStyle = isPsa ? '#0b1930' : '#f3d7a4';
      ctx.fillRect(ox, oy, cw, ch);
      ctx.strokeStyle = '#f43f5e';
      ctx.lineWidth = 3;
      const sl = oy + (SHORT_LINE_Y / COURT_H) * ch;
      ctx.beginPath();
      ctx.moveTo(ox, sl);
      ctx.lineTo(ox + cw, sl);
      ctx.moveTo(ox + cw / 2, sl);
      ctx.lineTo(ox + cw / 2, oy + ch);
      ctx.stroke();

      const drawFloorPath2 = (pts, strokeColor) => {
        if (!Array.isArray(pts) || pts.length < 2) return;
        const smooth = buildSmoothCurvePoints(pts, 4);
        ctx.save();
        ctx.setLineDash([7, 5]);
        ctx.beginPath();
        smooth.forEach((pt, idx) => {
          const p = map2(pt);
          if (idx === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        });
        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = 3.5;
        ctx.stroke();
        ctx.restore();
      };
      drawFloorPath2(frame.step?.p1Path, 'rgba(59,130,246,0.75)');
      drawFloorPath2(frame.step?.p2Path, 'rgba(244,63,94,0.75)');

      const trail = frame.ball.trail || [];
      if (trail.length > 1) {
        ctx.beginPath();
        trail.forEach((pt, i) => {
          const p = map2(pt);
          if (i === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        });
        ctx.strokeStyle = shotMeta.color;
        ctx.lineWidth = 6;
        ctx.stroke();
      }

      const drawP2 = (pt, color, label) => {
        const p = map2(pt);
        ctx.beginPath();
        ctx.arc(p.x, p.y, 18, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 16px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(label, p.x, p.y + 6);
        ctx.textAlign = 'left';
      };
      drawP2(frame.p1, '#2563eb', 'A');
      drawP2(frame.p2, '#e11d48', 'B');

      const bp = map2(frame.ball);
      ctx.beginPath();
      ctx.arc(bp.x, bp.y, 9 * frame.ball.scale, 0, Math.PI * 2);
      ctx.fillStyle = '#fde047';
      ctx.fill();
    }

    // 底部字幕
    ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
    ctx.fillRect(28, 795, W - 56, 98);
    ctx.strokeStyle = '#1e293b';
    ctx.strokeRect(28, 795, W - 56, 98);
    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 18px sans-serif';
    const tip = frame.step?.tip || '';
    ctx.fillText(tip.slice(0, 34), 48, 836);
    if (tip.length > 34) {
      ctx.fillText(tip.slice(34, 68), 48, 868);
    }
  };

  recorder.start();
  for (let s = 0; s < steps.length; s += 1) {
    const stepFrames = Math.max(24, Math.round((getStepDurationMs(steps[s]) / 1000) * fps));
    const endFrame = s === steps.length - 1 ? stepFrames : stepFrames - 1;
    for (let f = 0; f <= endFrame; f += 1) {
      drawFrame(s, f / stepFrames);
      // eslint-disable-next-line no-await-in-loop
      await new Promise((r) => setTimeout(r, 1000 / fps));
    }
  }
  recorder.stop();
  return donePromise;
}
