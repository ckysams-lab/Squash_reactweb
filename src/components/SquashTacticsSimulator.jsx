// src/components/SquashTacticsSimulator.jsx — 60fps 互動式 PSA 壁球動態戰術動畫播放器

import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Play, Pause, RotateCcw, SkipBack, SkipForward, Repeat, Sparkles, Crosshair
} from 'lucide-react';
import {
  COURT_W,
  COURT_H,
  SHORT_LINE_Y,
  T_POINT,
  SHOT_STYLE_META,
  interpolateRallyFrame,
} from '../features/tactics/patterns';

const STEP_DURATION_MS = 1900; // 1.0x 速度下每一拍的動畫毫秒數

export default function SquashTacticsSimulator({
  pattern,
  interactive = false,
  onCourtClick = null,
  compact = false,
}) {
  const [stepIdx, setStepIdx] = useState(0);
  const [progress, setProgress] = useState(0); // 0..1
  const [isPlaying, setIsPlaying] = useState(true);
  const [loop, setLoop] = useState(true);
  const [speed, setSpeed] = useState(1.0); // 0.5 | 1.0 | 1.5
  const [courtSkin, setCourtSkin] = useState('psa'); // 'psa' | 'wood'

  const rafRef = useRef(null);
  const lastTsRef = useRef(null);
  const svgRef = useRef(null);

  const steps = pattern?.steps || [];

  // 切換球路時自動從第 1 拍開始播放
  useEffect(() => {
    setStepIdx(0);
    setProgress(0);
    setIsPlaying(steps.length > 0 && !interactive);
    lastTsRef.current = null;
  }, [pattern?.id, steps.length, interactive]);

  // 60fps requestAnimationFrame 主迴圈
  useEffect(() => {
    if (!isPlaying || steps.length === 0) {
      lastTsRef.current = null;
      return undefined;
    }

    const tick = (ts) => {
      if (lastTsRef.current === null) {
        lastTsRef.current = ts;
      }
      const dt = ts - lastTsRef.current;
      lastTsRef.current = ts;

      const deltaProgress = (dt * speed) / STEP_DURATION_MS;
      setProgress((prev) => {
        const next = prev + deltaProgress;
        if (next >= 1) {
          setStepIdx((curStep) => {
            if (curStep + 1 < steps.length) {
              return curStep + 1;
            }
            if (loop) {
              return 0;
            }
            setIsPlaying(false);
            return curStep;
          });
          return next >= 1 && (stepIdx + 1 < steps.length || loop) ? 0 : 1;
        }
        return next;
      });

      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [isPlaying, speed, loop, steps.length, stepIdx]);

  const frame = useMemo(
    () => interpolateRallyFrame(pattern, stepIdx, progress),
    [pattern, stepIdx, progress]
  );

  const activeShotMeta = frame.step
    ? SHOT_STYLE_META[frame.step.shotType] || SHOT_STYLE_META.drive
    : SHOT_STYLE_META.drive;

  const handleSvgClick = (e) => {
    if (!interactive || !onCourtClick || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const x = Math.max(4, Math.min(96, Math.round(((e.clientX - rect.left) / rect.width) * COURT_W)));
    const y = Math.max(8, Math.min(148, Math.round(((e.clientY - rect.top) / rect.height) * COURT_H)));
    onCourtClick({ x, y });
  };

  const fullPathStr = (frame.step?.ballPath || []).map((p) => `${p.x},${p.y}`).join(' ');
  const trailPathStr = (frame.ball?.trail || []).map((p) => `${p.x},${p.y}`).join(' ');

  const isPsa = courtSkin === 'psa';
  const courtBg = isPsa ? '#0b1930' : '#f3d7a4';
  const lineColor = isPsa ? 'rgba(244, 63, 94, 0.78)' : 'rgba(220, 38, 38, 0.8)';
  const subtleGrid = isPsa ? 'rgba(148, 163, 184, 0.08)' : 'rgba(120, 53, 15, 0.08)';

  return (
    <div className="space-y-4">
      {/* 球場外觀切換與狀態列 */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-900 text-white text-[11px] font-black">
            <Sparkles size={12} className="text-amber-400" />
            {steps.length > 0 ? `第 ${stepIdx + 1} / ${steps.length} 拍` : '點擊球場開始編排'}
          </span>
          {frame.step && (
            <span
              className="px-2.5 py-1 rounded-lg text-[11px] font-black text-slate-950"
              style={{ backgroundColor: activeShotMeta.color }}
            >
              {frame.step.shotName || activeShotMeta.label}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200">
          <button
            type="button"
            onClick={() => setCourtSkin('psa')}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-black transition-all ${
              isPsa ? 'bg-slate-900 text-white shadow-xs' : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            PSA 玻璃藍
          </button>
          <button
            type="button"
            onClick={() => setCourtSkin('wood')}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-black transition-all ${
              !isPsa ? 'bg-amber-600 text-white shadow-xs' : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            經典楓木
          </button>
        </div>
      </div>

      {/* WSF 標準比例 SVG 動態壁球場 */}
      <div className={`mx-auto ${compact ? 'max-w-[290px]' : 'max-w-[360px]'} w-full`}>
        <div className="relative rounded-2xl overflow-hidden shadow-xl border-4 border-slate-800 bg-slate-950">
          <svg
            ref={svgRef}
            viewBox={`0 0 ${COURT_W} ${COURT_H}`}
            onClick={handleSvgClick}
            className={`w-full h-auto block select-none ${interactive ? 'cursor-crosshair' : ''}`}
          >
            <defs>
              <radialGradient id="tZoneGlow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor={isPsa ? '#38bdf8' : '#f59e0b'} stopOpacity="0.32" />
                <stop offset="100%" stopColor={isPsa ? '#38bdf8' : '#f59e0b'} stopOpacity="0" />
              </radialGradient>
              <filter id="ballGlow" x="-50%" y="-50%" width="200%" height="200%">
                <feGaussianBlur stdDeviation="1.6" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>

            {/* 地板底色 */}
            <rect x="0" y="0" width={COURT_W} height={COURT_H} fill={courtBg} />

            {/* 細微木板紋理 / 網格 */}
            {[20, 40, 60, 80].map((gx) => (
              <line key={gx} x1={gx} y1="0" x2={gx} y2={COURT_H} stroke={subtleGrid} strokeWidth="0.6" />
            ))}

            {/* 前牆 Tin 標示條 */}
            <rect x="0" y="0" width={COURT_W} height="3.2" fill={isPsa ? '#1e3a8a' : '#b45309'} />
            <line x1="0" y1="3.2" x2={COURT_W} y2="3.2" stroke={lineColor} strokeWidth="1.2" />

            {/* WSF 官方球場紅線：短線、中線、左右發球格 */}
            <line x1="0" y1={SHORT_LINE_Y} x2={COURT_W} y2={SHORT_LINE_Y} stroke={lineColor} strokeWidth="1" />
            <line x1="50" y1={SHORT_LINE_Y} x2="50" y2={COURT_H} stroke={lineColor} strokeWidth="1" />
            <rect x="0" y={SHORT_LINE_Y} width="25" height="25" fill="none" stroke={lineColor} strokeWidth="1" />
            <rect x="75" y={SHORT_LINE_Y} width="25" height="25" fill="none" stroke={lineColor} strokeWidth="1" />

            {/* T-Point 黃金控制區光暈 */}
            <circle cx={T_POINT.x} cy={T_POINT.y} r="13" fill="url(#tZoneGlow)" />
            <circle cx={T_POINT.x} cy={T_POINT.y} r="1.4" fill={isPsa ? '#38bdf8' : '#b45309'} opacity="0.85" />
            <text
              x={T_POINT.x}
              y={T_POINT.y - 3}
              textAnchor="middle"
              fontSize="4.2"
              fontWeight="900"
              fill={isPsa ? 'rgba(148,163,184,0.7)' : 'rgba(120,53,15,0.55)'}
            >
              T-ZONE
            </text>

            {/* 預覽完整球路虛線 */}
            {fullPathStr && (
              <polyline
                points={fullPathStr}
                fill="none"
                stroke={activeShotMeta.color}
                strokeWidth="0.9"
                strokeDasharray="2.5 2.5"
                opacity="0.38"
              />
            )}

            {/* 球飛行動態發光尾跡 */}
            {trailPathStr && (
              <polyline
                points={trailPathStr}
                fill="none"
                stroke={activeShotMeta.color}
                strokeWidth="2.1"
                strokeLinecap="round"
                strokeLinejoin="round"
                filter="url(#ballGlow)"
              />
            )}

            {/* 牆面反彈點標記 */}
            {(frame.step?.ballPath || []).slice(1, -1).map((bp, i) => (
              <circle
                key={i}
                cx={bp.x}
                cy={bp.y}
                r="2.2"
                fill="none"
                stroke={activeShotMeta.color}
                strokeWidth="0.9"
                opacity="0.85"
              />
            ))}

            {/* 落點準星 */}
            {frame.step?.ballPath?.length > 1 && (() => {
              const land = frame.step.ballPath[frame.step.ballPath.length - 1];
              return (
                <g opacity="0.85">
                  <circle cx={land.x} cy={land.y} r="3.4" fill="none" stroke={activeShotMeta.color} strokeWidth="0.9" strokeDasharray="1.5 1.5" />
                  <circle cx={land.x} cy={land.y} r="1" fill={activeShotMeta.color} />
                </g>
              );
            })()}

            {/* 球員 A（藍方主攻） */}
            <g transform={`translate(${frame.p1.x}, ${frame.p1.y})`}>
              <circle r="6.2" fill="#2563eb" opacity="0.22" />
              <circle r="4.6" fill="#2563eb" stroke="#ffffff" strokeWidth="1.2" />
              <text y="1.6" textAnchor="middle" fontSize="4.5" fontWeight="900" fill="#ffffff">A</text>
            </g>

            {/* 球員 B（紅方對手） */}
            <g transform={`translate(${frame.p2.x}, ${frame.p2.y})`}>
              <circle r="6.2" fill="#e11d48" opacity="0.22" />
              <circle r="4.6" fill="#e11d48" stroke="#ffffff" strokeWidth="1.2" />
              <text y="1.6" textAnchor="middle" fontSize="4.5" fontWeight="900" fill="#ffffff">B</text>
            </g>

            {/* 動態壁球（含高吊高度陰影與縮放） */}
            {steps.length > 0 && (
              <g transform={`translate(${frame.ball.x}, ${frame.ball.y})`}>
                <ellipse
                  cx="0.8"
                  cy={1.2 + (frame.ball.scale - 1) * 3}
                  rx={1.8}
                  ry={1.1}
                  fill="rgba(0,0,0,0.45)"
                />
                <circle
                  r={2.0 * frame.ball.scale}
                  fill="#fde047"
                  stroke="#0f172a"
                  strokeWidth="0.6"
                  filter="url(#ballGlow)"
                />
              </g>
            )}
          </svg>

          {interactive && (
            <div className="absolute bottom-2 inset-x-2 bg-slate-950/85 backdrop-blur-sm text-amber-300 text-[11px] font-bold px-3 py-1.5 rounded-xl border border-amber-400/30 flex items-center justify-center gap-1.5 pointer-events-none">
              <Crosshair size={13} /> 點擊球場任意位置設定此拍「目標落點」
            </div>
          )}
        </div>
      </div>

      {/* 播放控制器 */}
      {steps.length > 0 && (
        <div className="bg-slate-900 text-white rounded-2xl p-3.5 space-y-3 border border-slate-800">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setIsPlaying(false);
                  setStepIdx((i) => Math.max(0, i - 1));
                  setProgress(0);
                }}
                className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors"
                title="上一拍"
              >
                <SkipBack size={15} />
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!isPlaying && stepIdx === steps.length - 1 && progress >= 0.99) {
                    setStepIdx(0);
                    setProgress(0);
                  }
                  setIsPlaying((p) => !p);
                }}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-black flex items-center gap-1.5 transition-colors"
              >
                {isPlaying ? <Pause size={15} /> : <Play size={15} />}
                {isPlaying ? '暫停' : '播放動畫'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsPlaying(false);
                  setStepIdx((i) => Math.min(steps.length - 1, i + 1));
                  setProgress(0);
                }}
                className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors"
                title="下一拍"
              >
                <SkipForward size={15} />
              </button>
              <button
                type="button"
                onClick={() => {
                  setStepIdx(0);
                  setProgress(0);
                  setIsPlaying(true);
                }}
                className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors"
                title="重播"
              >
                <RotateCcw size={15} />
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              {[0.5, 1.0, 1.5].map((sp) => (
                <button
                  key={sp}
                  type="button"
                  onClick={() => setSpeed(sp)}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-mono font-bold transition-colors ${
                    speed === sp
                      ? 'bg-amber-400 text-slate-950'
                      : 'bg-slate-800 text-slate-400 hover:text-white'
                  }`}
                >
                  {sp}x
                </button>
              ))}
              <button
                type="button"
                onClick={() => setLoop((l) => !l)}
                className={`p-2 rounded-lg transition-colors ${
                  loop ? 'bg-blue-600/30 text-blue-300 border border-blue-500/40' : 'bg-slate-800 text-slate-500'
                }`}
                title="循環播放"
              >
                <Repeat size={14} />
              </button>
            </div>
          </div>

          {/* 拍數步驟切換膠囊 */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {steps.map((st, idx) => {
              const active = idx === stepIdx;
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => {
                    setStepIdx(idx);
                    setProgress(0);
                  }}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap transition-all border ${
                    active
                      ? 'bg-white text-slate-900 border-white'
                      : 'bg-slate-800/80 text-slate-400 border-slate-700 hover:text-white'
                  }`}
                >
                  #{idx + 1} {st.hitter === 1 ? '藍' : '紅'}·{st.shotName || SHOT_STYLE_META[st.shotType]?.label || '球路'}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* 教練即時戰術解說卡 */}
      {frame.step?.tip && (
        <div className="bg-blue-50 border border-blue-200/80 rounded-2xl p-4 flex items-start gap-3">
          <div className="w-7 h-7 rounded-lg bg-blue-600 text-white text-xs font-black flex items-center justify-center shrink-0 mt-0.5">
            {stepIdx + 1}
          </div>
          <div>
            <div className="text-xs font-black text-blue-900">
              教練戰術拆解 · {frame.step.shotName}
            </div>
            <p className="text-xs text-blue-800/90 font-medium mt-1 leading-relaxed">
              {frame.step.tip}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
