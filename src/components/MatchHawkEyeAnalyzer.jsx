// src/components/MatchHawkEyeAnalyzer.jsx — 手機版 PSA 鷹眼比賽影片分析室（4 角透視校正＋雙球員即時追蹤＋自動去死球純精華引擎）
import React, { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import {
  Upload, Play, Pause, RotateCcw, Crosshair, Radar, Scissors, FastForward,
  Loader2, Sparkles, CheckCircle2, Activity
} from 'lucide-react';
import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision';
import {
  WSF_LOGICAL_W,
  WSF_LOGICAL_H,
  WSF_T_LOGICAL,
  computeHomographyMatrix,
  projectPointHomography,
  computePlayerCourtMetrics,
  detectActiveRallies,
} from '../features/hawkeye/courtVision';
import { useFeedback } from '../context/FeedbackContext';

const MEDIAPIPE_WASM_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm';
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
  const [corners, setCorners] = useState([]); // 0..4 normalized points {x, y}
  const [trackingEnabled, setTrackingEnabled] = useState(true);
  const [skipDeadTime, setSkipDeadTime] = useState(true);

  const [engineStatus, setEngineStatus] = useState('loading');
  const [isScanningRallies, setIsScanningRallies] = useState(false);
  const [scanProgress, setScanProgress] = useState(0);
  const [rallyResult, setRallyResult] = useState({ rallies: [], activeSec: 0, deadTimeSavedPct: 0 });

  // 雙球員即時與歷史場地位置
  const [liveCourtPos, setLiveCourtPos] = useState({ p1: null, p2: null });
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

  const homographyH = useMemo(
    () => (corners.length === 4 ? computeHomographyMatrix(corners) : null),
    [corners]
  );

  // 初始化雙人 MediaPipe PoseLandmarker (numPoses: 2)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        setEngineStatus('loading');
        const vision = await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_URL);
        let landmarker = null;
        for (const delegate of ['GPU', 'CPU']) {
          try {
            landmarker = await PoseLandmarker.createFromOptions(vision, {
              baseOptions: { modelAssetPath: POSE_MODEL_LITE_URL, delegate },
              runningMode: 'VIDEO',
              numPoses: 2,
              minPoseDetectionConfidence: 0.45,
              minTrackingConfidence: 0.45,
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
    setLiveCourtPos({ p1: null, p2: null });
    setP1Metrics(computePlayerCourtMetrics([]));
    setP2Metrics(computePlayerCourtMetrics([]));
  };

  // 即時雙球員追蹤 ＋ 自動跳過死球精華連播迴圈
  useEffect(() => {
    if (!isPlaying) return undefined;

    const loop = () => {
      const video = videoRef.current;
      if (video && video.readyState >= 2) {
        const curT = video.currentTime;

        // 1. 若開啟「純精華模式」且已有偵測回合，自動跳過所有死球空白區段！
        if (skipDeadTime && rallyResult.rallies.length > 0) {
          const inAny = rallyResult.rallies.some((r) => curT >= r.start - 0.1 && curT <= r.end);
          if (!inAny) {
            const nextRally = rallyResult.rallies.find((r) => r.start > curT);
            if (nextRally) {
              video.currentTime = nextRally.start;
            } else {
              video.currentTime = rallyResult.rallies[0].start;
            }
          }
        }

        // 2. 雙球員 MediaPipe 腳步投影至 WSF 標準球場
        if (
          trackingEnabled &&
          homographyH &&
          engineStatus === 'ready' &&
          landmarkerRef.current &&
          curT !== lastVideoTimeRef.current
        ) {
          lastVideoTimeRef.current = curT;
          const nowMs = performance.now();
          if (nowMs > lastTsRef.current) {
            lastTsRef.current = nowMs;
            try {
              const res = landmarkerRef.current.detectForVideo(video, nowMs);
              const poses = res?.landmarks || [];
              // 取得每位偵測到球員的「雙腳中點」（腳踝 27、28 中點）
              const footPts = poses
                .map((lm) => {
                  if (!lm || lm.length < 29) return null;
                  const fx = (lm[27].x + lm[28].x) / 2;
                  const fy = (lm[27].y + lm[28].y) / 2;
                  const proj = projectPointHomography(homographyH, fx, fy);
                  if (!proj || proj.x < -8 || proj.x > 108 || proj.y < -8 || proj.y > 160) return null;
                  return {
                    x: Math.max(2, Math.min(98, proj.x)),
                    y: Math.max(4, Math.min(148, proj.y)),
                  };
                })
                .filter(Boolean);

              // 最近鄰配對維持 A / B 球員 ID 穩定，不隨畫面左右切換亂跳
              let nextP1 = null;
              let nextP2 = null;
              if (footPts.length === 1) {
                if (lastP1Ref.current && lastP2Ref.current) {
                  const d1 = Math.hypot(footPts[0].x - lastP1Ref.current.x, footPts[0].y - lastP1Ref.current.y);
                  const d2 = Math.hypot(footPts[0].x - lastP2Ref.current.x, footPts[0].y - lastP2Ref.current.y);
                  if (d1 <= d2) nextP1 = footPts[0];
                  else nextP2 = footPts[0];
                } else {
                  nextP1 = footPts[0];
                }
              } else if (footPts.length >= 2) {
                const [a, b] = footPts;
                if (lastP1Ref.current && lastP2Ref.current) {
                  const costKeep =
                    Math.hypot(a.x - lastP1Ref.current.x, a.y - lastP1Ref.current.y) +
                    Math.hypot(b.x - lastP2Ref.current.x, b.y - lastP2Ref.current.y);
                  const costSwap =
                    Math.hypot(b.x - lastP1Ref.current.x, b.y - lastP1Ref.current.y) +
                    Math.hypot(a.x - lastP2Ref.current.x, a.y - lastP2Ref.current.y);
                  if (costKeep <= costSwap) {
                    nextP1 = a;
                    nextP2 = b;
                  } else {
                    nextP1 = b;
                    nextP2 = a;
                  }
                } else {
                  // 初始：左側為藍方 A，右側為紅方 B
                  if (a.x <= b.x) {
                    nextP1 = a;
                    nextP2 = b;
                  } else {
                    nextP1 = b;
                    nextP2 = a;
                  }
                }
              }

              if (nextP1) {
                lastP1Ref.current = nextP1;
                p1HistoryRef.current.push(nextP1);
              }
              if (nextP2) {
                lastP2Ref.current = nextP2;
                p2HistoryRef.current.push(nextP2);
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
  }, [isPlaying, trackingEnabled, homographyH, engineStatus, skipDeadTime, rallyResult.rallies]);

  const handleVideoUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (videoUrl) URL.revokeObjectURL(videoUrl);
    setVideoUrl(URL.createObjectURL(file));
    setIsPlaying(false);
    setRallyResult({ rallies: [], activeSec: 0, deadTimeSavedPct: 0 });
    resetTrackingData();
    toast.success('比賽影片已載入！請點擊地板 4 個角完成透視校正，或直接按「自動偵測純精華回合」。');
  };

  // 點擊影片設定 4 個球場地板角
  const handleVideoCornerClick = (e) => {
    if (!videoUrl || corners.length >= 4) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = +Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)).toFixed(4);
    const ny = +Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)).toFixed(4);
    const next = [...corners, { x: nx, y: ny }];
    setCorners(next);
    if (next.length === 4) {
      toast.success('🎯 4 角透視校正完成！按播放即可即時啟動雙球員 PSA 鷹眼場地追蹤！');
    }
  };

  // SwingVision 級自動掃描影片、切出純精華回合（不需伺服器，80x45 像素幀差光速掃描）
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
      video.currentTime = detected.rallies[0]?.start || 0;

      if (detected.rallies.length > 0) {
        toast.success(`🎥 掃描完成！共切出 ${detected.rallies.length} 個精華回合，自動為你省下 ${detected.deadTimeSavedPct}% 死球時間！`);
      } else {
        toast.info('未偵測到明顯停頓區段（整段影片皆為連續對打或畫面靜止）。');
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

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* 左側：真實比賽影片 ＋ 4 角透視網格校正 ＋ 自動去死球精華條 */}
      <div className="lg:col-span-7 bg-white rounded-3xl border border-slate-200/80 p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
              <Radar size={18} className="text-blue-600" />
              手機版 PSA 鷹眼比賽分析 ＋ 自動去死球精華
            </h3>
            <p className="text-xs text-slate-500">
              上傳比賽影片 → 點選地板 4 個角 → AI 追蹤雙球員 T 點控制率、真實跑動公尺數與自動剪掉死球！
            </p>
          </div>
          {videoUrl && (
            <label className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-black cursor-pointer flex items-center gap-1">
              <Upload size={13} /> 換片
              <input type="file" accept="video/*" onChange={handleVideoUpload} className="hidden" />
            </label>
          )}
        </div>

        {/* 4 角透視校正引導條 */}
        {videoUrl && (
          <div className="p-3 rounded-2xl bg-slate-900 text-white flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold">
              <Crosshair size={14} className="text-amber-400 shrink-0" />
              {corners.length < 4 ? (
                <span>
                  透視校正：請在影片地板點擊 <b className="text-amber-300">{CORNER_LABELS[corners.length]}</b>（{corners.length}/4）
                </span>
              ) : (
                <span className="text-emerald-400 flex items-center gap-1">
                  <CheckCircle2 size={14} /> 4 角透視校正完成！雙球員鷹眼追蹤已就緒
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              {corners.length < 4 && (
                <button
                  type="button"
                  onClick={() => {
                    setCorners(DEFAULT_GLASS_CORNERS);
                    toast.info('已套用標準後牆玻璃門 4 角預設透視，可隨時按重設微調！');
                  }}
                  className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-500 text-[11px] font-black"
                >
                  套用預設後牆視角
                </button>
              )}
              {corners.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setCorners([]);
                    resetTrackingData();
                  }}
                  className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-bold flex items-center gap-1"
                >
                  <RotateCcw size={11} /> 重設 4 角
                </button>
              )}
            </div>
          </div>
        )}

        {/* 比賽影片畫布 ＋ 透視校正疊層 */}
        <div
          onClick={handleVideoCornerClick}
          className={`relative rounded-2xl overflow-hidden bg-slate-950 border-2 border-slate-800 aspect-[16/10] flex items-center justify-center ${
            videoUrl && corners.length < 4 ? 'cursor-crosshair' : ''
          }`}
        >
          <video
            ref={videoRef}
            src={videoUrl || undefined}
            playsInline
            muted
            onEnded={() => setIsPlaying(false)}
            className="w-full h-full object-contain"
          />

          {/* 4 角透視多邊形與角點標記 */}
          {videoUrl && corners.length > 0 && (
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 w-full h-full pointer-events-none">
              {corners.length === 4 && (
                <polygon
                  points={corners.map((c) => `${c.x * 100},${c.y * 100}`).join(' ')}
                  fill="rgba(56, 189, 248, 0.14)"
                  stroke="#38bdf8"
                  strokeWidth="0.6"
                  strokeDasharray="2 1.5"
                />
              )}
              {corners.map((c, i) => (
                <g key={i}>
                  <circle cx={c.x * 100} cy={c.y * 100} r="1.8" fill="#fbbf24" stroke="#0f172a" strokeWidth="0.5" />
                  <text x={c.x * 100 + 2.2} y={c.y * 100 + 1} fontSize="3.2" fontWeight="900" fill="#fde047">
                    {i + 1}
                  </text>
                </g>
              ))}
            </svg>
          )}

          {!videoUrl && (
            <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center space-y-3 bg-slate-950/90">
              <Sparkles size={34} className="text-blue-400" />
              <div className="text-sm font-black text-white">上傳一段真實壁球比賽影片（建議從後牆玻璃拍攝）</div>
              <p className="text-xs text-slate-400 max-w-sm leading-relaxed">
                100% 在本機瀏覽器運算、零上傳等待！可一鍵「自動剪去死球只看純精華回合」＋「鷹眼雙球員 T 點與跑動距離分析」。
              </p>
              <label className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-black cursor-pointer flex items-center gap-2 shadow-lg">
                <Upload size={14} /> 選擇比賽影片
                <input type="file" accept="video/*" onChange={handleVideoUpload} className="hidden" />
              </label>
            </div>
          )}
        </div>

        {/* 播放與雙核 AI 工具列 */}
        {videoUrl && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={isScanningRallies}
                onClick={handleTogglePlay}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black flex items-center gap-1.5 disabled:opacity-40"
              >
                {isPlaying ? <Pause size={14} /> : <Play size={14} />}
                {isPlaying ? '暫停' : '播放並追蹤'}
              </button>
              <button
                type="button"
                disabled={isScanningRallies}
                onClick={handleAutoScanRallies}
                className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black flex items-center gap-1.5 disabled:opacity-50"
              >
                {isScanningRallies ? <Loader2 size={14} className="animate-spin" /> : <Scissors size={14} />}
                {isScanningRallies ? `掃描精華中 ${scanProgress}%` : '自動去死球・切出精華回合'}
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              {rallyResult.rallies.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSkipDeadTime((s) => !s)}
                  className={`px-3 py-1.5 rounded-xl text-[11px] font-black border flex items-center gap-1 ${
                    skipDeadTime ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-slate-100 text-slate-600 border-slate-200'
                  }`}
                >
                  <FastForward size={12} /> {skipDeadTime ? '自動跳過死球 ON' : '自動跳過死球 OFF'}
                </button>
              )}
              <button
                type="button"
                onClick={() => setTrackingEnabled((t) => !t)}
                className={`px-3 py-1.5 rounded-xl text-[11px] font-black border flex items-center gap-1 ${
                  trackingEnabled ? 'bg-slate-900 text-white border-slate-900' : 'bg-slate-100 text-slate-600 border-slate-200'
                }`}
              >
                <Activity size={12} /> {trackingEnabled ? '鷹眼追蹤 ON' : '鷹眼追蹤 OFF'}
              </button>
            </div>
          </div>
        )}

        {/* 🎥 自動偵測出的純精華回合時間軸 */}
        {rallyResult.rallies.length > 0 && (
          <div className="p-3.5 rounded-2xl bg-emerald-50/70 border border-emerald-200 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-black text-emerald-950">
              <span>🎥 已自動切出 {rallyResult.rallies.length} 個純精華回合（總活躍 {rallyResult.activeSec} 秒）</span>
              <span className="px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[10px]">
                自動省下 {rallyResult.deadTimeSavedPct}% 死球時間
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {rallyResult.rallies.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => {
                    if (!videoRef.current) return;
                    videoRef.current.currentTime = r.start;
                    videoRef.current.play().catch(() => {});
                    setIsPlaying(true);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-white hover:bg-emerald-600 hover:text-white border border-emerald-200 text-[11px] font-black text-emerald-900 transition-all"
                >
                  #{r.index} {formatTimeSec(r.start)}–{formatTimeSec(r.end)} ({r.duration}s)
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* 右側：即時 WSF 2D 鷹眼俯視雷達 ＋ 雙球員真實 T 點控制率與跑動距離 */}
      <div className="lg:col-span-5 space-y-4">
        <div className="bg-slate-950 text-white rounded-3xl border border-slate-800 p-5 shadow-xl space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-[10px] font-mono uppercase tracking-widest text-sky-400">LIVE HAWK-EYE RADAR</div>
              <h4 className="text-sm font-black">即時 WSF 球場雙球員投影與熱區</h4>
            </div>
            <button
              type="button"
              onClick={resetTrackingData}
              className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[10px] font-bold text-slate-300"
            >
              清空數據
            </button>
          </div>

          {/* 標準 WSF 100x152 鷹眼雷達 SVG */}
          <div className="max-w-[240px] mx-auto rounded-2xl overflow-hidden border-2 border-slate-700 bg-[#0b1930]">
            <svg viewBox={`0 0 ${WSF_LOGICAL_W} ${WSF_LOGICAL_H}`} className="w-full h-auto block">
              {/* 藍方 A 九宮格實戰跑動熱區 */}
              {p1Metrics.heatmapCells.map((pct, idx) => {
                if (pct <= 0) return null;
                const gx = (idx % 3) * (100 / 3);
                const gy = Math.floor(idx / 3) * (152 / 3);
                return (
                  <rect
                    key={idx}
                    x={gx}
                    y={gy}
                    width={100 / 3}
                    height={152 / 3}
                    fill="#38bdf8"
                    opacity={Math.min(0.55, pct / 90)}
                  />
                );
              })}
              {/* WSF 紅線 */}
              <line x1="0" y1="3" x2="100" y2="3" stroke="#f43f5e" strokeWidth="1.2" />
              <line x1="0" y1="85" x2="100" y2="85" stroke="#f43f5e" strokeWidth="1" />
              <line x1="50" y1="85" x2="50" y2="152" stroke="#f43f5e" strokeWidth="1" />
              <rect x="0" y="85" width="25" height="25" fill="none" stroke="#f43f5e" strokeWidth="0.9" />
              <rect x="75" y="85" width="25" height="25" fill="none" stroke="#f43f5e" strokeWidth="0.9" />
              <circle cx={WSF_T_LOGICAL.x} cy={WSF_T_LOGICAL.y} r="14" fill="none" stroke="#38bdf8" strokeWidth="0.7" strokeDasharray="2 2" opacity="0.6" />

              {/* 即時藍方 A 與紅方 B 位置 */}
              {liveCourtPos.p1 && (
                <g transform={`translate(${liveCourtPos.p1.x}, ${liveCourtPos.p1.y})`}>
                  <circle r="6.5" fill="#2563eb" stroke="#fff" strokeWidth="1.4" />
                  <text y="2.2" textAnchor="middle" fontSize="5.5" fontWeight="900" fill="#fff">A</text>
                </g>
              )}
              {liveCourtPos.p2 && (
                <g transform={`translate(${liveCourtPos.p2.x}, ${liveCourtPos.p2.y})`}>
                  <circle r="6.5" fill="#e11d48" stroke="#fff" strokeWidth="1.4" />
                  <text y="2.2" textAnchor="middle" fontSize="5.5" fontWeight="900" fill="#fff">B</text>
                </g>
              )}
            </svg>
          </div>

          {/* 藍方 A vs 紅方 B 真實比賽數據對照 */}
          <div className="grid grid-cols-2 gap-3">
            <div className="p-3 rounded-2xl bg-blue-950/60 border border-blue-500/30 space-y-1.5">
              <div className="text-[11px] font-black text-blue-300">藍方球員 A</div>
              <div className="flex items-baseline justify-between">
                <span className="text-[10px] text-slate-400">真實 T 點控制</span>
                <span className="text-lg font-mono font-black text-white">{p1Metrics.tControlPct}%</span>
              </div>
              <div className="flex items-baseline justify-between">
                <span className="text-[10px] text-slate-400">累計跑動距離</span>
                <span className="text-sm font-mono font-black text-sky-300">{p1Metrics.distanceMeters} m</span>
              </div>
              <div className="text-[10px] text-slate-400 font-mono">
                前{p1Metrics.frontPct}% · 中{p1Metrics.midPct}% · 後{p1Metrics.backPct}%
              </div>
            </div>

            <div className="p-3 rounded-2xl bg-rose-950/60 border border-rose-500/30 space-y-1.5">
              <div className="text-[11px] font-black text-rose-300">紅方球員 B</div>
              <div className="flex items-baseline justify-between">
                <span className="text-[10px] text-slate-400">真實 T 點控制</span>
                <span className="text-lg font-mono font-black text-white">{p2Metrics.tControlPct}%</span>
              </div>
              <div className="flex items-baseline justify-between">
                <span className="text-[10px] text-slate-400">累計跑動距離</span>
                <span className="text-sm font-mono font-black text-rose-300">{p2Metrics.distanceMeters} m</span>
              </div>
              <div className="text-[10px] text-slate-400 font-mono">
                前{p2Metrics.frontPct}% · 中{p2Metrics.midPct}% · 後{p2Metrics.backPct}%
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
