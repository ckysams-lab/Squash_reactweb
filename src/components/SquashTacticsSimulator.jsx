// src/components/SquashTacticsSimulator.jsx — v4.0 世界級 Three.js WebGL 3D 玻璃球場戰術工作站（360° 自由運鏡 + 球評畫筆 + 影片匯出 + 熱區疊加 + 決策測驗）

import React, { useState, useEffect, useRef, useMemo, lazy, Suspense } from 'react';
import {
  Play, Pause, RotateCcw, SkipBack, SkipForward, Repeat, Sparkles, Crosshair,
  Radar, Brain, Maximize2, Minimize2, CheckCircle2, XCircle, FlipHorizontal2,
  Box, PenTool, Eraser, Undo2, Video, Loader2, SlidersHorizontal
} from 'lucide-react';
import {
  COURT_W,
  COURT_H,
  SHORT_LINE_Y,
  T_POINT,
  SHOT_STYLE_META,
  samplePolyline,
  interpolateRallyFrame,
  computeTDominance,
  mirrorPatternHorizontal,
  simplifyPlayerPath,
  getStepDurationMs,
} from '../features/tactics/patterns';
import {
  VIEW3D_W,
  VIEW3D_H,
  computeBallZ,
  buildDense3DBallTrail,
} from '../features/tactics/projection3d';
const SquashCourt3DCanvas = lazy(() => import('./SquashCourt3DCanvas'));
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
  pathDrawMode = null, // null | 'p1' | 'p2'（手繪藍／紅球員跑動路徑模式）
  onPlayerPathDrawn = null,
  previewP1Path = [],
  previewP2Path = [],
  focusStepIdx = null,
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
  const [showRadar, setShowRadar] = useState(false); // 預設關閉空檔條，保持畫面乾淨，需要時可於更多工具開啟
  const [showMoreTools, setShowMoreTools] = useState(false);
  const [isMirrored, setIsMirrored] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // 球評即時手繪畫筆（Live Telestrator）
  const [drawEnabled, setDrawEnabled] = useState(false);
  const [penColor, setPenColor] = useState('#fbbf24');
  const [strokes, setStrokes] = useState([]); // [{ color, points: [{x,y}], is3D }]
  const [activeStroke, setActiveStroke] = useState(null);
  const [activePlayerDraw2D, setActivePlayerDraw2D] = useState(null); // [{x, y}] 2D 手繪球員跑動路線預覽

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

  // 編排模式點擊特定拍數時，平滑預覽該拍（不影響正常播放）
  useEffect(() => {
    if (focusStepIdx === null || focusStepIdx === undefined) return;
    if (focusStepIdx >= 0 && focusStepIdx < steps.length) {
      setStepIdx(focusStepIdx);
      setProgress(0.85);
      setIsPlaying(false);
    }
  }, [focusStepIdx, steps.length]);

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

      const currentStepDuration = getStepDurationMs(steps[stepIdx]) || STEP_DURATION_MS;
      const deltaProgress = (dt * speed) / currentStepDuration;
      setProgress((prev) => {
        const next = prev + deltaProgress;
        if (next >= 1) {
          const remainder = Math.min(0.25, next - 1);
          const nextStep = stepIdx + 1;
          if (nextStep < steps.length) {
            if (quizMode && hasQuiz && nextStep === effectivePattern.quiz.stepIndex && !quizAnswer) {
              setStepIdx(nextStep);
              setIsPlaying(false);
              setQuizAwaiting(true);
              return 0;
            }
            setStepIdx(nextStep);
            return remainder;
          }
          if (loop && !quizMode) {
            setStepIdx(0);
            return remainder;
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
    // 2D 模式下直接拖曳繪製藍／紅球員跑動路線
    if (pathDrawMode && !use3D) {
      const pt = getSvgPoint(e);
      if (!pt) return;
      e.currentTarget.setPointerCapture?.(e.pointerId);
      setActivePlayerDraw2D([pt]);
      return;
    }
    if (drawEnabled) {
      const pt = getSvgPoint(e);
      if (!pt) return;
      e.currentTarget.setPointerCapture?.(e.pointerId);
      setActiveStroke({ color: penColor, points: [pt], is3D: use3D });
      return;
    }
    if (interactive && onCourtClick && !use3D) {
      const pt = getSvgPoint(e);
      if (!pt) return;
      onCourtClick({
        x: Math.max(4, Math.min(96, Math.round(pt.x))),
        y: Math.max(8, Math.min(148, Math.round(pt.y))),
      });
    }
  };

  const handlePointerMove = (e) => {
    if (pathDrawMode && !use3D && activePlayerDraw2D) {
      const pt = getSvgPoint(e);
      if (!pt) return;
      setActivePlayerDraw2D((prev) => (prev ? [...prev, pt] : null));
      return;
    }
    if (!drawEnabled || !activeStroke) return;
    const pt = getSvgPoint(e);
    if (!pt) return;
    setActiveStroke((prev) => (prev ? { ...prev, points: [...prev.points, pt] } : null));
  };

  const handlePointerUp = () => {
    if (pathDrawMode && !use3D && activePlayerDraw2D) {
      const simplified = simplifyPlayerPath(activePlayerDraw2D, 14);
      setActivePlayerDraw2D(null);
      if (simplified.length >= 2 && onPlayerPathDrawn) {
        onPlayerPathDrawn(pathDrawMode, simplified);
      }
      return;
    }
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
      const { exportPatternToVideo } = await import('../features/tactics/videoExport');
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

  // ===== 世界級 Three.js WebGL 真 3D 玻璃壁球場（含球評畫筆疊層） =====
  const render3DCourtWebGL = (fullscreenView = false) => {
    const physicsShotType = frame.step?.outcome === 'error' ? 'tin' : frame.step?.shotType;
    const stepPath = frame.step?.ballPath || null;
    const ballZ = computeBallZ(physicsShotType, progress, stepPath);
    const trail3D = !quizAwaiting
      ? buildDense3DBallTrail(stepPath, physicsShotType, progress, samplePolyline, 28)
      : [];

    const mappedHeatmaps = heatmapZones.map((hz) => ({
      ...hz,
      x: isMirrored ? COURT_W - hz.x : hz.x,
    }));

    const mappedConflict =
      conflictPoint && progress > 0.6
        ? { x: isMirrored ? COURT_W - conflictPoint.x : conflictPoint.x, y: conflictPoint.y }
        : null;

    const showTelestratorOverlay = drawEnabled || visibleStrokes.length > 0 || (activeStroke && activeStroke.is3D);

    return (
      <div className="relative w-full">
        <Suspense
          fallback={
            <div className="flex items-center justify-center rounded-2xl bg-slate-950/90 text-slate-400 text-xs font-bold h-[370px] sm:h-[430px]">
              載入 3D 玻璃球場引擎中...
            </div>
          }
        >
          <SquashCourt3DCanvas
            courtSkin={courtSkin}
            p1={frame.p1}
            p2={frame.p2}
            ball={steps.length > 0 && !quizAwaiting ? { x: frame.ball.x, y: frame.ball.y, z: ballZ } : null}
            ballTrail={trail3D}
            trailColor={activeShotMeta.color}
            openZone={showRadar && !quizAwaiting ? tDom.openZone : null}
            conflictPoint={mappedConflict}
            heatmapZones={mappedHeatmaps}
            quizOptions={quizAwaiting ? effectivePattern?.quiz?.options || [] : []}
            p1Path={previewP1Path.length >= 2 ? previewP1Path : (frame.step?.p1Path || [])}
            p2Path={previewP2Path.length >= 2 ? previewP2Path : (frame.step?.p2Path || [])}
            pathDrawMode={!drawEnabled ? pathDrawMode : null}
            onPlayerPathDrawn={onPlayerPathDrawn}
            hitter={frame.step?.hitter ?? 1}
            shotType={physicsShotType || 'drive'}
            progress={progress}
            outcome={frame.step?.outcome || 'normal'}
            isPlaying={isPlaying && !quizAwaiting}
            interactive={interactive && !drawEnabled}
            onFloorClick={onCourtClick}
            onQuizOptionClick={handleChooseQuizOption}
            heightClass={fullscreenView ? 'h-[440px] sm:h-[520px]' : compact ? 'h-[300px]' : 'h-[370px] sm:h-[430px]'}
          />
        </Suspense>

        {/* 球評即時手繪疊層（啟用畫筆時可直接於 3D 球場畫面畫線講解） */}
        {showTelestratorOverlay && (
          <svg
            ref={svgRef}
            viewBox={`0 0 ${VIEW3D_W} ${VIEW3D_H}`}
            preserveAspectRatio="none"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            className={`absolute inset-0 w-full h-full z-20 select-none ${
              drawEnabled ? 'pointer-events-auto cursor-crosshair touch-none' : 'pointer-events-none'
            }`}
          >
            {renderTelestratorLayer()}
          </svg>
        )}
      </div>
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

        {/* 2D 藍／紅球員自訂跑動路線（含手繪中預覽） */}
        {(() => {
          const p1Pts = activePlayerDraw2D && pathDrawMode === 'p1'
            ? activePlayerDraw2D
            : previewP1Path.length >= 2
            ? previewP1Path
            : (frame.step?.p1Path || []);
          const p2Pts = activePlayerDraw2D && pathDrawMode === 'p2'
            ? activePlayerDraw2D
            : previewP2Path.length >= 2
            ? previewP2Path
            : (frame.step?.p2Path || []);
          return (
            <g>
              {p1Pts.length >= 2 && (
                <polyline
                  points={p1Pts.map((p) => `${p.x},${p.y}`).join(' ')}
                  fill="none"
                  stroke="#3b82f6"
                  strokeWidth="1.6"
                  strokeDasharray="3 2"
                  strokeLinecap="round"
                  opacity="0.9"
                />
              )}
              {p2Pts.length >= 2 && (
                <polyline
                  points={p2Pts.map((p) => `${p.x},${p.y}`).join(' ')}
                  fill="none"
                  stroke="#f43f5e"
                  strokeWidth="1.6"
                  strokeDasharray="3 2"
                  strokeLinecap="round"
                  opacity="0.9"
                />
              )}
            </g>
          );
        })()}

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
              title="切換 3D 立體與 2D 俯視圖"
            >
              <Box size={12} /> {use3D ? '3D' : '2D'}
            </button>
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
                <Brain size={12} /> {quizMode ? '測驗中' : '小測驗'}
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowMoreTools((m) => !m)}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all ${
                showMoreTools || drawEnabled || isMirrored || showRadar
                  ? 'bg-slate-900 text-white border-slate-800'
                  : fullscreenView
                  ? 'bg-slate-800 text-slate-200 border-slate-700'
                  : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200'
              }`}
            >
              <SlidersHorizontal size={12} /> 工具
            </button>
          </div>
        </div>

        {/* 展開式輔助工具列（平時收合，維持乾淨介面） */}
        {showMoreTools && (
          <div className={`flex flex-wrap items-center gap-1.5 p-2 rounded-xl border animate-in fade-in ${
            fullscreenView ? 'bg-slate-900 border-slate-800' : 'bg-slate-50 border-slate-200'
          }`}>
            {!interactive && (
              <button
                type="button"
                onClick={() => setDrawEnabled((d) => !d)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all ${
                  drawEnabled ? 'bg-rose-600 text-white border-rose-500' : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                <PenTool size={12} /> 畫筆標註
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowRadar((r) => !r)}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all ${
                showRadar ? 'bg-emerald-600 text-white border-emerald-500' : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              <Radar size={12} /> T 點空檔分析
            </button>
            {!interactive && (
              <button
                type="button"
                onClick={() => setIsMirrored((m) => !m)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all ${
                  isMirrored ? 'bg-indigo-600 text-white border-indigo-500' : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                <FlipHorizontal2 size={12} /> {isMirrored ? '左手視角' : '右手視角'}
              </button>
            )}
            <button
              type="button"
              onClick={() => setCourtSkin((s) => (s === 'psa' ? 'wood' : 'psa'))}
              className="px-2.5 py-1 rounded-lg text-[11px] font-bold border bg-white text-slate-700 border-slate-200 hover:bg-slate-100"
            >
              {isPsa ? '切換木場' : '切換藍場'}
            </button>
            {!interactive && steps.length > 0 && (
              <button
                type="button"
                disabled={isExportingVideo}
                onClick={handleExportVideo}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-emerald-600 hover:bg-emerald-500 text-white disabled:opacity-50"
              >
                {isExportingVideo ? <Loader2 size={12} className="animate-spin" /> : <Video size={12} />}
                {isExportingVideo ? '匯出中' : '匯出短片'}
              </button>
            )}
            {!interactive && (
              <button
                type="button"
                onClick={() => setIsFullscreen((f) => !f)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-slate-900 text-white hover:bg-slate-700"
              >
                {fullscreenView ? <Minimize2 size={12} /> : <Maximize2 size={12} />}
                {fullscreenView ? '退出全螢幕' : '全螢幕投影'}
              </button>
            )}
          </div>
        )}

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
        <div className={`mx-auto ${fullscreenView ? (use3D ? 'max-w-[680px]' : 'max-w-[440px]') : compact ? 'max-w-[320px]' : use3D ? 'max-w-[580px]' : 'max-w-[355px]'} w-full`}>
          <div className="relative rounded-2xl overflow-hidden shadow-xl border-4 border-slate-800 bg-slate-950">
            {use3D ? render3DCourtWebGL(fullscreenView) : render2DCourtSvg()}

            {/* PSA 轉播級本拍結果判定徽章（鬆球失誤 / 下網 Tin / 致勝得分 Winner） */}
            {!quizAwaiting && frame.step?.outcome === 'loose' && progress > 0.35 && (
              <div className="absolute top-12 left-1/2 -translate-x-1/2 z-20 px-3.5 py-1.5 rounded-full bg-amber-500/95 text-slate-950 text-[11px] font-black shadow-lg border border-amber-200 whitespace-nowrap animate-in zoom-in-95 pointer-events-none">
                ⚠️ 失誤鬆球 · 重心失衡暴露截擊空檔！
              </div>
            )}
            {!quizAwaiting && frame.step?.outcome === 'error' && progress > 0.55 && (
              <div className="absolute top-12 left-1/2 -translate-x-1/2 z-20 px-4 py-1.5 rounded-full bg-rose-600/95 text-white text-xs font-black shadow-xl border border-rose-300 whitespace-nowrap animate-in zoom-in-95 pointer-events-none">
                ❌ TIN 下網失誤 · 回合結束！
              </div>
            )}
            {!quizAwaiting && frame.step?.outcome === 'winner' && progress > 0.58 && (
              <div className="absolute top-12 left-1/2 -translate-x-1/2 z-20 px-4 py-1.5 rounded-full bg-emerald-500/95 text-slate-950 text-xs font-black shadow-xl border border-emerald-200 whitespace-nowrap animate-in zoom-in-95 pointer-events-none">
                🏆 WINNER 致勝得分！對手撲救不及
              </div>
            )}

            {interactive && (
              <div className="absolute bottom-2 inset-x-2 z-20 bg-slate-950/85 backdrop-blur-sm text-amber-300 text-[11px] font-bold px-3 py-1.5 rounded-xl border border-amber-400/30 flex items-center justify-center gap-1.5 pointer-events-none">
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
