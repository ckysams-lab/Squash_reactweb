// src/components/SquashTacticsSimulator.jsx — 60fps 互動式 PSA 動態戰術播放器（含決策測驗 + T 點空檔雷達 + 大螢幕教學模式）

import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Play, Pause, RotateCcw, SkipBack, SkipForward, Repeat, Sparkles, Crosshair,
  Radar, Brain, Maximize2, Minimize2, CheckCircle2, XCircle, FlipHorizontal2
} from 'lucide-react';
import {
  COURT_W,
  COURT_H,
  SHORT_LINE_Y,
  T_POINT,
  SHOT_STYLE_META,
  interpolateRallyFrame,
  computeTDominance,
  mirrorPatternHorizontal,
} from '../features/tactics/patterns';

const STEP_DURATION_MS = 1900;

export default function SquashTacticsSimulator({
  pattern,
  interactive = false,
  interactiveHint = '點擊球場任意位置設定此拍「目標落點」',
  onCourtClick = null,
  onQuizSolved = null,
  conflictPoint = null,
  compact = false,
}) {
  const [stepIdx, setStepIdx] = useState(0);
  const [progress, setProgress] = useState(0);
  const [isPlaying, setIsPlaying] = useState(true);
  const [loop, setLoop] = useState(true);
  const [speed, setSpeed] = useState(1.0);
  const [courtSkin, setCourtSkin] = useState('psa'); // 'psa' | 'wood'
  const [showRadar, setShowRadar] = useState(true);
  const [isMirrored, setIsMirrored] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const effectivePattern = useMemo(
    () => (isMirrored && !interactive ? mirrorPatternHorizontal(pattern) : pattern),
    [pattern, isMirrored, interactive]
  );

  // #1 互動式「下一拍你打哪裡？」決策測驗狀態
  const [quizMode, setQuizMode] = useState(false);
  const [quizAwaiting, setQuizAwaiting] = useState(false);
  const [quizAnswer, setQuizAnswer] = useState(null); // selected option object

  const rafRef = useRef(null);
  const lastTsRef = useRef(null);
  const svgRef = useRef(null);

  const steps = effectivePattern?.steps || [];
  const hasQuiz = Boolean(effectivePattern?.quiz && !interactive);

  // 切換球路時重置狀態
  useEffect(() => {
    setStepIdx(0);
    setProgress(0);
    setQuizAwaiting(false);
    setQuizAnswer(null);
    setIsPlaying(steps.length > 0 && !interactive);
    lastTsRef.current = null;
  }, [pattern?.id, steps.length, interactive]);

  // 大螢幕教學模式鍵盤快捷鍵（空白鍵播放/暫停、左右鍵切換拍數、Esc 退出）
  useEffect(() => {
    if (!isFullscreen) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') {
        setIsFullscreen(false);
      } else if (e.key === ' ') {
        e.preventDefault();
        if (!quizAwaiting) setIsPlaying((p) => !p);
      } else if (e.key === 'ArrowLeft') {
        setIsPlaying(false);
        setQuizAwaiting(false);
        setStepIdx((i) => Math.max(0, i - 1));
        setProgress(0);
      } else if (e.key === 'ArrowRight') {
        setIsPlaying(false);
        setQuizAwaiting(false);
        setStepIdx((i) => Math.min(steps.length - 1, i + 1));
        setProgress(0);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isFullscreen, quizAwaiting, steps.length]);

  // 60fps requestAnimationFrame 主迴圈
  useEffect(() => {
    if (!isPlaying || steps.length === 0 || quizAwaiting) {
      lastTsRef.current = null;
      return undefined;
    }

    const tick = (ts) => {
      if (lastTsRef.current === null) lastTsRef.current = ts;
      const dt = ts - lastTsRef.current;
      lastTsRef.current = ts;

      const deltaProgress = (dt * speed) / STEP_DURATION_MS;
      setProgress((prev) => {
        const next = prev + deltaProgress;
        if (next >= 1) {
          const nextStep = stepIdx + 1;
          if (nextStep < steps.length) {
            // 若開啟決策測驗且即將進入關鍵拍，自動暫停讓學員作答！
            if (quizMode && hasQuiz && nextStep === effectivePattern.quiz.stepIndex && !quizAnswer) {
              setStepIdx(nextStep);
              setIsPlaying(false);
              setQuizAwaiting(true);
              return 0;
            }
            setStepIdx(nextStep);
            return 0;
          }
          if (loop && !quizMode) {
            setStepIdx(0);
            return 0;
          }
          setIsPlaying(false);
          return 1;
        }
        return next;
      });

      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [isPlaying, speed, loop, steps.length, stepIdx, quizMode, hasQuiz, quizAwaiting, quizAnswer, effectivePattern?.quiz?.stepIndex]);

  const frame = useMemo(
    () => interpolateRallyFrame(effectivePattern, stepIdx, progress),
    [effectivePattern, stepIdx, progress]
  );

  // #2 即時計算 T 點控制率與對手失位暴露的最大空檔
  const tDom = useMemo(
    () => computeTDominance(frame.p1, frame.p2),
    [frame.p1, frame.p2]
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

  const handleStartQuizMode = () => {
    if (!hasQuiz) return;
    const nextMode = !quizMode;
    setQuizMode(nextMode);
    setQuizAnswer(null);
    setQuizAwaiting(false);
    setStepIdx(0);
    setProgress(0);
    setIsPlaying(true);
  };

  const handleChooseQuizOption = (opt) => {
    setQuizAnswer(opt);
    setQuizAwaiting(false);
    setProgress(0);
    setIsPlaying(true);
    if (onQuizSolved && pattern?.id) {
      onQuizSolved(pattern.id, Boolean(opt.isCorrect));
    }
  };

  const fullPathStr = (frame.step?.ballPath || []).map((p) => `${p.x},${p.y}`).join(' ');
  const trailPathStr = (frame.ball?.trail || []).map((p) => `${p.x},${p.y}`).join(' ');

  const isPsa = courtSkin === 'psa';
  const courtBg = isPsa ? '#0b1930' : '#f3d7a4';
  const lineColor = isPsa ? 'rgba(244, 63, 94, 0.78)' : 'rgba(220, 38, 38, 0.8)';
  const subtleGrid = isPsa ? 'rgba(148, 163, 184, 0.08)' : 'rgba(120, 53, 15, 0.08)';

  const renderSimulatorBody = (fullscreenView = false) => (
    <div className={fullscreenView ? 'grid grid-cols-1 lg:grid-cols-12 gap-6 items-center max-w-6xl mx-auto w-full' : 'space-y-4'}>
      {/* 左／主區域：狀態列 + T點優勢條 + 動態球場 */}
      <div className={fullscreenView ? 'lg:col-span-7 space-y-4' : 'space-y-3.5'}>
        {/* 頂部功能切換條 */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-900 text-white text-[11px] font-black border border-slate-700">
              <Sparkles size={12} className="text-amber-400" />
              {steps.length > 0 ? `第 ${stepIdx + 1} / ${steps.length} 拍` : '點擊球場開始編排'}
            </span>
            {frame.step && !quizAwaiting && (
              <span
                className="px-2.5 py-1 rounded-lg text-[11px] font-black text-slate-950"
                style={{ backgroundColor: activeShotMeta.color }}
              >
                {frame.step.shotName || activeShotMeta.label}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            {hasQuiz && (
              <button
                type="button"
                onClick={handleStartQuizMode}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-black border transition-all ${
                  quizMode
                    ? 'bg-amber-400 text-slate-950 border-amber-300 shadow-xs'
                    : fullscreenView
                    ? 'bg-slate-800 text-slate-200 border-slate-700 hover:bg-slate-700'
                    : 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
                }`}
              >
                <Brain size={12} /> {quizMode ? '測驗模式 ON' : '決策測驗'}
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowRadar((r) => !r)}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-black border transition-all ${
                showRadar
                  ? 'bg-emerald-500/20 text-emerald-500 border-emerald-500/40'
                  : fullscreenView
                  ? 'bg-slate-800 text-slate-400 border-slate-700'
                  : 'bg-slate-100 text-slate-500 border-slate-200'
              }`}
              title="顯示／隱藏 T 點控制率與空檔雷達"
            >
              <Radar size={12} /> 空檔雷達
            </button>
            {!interactive && (
              <button
                type="button"
                onClick={() => setIsMirrored((m) => !m)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-black border transition-all ${
                  isMirrored
                    ? 'bg-indigo-600 text-white border-indigo-500'
                    : fullscreenView
                    ? 'bg-slate-800 text-slate-200 border-slate-700'
                    : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200'
                }`}
                title="左右鏡像翻轉（支援左手持拍／正反手互換訓練）"
              >
                <FlipHorizontal2 size={12} /> {isMirrored ? '左手鏡像' : '右手'}
              </button>
            )}
            <button
              type="button"
              onClick={() => setCourtSkin((s) => (s === 'psa' ? 'wood' : 'psa'))}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-black border transition-all ${
                fullscreenView
                  ? 'bg-slate-800 text-slate-200 border-slate-700'
                  : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200'
              }`}
            >
              {isPsa ? 'PSA 藍' : '楓木場'}
            </button>
            {!interactive && (
              <button
                type="button"
                onClick={() => setIsFullscreen((f) => !f)}
                className={`p-1.5 rounded-lg border transition-colors ${
                  fullscreenView
                    ? 'bg-rose-600 text-white border-rose-500 hover:bg-rose-500'
                    : 'bg-slate-900 text-white border-slate-800 hover:bg-slate-700'
                }`}
                title={fullscreenView ? '退出大螢幕教學模式 (Esc)' : '開啟球場大螢幕教學投影模式'}
              >
                {fullscreenView ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
              </button>
            )}
          </div>
        </div>

        {/* #2 即時 T 點控制優勢條 (Live T-Dominance HUD) */}
        {showRadar && steps.length > 0 && (
          <div className={`rounded-xl px-3.5 py-2 border ${fullscreenView ? 'bg-slate-900 border-slate-800' : 'bg-slate-900 text-white border-slate-800'}`}>
            <div className="flex items-center justify-between text-[11px] font-bold mb-1.5">
              <span className="text-blue-400 tabular-nums">藍方 A · T 點控制 {tDom.p1Pct}%</span>
              <span className="text-[10px] font-mono text-slate-400">
                {tDom.openZone ? `⚡ 暴露：${tDom.openZone.label}` : 'T 點均勢'}
              </span>
              <span className="text-rose-400 tabular-nums">{tDom.p2Pct}% · 紅方 B</span>
            </div>
            <div className="h-2 bg-slate-800 rounded-full overflow-hidden flex gap-0.5">
              <div className="bg-blue-500 h-full transition-all duration-150" style={{ width: `${tDom.p1Pct}%` }} />
              <div className="bg-rose-500 h-full transition-all duration-150" style={{ width: `${tDom.p2Pct}%` }} />
            </div>
          </div>
        )}

        {/* WSF 標準比例 SVG 動態壁球場 */}
        <div className={`mx-auto ${fullscreenView ? 'max-w-[440px]' : compact ? 'max-w-[290px]' : 'max-w-[355px]'} w-full`}>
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
                <radialGradient id="openSpaceGlow" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="#10b981" stopOpacity="0.52" />
                  <stop offset="100%" stopColor="#10b981" stopOpacity="0" />
                </radialGradient>
                <filter id="ballGlow" x="-50%" y="-50%" width="200%" height="200%">
                  <feGaussianBlur stdDeviation="1.6" result="blur" />
                  <feMerge>
                    <feMergeNode in="blur" />
                    <feMergeNode in="SourceGraphic" />
                  </feMerge>
                </filter>
              </defs>

              <rect x="0" y="0" width={COURT_W} height={COURT_H} fill={courtBg} />
              {[20, 40, 60, 80].map((gx) => (
                <line key={gx} x1={gx} y1="0" x2={gx} y2={COURT_H} stroke={subtleGrid} strokeWidth="0.6" />
              ))}

              {/* 前牆 Tin 標示條 */}
              <rect x="0" y="0" width={COURT_W} height="3.2" fill={isPsa ? '#1e3a8a' : '#b45309'} />
              <line x1="0" y1="3.2" x2={COURT_W} y2="3.2" stroke={lineColor} strokeWidth="1.2" />

              {/* WSF 官方球場紅線 */}
              <line x1="0" y1={SHORT_LINE_Y} x2={COURT_W} y2={SHORT_LINE_Y} stroke={lineColor} strokeWidth="1" />
              <line x1="50" y1={SHORT_LINE_Y} x2="50" y2={COURT_H} stroke={lineColor} strokeWidth="1" />
              <rect x="0" y={SHORT_LINE_Y} width="25" height="25" fill="none" stroke={lineColor} strokeWidth="1" />
              <rect x="75" y={SHORT_LINE_Y} width="25" height="25" fill="none" stroke={lineColor} strokeWidth="1" />

              {/* T-Zone 黃金控制區 */}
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

              {/* #2 空檔雷達（當對手明顯偏離 T 點時高亮最大暴露空檔） */}
              {showRadar && !quizAwaiting && tDom.openZone && (
                <g>
                  <circle cx={tDom.openZone.x} cy={tDom.openZone.y} r="16" fill="url(#openSpaceGlow)" />
                  <circle
                    cx={tDom.openZone.x}
                    cy={tDom.openZone.y}
                    r="8"
                    fill="none"
                    stroke="#10b981"
                    strokeWidth="0.9"
                    strokeDasharray="2 2"
                  />
                  <text
                    x={tDom.openZone.x}
                    y={tDom.openZone.y + 1.5}
                    textAnchor="middle"
                    fontSize="3.6"
                    fontWeight="900"
                    fill="#ecfdf5"
                  >
                    空檔
                  </text>
                </g>
              )}

              {/* 若正在等待測驗作答，先隱藏正確球路，改顯示 A / B / C 互動目標圈 */}
              {!quizAwaiting && fullPathStr && (
                <polyline
                  points={fullPathStr}
                  fill="none"
                  stroke={activeShotMeta.color}
                  strokeWidth="0.9"
                  strokeDasharray="2.5 2.5"
                  opacity="0.38"
                />
              )}
              {!quizAwaiting && trailPathStr && (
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

              {!quizAwaiting && (frame.step?.ballPath || []).slice(1, -1).map((bp, i) => (
                <circle key={i} cx={bp.x} cy={bp.y} r="2.2" fill="none" stroke={activeShotMeta.color} strokeWidth="0.9" opacity="0.85" />
              ))}

              {/* WSF 裁判模擬器：衝突干擾警示圈 */}
              {conflictPoint && progress > 0.6 && (
                <g transform={`translate(${isMirrored ? COURT_W - conflictPoint.x : conflictPoint.x}, ${conflictPoint.y})`}>
                  <circle r="13" fill="rgba(244, 63, 94, 0.25)" />
                  <circle r="9" fill="none" stroke="#f43f5e" strokeWidth="1.2" strokeDasharray="2 2" />
                  <text y="-10.5" textAnchor="middle" fontSize="3.8" fontWeight="900" fill="#fda4af">
                    干擾衝突點
                  </text>
                </g>
              )}

              {/* #1 測驗模式：球場上的 A / B / C 可點擊目標落點 */}
              {quizAwaiting && effectivePattern?.quiz?.options?.map((opt) => (
                <g
                  key={opt.id}
                  transform={`translate(${opt.x}, ${opt.y})`}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleChooseQuizOption(opt);
                  }}
                  className="cursor-pointer"
                >
                  <circle r="10.5" fill="#fbbf24" opacity="0.22" />
                  <circle r="6.8" fill="#fbbf24" stroke="#0f172a" strokeWidth="1.2" />
                  <text y="2.1" textAnchor="middle" fontSize="6" fontWeight="900" fill="#0f172a">{opt.id}</text>
                </g>
              ))}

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

              {/* 動態壁球 */}
              {steps.length > 0 && !quizAwaiting && (
                <g transform={`translate(${frame.ball.x}, ${frame.ball.y})`}>
                  <ellipse cx="0.8" cy={1.2 + (frame.ball.scale - 1) * 3} rx={1.8} ry={1.1} fill="rgba(0,0,0,0.45)" />
                  <circle r={2.0 * frame.ball.scale} fill="#fde047" stroke="#0f172a" strokeWidth="0.6" filter="url(#ballGlow)" />
                </g>
              )}
            </svg>

            {interactive && (
              <div className="absolute bottom-2 inset-x-2 bg-slate-950/85 backdrop-blur-sm text-amber-300 text-[11px] font-bold px-3 py-1.5 rounded-xl border border-amber-400/30 flex items-center justify-center gap-1.5 pointer-events-none">
                <Crosshair size={13} /> {interactiveHint}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 右／下方區域：測驗互動卡 + 播放控制器 + 教練戰術拆解 */}
      <div className={fullscreenView ? 'lg:col-span-5 space-y-4' : 'space-y-3.5'}>
        {fullscreenView && (
          <div className="space-y-1 border-b border-slate-800 pb-3">
            <div className="text-xs font-black text-blue-400 uppercase tracking-widest">
              大螢幕教學模式 · 空白鍵播放 / ← → 切拍 / Esc 退出
            </div>
            <h3 className="text-2xl font-black text-white">{pattern?.title}</h3>
          </div>
        )}

        {/* #1 決策測驗提問卡 */}
        {quizAwaiting && pattern?.quiz && (
          <div className="bg-amber-50 border-2 border-amber-400 rounded-2xl p-4 space-y-3 shadow-md animate-in zoom-in-95">
            <div className="flex items-center gap-2 text-amber-900 text-xs font-black">
              <Brain size={16} className="text-amber-600" /> 關鍵決策挑戰：下一拍你打哪裡？
            </div>
            <p className="text-xs font-bold text-amber-950 leading-relaxed">{pattern.quiz.question}</p>
            <div className="grid grid-cols-1 gap-2">
              {pattern.quiz.options.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleChooseQuizOption(opt)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white hover:bg-amber-100 border border-amber-300 text-left text-xs font-black text-slate-900 flex items-center gap-2.5 transition-all active:scale-[0.98]"
                >
                  <span className="w-6 h-6 rounded-lg bg-amber-400 text-slate-950 flex items-center justify-center shrink-0">
                    {opt.id}
                  </span>
                  <span>{opt.label}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* 決策測驗結果回饋卡 */}
        {quizAnswer && (
          <div
            className={`rounded-2xl p-4 border-2 flex items-start gap-3 animate-in fade-in ${
              quizAnswer.isCorrect
                ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
                : 'bg-rose-50 border-rose-300 text-rose-950'
            }`}
          >
            {quizAnswer.isCorrect ? (
              <CheckCircle2 size={18} className="text-emerald-600 shrink-0 mt-0.5" />
            ) : (
              <XCircle size={18} className="text-rose-600 shrink-0 mt-0.5" />
            )}
            <div className="space-y-1">
              <div className="text-xs font-black">
                {quizAnswer.isCorrect ? '🎯 職業級判斷！答對了！' : '💡 差一點！看看職業選手的選擇：'}
              </div>
              <p className="text-xs font-medium leading-relaxed">{quizAnswer.feedback}</p>
            </div>
          </div>
        )}

        {/* 播放控制器 */}
        {steps.length > 0 && (
          <div className="bg-slate-900 text-white rounded-2xl p-3.5 space-y-3 border border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setIsPlaying(false);
                    setQuizAwaiting(false);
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
                  disabled={quizAwaiting}
                  onClick={() => {
                    if (!isPlaying && stepIdx === steps.length - 1 && progress >= 0.99) {
                      setStepIdx(0);
                      setProgress(0);
                      setQuizAnswer(null);
                    }
                    setIsPlaying((p) => !p);
                  }}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-black flex items-center gap-1.5 transition-colors disabled:opacity-40"
                >
                  {isPlaying ? <Pause size={15} /> : <Play size={15} />}
                  {isPlaying ? '暫停' : '播放動畫'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsPlaying(false);
                    setQuizAwaiting(false);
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
                    setQuizAwaiting(false);
                    setQuizAnswer(null);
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
                      speed === sp ? 'bg-amber-400 text-slate-950' : 'bg-slate-800 text-slate-400 hover:text-white'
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

            {/* 單拍慢動作定格拖曳時間軸（Scrub Slider） */}
            <div className="flex items-center gap-2.5">
              <span className="text-[10px] font-mono text-slate-400 w-10 shrink-0">定格軸</span>
              <input
                type="range"
                min="0"
                max="100"
                value={Math.round(progress * 100)}
                onChange={(e) => {
                  setIsPlaying(false);
                  setProgress(Number(e.target.value) / 100);
                }}
                className="flex-1 h-1.5 accent-amber-400 cursor-pointer"
                aria-label="拖曳調整本拍動畫定格進度"
              />
              <span className="text-[10px] font-mono text-amber-300 w-9 text-right tabular-nums">
                {Math.round(progress * 100)}%
              </span>
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {steps.map((st, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => {
                    setQuizAwaiting(false);
                    setStepIdx(idx);
                    setProgress(0);
                  }}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap transition-all border ${
                    idx === stepIdx
                      ? 'bg-white text-slate-900 border-white'
                      : 'bg-slate-800/80 text-slate-400 border-slate-700 hover:text-white'
                  }`}
                >
                  #{idx + 1} {st.hitter === 1 ? '藍' : '紅'}·{st.shotName || SHOT_STYLE_META[st.shotType]?.label || '球路'}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* 教練即時戰術解說卡 */}
        {frame.step?.tip && !quizAwaiting && (
          <div className={`rounded-2xl p-4 flex items-start gap-3 border ${fullscreenView ? 'bg-slate-900 border-slate-800 text-slate-100' : 'bg-blue-50 border-blue-200/80'}`}>
            <div className="w-7 h-7 rounded-lg bg-blue-600 text-white text-xs font-black flex items-center justify-center shrink-0 mt-0.5">
              {stepIdx + 1}
            </div>
            <div>
              <div className={`text-xs font-black ${fullscreenView ? 'text-blue-300' : 'text-blue-900'}`}>
                教練戰術拆解 · {frame.step.shotName}
              </div>
              <p className={`mt-1 leading-relaxed font-medium ${fullscreenView ? 'text-sm text-slate-200' : 'text-xs text-blue-800/90'}`}>
                {frame.step.tip}
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <>
      {renderSimulatorBody(false)}

      {/* #4 球場大螢幕教學投影模式（全螢幕暗黑影院檢視） */}
      {isFullscreen && (
        <div
          className="fixed inset-0 z-[450] bg-slate-950/95 backdrop-blur-md p-4 sm:p-8 overflow-y-auto flex items-center justify-center animate-in fade-in"
          onClick={() => setIsFullscreen(false)}
        >
          <div className="w-full" onClick={(e) => e.stopPropagation()}>
            {renderSimulatorBody(true)}
          </div>
        </div>
      )}
    </>
  );
}
