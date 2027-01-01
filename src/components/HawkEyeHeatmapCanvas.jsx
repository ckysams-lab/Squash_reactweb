// src/components/HawkEyeHeatmapCanvas.jsx — 借鏡 mourner/simpleheat 的零依賴 PSA 級連續高斯熱力圖 Canvas 元件
import React, { useEffect, useRef } from 'react';
import { WSF_LOGICAL_W, WSF_LOGICAL_H, WSF_T_LOGICAL } from '../features/hawkeye/courtVision';

const HEAT_GRADIENT = {
  0.2: '#1d4ed8', // 藍
  0.45: '#06b6d4', // 青
  0.65: '#22c55e', // 綠
  0.82: '#eab308', // 黃
  1.0: '#ef4444', // 紅
};

let cachedPalette = null;
function getHeatPalette() {
  if (cachedPalette) return cachedPalette;
  const c = document.createElement('canvas');
  c.width = 1;
  c.height = 256;
  const ctx = c.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  Object.entries(HEAT_GRADIENT).forEach(([stop, color]) => grad.addColorStop(Number(stop), color));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1, 256);
  cachedPalette = ctx.getImageData(0, 0, 1, 256).data;
  return cachedPalette;
}

export default function HawkEyeHeatmapCanvas({
  points = [],
  title = 'Player',
  accentColor = '#a78bfa',
  width = 200,
  height = 304,
}) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // 1. 深色球場底板
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, width, height);

    const valid = (points || []).filter(
      (p) => p && Number.isFinite(p.x) && Number.isFinite(p.y) && p.x >= -5 && p.x <= 105 && p.y >= -5 && p.y <= 157
    );

    // 2. 離屏繪製灰階高斯點雲（simpleheat 核心原理）
    if (valid.length > 0) {
      const off = document.createElement('canvas');
      off.width = width;
      off.height = height;
      const octx = off.getContext('2d');

      const radius = Math.max(16, Math.round(width * 0.13));
      const alphaPerPoint = Math.max(0.05, Math.min(0.26, 6 / Math.sqrt(valid.length)));

      valid.forEach((pt) => {
        const cx = (pt.x / WSF_LOGICAL_W) * width;
        const cy = (pt.y / WSF_LOGICAL_H) * height;
        const radGrad = octx.createRadialGradient(cx, cy, 0, cx, cy, radius);
        radGrad.addColorStop(0, `rgba(0,0,0,${alphaPerPoint})`);
        radGrad.addColorStop(1, 'rgba(0,0,0,0)');
        octx.fillStyle = radGrad;
        octx.beginPath();
        octx.arc(cx, cy, radius, 0, Math.PI * 2);
        octx.fill();
      });

      // 3. 將灰階 Alpha 通道透過 256 色階調色盤映射為連續紅黃綠藍熱力圖
      const img = octx.getImageData(0, 0, width, height);
      const data = img.data;
      const palette = getHeatPalette();

      for (let i = 3; i < data.length; i += 4) {
        const alpha = data[i];
        if (alpha > 6) {
          const idx = alpha * 4;
          data[i - 3] = palette[idx];
          data[i - 2] = palette[idx + 1];
          data[i - 1] = palette[idx + 2];
          data[i] = Math.min(225, Math.round(alpha * 1.15));
        } else {
          data[i] = 0;
        }
      }
      octx.putImageData(img, 0, 0);
      ctx.drawImage(off, 0, 0);
    }

    // 4. 疊加標準 WSF 球場線（前牆、短線、中線、左右發球格與 T 點）
    const sx = (x) => (x / WSF_LOGICAL_W) * width;
    const sy = (y) => (y / WSF_LOGICAL_H) * height;

    ctx.strokeStyle = 'rgba(248, 250, 252, 0.35)';
    ctx.lineWidth = 1.25;
    ctx.strokeRect(1, 1, width - 2, height - 2);

    // 前牆標示線（頂部）
    ctx.strokeStyle = 'rgba(244, 63, 94, 0.75)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, 2);
    ctx.lineTo(width, 2);
    ctx.stroke();

    // 短線 Short Line (y = 85)
    ctx.strokeStyle = 'rgba(244, 63, 94, 0.65)';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(0, sy(85));
    ctx.lineTo(width, sy(85));
    ctx.stroke();

    // 中線 Half-Court Line (x = 50, y = 85..152)
    ctx.beginPath();
    ctx.moveTo(sx(50), sy(85));
    ctx.lineTo(sx(50), sy(152));
    ctx.stroke();

    // 左發球格與右發球格
    ctx.strokeRect(sx(0), sy(85), sx(25), sy(25));
    ctx.strokeRect(sx(75), sy(85), sx(25), sy(25));

    // T 點精準標記
    ctx.fillStyle = '#F3D98B';
    ctx.beginPath();
    ctx.arc(sx(WSF_T_LOGICAL.x), sy(WSF_T_LOGICAL.y), 3.5, 0, Math.PI * 2);
    ctx.fill();
  }, [points, width, height]);

  return (
    <div className="rounded-xl bg-slate-900/90 border border-slate-800 p-3 flex flex-col items-center gap-2">
      <div className="w-full flex items-center justify-between text-xs">
        <span className="font-semibold text-slate-200 flex items-center gap-1.5 truncate">
          <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: accentColor }} />
          {title}
        </span>
        <span className="text-[10px] font-mono text-slate-400 tabular-nums">
          {(points || []).length} 採樣點
        </span>
      </div>
      <canvas
        ref={canvasRef}
        width={width}
        height={height}
        className="w-full max-w-[180px] aspect-[100/152] rounded-lg border border-slate-700/80 shadow-inner"
      />
      <div className="w-full flex items-center justify-between text-[10px] text-slate-500 px-1">
        <span>前牆</span>
        <span>T 點</span>
        <span>後牆</span>
      </div>
    </div>
  );
}
