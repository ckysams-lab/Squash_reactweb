// src/components/MatchHawkEyeAnalyzer.jsx — Two Dots AI 風格 3D 數位孿生比賽影片分析室
// 支援：可拖曳 4 角＋WSF 紅線對齊網格、球衣顏色防互換鎖定、AI 深度預掃描（雙向平滑＋依對手真實接球點重建 3D 球路）
import React, { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import {
  Upload, Play, Pause, RotateCcw, Crosshair, Radar, Scissors, FastForward,
  Loader2, Sparkles, CheckCircle2, Activity, Eye, EyeOff, Brain
} from 'lucide-react';
import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision';
import {
  WSF_T_LOGICAL,
  computeHomographyMatrix,
  computeInverseHomographyMatrix,
  getProjectedCourtGridLines,
  projectPointHomography,
  logicalDistToMeters,
  computePlayerCourtMetrics,
  detectActiveRallies,
  reconstructShot3D,
  matchPlayersWithJerseyColor,
  buildDeepAnalysisFromTimeline,
} from '../features/hawkeye/courtVision';
import HawkEye3DCourt from './HawkEye3DCourt';
import { useFeedback } from '../context/FeedbackContext';

const MEDIAPIPE_WASM_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm';
const POSE_MODEL_FULL_URL =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task';
const POSE_MODEL_LITE_URL =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';

const CORNER_LABELS = ['1. 前左角', '2. 前右角', '3. 後右角', '4. 後左角'];
const DEFAULT_GLASS_CORNERS = [
  { x: 0.28, y: 0.42 },
  { x: 0.72, y: 0.42 },
  { x: 0.92, y: 0.92 },
  { x: 0.08, y: 0.92 },
];

function formatTimeSec(sec = 0) {
  const s = Math.max(0, Math.floor(sec));
  const mm = Math.floor(s / 60);
  const ss = String(s % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

/** 從縮放畫布中取樣球員胸口區域的平均 RGB 球衣顏色，供換位時鎖定 ID */
function sampleTorsoColor(ctx, w, h, normX, normY) {
  if (!ctx) return null;
  const cx = Math.max(2, Math.min(w - 3, Math.round(normX * w)));
  const cy = Math.max(2, Math.min(h - 3, Math.round(normY * h)));
  try {
    const data = ctx.getImageData(cx - 2, cy - 2, 5, 5).data;
    let r = 0;
    let g = 0;
    let b = 0;
    const count = data.length / 4;
    for (let i = 0; i < data.length; i += 4) {
      r += data[i];
      g += data[i + 1];
      b += data[i + 2];
    }
    return { r: r / count, g: g / count, b: b / count };
  } catch {
    return null;
  }
}

/** 依時間點在預掃描時間軸中做線性插值，達成 60fps 零延遲精準回放 */
function sampleDeepFrameAtTime(frames, t) {
  if (!frames || frames.length === 0) return { p1: null, p2: null };
  if (t <= frames[0].t) return { p1: frames[0].p1, p2: frames[0].p2 };
  const last = frames[frames.length - 1];
  if (t >= last.t) return { p1: last.p1, p2: last.p2 };

  let lo = 0;
  let hi = frames.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (frames[mid].t <= t) lo = mid;
    else hi = mid;
  }
  const a = frames[lo];
  const b = frames[hi];
  const frac = b.t > a.t ? Math.max(0, Math.min(1, (t - a.t) / (b.t - a.t))) : 0;
  const interp = (pa, pb) => {
    if (pa && pb) return { x: pa.x + (pb.x - pa.x) * frac, y: pa.y + (pb.y - pa.y) * frac };
    return pa || pb || null;
  };
  return { p1: interp(a.p1, b.p1), p2: interp(a.p2, b.p2) };
}

export default function MatchHawkEyeAnalyzer() {
  const { toast } = useFeedback();

  const [videoUrl, setVideoUrl] = useState('');
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  const [p1Name, setP1Name] = useState('Player A');
  const [p2Name, setP2Name] = useState('Player B');

  const [corners, setCorners] = useState([]);
  const [draggingCornerIdx, setDraggingCornerIdx] = useState(null);
  const [showCornerOverlay, setShowCornerOverlay] = useState(true);
  const [trackingEnabled, setTrackingEnabled] = useState(true);
  const [showShotLine, setShowShotLine] = useState(true);
  const [skipDeadTime, setSkipDeadTime] = useState(true);

  const [engineStatus, setEngineStatus] = useState('loading');
  const [isScanningRallies, setIsScanningRallies] = useState(false);
  const [isDeepScanning, setIsDeepScanning] = useState(false);
  const [scanProgress, setScanProgress] = useState(0);
  const [rallyResult, setRallyResult] = useState({ rallies: [], activeSec: 0, deadTimeSavedPct: 0 });

  // 深度預掃描結果（一旦建立，回放完全零延遲且球路連向對手真實接球點！）
  const [deepAnalysis, setDeepAnalysis] = useState(null); // { frames, shots }

  const [liveCourtPos, setLiveCourtPos] = useState({ p1: null, p2: null });
  const [activeShot, setActiveShot] = useState(null);
  const [shotCount, setShotCount] = useState(0);
  const [p1Metrics, setP1Metrics] = useState(() => computePlayerCourtMetrics([]));
  const [p2Metrics, setP2Metrics] = useState(() => computePlayerCourtMetrics([]));

  const videoRef = useRef(null);
  const videoBoxRef = useRef(null);
  const landmarkerRef = useRef(null);
  const colorCanvasRef = useRef(null);
  const rafRef = useRef(null);
  const lastVideoTimeRef = useRef(-1);
  const lastTsRef = useRef(0);
  const p1HistoryRef = useRef([]);
  const p2HistoryRef = useRef([]);
  const lastP1Ref = useRef(null);
  const lastP2Ref = useRef(null);
  const p1ColorRef = useRef(null);
  const p2ColorRef = useRef(null);
  const prevWristsRef = useRef({ p1: null, p2: null });
  const swingStreakRef = useRef({ p1: 0, p2: 0 });
  const lastShotTsRef = useRef(0);
  const lastHitterRef = useRef(null);
  const lastDeepShotIdRef = useRef('');

  const homographyH = useMemo(
    () => (corners.length === 4 ? computeHomographyMatrix(corners) : null),
    [corners]
  );

  // 逆向透視紅線對齊網格（拖曳 4 角時即時對齊真實球場短線與中線）
  const projectedGridLines = useMemo(() => {
    if (corners.length !== 4) return [];
    const invH = computeInverseHomographyMatrix(corners);
    return getProjectedCourtGridLines(invH);
  }, [corners]);

  const p1DistToT = useMemo(
    () => (liveCourtPos.p1 ? logicalDistToMeters(liveCourtPos.p1, WSF_T_LOGICAL).toFixed(1) : '0.0'),
    [liveCourtPos.p1]
  );
  const p2DistToT = useMemo(
    () => (liveCourtPos.p2 ? logicalDistToMeters(liveCourtPos.p2, WSF_T_LOGICAL).toFixed(1) : '0.0'),
    [liveCourtPos.p2]
  );

  // 初始化雙人 MediaPipe PoseLandmarker (Full 優先)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        setEngineStatus('loading');
        const vision = await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_URL);
        let landmarker = null;
        const attempts = [
          { model: POSE_MODEL_FULL_URL, delegate: 'GPU' },
          { model: POSE_MODEL_FULL_URL, delegate: 'CPU' },
          { model: POSE_MODEL_LITE_URL, delegate: 'GPU' },
          { model: POSE_MODEL_LITE_URL, delegate: 'CPU' },
        ];
        for (const { model, delegate } of attempts) {
          try {
            landmarker = await PoseLandmarker.createFromOptions(vision, {
              baseOptions: { modelAssetPath: model, delegate },
              runningMode: 'VIDEO',
              numPoses: 2,
              minPoseDetectionConfidence: 0.55,
              minPosePresenceConfidence: 0.55,
              minTrackingConfidence: 0.55,
            });
            break;
          } catch {
            // fallback
          }
        }
        if (!landmarker) throw new Error('Init failed');
        if (cancelled) {
          landmarker.close();
          return;
        }
        landmarkerRef.current = landmarker;
        setEngineStatus('ready');
      } catch (err) {
        console.error('Hawk-Eye Pose init failed:', err);
        if (!cancelled) setEngineStatus('error');
      }
    })();

    return () => {
      cancelled = true;
      if (landmarkerRef.current) {
        landmarkerRef.current.close();
        landmarkerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (videoUrl) URL.revokeObjectURL(videoUrl);
    };
  }, [videoUrl]);

  const getColorCtx = () => {
    if (!colorCanvasRef.current) {
      const c = document.createElement('canvas');
      c.width = 160;
      c.height = 90;
      colorCanvasRef.current = c;
    }
    return colorCanvasRef.current.getContext('2d', { willReadFrequently: true });
  };

  const resetTrackingData = () => {
    p1HistoryRef.current = [];
    p2HistoryRef.current = [];
    lastP1Ref.current = null;
    lastP2Ref.current = null;
    p1ColorRef.current = null;
    p2ColorRef.current = null;
    prevWristsRef.current = { p1: null, p2: null };
    swingStreakRef.current = { p1: 0, p2: 0 };
    lastShotTsRef.current = 0;
    lastHitterRef.current = null;
    lastDeepShotIdRef.current = '';
    setDeepAnalysis(null);
    setLiveCourtPos({ p1: null, p2: null });
    setActiveShot(null);
    setShotCount(0);
    setP1Metrics(computePlayerCourtMetrics([]));
    setP2Metrics(computePlayerCourtMetrics([]));
  };

  /** 共用單幀偵測：同時回傳雙人位置、軀幹相對手腕座標與球衣 RGB 顏色 */
  const detectFramePlayers = useCallback((video, tsMs, H) => {
    if (!landmarkerRef.current || !H) return [];
    const res = landmarkerRef.current.detectForVideo(video, tsMs);
    const poses = res?.landmarks || [];
    if (poses.length === 0) return [];

    const cCtx = getColorCtx();
    try {
      cCtx.drawImage(video, 0, 0, 160, 90);
    } catch {
      // ignore
    }

    return poses
      .map((lm) => {
        if (!lm || lm.length < 29) return null;
        const ankleVis = Math.min(lm[27].visibility ?? 1, lm[28].visibility ?? 1);
        if (ankleVis < 0.4) return null;

        const fx = (lm[27].x + lm[28].x) / 2;
        const fy = (lm[27].y + lm[28].y) / 2;
        const proj = projectPointHomography(H, fx, fy);
        if (!proj || proj.x < -5 || proj.x > 105 || proj.y < -5 || proj.y > 157) return null;

        const shX = (lm[11].x + lm[12].x) / 2;
        const shY = (lm[11].y + lm[12].y) / 2;
        const hipX = (lm[23].x + lm[24].x) / 2;
        const hipY = (lm[23].y + lm[24].y) / 2;
        const torsoScale = Math.max(0.05, Math.hypot(shX - hipX, shY - hipY));

        // 取胸口中心 RGB 作為球衣顏色鎖定特徵
        const color = sampleTorsoColor(cCtx, 160, 90, (shX + hipX) / 2, (shY + hipY) / 2);
        const lwVis = lm[15].visibility ?? 0;
        const rwVis = lm[16].visibility ?? 0;

        return {
          pos: {
            x: Math.max(2, Math.min(98, proj.x)),
            y: Math.max(4, Math.min(148, proj.y)),
          },
          color,
          relLw: lwVis >= 0.55 ? { x: (lm[15].x - shX) / torsoScale, y: (lm[15].y - shY) / torsoScale } : null,
          relRw: rwVis >= 0.55 ? { x: (lm[16].x - shX) / torsoScale, y: (lm[16].y - shY) / torsoScale } : null,
        };
      })
      .filter(Boolean);
  }, []);

  /** 若已完成「AI 深度分析」，任意時間點皆可 60fps 精準同步 3D 雙人與真實落點球路 */
  const syncDeepAnalysisAtTime = useCallback(
    (curT) => {
      if (!deepAnalysis) return;
      const pos = sampleDeepFrameAtTime(deepAnalysis.frames, curT);
      setLiveCourtPos(pos);

      if (!showShotLine) {
        if (lastDeepShotIdRef.current) {
          lastDeepShotIdRef.current = '';
          setActiveShot(null);
        }
        return;
      }

      const curShot = deepAnalysis.shots.find((s) => curT >= s.t && curT <= s.endT) || null;
      const shotId = curShot?.id || '';
      if (shotId !== lastDeepShotIdRef.current) {
        lastDeepShotIdRef.current = shotId;
        if (curShot) {
          setActiveShot({
            ...curShot,
            createdAt: performance.now() - Math.max(0, (curT - curShot.t) * 1000),
          });
        } else {
          setActiveShot(null);
        }
      }
    },
    [deepAnalysis, showShotLine]
  );

  // 主播放迴圈：若有 deepAnalysis 走 60fps 精準回放；否則走即時追蹤（含球衣顏色鎖定）
  useEffect(() => {
    if (!isPlaying) return undefined;

    const loop = () => {
      const video = videoRef.current;
      if (video && video.readyState >= 2) {
        const curT = video.currentTime;
        setCurrentTime(curT);

        // 1. 自動跳過死球空白區段
        if (skipDeadTime && rallyResult.rallies.length > 0) {
          const inAny = rallyResult.rallies.some((r) => curT >= r.start - 0.1 && curT <= r.end);
          if (!inAny) {
            const nextRally = rallyResult.rallies.find((r) => r.start > curT);
            video.currentTime = nextRally ? nextRally.start : rallyResult.rallies[0].start;
          }
        }

        // 2A. 深度預掃描完成 → 60fps 零延遲精準回放
        if (deepAnalysis) {
          syncDeepAnalysisAtTime(curT);
        } else if (
          // 2B. 尚未預掃描 → 即時 MediaPipe 追蹤（含球衣顏色鎖定）
          trackingEnabled &&
          homographyH &&
          engineStatus === 'ready' &&
          landmarkerRef.current &&
          curT !== lastVideoTimeRef.current
        ) {
          const prevVideoT = lastVideoTimeRef.current;
          const dtSec = prevVideoT >= 0 && curT > prevVideoT ? Math.min(0.2, Math.max(0.016, curT - prevVideoT)) : 0.033;
          lastVideoTimeRef.current = curT;
          const nowMs = performance.now();
          if (lastShotTsRef.current > 0 && nowMs - lastShotTsRef.current > 1900) {
            lastShotTsRef.current = 0;
            setActiveShot(null);
          }

          if (nowMs > lastTsRef.current) {
            lastTsRef.current = nowMs;
            try {
              const tracked = detectFramePlayers(video, nowMs, homographyH);
              const { nextP1, nextP2 } = matchPlayersWithJerseyColor(
                tracked,
                lastP1Ref.current,
                lastP2Ref.current,
                p1ColorRef.current,
                p2ColorRef.current
              );

              const blendColor = (prev, cur) =>
                !cur ? prev : !prev ? cur : { r: prev.r * 0.85 + cur.r * 0.15, g: prev.g * 0.85 + cur.g * 0.15, b: prev.b * 0.85 + cur.b * 0.15 };

              const calcRelSwingSpeed = (prev, cur) => {
                if (!prev || !cur) return 0;
                let best = 0;
                if (prev.relLw && cur.relLw && Math.hypot(cur.relLw.x, cur.relLw.y) >= 0.55) {
                  best = Math.max(best, Math.hypot(cur.relLw.x - prev.relLw.x, cur.relLw.y - prev.relLw.y) / dtSec);
                }
                if (prev.relRw && cur.relRw && Math.hypot(cur.relRw.x, cur.relRw.y) >= 0.55) {
                  best = Math.max(best, Math.hypot(cur.relRw.x - prev.relRw.x, cur.relRw.y - prev.relRw.y) / dtSec);
                }
                return best;
              };

              const s1 = nextP1 ? calcRelSwingSpeed(prevWristsRef.current.p1, nextP1) : 0;
              const s2 = nextP2 ? calcRelSwingSpeed(prevWristsRef.current.p2, nextP2) : 0;

              const smoothPos = (prev, cur) =>
                prev ? { x: +(prev.x * 0.6 + cur.x * 0.4).toFixed(2), y: +(prev.y * 0.6 + cur.y * 0.4).toFixed(2) } : cur;

              if (nextP1) {
                const sm1 = smoothPos(lastP1Ref.current, nextP1.pos);
                lastP1Ref.current = sm1;
                p1ColorRef.current = blendColor(p1ColorRef.current, nextP1.color);
                prevWristsRef.current.p1 = { relLw: nextP1.relLw, relRw: nextP1.relRw };
                p1HistoryRef.current.push(sm1);
              }
              if (nextP2) {
                const sm2 = smoothPos(lastP2Ref.current, nextP2.pos);
                lastP2Ref.current = sm2;
                p2ColorRef.current = blendColor(p2ColorRef.current, nextP2.color);
                prevWristsRef.current.p2 = { relLw: nextP2.relLw, relRw: nextP2.relRw };
                p2HistoryRef.current.push(sm2);
              }

              const SWING_THRESH = 5.2;
              swingStreakRef.current.p1 = s1 >= SWING_THRESH ? swingStreakRef.current.p1 + 1 : 0;
              swingStreakRef.current.p2 = s2 >= SWING_THRESH ? swingStreakRef.current.p2 + 1 : 0;

              const p1Trig = swingStreakRef.current.p1 >= 2 && (lastHitterRef.current !== 1 || s1 >= SWING_THRESH * 1.45);
              const p2Trig = swingStreakRef.current.p2 >= 2 && (lastHitterRef.current !== 2 || s2 >= SWING_THRESH * 1.45);

              if (showShotLine && (p1Trig || p2Trig) && nowMs - lastShotTsRef.current > 1100) {
                const hitter = p1Trig && (!p2Trig || s1 >= s2) ? 1 : 2;
                const hitterPos = hitter === 1 ? lastP1Ref.current : lastP2Ref.current;
                const oppPos = hitter === 1 ? lastP2Ref.current : lastP1Ref.current;
                if (hitterPos) {
                  lastShotTsRef.current = nowMs;
                  lastHitterRef.current = hitter;
                  swingStreakRef.current = { p1: 0, p2: 0 };
                  const rebuilt = reconstructShot3D({
                    hitterPos,
                    oppPos,
                    isServe: shotCount === 0,
                    wristSpeed: Math.min(0.25, (hitter === 1 ? s1 : s2) / 50),
                  });
                  setActiveShot({ ...rebuilt, hitter });
                  setShotCount((c) => c + 1);
                }
              }

              if (nextP1 || nextP2) {
                setLiveCourtPos({ p1: lastP1Ref.current, p2: lastP2Ref.current });
                if ((p1HistoryRef.current.length + p2HistoryRef.current.length) % 6 === 0) {
                  setP1Metrics(computePlayerCourtMetrics(p1HistoryRef.current));
                  setP2Metrics(computePlayerCourtMetrics(p2HistoryRef.current));
                }
              }
            } catch {
              // ignore single frame glitch
            }
          }
        }
      }
      rafRef.current = requestAnimationFrame(loop);
    };

    rafRef.current = requestAnimationFrame(loop);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [
    isPlaying,
    deepAnalysis,
    syncDeepAnalysisAtTime,
    trackingEnabled,
    showShotLine,
    homographyH,
    engineStatus,
    skipDeadTime,
    rallyResult.rallies,
    shotCount,
    detectFramePlayers,
  ]);

  const handleVideoUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (videoUrl) URL.revokeObjectURL(videoUrl);
    setVideoUrl(URL.createObjectURL(file));
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    setRallyResult({ rallies: [], activeSec: 0, deadTimeSavedPct: 0 });
    setShowCornerOverlay(true);
    resetTrackingData();
    toast.success('影片已載入！對齊 4 角紅線網格後，按「AI 深度分析」即可獲得最高精度 3D 追蹤！');
  };

  // 點擊新增角點（未滿 4 點）或拖曳微調既有角點
  const getNormalizedBoxPt = (e) => {
    if (!videoBoxRef.current) return null;
    const rect = videoBoxRef.current.getBoundingClientRect();
    return {
      x: +Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)).toFixed(4),
      y: +Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)).toFixed(4),
    };
  };

  const handleVideoCornerClick = (e) => {
    if (!videoUrl || corners.length >= 4 || draggingCornerIdx !== null) return;
    const pt = getNormalizedBoxPt(e);
    if (!pt) return;
    const next = [...corners, pt];
    setCorners(next);
    if (next.length === 4) {
      toast.success('🎯 4 角設定完成！可拖曳 4 個黃色圓點微調，直到紅色短線／中線與球場紅線完全重合！');
    }
  };

  const handleCornerPointerMove = (e) => {
    if (draggingCornerIdx === null) return;
    const pt = getNormalizedBoxPt(e);
    if (!pt) return;
    setCorners((prev) => prev.map((c, idx) => (idx === draggingCornerIdx ? pt : c)));
  };

  const handleCornerPointerUp = () => {
    if (draggingCornerIdx !== null) {
      setDraggingCornerIdx(null);
    }
  };

  // 🧠 AI 深度預先分析：全片逐幀掃描（球衣顏色鎖定＋雙向平滑＋依對手下一拍真實接球點重建 3D 球路）
  const handleDeepPreScan = useCallback(async () => {
    const video = videoRef.current;
    if (!video || !videoUrl || !video.duration || Number.isNaN(video.duration)) {
      toast.warning('請先載入比賽影片！');
      return;
    }
    if (!homographyH) {
      toast.warning('請先完成 4 角紅線校正（或按「套用後牆預設」）再執行 AI 深度分析！');
      return;
    }
    if (engineStatus !== 'ready' || !landmarkerRef.current) {
      toast.warning('AI 骨架模型尚未載入完成，請稍候 2 秒。');
      return;
    }

    video.pause();
    setIsPlaying(false);
    setIsDeepScanning(true);
    setScanProgress(0);
    setShowCornerOverlay(false);

    try {
      const dur = video.duration;
      const maxFrames = 220;
      const stepSec = Math.max(0.16, dur / maxFrames);

      const offEnergy = document.createElement('canvas');
      offEnergy.width = 80;
      offEnergy.height = 45;
      const eCtx = offEnergy.getContext('2d', { willReadFrequently: true });
      let prevPixels = null;
      const energySamples = [];

      const rawTimeline = [];
      let prevP1 = null;
      let prevP2 = null;
      let p1Col = null;
      let p2Col = null;
      let prevW1 = null;
      let prevW2 = null;
      let monoTs = performance.now() + 50;

      const seekTo = (t) =>
        new Promise((resolve) => {
          const onSeeked = () => {
            video.removeEventListener('seeked', onSeeked);
            resolve();
          };
          video.addEventListener('seeked', onSeeked);
          video.currentTime = Math.min(dur - 0.05, t);
        });

      const blendColor = (prev, cur) =>
        !cur ? prev : !prev ? cur : { r: prev.r * 0.85 + cur.r * 0.15, g: prev.g * 0.85 + cur.g * 0.15, b: prev.b * 0.85 + cur.b * 0.15 };

      const calcSpeed = (prev, cur, dt) => {
        if (!prev || !cur) return 0;
        let best = 0;
        if (prev.relLw && cur.relLw && Math.hypot(cur.relLw.x, cur.relLw.y) >= 0.5) {
          best = Math.max(best, Math.hypot(cur.relLw.x - prev.relLw.x, cur.relLw.y - prev.relLw.y) / dt);
        }
        if (prev.relRw && cur.relRw && Math.hypot(cur.relRw.x, cur.relRw.y) >= 0.5) {
          best = Math.max(best, Math.hypot(cur.relRw.x - prev.relRw.x, cur.relRw.y - prev.relRw.y) / dt);
        }
        return best;
      };

      for (let t = 0; t < dur; t += stepSec) {
        await seekTo(t);
        monoTs += Math.round(stepSec * 1000);

        // 1. 動態能量採樣（同時自動切出精華回合）
        eCtx.drawImage(video, 0, 0, 80, 45);
        const data = eCtx.getImageData(0, 0, 80, 45).data;
        if (prevPixels) {
          let diffSum = 0;
          for (let i = 0; i < data.length; i += 4) {
            diffSum += Math.abs(data[i] - prevPixels[i]) + Math.abs(data[i + 1] - prevPixels[i + 1]);
          }
          energySamples.push({ tSec: +t.toFixed(2), energy: +(diffSum / (80 * 45 * 2)).toFixed(2) });
        }
        prevPixels = new Uint8ClampedArray(data);

        // 2. 雙人骨架＋球衣顏色鎖定＋手腕揮速
        const tracked = detectFramePlayers(video, monoTs, homographyH);
        const { nextP1, nextP2 } = matchPlayersWithJerseyColor(tracked, prevP1, prevP2, p1Col, p2Col);

        const s1 = nextP1 ? calcSpeed(prevW1, nextP1, stepSec) : 0;
        const s2 = nextP2 ? calcSpeed(prevW2, nextP2, stepSec) : 0;

        if (nextP1) {
          prevP1 = nextP1.pos;
          p1Col = blendColor(p1Col, nextP1.color);
          prevW1 = { relLw: nextP1.relLw, relRw: nextP1.relRw };
        }
        if (nextP2) {
          prevP2 = nextP2.pos;
          p2Col = blendColor(p2Col, nextP2.color);
          prevW2 = { relLw: nextP2.relLw, relRw: nextP2.relRw };
        }

        rawTimeline.push({ t: +t.toFixed(2), p1: prevP1, p2: prevP2, s1, s2 });
        setScanProgress(Math.min(99, Math.round((t / dur) * 100)));
      }

      lastTsRef.current = monoTs + 50;
      const result = buildDeepAnalysisFromTimeline(rawTimeline);
      const detectedRallies = detectActiveRallies(energySamples, { totalDurationSec: dur });

      setDeepAnalysis(result);
      setRallyResult(detectedRallies);
      setP1Metrics(computePlayerCourtMetrics(result.frames.map((f) => f.p1).filter(Boolean)));
      setP2Metrics(computePlayerCourtMetrics(result.frames.map((f) => f.p2).filter(Boolean)));
      setShotCount(result.shots.length);
      setScanProgress(100);

      const startT = detectedRallies.rallies[0]?.start || 0;
      video.currentTime = startT;
      setCurrentTime(startT);
      lastDeepShotIdRef.current = '';
      setLiveCourtPos(sampleDeepFrameAtTime(result.frames, startT));

      toast.success(
        `🧠 AI 深度分析完成！重建 ${result.shots.length} 拍真實落點 3D 球路，切出 ${detectedRallies.rallies.length} 個精華回合！`
      );
    } catch (err) {
      console.error('Deep pre-scan failed:', err);
      toast.error('AI 深度分析失敗，請重試。');
    } finally {
      setIsDeepScanning(false);
    }
  }, [videoUrl, homographyH, engineStatus, detectFramePlayers, toast]);

  // 僅快速切精華回合（不跑骨架）
  const handleAutoScanRallies = useCallback(async () => {
    const video = videoRef.current;
    if (!video || !videoUrl || !video.duration || Number.isNaN(video.duration)) {
      toast.warning('請先載入比賽影片！');
      return;
    }
    video.pause();
    setIsPlaying(false);
    setIsScanningRallies(true);
    setScanProgress(0);

    try {
      const dur = video.duration;
      const stepSec = dur > 180 ? 1.0 : 0.5;
      const off = document.createElement('canvas');
      off.width = 80;
      off.height = 45;
      const ctx = off.getContext('2d', { willReadFrequently: true });

      let prevPixels = null;
      const samples = [];

      const seekTo = (t) =>
        new Promise((resolve) => {
          const onSeeked = () => {
            video.removeEventListener('seeked', onSeeked);
            resolve();
          };
          video.addEventListener('seeked', onSeeked);
          video.currentTime = Math.min(dur - 0.05, t);
        });

      for (let t = 0; t < dur; t += stepSec) {
        await seekTo(t);
        ctx.drawImage(video, 0, 0, 80, 45);
        const data = ctx.getImageData(0, 0, 80, 45).data;
        if (prevPixels) {
          let diffSum = 0;
          for (let i = 0; i < data.length; i += 4) {
            diffSum += Math.abs(data[i] - prevPixels[i]) + Math.abs(data[i + 1] - prevPixels[i + 1]);
          }
          samples.push({ tSec: +t.toFixed(1), energy: +(diffSum / (80 * 45 * 2)).toFixed(2) });
        }
        prevPixels = new Uint8ClampedArray(data);
        setScanProgress(Math.min(99, Math.round((t / dur) * 100)));
      }

      const detected = detectActiveRallies(samples, { totalDurationSec: dur });
      setRallyResult(detected);
      setScanProgress(100);
      const firstStart = detected.rallies[0]?.start || 0;
      video.currentTime = firstStart;
      setCurrentTime(firstStart);

      if (detected.rallies.length > 0) {
        toast.success(`🎥 已切出 ${detected.rallies.length} 個精華回合，自動跳過 ${detected.deadTimeSavedPct}% 死球！`);
      } else {
        toast.info('未偵測到明顯停頓區段（整段影片皆為連續對打）。');
      }
    } catch (err) {
      console.error('Auto rally scan failed:', err);
      toast.error('自動回合掃描失敗，請重試。');
    } finally {
      setIsScanningRallies(false);
    }
  }, [videoUrl, toast]);

  const handleTogglePlay = async () => {
    const video = videoRef.current;
    if (!video || !videoUrl) return;
    if (video.paused) {
      await video.play();
      setIsPlaying(true);
    } else {
      video.pause();
      setIsPlaying(false);
      if (!deepAnalysis) {
        setP1Metrics(computePlayerCourtMetrics(p1HistoryRef.current));
        setP2Metrics(computePlayerCourtMetrics(p2HistoryRef.current));
      }
    }
  };

  const activeHitterName = activeShot?.hitter === 2 ? p2Name : p1Name;
  const activeHitterColor = activeShot?.hitter === 2 ? 'text-orange-400' : 'text-violet-400';

  return (
    <div className="max-w-3xl mx-auto rounded-[2rem] overflow-hidden bg-[#0a101d] text-white border border-slate-800 shadow-2xl">
      {/* 頂部精簡控制列 */}
      <div className="px-4 py-3 bg-[#0f172a] border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Radar size={16} className="text-violet-400" />
          <span className="text-xs font-black tracking-wide">3D 比賽數位孿生鷹眼分析</span>
          {deepAnalysis ? (
            <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
              高精度預掃描已就緒
            </span>
          ) : (
            <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-slate-800 text-slate-300">
              {engineStatus === 'ready' ? 'AI READY' : engineStatus === 'loading' ? 'LOADING AI...' : 'AI OFFLINE'}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <input
            type="text"
            value={p1Name}
            onChange={(e) => setP1Name(e.target.value)}
            className="w-20 px-2 py-1 rounded-lg bg-violet-950/60 border border-violet-500/40 text-[11px] font-bold text-violet-200 outline-none"
            placeholder="紫方姓名"
          />
          <span className="text-[10px] text-slate-500 font-black">VS</span>
          <input
            type="text"
            value={p2Name}
            onChange={(e) => setP2Name(e.target.value)}
            className="w-20 px-2 py-1 rounded-lg bg-orange-950/60 border border-orange-500/40 text-[11px] font-bold text-orange-200 outline-none"
            placeholder="橘方姓名"
          />
          {videoUrl && (
            <label className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-bold cursor-pointer flex items-center gap-1">
              <Upload size={12} /> 換片
              <input type="file" accept="video/*" onChange={handleVideoUpload} className="hidden" />
            </label>
          )}
        </div>
      </div>

      {/* 4 角紅線對齊校正引導條 */}
      {videoUrl && (corners.length < 4 || showCornerOverlay) && (
        <div className="px-4 py-2 bg-slate-900/95 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="flex items-center gap-1.5 font-bold">
            <Crosshair size={13} className="text-amber-400 shrink-0" />
            {corners.length < 4 ? (
              <span>
                請點影片地板 <b className="text-amber-300">{CORNER_LABELS[corners.length]}</b>（{corners.length}/4）
              </span>
            ) : (
              <span className="text-emerald-400 flex items-center gap-1">
                <CheckCircle2 size={13} /> 可拖曳 4 個黃點微調，讓紅色短線／中線與地板紅線完全重合
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            {corners.length < 4 && (
              <button
                type="button"
                onClick={() => {
                  setCorners(DEFAULT_GLASS_CORNERS);
                  setShowCornerOverlay(true);
                  toast.info('已套用後牆預設 4 角！請拖曳黃點微調，使紅色網格與球場短線／中線完全對齊。');
                }}
                className="px-2.5 py-1 rounded-lg bg-violet-600 hover:bg-violet-500 text-white font-black"
              >
                套用後牆預設
              </button>
            )}
            {corners.length === 4 && (
              <button
                type="button"
                onClick={() => setShowCornerOverlay(false)}
                className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-black"
              >
                完成對齊
              </button>
            )}
            {corners.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setCorners([]);
                  setShowCornerOverlay(true);
                  resetTrackingData();
                }}
                className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold flex items-center gap-1"
              >
                <RotateCcw size={11} /> 重設
              </button>
            )}
          </div>
        </div>
      )}

      {/* ===== 上半部：真實比賽影片 ＋ 可拖曳 4 角與 WSF 紅線對齊網格 ===== */}
      <div
        ref={videoBoxRef}
        onClick={handleVideoCornerClick}
        onPointerMove={handleCornerPointerMove}
        onPointerUp={handleCornerPointerUp}
        onPointerLeave={handleCornerPointerUp}
        className={`relative bg-black aspect-[16/10] flex items-center justify-center overflow-hidden touch-none ${
          videoUrl && corners.length < 4 ? 'cursor-crosshair' : ''
        }`}
      >
        <video
          ref={videoRef}
          src={videoUrl || undefined}
          playsInline
          muted
          onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
          onEnded={() => setIsPlaying(false)}
          className="w-full h-full object-contain pointer-events-none"
        />

        {/* 4 角透視多邊形 ＋ 真實 WSF 紅線對齊網格（短線、中線、發球格） */}
        {videoUrl && corners.length > 0 && (showCornerOverlay || corners.length < 4) && (
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 w-full h-full pointer-events-none">
            {corners.length === 4 && (
              <polygon
                points={corners.map((c) => `${c.x * 100},${c.y * 100}`).join(' ')}
                fill="rgba(167, 139, 250, 0.1)"
                stroke="#a78bfa"
                strokeWidth="0.5"
                strokeDasharray="2 1.2"
              />
            )}
            {/* 投影到影片上的真實 WSF 紅線，方便 1:1 對齊 */}
            {projectedGridLines.map((ln, idx) => (
              <line
                key={idx}
                x1={ln.x1}
                y1={ln.y1}
                x2={ln.x2}
                y2={ln.y2}
                stroke="#f43f5e"
                strokeWidth="0.7"
                opacity="0.9"
              />
            ))}
          </svg>
        )}

        {/* 可直接拖曳微調的 4 個角點把手 */}
        {videoUrl &&
          corners.length > 0 &&
          (showCornerOverlay || corners.length < 4) &&
          corners.map((c, i) => (
            <button
              key={i}
              type="button"
              onClick={(e) => e.stopPropagation()}
              onPointerDown={(e) => {
                e.stopPropagation();
                e.currentTarget.setPointerCapture?.(e.pointerId);
                setDraggingCornerIdx(i);
              }}
              style={{ left: `${c.x * 100}%`, top: `${c.y * 100}%` }}
              className={`absolute -translate-x-1/2 -translate-y-1/2 w-6 h-6 rounded-full border-2 border-slate-950 font-black text-[10px] flex items-center justify-center shadow-lg cursor-grab active:cursor-grabbing ${
                draggingCornerIdx === i ? 'bg-white text-slate-950 scale-125' : 'bg-amber-400 text-slate-950'
              }`}
              title={`拖曳微調 ${CORNER_LABELS[i]}`}
            >
              {i + 1}
            </button>
          ))}

        {/* 影片上方懸浮播放／暫停快捷按鈕 */}
        {videoUrl && corners.length === 4 && !showCornerOverlay && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleTogglePlay();
            }}
            className="absolute bottom-3 right-3 px-3 py-1.5 rounded-full bg-black/65 hover:bg-black/85 backdrop-blur-md text-white text-xs font-black flex items-center gap-1.5 border border-white/15"
          >
            {isPlaying ? <Pause size={13} /> : <Play size={13} />}
            {isPlaying ? '暫停' : '播放'}
          </button>
        )}

        {!videoUrl && (
          <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center space-y-3 bg-[#0a101d]/95">
            <Sparkles size={34} className="text-violet-400" />
            <div className="text-sm font-black text-white">上傳真實壁球比賽影片（建議從後牆玻璃拍攝）</div>
            <p className="text-xs text-slate-400 max-w-sm leading-relaxed">
              拖曳 4 角對齊球場紅線 → 按「AI 深度分析」→ 透過球衣顏色鎖定與對手真實接球位置，精準重建 3D 雙人跑位與球路！
            </p>
            <label className="px-5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-black cursor-pointer flex items-center gap-2 shadow-lg">
              <Upload size={14} /> 選擇比賽影片
              <input type="file" accept="video/*" onChange={handleVideoUpload} className="hidden" />
            </label>
          </div>
        )}
      </div>

      {/* ===== 中間：Two Dots AI 風格「分段回合時間軸」 ===== */}
      <div className="px-4 py-3 bg-[#0a101d] border-y border-slate-800/70">
        {rallyResult.rallies.length > 0 ? (
          <div className="flex items-center gap-1.5">
            {rallyResult.rallies.map((r) => {
              const isPast = currentTime >= r.end;
              const isActive = currentTime >= r.start && currentTime < r.end;
              const pct = isPast
                ? 100
                : isActive
                ? Math.max(4, Math.min(100, ((currentTime - r.start) / Math.max(0.1, r.end - r.start)) * 100))
                : 0;
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => {
                    if (!videoRef.current) return;
                    videoRef.current.currentTime = r.start;
                    setCurrentTime(r.start);
                    if (deepAnalysis) syncDeepAnalysisAtTime(r.start);
                    videoRef.current.play().catch(() => {});
                    setIsPlaying(true);
                  }}
                  title={`第 ${r.index} 回合 (${formatTimeSec(r.start)}–${formatTimeSec(r.end)})`}
                  style={{ flexGrow: Math.max(1, r.duration) }}
                  className="h-2 rounded-full bg-slate-800 overflow-hidden hover:bg-slate-700 transition-colors"
                >
                  <div className="h-full bg-white rounded-full transition-all duration-100" style={{ width: `${pct}%` }} />
                </button>
              );
            })}
          </div>
        ) : (
          <div className="flex items-center gap-3">
            <span className="text-[10px] font-mono text-slate-400 w-9">{formatTimeSec(currentTime)}</span>
            <input
              type="range"
              min={0}
              max={duration || 1}
              step={0.1}
              value={currentTime}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (videoRef.current) videoRef.current.currentTime = v;
                setCurrentTime(v);
                if (deepAnalysis) syncDeepAnalysisAtTime(v);
              }}
              className="flex-1 h-1.5 accent-white cursor-pointer"
            />
            <span className="text-[10px] font-mono text-slate-400 w-9 text-right">{formatTimeSec(duration)}</span>
          </div>
        )}
      </div>

      {/* ===== 下半部：Two Dots AI 風格 3D 數位孿生球場 ＋ 即時數據抬頭 ===== */}
      <div className="p-4 sm:p-5 bg-[#0a101d] space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className={`text-xs font-bold ${activeShot ? activeHitterColor : 'text-slate-400'}`}>
              {activeShot ? activeHitterName : deepAnalysis ? '高精度同步回放中' : '等待擊球偵測'}
            </div>
            <div className="text-2xl sm:text-3xl font-black tracking-tight text-white leading-tight">
              {activeShot ? activeShot.shotType : 'Live Rally'}
            </div>
          </div>

          <div className="flex items-start gap-5 sm:gap-7 text-right">
            <div>
              <div className="flex items-center justify-end gap-1.5 text-xs font-bold text-slate-300">
                <span className="w-2 h-2 rounded-full bg-violet-400" />
                <span className="truncate max-w-[80px]">{p1Name}</span>
              </div>
              <div className="text-xl sm:text-2xl font-mono font-black text-violet-400 tabular-nums">
                {p1DistToT} <span className="text-sm font-bold">m</span>
              </div>
              <div className="text-[10px] text-slate-500">距 T 點</div>
            </div>

            <div>
              <div className="flex items-center justify-end gap-1.5 text-xs font-bold text-slate-300">
                <span className="w-2 h-2 rounded-full bg-orange-400" />
                <span className="truncate max-w-[80px]">{p2Name}</span>
              </div>
              <div className="text-xl sm:text-2xl font-mono font-black text-orange-400 tabular-nums">
                {p2DistToT} <span className="text-sm font-bold">m</span>
              </div>
              <div className="text-[10px] text-slate-500">距 T 點</div>
            </div>
          </div>
        </div>

        <HawkEye3DCourt
          p1Pos={liveCourtPos.p1}
          p2Pos={liveCourtPos.p2}
          activeShot={showShotLine ? activeShot : null}
        />

        {/* 底部工具列 */}
        {videoUrl && (
          <div className="pt-2 border-t border-slate-800/80 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={isScanningRallies || isDeepScanning}
                  onClick={handleTogglePlay}
                  className="px-3.5 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-black flex items-center gap-1.5 disabled:opacity-40"
                >
                  {isPlaying ? <Pause size={13} /> : <Play size={13} />}
                  {isPlaying ? '暫停' : '播放'}
                </button>
                <button
                  type="button"
                  disabled={isScanningRallies || isDeepScanning || corners.length < 4}
                  onClick={handleDeepPreScan}
                  className="px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black flex items-center gap-1.5 disabled:opacity-40"
                  title="先掃描全片：雙向平滑＋球衣鎖定＋依對手真實接球點重建 3D 球路"
                >
                  {isDeepScanning ? <Loader2 size={13} className="animate-spin" /> : <Brain size={13} />}
                  {isDeepScanning ? `AI 深度分析 ${scanProgress}%` : 'AI 深度分析（高精度）'}
                </button>
                <button
                  type="button"
                  disabled={isScanningRallies || isDeepScanning}
                  onClick={handleAutoScanRallies}
                  className="px-3 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black flex items-center gap-1.5 disabled:opacity-50"
                >
                  {isScanningRallies ? <Loader2 size={13} className="animate-spin" /> : <Scissors size={13} />}
                  {isScanningRallies ? `掃描 ${scanProgress}%` : '僅去死球'}
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {rallyResult.rallies.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSkipDeadTime((s) => !s)}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-black border flex items-center gap-1 ${
                      skipDeadTime ? 'bg-emerald-600 text-white border-emerald-500' : 'bg-slate-800 text-slate-400 border-slate-700'
                    }`}
                  >
                    <FastForward size={12} /> 跳死球 {skipDeadTime ? 'ON' : 'OFF'}
                  </button>
                )}
                {corners.length === 4 && (
                  <button
                    type="button"
                    onClick={() => setShowCornerOverlay((v) => !v)}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] font-bold flex items-center gap-1"
                  >
                    {showCornerOverlay ? <EyeOff size={12} /> : <Eye size={12} />}
                    {showCornerOverlay ? '隱藏紅線' : '微調紅線'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setShowShotLine((v) => {
                      if (v) setActiveShot(null);
                      return !v;
                    });
                  }}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-black border flex items-center gap-1 ${
                    showShotLine ? 'bg-amber-400/20 text-amber-300 border-amber-400/40' : 'bg-slate-800 text-slate-400 border-slate-700'
                  }`}
                >
                  3D 球路 {showShotLine ? 'ON' : 'OFF'}
                </button>
                <button
                  type="button"
                  onClick={() => setTrackingEnabled((t) => !t)}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-black border flex items-center gap-1 ${
                    trackingEnabled ? 'bg-slate-100 text-slate-950 border-white' : 'bg-slate-800 text-slate-400 border-slate-700'
                  }`}
                >
                  <Activity size={12} /> AI 追蹤
                </button>
              </div>
            </div>

            {/* 累積對戰數據條 */}
            <div className="grid grid-cols-2 gap-2.5">
              <div className="p-3 rounded-2xl bg-violet-950/35 border border-violet-500/25 flex items-center justify-between">
                <div>
                  <div className="text-[11px] font-black text-violet-300">{p1Name}</div>
                  <div className="text-[10px] text-slate-400 font-mono">
                    前{p1Metrics.frontPct}% · 中{p1Metrics.midPct}% · 後{p1Metrics.backPct}%
                  </div>
                </div>
                <div className="text-right font-mono">
                  <div className="text-sm font-black text-white">T 控制 {p1Metrics.tControlPct}%</div>
                  <div className="text-[11px] font-bold text-violet-300">總跑動 {p1Metrics.distanceMeters} m</div>
                </div>
              </div>

              <div className="p-3 rounded-2xl bg-orange-950/35 border border-orange-500/25 flex items-center justify-between">
                <div>
                  <div className="text-[11px] font-black text-orange-300">{p2Name}</div>
                  <div className="text-[10px] text-slate-400 font-mono">
                    前{p2Metrics.frontPct}% · 中{p2Metrics.midPct}% · 後{p2Metrics.backPct}%
                  </div>
                </div>
                <div className="text-right font-mono">
                  <div className="text-sm font-black text-white">T 控制 {p2Metrics.tControlPct}%</div>
                  <div className="text-[11px] font-bold text-orange-300">總跑動 {p2Metrics.distanceMeters} m</div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
