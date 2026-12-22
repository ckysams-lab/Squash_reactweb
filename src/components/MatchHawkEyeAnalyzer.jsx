// src/components/MatchHawkEyeAnalyzer.jsx — Two Dots AI 風格上下分屏 3D 數位孿生比賽影片分析室
import React, { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import {
  Upload, Play, Pause, RotateCcw, Crosshair, Radar, Scissors, FastForward,
  Loader2, Sparkles, CheckCircle2, Activity, Eye, EyeOff
} from 'lucide-react';
import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision';
import {
  WSF_T_LOGICAL,
  computeHomographyMatrix,
  projectPointHomography,
  logicalDistToMeters,
  computePlayerCourtMetrics,
  detectActiveRallies,
  reconstructShot3D,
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

export default function MatchHawkEyeAnalyzer() {
  const { toast } = useFeedback();

  const [videoUrl, setVideoUrl] = useState('');
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  const [p1Name, setP1Name] = useState('Player A');
  const [p2Name, setP2Name] = useState('Player B');

  const [corners, setCorners] = useState([]);
  const [showCornerOverlay, setShowCornerOverlay] = useState(true);
  const [trackingEnabled, setTrackingEnabled] = useState(true);
  const [showShotLine, setShowShotLine] = useState(true);
  const [skipDeadTime, setSkipDeadTime] = useState(true);

  const [engineStatus, setEngineStatus] = useState('loading');
  const [isScanningRallies, setIsScanningRallies] = useState(false);
  const [scanProgress, setScanProgress] = useState(0);
  const [rallyResult, setRallyResult] = useState({ rallies: [], activeSec: 0, deadTimeSavedPct: 0 });

  // 雙球員即時場地位置、即時距離 T 點 (m) 與擊球狀態
  const [liveCourtPos, setLiveCourtPos] = useState({ p1: null, p2: null });
  const [activeShot, setActiveShot] = useState(null); // { id, hitter: 1|2, shotType, from, wall, bounce, createdAt }
  const [shotCount, setShotCount] = useState(0);
  const [p1Metrics, setP1Metrics] = useState(() => computePlayerCourtMetrics([]));
  const [p2Metrics, setP2Metrics] = useState(() => computePlayerCourtMetrics([]));

  const videoRef = useRef(null);
  const landmarkerRef = useRef(null);
  const rafRef = useRef(null);
  const lastVideoTimeRef = useRef(-1);
  const lastTsRef = useRef(0);
  const p1HistoryRef = useRef([]);
  const p2HistoryRef = useRef([]);
  const lastP1Ref = useRef(null);
  const lastP2Ref = useRef(null);
  const prevWristsRef = useRef({ p1: null, p2: null });
  const swingStreakRef = useRef({ p1: 0, p2: 0 });
  const lastShotTsRef = useRef(0);
  const lastHitterRef = useRef(null);

  const homographyH = useMemo(
    () => (corners.length === 4 ? computeHomographyMatrix(corners) : null),
    [corners]
  );

  const p1DistToT = useMemo(
    () => (liveCourtPos.p1 ? logicalDistToMeters(liveCourtPos.p1, WSF_T_LOGICAL).toFixed(1) : '0.0'),
    [liveCourtPos.p1]
  );
  const p2DistToT = useMemo(
    () => (liveCourtPos.p2 ? logicalDistToMeters(liveCourtPos.p2, WSF_T_LOGICAL).toFixed(1) : '0.0'),
    [liveCourtPos.p2]
  );

  // 初始化雙人 MediaPipe PoseLandmarker (numPoses: 2)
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

  const resetTrackingData = () => {
    p1HistoryRef.current = [];
    p2HistoryRef.current = [];
    lastP1Ref.current = null;
    lastP2Ref.current = null;
    prevWristsRef.current = { p1: null, p2: null };
    swingStreakRef.current = { p1: 0, p2: 0 };
    lastShotTsRef.current = 0;
    lastHitterRef.current = null;
    setLiveCourtPos({ p1: null, p2: null });
    setActiveShot(null);
    setShotCount(0);
    setP1Metrics(computePlayerCourtMetrics([]));
    setP2Metrics(computePlayerCourtMetrics([]));
  };

  // 即時雙球員追蹤 ＋ 手腕揮拍偵測觸發 3D 球路重建 ＋ 自動跳死球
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

        // 2. 雙球員 MediaPipe 腳步投影 + 揮拍峰值偵測
        if (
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
          // 若超過 1.9 秒沒有新擊球，自動清除狀態（回歸待命，不卡在舊球種）
          if (lastShotTsRef.current > 0 && nowMs - lastShotTsRef.current > 1900) {
            lastShotTsRef.current = 0;
            setActiveShot(null);
          }
          if (nowMs > lastTsRef.current) {
            lastTsRef.current = nowMs;
            try {
              const res = landmarkerRef.current.detectForVideo(video, nowMs);
              const poses = res?.landmarks || [];

              const tracked = poses
                .map((lm) => {
                  if (!lm || lm.length < 29) return null;
                  // 過濾低信心腳部關鍵點（避免玻璃反光或觀眾誤檢）
                  const ankleVis = Math.min(lm[27].visibility ?? 1, lm[28].visibility ?? 1);
                  if (ankleVis < 0.4) return null;

                  const fx = (lm[27].x + lm[28].x) / 2;
                  const fy = (lm[27].y + lm[28].y) / 2;
                  const proj = projectPointHomography(homographyH, fx, fy);
                  if (!proj || proj.x < -5 || proj.x > 105 || proj.y < -5 || proj.y > 157) return null;

                  // 計算「相對於軀幹（肩中點）」的手腕座標並以軀幹高度正規化 → 跑步不會誤觸揮拍！
                  const shX = (lm[11].x + lm[12].x) / 2;
                  const shY = (lm[11].y + lm[12].y) / 2;
                  const hipX = (lm[23].x + lm[24].x) / 2;
                  const hipY = (lm[23].y + lm[24].y) / 2;
                  const torsoScale = Math.max(0.05, Math.hypot(shX - hipX, shY - hipY));

                  const lwVis = lm[15].visibility ?? 0;
                  const rwVis = lm[16].visibility ?? 0;
                  return {
                    pos: {
                      x: Math.max(2, Math.min(98, proj.x)),
                      y: Math.max(4, Math.min(148, proj.y)),
                    },
                    relLw: lwVis >= 0.55 ? { x: (lm[15].x - shX) / torsoScale, y: (lm[15].y - shY) / torsoScale } : null,
                    relRw: rwVis >= 0.55 ? { x: (lm[16].x - shX) / torsoScale, y: (lm[16].y - shY) / torsoScale } : null,
                  };
                })
                .filter(Boolean);

              let nextP1 = null;
              let nextP2 = null;
              if (tracked.length === 1) {
                if (lastP1Ref.current && lastP2Ref.current) {
                  const d1 = Math.hypot(tracked[0].pos.x - lastP1Ref.current.x, tracked[0].pos.y - lastP1Ref.current.y);
                  const d2 = Math.hypot(tracked[0].pos.x - lastP2Ref.current.x, tracked[0].pos.y - lastP2Ref.current.y);
                  if (d1 <= d2) nextP1 = tracked[0];
                  else nextP2 = tracked[0];
                } else {
                  nextP1 = tracked[0];
                }
              } else if (tracked.length >= 2) {
                const [a, b] = tracked;
                if (lastP1Ref.current && lastP2Ref.current) {
                  const costKeep =
                    Math.hypot(a.pos.x - lastP1Ref.current.x, a.pos.y - lastP1Ref.current.y) +
                    Math.hypot(b.pos.x - lastP2Ref.current.x, b.pos.y - lastP2Ref.current.y);
                  const costSwap =
                    Math.hypot(b.pos.x - lastP1Ref.current.x, b.pos.y - lastP1Ref.current.y) +
                    Math.hypot(a.pos.x - lastP2Ref.current.x, a.pos.y - lastP2Ref.current.y);
                  if (costKeep <= costSwap) {
                    nextP1 = a;
                    nextP2 = b;
                  } else {
                    nextP1 = b;
                    nextP2 = a;
                  }
                } else if (a.pos.x <= b.pos.x) {
                  nextP1 = a;
                  nextP2 = b;
                } else {
                  nextP1 = b;
                  nextP2 = a;
                }
              }

              // 軀幹相對手腕揮速（單位：軀幹長/秒）+ 必須有手臂伸展，徹底消除純跑動誤觸！
              const calcRelSwingSpeed = (prev, cur) => {
                if (!prev || !cur) return 0;
                let best = 0;
                if (prev.relLw && cur.relLw) {
                  const ext = Math.hypot(cur.relLw.x, cur.relLw.y);
                  if (ext >= 0.55) {
                    best = Math.max(best, Math.hypot(cur.relLw.x - prev.relLw.x, cur.relLw.y - prev.relLw.y) / dtSec);
                  }
                }
                if (prev.relRw && cur.relRw) {
                  const ext = Math.hypot(cur.relRw.x, cur.relRw.y);
                  if (ext >= 0.55) {
                    best = Math.max(best, Math.hypot(cur.relRw.x - prev.relRw.x, cur.relRw.y - prev.relRw.y) / dtSec);
                  }
                }
                return best;
              };

              const s1 = nextP1 ? calcRelSwingSpeed(prevWristsRef.current.p1, nextP1) : 0;
              const s2 = nextP2 ? calcRelSwingSpeed(prevWristsRef.current.p2, nextP2) : 0;

              // EMA 平滑球員地板位置（降低 3D 人偶抖動）
              const smoothPos = (prev, cur) =>
                prev
                  ? {
                      x: +(prev.x * 0.6 + cur.x * 0.4).toFixed(2),
                      y: +(prev.y * 0.6 + cur.y * 0.4).toFixed(2),
                    }
                  : cur;

              if (nextP1) {
                const sm1 = smoothPos(lastP1Ref.current, nextP1.pos);
                lastP1Ref.current = sm1;
                prevWristsRef.current.p1 = { relLw: nextP1.relLw, relRw: nextP1.relRw };
                p1HistoryRef.current.push(sm1);
              }
              if (nextP2) {
                const sm2 = smoothPos(lastP2Ref.current, nextP2.pos);
                lastP2Ref.current = sm2;
                prevWristsRef.current.p2 = { relLw: nextP2.relLw, relRw: nextP2.relRw };
                p2HistoryRef.current.push(sm2);
              }

              // 必須連續 2 幀達到高揮拍速度（過濾單幀雜訊），且同人連擊門檻提高
              const SWING_THRESH = 5.2;
              swingStreakRef.current.p1 = s1 >= SWING_THRESH ? swingStreakRef.current.p1 + 1 : 0;
              swingStreakRef.current.p2 = s2 >= SWING_THRESH ? swingStreakRef.current.p2 + 1 : 0;

              const p1Triggered =
                swingStreakRef.current.p1 >= 2 &&
                (lastHitterRef.current !== 1 || s1 >= SWING_THRESH * 1.45);
              const p2Triggered =
                swingStreakRef.current.p2 >= 2 &&
                (lastHitterRef.current !== 2 || s2 >= SWING_THRESH * 1.45);

              if (showShotLine && (p1Triggered || p2Triggered) && nowMs - lastShotTsRef.current > 1100) {
                const hitter = p1Triggered && (!p2Triggered || s1 >= s2) ? 1 : 2;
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
  }, [isPlaying, trackingEnabled, showShotLine, homographyH, engineStatus, skipDeadTime, rallyResult.rallies, shotCount]);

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
    toast.success('比賽影片已載入！點選地板 4 角（或按「套用後牆預設」）即可啟動 Two Dots 風格 3D 追蹤。');
  };

  const handleVideoCornerClick = (e) => {
    if (!videoUrl || corners.length >= 4) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = +Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)).toFixed(4);
    const ny = +Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)).toFixed(4);
    const next = [...corners, { x: nx, y: ny }];
    setCorners(next);
    if (next.length === 4) {
      setShowCornerOverlay(false);
      toast.success('🎯 4 角校正完成！已自動隱藏輔助線，按播放即可同步觀看 3D 數位孿生球場！');
    }
  };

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
          const avgEnergy = +(diffSum / (80 * 45 * 2)).toFixed(2);
          samples.push({ tSec: +t.toFixed(1), energy: avgEnergy });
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
      setP1Metrics(computePlayerCourtMetrics(p1HistoryRef.current));
      setP2Metrics(computePlayerCourtMetrics(p2HistoryRef.current));
    }
  };

  const activeHitterName = activeShot?.hitter === 2 ? p2Name : p1Name;
  const activeHitterColor = activeShot?.hitter === 2 ? 'text-orange-400' : 'text-violet-400';

  return (
    <div className="max-w-3xl mx-auto rounded-[2rem] overflow-hidden bg-[#0a101d] text-white border border-slate-800 shadow-2xl">
      {/* 頂部精簡控制列（換片、4 角校正、雙人名稱） */}
      <div className="px-4 py-3 bg-[#0f172a] border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Radar size={16} className="text-violet-400" />
          <span className="text-xs font-black tracking-wide">3D 比賽數位孿生鷹眼分析</span>
          <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-slate-800 text-slate-300">
            {engineStatus === 'ready' ? 'AI READY' : engineStatus === 'loading' ? 'LOADING AI...' : 'AI OFFLINE'}
          </span>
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

      {/* 4 角透視校正引導條 */}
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
                <CheckCircle2 size={13} /> 4 角校正完成
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            {corners.length < 4 && (
              <button
                type="button"
                onClick={() => {
                  setCorners(DEFAULT_GLASS_CORNERS);
                  setShowCornerOverlay(false);
                  toast.info('已套用標準後牆玻璃門 4 角預設視角！');
                }}
                className="px-2.5 py-1 rounded-lg bg-violet-600 hover:bg-violet-500 text-white font-black"
              >
                套用後牆預設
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
                <RotateCcw size={11} /> 重設 4 角
              </button>
            )}
          </div>
        </div>
      )}

      {/* ===== 上半部：真實比賽影片 ===== */}
      <div
        onClick={handleVideoCornerClick}
        className={`relative bg-black aspect-[16/10] flex items-center justify-center overflow-hidden ${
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
          className="w-full h-full object-contain"
        />

        {/* 4 角校正網格（校正完成後可一鍵隱藏，保持畫面如 Two Dots 般乾淨） */}
        {videoUrl && corners.length > 0 && (showCornerOverlay || corners.length < 4) && (
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 w-full h-full pointer-events-none">
            {corners.length === 4 && (
              <polygon
                points={corners.map((c) => `${c.x * 100},${c.y * 100}`).join(' ')}
                fill="rgba(167, 139, 250, 0.14)"
                stroke="#a78bfa"
                strokeWidth="0.6"
                strokeDasharray="2 1.5"
              />
            )}
            {corners.map((c, i) => (
              <g key={i}>
                <circle cx={c.x * 100} cy={c.y * 100} r="1.8" fill="#facc15" stroke="#0f172a" strokeWidth="0.5" />
                <text x={c.x * 100 + 2.2} y={c.y * 100 + 1} fontSize="3.2" fontWeight="900" fill="#fde047">
                  {i + 1}
                </text>
              </g>
            ))}
          </svg>
        )}

        {/* 影片上方懸浮播放／暫停快捷按鈕 */}
        {videoUrl && corners.length === 4 && (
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
              上方播放原片、下方同步 3D 深色玻璃球場數位孿生：即時追蹤雙人 T 點距離（公尺）、自動跳過死球與 3D 球路重建！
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
                    videoRef.current.play().catch(() => {});
                    setIsPlaying(true);
                  }}
                  title={`第 ${r.index} 回合 (${formatTimeSec(r.start)}–${formatTimeSec(r.end)})`}
                  style={{ flexGrow: Math.max(1, r.duration) }}
                  className="h-2 rounded-full bg-slate-800 overflow-hidden hover:bg-slate-700 transition-colors"
                >
                  <div
                    className="h-full bg-white rounded-full transition-all duration-100"
                    style={{ width: `${pct}%` }}
                  />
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
              }}
              className="flex-1 h-1.5 accent-white cursor-pointer"
            />
            <span className="text-[10px] font-mono text-slate-400 w-9 text-right">{formatTimeSec(duration)}</span>
          </div>
        )}
      </div>

      {/* ===== 下半部：Two Dots AI 風格 3D 數位孿生球場 ＋ 即時數據抬頭 ===== */}
      <div className="p-4 sm:p-5 bg-[#0a101d] space-y-3">
        {/* 數據抬頭：左（擊球方＋球種）｜右（紫方 & 橘方即時距離 T 點公尺數） */}
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className={`text-xs font-bold ${activeShot ? activeHitterColor : 'text-slate-400'}`}>
              {activeShot ? activeHitterName : '等待擊球偵測'}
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

        {/* Three.js 3D 深色線框玻璃球場 */}
        <HawkEye3DCourt
          p1Pos={liveCourtPos.p1}
          p2Pos={liveCourtPos.p2}
          activeShot={showShotLine ? activeShot : null}
        />

        {/* 底部工具列：播放、自動去死球、追蹤切換、累積數據 */}
        {videoUrl && (
          <div className="pt-2 border-t border-slate-800/80 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={isScanningRallies}
                  onClick={handleTogglePlay}
                  className="px-3.5 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-black flex items-center gap-1.5 disabled:opacity-40"
                >
                  {isPlaying ? <Pause size={13} /> : <Play size={13} />}
                  {isPlaying ? '暫停' : '播放並追蹤'}
                </button>
                <button
                  type="button"
                  disabled={isScanningRallies}
                  onClick={handleAutoScanRallies}
                  className="px-3 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black flex items-center gap-1.5 disabled:opacity-50"
                >
                  {isScanningRallies ? <Loader2 size={13} className="animate-spin" /> : <Scissors size={13} />}
                  {isScanningRallies ? `掃描精華 ${scanProgress}%` : '自動去死球'}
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
                    {showCornerOverlay ? '隱藏校正線' : '顯示校正線'}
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

            {/* 累積對戰數據條（T 點控制率、總跑動距離、場區分佈） */}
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
