// src/components/SquashTacticsSimulator.jsx — v3.0 廣播級壁球戰術工作站（2D/3D 立體玻璃球場 + 球評即時畫筆 + 影片匯出 + 熱區疊加 + 決策測驗）

import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Play, Pause, RotateCcw, SkipBack, SkipForward, Repeat, Sparkles, Crosshair,
  Radar, Brain, Maximize2, Minimize2, CheckCircle2, XCircle, FlipHorizontal2,
  Box, PenTool, Eraser, Undo2, Video, Loader2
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
import {
  VIEW3D_W,
  VIEW3D_H,
  WALL_OUT_Z,
  WALL_SERVICE_Z,
  WALL_TIN_Z,
  BACK_WALL_Z,
  projectCourt3D,
  unprojectFloor3D,
  computeBallZ,
} from '../features/tactics/projection3d';
import { exportPatternToVideo } from '../features/tactics/videoExport';
import { useFeedback } from '../context/FeedbackContext';

const STEP_DURATION_MS = 1900;

const PEN_COLORS = [
  { id: 'yellow', hex: '#fbbf24', label: '黃' },
  { id: 'red', hex: '#f43f5e', label: '紅' },
  { id: 'green', hex: '#10b981', label: '綠' },
];

export default function SquashTacticsSimulator({
  pattern,
  interactive = false,
  interactiveHint = '點擊球場任意位置設定此拍「目標落點」',
  onCourtClick = null,
  onQuizSolved = null,
  conflictPoint = null,
  heatmapZones = [],
  compact = false,
}) {
  const { toast } = useFeedback();

  const [stepIdx, setStepIdx] = useState(0);
  const [progress, setProgress] = useState(0);
  const [isPlaying, setIsPlaying] = useState(true);
  const [loop, setLoop] = useState(true);
  const [speed, setSpeed] = useState(1.0);
  const [courtSkin, setCourtSkin] = useState('psa'); // 'psa' | 'wood'
  const [view3D, setView3D] = useState(true); // 全戰術頁預設使用 3D 立體玻璃壁球場
  const [showRadar, setShowRadar] = useState(true);
  const [isMirrored, setIsMirrored] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // 球評即時手繪畫筆（Live Telestrator）
  const [drawEnabled, setDrawEnabled] = useState(false);
  const [penColor, setPenColor] = useState('#fbbf24');
  const [strokes, setStrokes] = useState([]); // [{ color, points: [{x,y}], is3D }]
  const [activeStroke, setActiveStroke] = useState(null);

  // 影片錄製匯出狀態
  const [isExportingVideo, setIsExportingVideo] = useState(false);

  // 互動決策測驗狀態
  const [quizMode, setQuizMode] = useState(false);
  const [quizAwaiting, setQuizAwaiting] = useState(false);
  const [quizAnswer, setQuizAnswer] = useState(null);

  const rafRef = useRef(null);
  const lastTsRef = useRef(null);
  const svgRef = useRef(null);

  // 所有模式（含自訂編排）皆支援 3D 立體玻璃壁球場
  const use3D = view3D;

  const effectivePattern = useMemo(
    () => (isMirrored && !interactive ? mirrorPatternHorizontal(pattern) : pattern),
    [pattern, isMirrored, interactive]
  );

  const steps = effectivePattern?.steps || [];
  const hasQuiz = Boolean(effectivePattern?.quiz && !interactive);

  useEffect(() => {
    setStepIdx(0);
    setProgress(0);
    setQuizAwaiting(false);
    setQuizAnswer(null);
    setIsPlaying(steps.length > 0 && !interactive);
    lastTsRef.current = null;
  }, [pattern?.id, steps.length, interactive]);

  useEffect(() => {
    if (!isFullscreen) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') setIsFullscreen(false);
      else if (e.key === ' ') {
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

  const tDom = useMemo(
    () => computeTDominance(frame.p1, frame.p2),
    [frame.p1, frame.p2]
  );

  const activeShotMeta = frame.step
    ? SHOT_STYLE_META[frame.step.shotType] || SHOT_STYLE_META.drive
    : SHOT_STYLE_META.drive;

  // 將 pointer 事件轉成目前 SVG viewBox 座標
  const getSvgPoint = (e) => {
    if (!svgRef.current) return null;
    const rect = svgRef.current.getBoundingClientRect();
    const vbW = use3D ? VIEW3D_W : COURT_W;
    const vbH = use3D ? VIEW3D_H : COURT_H;
    return {
      x: +(((e.clientX - rect.left) / rect.width) * vbW).toFixed(1),
      y: +(((e.clientY - rect.top) / rect.height) * vbH).toFixed(1),
    };
  };

  const handlePointerDown = (e) => {
    if (drawEnabled) {
      const pt = getSvgPoint(e);
      if (!pt) return;
      e.currentTarget.setPointerCapture?.(e.pointerId);
      setActiveStroke({ color: penColor, points: [pt], is3D: use3D });
      return;
    }
    if (interactive && onCourtClick) {
      const pt = getSvgPoint(e);
      if (!pt) return;
      if (use3D) {
        onCourtClick(unprojectFloor3D(pt.x, pt.y));
      } else {
        onCourtClick({
          x: Math.max(4, Math.min(96, Math.round(pt.x))),
          y: Math.max(8, Math.min(148, Math.round(pt.y))),
        });
      }
    }
  };

  const handlePointerMove = (e) => {
    if (!drawEnabled || !activeStroke) return;
    const pt = getSvgPoint(e);
    if (!pt) return;
    setActiveStroke((prev) => (prev ? { ...prev, points: [...prev.points, pt] } : null));
  };

  const handlePointerUp = () => {
    if (!drawEnabled || !activeStroke) return;
    if (activeStroke.points.length > 1) {
      setStrokes((prev) => [...prev, activeStroke]);
    }
    setActiveStroke(null);
  };

  const handleExportVideo = async () => {
    if (isExportingVideo || steps.length === 0) return;
    setIsExportingVideo(true);
    toast.info('正在錄製戰術動畫短片，請稍候約 3–5 秒...');
    try {
      await exportPatternToVideo({
        pattern: effectivePattern,
        is3D: use3D,
        courtSkin,
      });
      toast.success('戰術動畫短片（.webm）匯出成功！可直接分享至 WhatsApp 或社群。');
    } catch (err) {
      console.error('Export video failed:', err);
      toast.error(err?.message || '影片匯出失敗，請改用桌面 Chrome / Edge 重試。');
    } finally {
      setIsExportingVideo(false);
    }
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

  const isPsa = courtSkin === 'psa';
  const courtBg = isPsa ? '#0b1930' : '#f3d7a4';
  const lineColor = isPsa ? 'rgba(244, 63, 94, 0.78)' : 'rgba(220, 38, 38, 0.8)';
  const subtleGrid = isPsa ? 'rgba(148, 163, 184, 0.08)' : 'rgba(120, 53, 15, 0.08)';

  const visibleStrokes = strokes.filter((s) => s.is3D === use3D);

  const renderTelestratorLayer = () => (
    <g>
      {visibleStrokes.map((st, idx) => (
        <polyline
          key={idx}
          points={st.points.map((p) => `${p.x},${p.y}`).join(' ')}
          fill="none"
          stroke={st.color}
          strokeWidth={use3D ? 2.6 : 1.9}
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity="0.95"
        />
      ))}
      {activeStroke && activeStroke.is3D === use3D && (
        <polyline
          points={activeStroke.points.map((p) => `${p.x},${p.y}`).join(' ')}
          fill="none"
          stroke={activeStroke.color}
          strokeWidth={use3D ? 2.6 : 1.9}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
    </g>
  );

  // ===== 3D 立體透視玻璃球場 SVG =====
  const render3DCourtSvg = () => {
    const p3 = (x, y, z = 0) => projectCourt3D(x, y, z);
    const poly = (pts) => pts.map((p) => `${p.x},${p.y}`).join(' ');

    const flTop = p3(0, 0, WALL_OUT_Z);
    const frTop = p3(100, 0, WALL_OUT_Z);
    const flBot = p3(0, 0, 0);
    const frBot = p3(100, 0, 0);
    const blBot = p3(0, COURT_H, 0);
    const brBot = p3(100, COURT_H, 0);
    const blTop = p3(0, COURT_H, BACK_WALL_Z);
    const brTop = p3(100, COURT_H, BACK_WALL_Z);

    const tinL = p3(0, 0, WALL_TIN_Z);
    const tinR = p3(100, 0, WALL_TIN_Z);
    const srvL = p3(0, 0, WALL_SERVICE_Z);
    const srvR = p3(100, 0, WALL_SERVICE_Z);

    const shortL = p3(0, SHORT_LINE_Y, 0);
    const shortR = p3(100, SHORT_LINE_Y, 0);
    const halfTop = p3(50, SHORT_LINE_Y, 0);
    const halfBot = p3(50, COURT_H, 0);

    const tPt = p3(T_POINT.x, T_POINT.y, 0);
    const p1Pos = p3(frame.p1.x, frame.p1.y, 0);
    const p2Pos = p3(frame.p2.x, frame.p2.y, 0);

    const ballZ = computeBallZ(frame.step?.shotType, progress);
    const ballShadow = p3(frame.ball.x, frame.ball.y, 0);
    const ball3D = p3(frame.ball.x, frame.ball.y, ballZ);

    const trail3D = (frame.ball.trail || [])
      .map((pt, i, arr) => {
        const frac = (i / Math.max(1, arr.length - 1)) * progress;
        const proj = p3(pt.x, pt.y, computeBallZ(frame.step?.shotType, frac));
        return `${proj.x},${proj.y}`;
      })
      .join(' ');

    return (
      <svg
        ref={svgRef}
        viewBox={`0 0 ${VIEW3D_W} ${VIEW3D_H}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        className={`w-full h-auto block select-none ${drawEnabled || interactive ? 'cursor-crosshair touch-none' : ''}`}
      >
        <defs>
          <linearGradient id="frontWall3D" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={isPsa ? '#0d1f3c' : '#f1f5f9'} />
            <stop offset="100%" stopColor={isPsa ? '#162f58' : '#cbd5e1'} />
          </linearGradient>
          <radialGradient id="tGlow3D" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor={isPsa ? '#38bdf8' : '#f59e0b'} stopOpacity="0.4" />
            <stop offset="100%" stopColor={isPsa ? '#38bdf8' : '#f59e0b'} stopOpacity="0" />
          </radialGradient>
          <filter id="glow3D" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="1.8" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        <rect x="0" y="0" width={VIEW3D_W} height={VIEW3D_H} fill="#020617" />

        {/* 3D 前牆（含 Out Line、發球線、紅色 Tin 板） */}
        <polygon points={poly([flTop, frTop, frBot, flBot])} fill="url(#frontWall3D)" stroke="#334155" strokeWidth="1" />
        <line x1={flTop.x} y1={flTop.y} x2={frTop.x} y2={frTop.y} stroke={lineColor} strokeWidth="1.6" />
        <line x1={srvL.x} y1={srvL.y} x2={srvR.x} y2={srvR.y} stroke={lineColor} strokeWidth="1.2" />
        <polygon points={poly([tinL, tinR, frBot, flBot])} fill="#be123c" opacity="0.88" />
        <text x={VIEW3D_W / 2} y={tinL.y + 4.5} textAnchor="middle" fontSize="4.2" fontWeight="900" fill="#ffe4e6" letterSpacing="1.2">
          WSF TIN
        </text>

        {/* 左右玻璃側牆透視 */}
        <polygon points={poly([flTop, blTop, blBot, flBot])} fill={isPsa ? 'rgba(30, 58, 138, 0.25)' : 'rgba(226, 232, 240, 0.35)'} stroke="#475569" strokeWidth="0.9" />
        <polygon points={poly([frTop, brTop, brBot, frBot])} fill={isPsa ? 'rgba(30, 58, 138, 0.25)' : 'rgba(226, 232, 240, 0.35)'} stroke="#475569" strokeWidth="0.9" />
        <line x1={flTop.x} y1={flTop.y} x2={blTop.x} y2={blTop.y} stroke={lineColor} strokeWidth="1.2" opacity="0.8" />
        <line x1={frTop.x} y1={frTop.y} x2={brTop.x} y2={brTop.y} stroke={lineColor} strokeWidth="1.2" opacity="0.8" />

        {/* 3D 透視地板 */}
        <polygon points={poly([flBot, frBot, brBot, blBot])} fill={courtBg} stroke="#475569" strokeWidth="1.1" />

        {/* 地板紅線（短線、中線、左右發球格） */}
        <line x1={shortL.x} y1={shortL.y} x2={shortR.x} y2={shortR.y} stroke={lineColor} strokeWidth="1.3" />
        <line x1={halfTop.x} y1={halfTop.y} x2={halfBot.x} y2={halfBot.y} stroke={lineColor} strokeWidth="1.3" />
        <polygon
          points={poly([p3(0, SHORT_LINE_Y, 0), p3(25, SHORT_LINE_Y, 0), p3(25, SHORT_LINE_Y + 25, 0), p3(0, SHORT_LINE_Y + 25, 0)])}
          fill="none"
          stroke={lineColor}
          strokeWidth="1.1"
        />
        <polygon
          points={poly([p3(75, SHORT_LINE_Y, 0), p3(100, SHORT_LINE_Y, 0), p3(100, SHORT_LINE_Y + 25, 0), p3(75, SHORT_LINE_Y + 25, 0)])}
          fill="none"
          stroke={lineColor}
          strokeWidth="1.1"
        />

        {/* 3D T-Zone 光暈 */}
        <ellipse cx={tPt.x} cy={tPt.y} rx="18" ry="8" fill="url(#tGlow3D)" />
        <circle cx={tPt.x} cy={tPt.y} r="1.8" fill="#38bdf8" />

        {/* 3D 學員真實落點熱區疊加 */}
        {heatmapZones.map((hz) => {
          const hp = p3(isMirrored ? COURT_W - hz.x : hz.x, hz.y, 0);
          const isWinHeavy = hz.winners >= hz.errors;
          const color = isWinHeavy ? '#10b981' : '#f43f5e';
          const rx = Math.min(18, 8 + hz.total * 1.4) * hp.scale;
          return (
            <g key={hz.zone}>
              <ellipse cx={hp.x} cy={hp.y} rx={rx} ry={rx * 0.52} fill={color} opacity="0.32" stroke={color} strokeWidth="0.9" />
              <text x={hp.x} y={hp.y + 1.5} textAnchor="middle" fontSize="4.6" fontWeight="900" fill="#ffffff">
                {hz.winners}勝/{hz.errors}誤
              </text>
            </g>
          );
        })}

        {/* 3D 空檔雷達 */}
        {showRadar && !quizAwaiting && tDom.openZone && (() => {
          const op = p3(tDom.openZone.x, tDom.openZone.y, 0);
          return (
            <g>
              <ellipse cx={op.x} cy={op.y} rx={15 * op.scale} ry={8 * op.scale} fill="rgba(16,185,129,0.28)" stroke="#10b981" strokeWidth="1.1" strokeDasharray="3 2" />
              <text x={op.x} y={op.y + 1.6} textAnchor="middle" fontSize="5" fontWeight="900" fill="#d1fae5">空檔</text>
            </g>
          );
        })()}

        {/* 3D 衝突干擾警示圈 */}
        {conflictPoint && progress > 0.6 && (() => {
          const cp = p3(isMirrored ? COURT_W - conflictPoint.x : conflictPoint.x, conflictPoint.y, 0);
          return (
            <g>
              <ellipse cx={cp.x} cy={cp.y} rx={16 * cp.scale} ry={9 * cp.scale} fill="rgba(244,63,94,0.3)" stroke="#f43f5e" strokeWidth="1.4" strokeDasharray="3 2" />
              <text x={cp.x} y={cp.y - 10} textAnchor="middle" fontSize="5.2" fontWeight="900" fill="#fda4af">干擾衝突點</text>
            </g>
          );
        })()}

        {/* 3D 球路發光軌跡 */}
        {!quizAwaiting && trail3D && (
          <polyline
            points={trail3D}
            fill="none"
            stroke={activeShotMeta.color}
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            filter="url(#glow3D)"
          />
        )}

        {/* 3D 測驗目標圈 */}
        {quizAwaiting && effectivePattern?.quiz?.options?.map((opt) => {
          const qp = p3(opt.x, opt.y, 2);
          return (
            <g
              key={opt.id}
              transform={`translate(${qp.x}, ${qp.y})`}
              onClick={(e) => {
                e.stopPropagation();
                handleChooseQuizOption(opt);
              }}
              className="cursor-pointer"
            >
              <circle r="10.5" fill="#fbbf24" opacity="0.25" />
              <circle r="7.5" fill="#fbbf24" stroke="#0f172a" strokeWidth="1.3" />
              <text y="2.4" textAnchor="middle" fontSize="6.5" fontWeight="900" fill="#0f172a">{opt.id}</text>
            </g>
          );
        })}

        {/* 3D 立體球員 A & B（依前後深度排序，遠處先畫） */}
        {[
          { key: 'p1', pos: p1Pos, color: '#2563eb', label: 'A', y: frame.p1.y },
          { key: 'p2', pos: p2Pos, color: '#e11d48', label: 'B', y: frame.p2.y },
        ]
          .sort((a, b) => a.y - b.y)
          .map((pl) => (
            <g key={pl.key} transform={`translate(${pl.pos.x}, ${pl.pos.y})`}>
              <ellipse cx="0" cy="0" rx={7 * pl.pos.scale} ry={3.2 * pl.pos.scale} fill="rgba(0,0,0,0.45)" />
              <rect
                x={-3.4 * pl.pos.scale}
                y={-15 * pl.pos.scale}
                width={6.8 * pl.pos.scale}
                height={14 * pl.pos.scale}
                rx={3 * pl.pos.scale}
                fill={pl.color}
                stroke="#ffffff"
                strokeWidth="1"
              />
              <circle cx="0" cy={-18.5 * pl.pos.scale} r={4.2 * pl.pos.scale} fill={pl.color} stroke="#ffffff" strokeWidth="1.1" />
              <text y={-16.8 * pl.pos.scale} textAnchor="middle" fontSize={4.8 * pl.pos.scale} fontWeight="900" fill="#ffffff">
                {pl.label}
              </text>
            </g>
          ))}

        {/* 3D 球體 + 地板投影陰影 + 垂直高度虛線 */}
        {steps.length > 0 && !quizAwaiting && (
          <g>
            <ellipse cx={ballShadow.x} cy={ballShadow.y} rx="3.2" ry="1.5" fill="rgba(0,0,0,0.55)" />
            <line x1={ballShadow.x} y1={ballShadow.y} x2={ball3D.x} y2={ball3D.y} stroke="#fde047" strokeWidth="0.6" strokeDasharray="1.5 1.5" opacity="0.45" />
            <circle cx={ball3D.x} cy={ball3D.y} r={3.2 * ball3D.scale} fill="#fde047" stroke="#0f172a" strokeWidth="0.7" filter="url(#glow3D)" />
          </g>
        )}

        {/* 球評即時手繪層 */}
        {renderTelestratorLayer()}
      </svg>
    );
  };

  // ===== 2D 俯視戰術球場 SVG =====
  const render2DCourtSvg = () => {
    const fullPathStr = (frame.step?.ballPath || []).map((p) => `${p.x},${p.y}`).join(' ');
    const trailPathStr = (frame.ball?.trail || []).map((p) => `${p.x},${p.y}`).join(' ');

    return (
      <svg
        ref={svgRef}
        viewBox={`0 0 ${COURT_W} ${COURT_H}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        className={`w-full h-auto block select-none ${interactive || drawEnabled ? 'cursor-crosshair touch-none' : ''}`}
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
        <rect x="0" y="0" width={COURT_W} height="3.2" fill={isPsa ? '#1e3a8a' : '#b45309'} />
        <line x1="0" y1="3.2" x2={COURT_W} y2="3.2" stroke={lineColor} strokeWidth="1.2" />
        <line x1="0" y1={SHORT_LINE_Y} x2={COURT_W} y2={SHORT_LINE_Y} stroke={lineColor} strokeWidth="1" />
        <line x1="50" y1={SHORT_LINE_Y} x2="50" y2={COURT_H} stroke={lineColor} strokeWidth="1" />
        <rect x="0" y={SHORT_LINE_Y} width="25" height="25" fill="none" stroke={lineColor} strokeWidth="1" />
        <rect x="75" y={SHORT_LINE_Y} width="25" height="25" fill="none" stroke={lineColor} strokeWidth="1" />

        <circle cx={T_POINT.x} cy={T_POINT.y} r="13" fill="url(#tZoneGlow)" />
        <circle cx={T_POINT.x} cy={T_POINT.y} r="1.4" fill={isPsa ? '#38bdf8' : '#b45309'} opacity="0.85" />
        <text x={T_POINT.x} y={T_POINT.y - 3} textAnchor="middle" fontSize="4.2" fontWeight="900" fill={isPsa ? 'rgba(148,163,184,0.7)' : 'rgba(120,53,15,0.55)'}>
          T-ZONE
        </text>

        {/* 2D 學員真實落點熱區疊加 */}
        {heatmapZones.map((hz) => {
          const hx = isMirrored ? COURT_W - hz.x : hz.x;
          const isWinHeavy = hz.winners >= hz.errors;
          const color = isWinHeavy ? '#10b981' : '#f43f5e';
          const r = Math.min(13, 6 + hz.total * 1.1);
          return (
            <g key={hz.zone}>
              <circle cx={hx} cy={hz.y} r={r} fill={color} opacity="0.3" stroke={color} strokeWidth="0.9" />
              <text x={hx} y={hz.y + 1.2} textAnchor="middle" fontSize="3.4" fontWeight="900" fill="#ffffff">
                {hz.winners}勝/{hz.errors}誤
              </text>
            </g>
          );
        })}

        {showRadar && !quizAwaiting && tDom.openZone && (
          <g>
            <circle cx={tDom.openZone.x} cy={tDom.openZone.y} r="16" fill="url(#openSpaceGlow)" />
            <circle cx={tDom.openZone.x} cy={tDom.openZone.y} r="8" fill="none" stroke="#10b981" strokeWidth="0.9" strokeDasharray="2 2" />
            <text x={tDom.openZone.x} y={tDom.openZone.y + 1.5} textAnchor="middle" fontSize="3.6" fontWeight="900" fill="#ecfdf5">空檔</text>
          </g>
        )}

        {!quizAwaiting && fullPathStr && (
          <polyline points={fullPathStr} fill="none" stroke={activeShotMeta.color} strokeWidth="0.9" strokeDasharray="2.5 2.5" opacity="0.38" />
        )}
        {!quizAwaiting && trailPathStr && (
          <polyline points={trailPathStr} fill="none" stroke={activeShotMeta.color} strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" filter="url(#ballGlow)" />
        )}

        {!quizAwaiting && (frame.step?.ballPath || []).slice(1, -1).map((bp, i) => (
          <circle key={i} cx={bp.x} cy={bp.y} r="2.2" fill="none" stroke={activeShotMeta.color} strokeWidth="0.9" opacity="0.85" />
        ))}

        {conflictPoint && progress > 0.6 && (
          <g transform={`translate(${isMirrored ? COURT_W - conflictPoint.x : conflictPoint.x}, ${conflictPoint.y})`}>
            <circle r="13" fill="rgba(244, 63, 94, 0.25)" />
            <circle r="9" fill="none" stroke="#f43f5e" strokeWidth="1.2" strokeDasharray="2 2" />
            <text y="-10.5" textAnchor="middle" fontSize="3.8" fontWeight="900" fill="#fda4af">干擾衝突點</text>
          </g>
        )}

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

        <g transform={`translate(${frame.p1.x}, ${frame.p1.y})`}>
          <circle r="6.2" fill="#2563eb" opacity="0.22" />
          <circle r="4.6" fill="#2563eb" stroke="#ffffff" strokeWidth="1.2" />
          <text y="1.6" textAnchor="middle" fontSize="4.5" fontWeight="900" fill="#ffffff">A</text>
        </g>

        <g transform={`translate(${frame.p2.x}, ${frame.p2.y})`}>
          <circle r="6.2" fill="#e11d48" opacity="0.22" />
          <circle r="4.6" fill="#e11d48" stroke="#ffffff" strokeWidth="1.2" />
          <text y="1.6" textAnchor="middle" fontSize="4.5" fontWeight="900" fill="#ffffff">B</text>
        </g>

        {steps.length > 0 && !quizAwaiting && (
          <g transform={`translate(${frame.ball.x}, ${frame.ball.y})`}>
            <ellipse cx="0.8" cy={1.2 + (frame.ball.scale - 1) * 3} rx={1.8} ry={1.1} fill="rgba(0,0,0,0.45)" />
            <circle r={2.0 * frame.ball.scale} fill="#fde047" stroke="#0f172a" strokeWidth="0.6" filter="url(#ballGlow)" />
          </g>
        )}

        {renderTelestratorLayer()}
      </svg>
    );
  };

  const renderSimulatorBody = (fullscreenView = false) => (
    <div className={fullscreenView ? 'grid grid-cols-1 lg:grid-cols-12 gap-6 items-center max-w-6xl mx-auto w-full' : 'space-y-4'}>
      <div className={fullscreenView ? 'lg:col-span-7 space-y-4' : 'space-y-3.5'}>
        {/* 頂部廣播控制列 */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-900 text-white text-[11px] font-black border border-slate-700">
              <Sparkles size={12} className="text-amber-400" />
              {steps.length > 0 ? `第 ${stepIdx + 1} / ${steps.length} 拍` : '點擊球場開始編排'}
            </span>
            {frame.step && !quizAwaiting && (
              <span className="px-2.5 py-1 rounded-lg text-[11px] font-black text-slate-950" style={{ backgroundColor: activeShotMeta.color }}>
                {frame.step.shotName || activeShotMeta.label}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => setView3D((v) => !v)}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-black border transition-all ${
                use3D
                  ? 'bg-blue-600 text-white border-blue-500 shadow-xs'
                  : fullscreenView
                  ? 'bg-slate-800 text-slate-200 border-slate-700'
                  : 'bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100'
              }`}
              title="切換 3D 立體玻璃壁球場與 2D 俯視圖"
            >
              <Box size={12} /> {use3D ? '3D 立體' : '2D 俯視'}
            </button>
            {!interactive && (
              <button
                type="button"
                onClick={() => setDrawEnabled((d) => !d)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-black border transition-all ${
                  drawEnabled
                    ? 'bg-rose-600 text-white border-rose-500 shadow-xs'
                    : fullscreenView
                    ? 'bg-slate-800 text-slate-200 border-slate-700'
                    : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200'
                }`}
                title="開啟球評即時手繪畫筆，直接在球場上畫線講解"
              >
                <PenTool size={12} /> 球評畫筆
              </button>
            )}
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
                <Brain size={12} /> {quizMode ? '測驗 ON' : '決策測驗'}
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
            >
              <Radar size={12} /> 空檔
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
              >
                <FlipHorizontal2 size={12} /> {isMirrored ? '左手' : '右手'}
              </button>
            )}
            <button
              type="button"
              onClick={() => setCourtSkin((s) => (s === 'psa' ? 'wood' : 'psa'))}
              className={`px-2 py-1 rounded-lg text-[11px] font-black border ${
                fullscreenView ? 'bg-slate-800 text-slate-200 border-slate-700' : 'bg-slate-100 text-slate-700 border-slate-200'
              }`}
            >
              {isPsa ? '藍場' : '木場'}
            </button>
            {!interactive && steps.length > 0 && (
              <button
                type="button"
                disabled={isExportingVideo}
                onClick={handleExportVideo}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-black bg-emerald-600 hover:bg-emerald-500 text-white transition-colors disabled:opacity-50"
                title="一鍵錄製並下載戰術動畫短片 (.webm)"
              >
                {isExportingVideo ? <Loader2 size={12} className="animate-spin" /> : <Video size={12} />}
                {isExportingVideo ? '錄製中' : '匯出短片'}
              </button>
            )}
            {!interactive && (
              <button
                type="button"
                onClick={() => setIsFullscreen((f) => !f)}
                className={`p-1.5 rounded-lg border transition-colors ${
                  fullscreenView ? 'bg-rose-600 text-white border-rose-500' : 'bg-slate-900 text-white border-slate-800 hover:bg-slate-700'
                }`}
                title={fullscreenView ? '退出大螢幕教學模式 (Esc)' : '大螢幕教學投影模式'}
              >
                {fullscreenView ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
              </button>
            )}
          </div>
        </div>

        {/* 球評即時畫筆工具條 */}
        {drawEnabled && (
          <div className="bg-slate-900 text-white border border-rose-500/40 rounded-xl px-3 py-2 flex flex-wrap items-center justify-between gap-2 animate-in fade-in">
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-black text-rose-300">✏️ 球評畫筆已啟用（可直接於球場拖曳畫線）</span>
              <div className="flex items-center gap-1">
                {PEN_COLORS.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setPenColor(c.hex)}
                    className={`w-5 h-5 rounded-full border-2 transition-transform ${
                      penColor === c.hex ? 'border-white scale-115' : 'border-transparent opacity-70'
                    }`}
                    style={{ backgroundColor: c.hex }}
                    title={`${c.label}色畫筆`}
                  />
                ))}
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setStrokes((prev) => prev.slice(0, -1))}
                disabled={visibleStrokes.length === 0}
                className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-bold flex items-center gap-1 disabled:opacity-40"
              >
                <Undo2 size={12} /> 撤銷
              </button>
              <button
                type="button"
                onClick={() => setStrokes((prev) => prev.filter((s) => s.is3D !== use3D))}
                disabled={visibleStrokes.length === 0}
                className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-rose-600 text-[11px] font-bold flex items-center gap-1 disabled:opacity-40"
              >
                <Eraser size={12} /> 清空
              </button>
            </div>
          </div>
        )}

        {/* 即時 T 點控制優勢條 */}
        {showRadar && steps.length > 0 && (
          <div className="rounded-xl px-3.5 py-2 border bg-slate-900 text-white border-slate-800">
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

        {/* 2D / 3D 動態壁球場 */}
        <div className={`mx-auto ${fullscreenView ? (use3D ? 'max-w-[540px]' : 'max-w-[440px]') : compact ? 'max-w-[290px]' : use3D ? 'max-w-[460px]' : 'max-w-[355px]'} w-full`}>
          <div className="relative rounded-2xl overflow-hidden shadow-xl border-4 border-slate-800 bg-slate-950">
            {use3D ? render3DCourtSvg() : render2DCourtSvg()}

            {interactive && (
              <div className="absolute bottom-2 inset-x-2 bg-slate-950/85 backdrop-blur-sm text-amber-300 text-[11px] font-bold px-3 py-1.5 rounded-xl border border-amber-400/30 flex items-center justify-center gap-1.5 pointer-events-none">
                <Crosshair size={13} /> {interactiveHint}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 右／下方區域 */}
      <div className={fullscreenView ? 'lg:col-span-5 space-y-4' : 'space-y-3.5'}>
        {fullscreenView && (
          <div className="space-y-1 border-b border-slate-800 pb-3">
            <div className="text-xs font-black text-blue-400 uppercase tracking-widest">
              大螢幕教學模式 · 空白鍵播放 / ← → 切拍 / Esc 退出
            </div>
            <h3 className="text-2xl font-black text-white">{pattern?.title}</h3>
          </div>
        )}

        {quizAwaiting && effectivePattern?.quiz && (
          <div className="bg-amber-50 border-2 border-amber-400 rounded-2xl p-4 space-y-3 shadow-md animate-in zoom-in-95">
            <div className="flex items-center gap-2 text-amber-900 text-xs font-black">
              <Brain size={16} className="text-amber-600" /> 關鍵決策挑戰：下一拍你打哪裡？
            </div>
            <p className="text-xs font-bold text-amber-950 leading-relaxed">{effectivePattern.quiz.question}</p>
            <div className="grid grid-cols-1 gap-2">
              {effectivePattern.quiz.options.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleChooseQuizOption(opt)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white hover:bg-amber-100 border border-amber-300 text-left text-xs font-black text-slate-900 flex items-center gap-2.5 transition-all active:scale-[0.98]"
                >
                  <span className="w-6 h-6 rounded-lg bg-amber-400 text-slate-950 flex items-center justify-center shrink-0">{opt.id}</span>
                  <span>{opt.label}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {quizAnswer && (
          <div
            className={`rounded-2xl p-4 border-2 flex items-start gap-3 animate-in fade-in ${
              quizAnswer.isCorrect ? 'bg-emerald-50 border-emerald-300 text-emerald-950' : 'bg-rose-50 border-rose-300 text-rose-950'
            }`}
          >
            {quizAnswer.isCorrect ? <CheckCircle2 size={18} className="text-emerald-600 shrink-0 mt-0.5" /> : <XCircle size={18} className="text-rose-600 shrink-0 mt-0.5" />}
            <div className="space-y-1">
              <div className="text-xs font-black">{quizAnswer.isCorrect ? '🎯 職業級判斷！答對了！' : '💡 差一點！看看職業選手的選擇：'}</div>
              <p className="text-xs font-medium leading-relaxed">{quizAnswer.feedback}</p>
            </div>
          </div>
        )}

        {steps.length > 0 && (
          <div className="bg-slate-900 text-white rounded-2xl p-3.5 space-y-3 border border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => { setIsPlaying(false); setQuizAwaiting(false); setStepIdx((i) => Math.max(0, i - 1)); setProgress(0); }}
                  className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors"
                >
                  <SkipBack size={15} />
                </button>
                <button
                  type="button"
                  disabled={quizAwaiting}
                  onClick={() => {
                    if (!isPlaying && stepIdx === steps.length - 1 && progress >= 0.99) {
                      setStepIdx(0); setProgress(0); setQuizAnswer(null);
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
                  onClick={() => { setIsPlaying(false); setQuizAwaiting(false); setStepIdx((i) => Math.min(steps.length - 1, i + 1)); setProgress(0); }}
                  className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors"
                >
                  <SkipForward size={15} />
                </button>
                <button
                  type="button"
                  onClick={() => { setStepIdx(0); setProgress(0); setQuizAwaiting(false); setQuizAnswer(null); setIsPlaying(true); }}
                  className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors"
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
                >
                  <Repeat size={14} />
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <span className="text-[10px] font-mono text-slate-400 w-10 shrink-0">定格軸</span>
              <input
                type="range"
                min="0"
                max="100"
                value={Math.round(progress * 100)}
                onChange={(e) => { setIsPlaying(false); setProgress(Number(e.target.value) / 100); }}
                className="flex-1 h-1.5 accent-amber-400 cursor-pointer"
              />
              <span className="text-[10px] font-mono text-amber-300 w-9 text-right tabular-nums">{Math.round(progress * 100)}%</span>
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {steps.map((st, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => { setQuizAwaiting(false); setStepIdx(idx); setProgress(0); }}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap transition-all border ${
                    idx === stepIdx ? 'bg-white text-slate-900 border-white' : 'bg-slate-800/80 text-slate-400 border-slate-700 hover:text-white'
                  }`}
                >
                  #{idx + 1} {st.hitter === 1 ? '藍' : '紅'}·{st.shotName || SHOT_STYLE_META[st.shotType]?.label || '球路'}
                </button>
              ))}
            </div>
          </div>
        )}

        {frame.step?.tip && !quizAwaiting && (
          <div className={`rounded-2xl p-4 flex items-start gap-3 border ${fullscreenView ? 'bg-slate-900 border-slate-800 text-slate-100' : 'bg-blue-50 border-blue-200/80'}`}>
            <div className="w-7 h-7 rounded-lg bg-blue-600 text-white text-xs font-black flex items-center justify-center shrink-0 mt-0.5">{stepIdx + 1}</div>
            <div>
              <div className={`text-xs font-black ${fullscreenView ? 'text-blue-300' : 'text-blue-900'}`}>教練戰術拆解 · {frame.step.shotName}</div>
              <p className={`mt-1 leading-relaxed font-medium ${fullscreenView ? 'text-sm text-slate-200' : 'text-xs text-blue-800/90'}`}>{frame.step.tip}</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <>
      {renderSimulatorBody(false)}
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
