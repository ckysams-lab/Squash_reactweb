// src/components/MatchHawkEyeAnalyzer.jsx — Two Dots AI 風格 3D 數位孿生比賽影片分析室（V2 背景相減雙人輪廓 ＋ Web Audio 音訊擊球偵測）
import React, { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import {
  Upload, Play, Pause, RotateCcw, Crosshair, Radar, Scissors, FastForward,
  Loader2, Sparkles, CheckCircle2, Eye, EyeOff, Brain, Volume2
} from 'lucide-react';
import {
  WSF_T_LOGICAL,
  computeHomographyMatrix,
  computeInverseHomographyMatrix,
  getProjectedCourtGridLines,
  projectPointHomography,
  logicalDistToMeters,
  computePlayerCourtMetrics,
  detectActiveRallies,
  matchPlayersWithJerseyColor,
} from '../features/hawkeye/courtVision';
import {
  buildMedianBackground,
  detectTwoPlayersFromForeground,
  extractAudioHitTimestampsFromFile,
  buildV2DeepAnalysis,
} from '../features/hawkeye/visionV2';
import HawkEye3DCourt from './HawkEye3DCourt';
import { useFeedback } from '../context/FeedbackContext';

const CORNER_LABELS = ['1. 前左角', '2. 前右角', '3. 後右角', '4. 後左角'];
const DEFAULT_GLASS_CORNERS = [
  { x: 0.28, y: 0.42 },
  { x: 0.72, y: 0.42 },
  { x: 0.92, y: 0.92 },
  { x: 0.08, y: 0.92 },
];

const WORK_W = 160;
const WORK_H = 90;

function formatTimeSec(sec = 0) {
  const s = Math.max(0, Math.floor(sec));
  const mm = Math.floor(s / 60);
  const ss = String(s % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

/** 依時間點在預掃描時間軸做線性插值，達成 60fps 零延遲同步回放 */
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
  const [videoAspect, setVideoAspect] = useState(16 / 9);
  const [isMuted, setIsMuted] = useState(true);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  const [p1Name, setP1Name] = useState('Player A');
  const [p2Name, setP2Name] = useState('Player B');

  const [corners, setCorners] = useState([]);
  const [draggingCornerIdx, setDraggingCornerIdx] = useState(null);
  const [showCornerOverlay, setShowCornerOverlay] = useState(true);
  const [showShotLine, setShowShotLine] = useState(true);
  const [skipDeadTime, setSkipDeadTime] = useState(true);

  const [isScanningRallies, setIsScanningRallies] = useState(false);
  const [isDeepScanning, setIsDeepScanning] = useState(false);
  const [scanStageLabel, setScanStageLabel] = useState('');
  const [scanProgress, setScanProgress] = useState(0);
  const [rallyResult, setRallyResult] = useState({ rallies: [], activeSec: 0, deadTimeSavedPct: 0 });

  // V2 深度分析結果（背景相減雙人輪廓＋音訊聲波辨拍）
  const [deepAnalysis, setDeepAnalysis] = useState(null); // { frames, shots, hitSource }

  const [liveCourtPos, setLiveCourtPos] = useState({ p1: null, p2: null });
  const [activeShot, setActiveShot] = useState(null);
  const [p1Metrics, setP1Metrics] = useState(() => computePlayerCourtMetrics([]));
  const [p2Metrics, setP2Metrics] = useState(() => computePlayerCourtMetrics([]));

  const videoRef = useRef(null);
  const videoBoxRef = useRef(null);
  const videoFileRef = useRef(null);
  const rafRef = useRef(null);
  const lastDeepShotIdRef = useRef('');

  const homographyH = useMemo(
    () => (corners.length === 4 ? computeHomographyMatrix(corners) : null),
    [corners]
  );

  // 逆向透視矩陣與紅線對齊網格（同時用於把 3D 雙人腳點反投影回影片驗證）
  const invHomographyH = useMemo(
    () => (corners.length === 4 ? computeInverseHomographyMatrix(corners) : null),
    [corners]
  );

  const projectedGridLines = useMemo(
    () => (invHomographyH ? getProjectedCourtGridLines(invHomographyH) : []),
    [invHomographyH]
  );

  const videoFootDots = useMemo(() => {
    if (!invHomographyH) return { p1: null, p2: null };
    return {
      p1: liveCourtPos.p1 ? projectPointHomography(invHomographyH, liveCourtPos.p1.x, liveCourtPos.p1.y) : null,
      p2: liveCourtPos.p2 ? projectPointHomography(invHomographyH, liveCourtPos.p2.x, liveCourtPos.p2.y) : null,
    };
  }, [invHomographyH, liveCourtPos.p1, liveCourtPos.p2]);

  const p1DistToT = useMemo(
    () => (liveCourtPos.p1 ? logicalDistToMeters(liveCourtPos.p1, WSF_T_LOGICAL).toFixed(1) : '0.0'),
    [liveCourtPos.p1]
  );
  const p2DistToT = useMemo(
    () => (liveCourtPos.p2 ? logicalDistToMeters(liveCourtPos.p2, WSF_T_LOGICAL).toFixed(1) : '0.0'),
    [liveCourtPos.p2]
  );

  useEffect(() => {
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (videoUrl) URL.revokeObjectURL(videoUrl);
    };
  }, [videoUrl]);

  const resetTrackingData = () => {
    lastDeepShotIdRef.current = '';
    setDeepAnalysis(null);
    setLiveCourtPos({ p1: null, p2: null });
    setActiveShot(null);
    setP1Metrics(computePlayerCourtMetrics([]));
    setP2Metrics(computePlayerCourtMetrics([]));
  };

  /** 依目前影片時間，60fps 精準同步 V2 雙人位置與 3D 球路 */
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

  // 主播放迴圈（60fps 零延遲同步 V2 結果＋自動跳死球）
  useEffect(() => {
    if (!isPlaying) return undefined;

    const loop = () => {
      const video = videoRef.current;
      if (video && video.readyState >= 2) {
        const curT = video.currentTime;
        setCurrentTime(curT);

        if (skipDeadTime && rallyResult.rallies.length > 0) {
          const inAny = rallyResult.rallies.some((r) => curT >= r.start - 0.1 && curT <= r.end);
          if (!inAny) {
            const nextRally = rallyResult.rallies.find((r) => r.start > curT);
            video.currentTime = nextRally ? nextRally.start : rallyResult.rallies[0].start;
          }
        }

        if (deepAnalysis) {
          syncDeepAnalysisAtTime(curT);
        }
      }
      rafRef.current = requestAnimationFrame(loop);
    };

    rafRef.current = requestAnimationFrame(loop);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [isPlaying, deepAnalysis, syncDeepAnalysisAtTime, skipDeadTime, rallyResult.rallies]);

  const handleVideoUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (videoUrl) URL.revokeObjectURL(videoUrl);
    videoFileRef.current = file;
    setVideoUrl(URL.createObjectURL(file));
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    setRallyResult({ rallies: [], activeSec: 0, deadTimeSavedPct: 0 });
    setShowCornerOverlay(true);
    resetTrackingData();
    toast.success('影片已載入！對齊 4 角紅線後按「開始 V2 精準分析」（只需幾秒鐘，背景相減＋音訊聽聲辨拍）。');
  };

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
      toast.success('🎯 4 角完成！可拖曳 4 個黃點微調對齊球場紅線，再按「開始 V2 精準分析」。');
    }
  };

  const handleCornerPointerMove = (e) => {
    if (draggingCornerIdx === null) return;
    const pt = getNormalizedBoxPt(e);
    if (!pt) return;
    setCorners((prev) => prev.map((c, idx) => (idx === draggingCornerIdx ? pt : c)));
  };

  const handleCornerPointerUp = () => {
    if (draggingCornerIdx !== null) setDraggingCornerIdx(null);
  };

  // 🚀 V2 雙核深度分析：
  // Phase 1: 自動建模空場背景（扣除玻璃門縫）＋ Web Audio 解碼抓取每一聲擊球毫秒點
  // Phase 2: 背景相減雙人輪廓聚類＋球衣顏色鎖定（不依賴 MediaPipe，快 10 倍且不因門縫斷線）
  // Phase 3: 雙向平滑＋依對手下一拍真實接球位置重建 3D 球路
  const handleRunV2Analysis = useCallback(async () => {
    const video = videoRef.current;
    if (!video || !videoUrl || !video.duration || Number.isNaN(video.duration)) {
      toast.warning('請先載入比賽影片！');
      return;
    }
    if (!homographyH) {
      toast.warning('請先完成 4 角紅線對齊（或點「套用後牆預設」）！');
      return;
    }

    video.pause();
    setIsPlaying(false);
    setIsDeepScanning(true);
    setShowCornerOverlay(false);
    setScanProgress(2);
    setScanStageLabel('建立空場背景 & 解析擊球聲波...');

    try {
      const dur = video.duration;
      const off = document.createElement('canvas');
      off.width = WORK_W;
      off.height = WORK_H;
      const ctx = off.getContext('2d', { willReadFrequently: true });

      const seekTo = (t) =>
        new Promise((resolve) => {
          const onSeeked = () => {
            video.removeEventListener('seeked', onSeeked);
            resolve();
          };
          video.addEventListener('seeked', onSeeked);
          video.currentTime = Math.min(dur - 0.05, Math.max(0, t));
        });

      // 同步背景解析音軌擊球聲波（不阻塞背景建模）
      const audioPromise = videoFileRef.current
        ? extractAudioHitTimestampsFromFile(videoFileRef.current)
        : Promise.resolve([]);

      // Phase 1：均勻採樣 15 張影格，計算像素級中位數「無人的乾淨空球場背景」
      const bgSampleCount = 15;
      const bgFrames = [];
      for (let i = 0; i < bgSampleCount; i += 1) {
        const t = ((i + 0.5) / bgSampleCount) * dur;
        await seekTo(t);
        ctx.drawImage(video, 0, 0, WORK_W, WORK_H);
        bgFrames.push(new Uint8ClampedArray(ctx.getImageData(0, 0, WORK_W, WORK_H).data));
        setScanProgress(Math.round(((i + 1) / bgSampleCount) * 24));
      }
      const bgRgb = buildMedianBackground(bgFrames, WORK_W, WORK_H);

      // Phase 2：高密度逐幀背景相減雙人追蹤（最多 280 幀，每幀僅 ~1ms！）
      setScanStageLabel('追蹤雙人輪廓 & 鎖定球衣顏色...');
      const maxFrames = 280;
      const stepSec = Math.max(0.12, dur / maxFrames);

      const rawFrames = [];
      const energySamples = [];
      let prevRgba = null;
      let prevCenters = null;
      let prevP1 = null;
      let prevP2 = null;
      let p1Col = null;
      let p2Col = null;

      const blendColor = (prev, cur) =>
        !cur ? prev : !prev ? cur : { r: prev.r * 0.85 + cur.r * 0.15, g: prev.g * 0.85 + cur.g * 0.15, b: prev.b * 0.85 + cur.b * 0.15 };

      for (let t = 0; t < dur; t += stepSec) {
        await seekTo(t);
        ctx.drawImage(video, 0, 0, WORK_W, WORK_H);
        const rgba = ctx.getImageData(0, 0, WORK_W, WORK_H).data;

        // 動態能量採樣（同時切出精華回合）
        if (prevRgba) {
          let diffSum = 0;
          for (let i = 0; i < rgba.length; i += 16) {
            diffSum += Math.abs(rgba[i] - prevRgba[i]) + Math.abs(rgba[i + 1] - prevRgba[i + 1]);
          }
          energySamples.push({ tSec: +t.toFixed(2), energy: +(diffSum / ((rgba.length / 16) * 2)).toFixed(2) });
        }
        prevRgba = new Uint8ClampedArray(rgba);

        const { players, centers } = detectTwoPlayersFromForeground({
          rgba,
          bgRgb,
          width: WORK_W,
          height: WORK_H,
          corners,
          homographyH,
          prevCenters,
        });
        prevCenters = centers;

        const { nextP1, nextP2 } = matchPlayersWithJerseyColor(players, prevP1, prevP2, p1Col, p2Col);
        if (nextP1) {
          prevP1 = nextP1.pos;
          p1Col = blendColor(p1Col, nextP1.color);
        }
        if (nextP2) {
          prevP2 = nextP2.pos;
          p2Col = blendColor(p2Col, nextP2.color);
        }

        rawFrames.push({ t: +t.toFixed(2), p1: prevP1, p2: prevP2 });
        setScanProgress(25 + Math.min(72, Math.round((t / dur) * 72)));
      }

      setScanStageLabel('重建 3D 真實落點球路...');
      const audioHits = await audioPromise;
      const v2Result = buildV2DeepAnalysis(rawFrames, audioHits);
      const detectedRallies = detectActiveRallies(energySamples, { totalDurationSec: dur });

      setDeepAnalysis(v2Result);
      setRallyResult(detectedRallies);
      setP1Metrics(computePlayerCourtMetrics(v2Result.frames.map((f) => f.p1).filter(Boolean)));
      setP2Metrics(computePlayerCourtMetrics(v2Result.frames.map((f) => f.p2).filter(Boolean)));
      setScanProgress(100);

      const startT = detectedRallies.rallies[0]?.start || 0;
      video.currentTime = startT;
      setCurrentTime(startT);
      lastDeepShotIdRef.current = '';
      setLiveCourtPos(sampleDeepFrameAtTime(v2Result.frames, startT));

      const sourceMsg =
        v2Result.hitSource === 'audio'
          ? `🔊 音訊聲波偵測到 ${v2Result.shots.length} 拍擊球`
          : `🏃 角落折返點偵測到 ${v2Result.shots.length} 拍擊球（影片無明顯收音）`;
      toast.success(`V2 分析完成！${sourceMsg}，已自動切出 ${detectedRallies.rallies.length} 個精華回合！`);
    } catch (err) {
      console.error('V2 analysis failed:', err);
      toast.error('V2 分析失敗，請重試。');
    } finally {
      setIsDeepScanning(false);
      setScanStageLabel('');
    }
  }, [videoUrl, corners, homographyH, toast]);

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
          <span className="text-xs font-black tracking-wide">3D 比賽數位孿生鷹眼分析 V2</span>
          {deepAnalysis ? (
            <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 flex items-center gap-1">
              {deepAnalysis.hitSource === 'audio' && <Volume2 size={10} />}
              {deepAnalysis.hitSource === 'audio' ? `音訊辨拍 ${deepAnalysis.shots.length} 拍` : `折返辨拍 ${deepAnalysis.shots.length} 拍`}
            </span>
          ) : (
            <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-slate-800 text-slate-300">
              背景相減 + 聲波引擎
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
                <CheckCircle2 size={13} /> 拖曳 4 個黃點讓紅色短線／中線對齊地板紅線，然後按「開始 V2 精準分析」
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
                  toast.info('已套用後牆預設 4 角！可拖曳黃點微調對齊紅線。');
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

      {/* ===== 上半部：真實比賽影片（嚴格鎖定原片長寬比，徹底消除黑邊座標位移） ===== */}
      <div
        ref={videoBoxRef}
        onClick={handleVideoCornerClick}
        onPointerMove={handleCornerPointerMove}
        onPointerUp={handleCornerPointerUp}
        onPointerLeave={handleCornerPointerUp}
        style={{ aspectRatio: videoUrl ? `${videoAspect}` : '16 / 9' }}
        className={`relative bg-black w-full min-h-[210px] flex items-center justify-center overflow-hidden touch-none ${
          videoUrl && corners.length < 4 ? 'cursor-crosshair' : ''
        }`}
      >
        <video
          ref={videoRef}
          src={videoUrl || undefined}
          playsInline
          muted={isMuted}
          preload="auto"
          onLoadedMetadata={(e) => {
            const v = e.currentTarget;
            setDuration(v.duration || 0);
            if (v.videoWidth > 0 && v.videoHeight > 0) {
              setVideoAspect(v.videoWidth / v.videoHeight);
            }
            // 強制 iOS Safari 立即解碼並繪製第一幀，避免黑畫面
            try {
              if (v.currentTime === 0) v.currentTime = 0.05;
            } catch {
              // ignore
            }
          }}
          onEnded={() => setIsPlaying(false)}
          className="w-full h-full object-contain pointer-events-none"
        />

        {/* 影片上即時紫／橘雙腳鎖定驗證圓環（核對 AI 是否準確踩在雙方球鞋上） */}
        {videoUrl && corners.length === 4 && !showCornerOverlay && (videoFootDots.p1 || videoFootDots.p2) && (
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 w-full h-full pointer-events-none">
            {videoFootDots.p1 && (
              <circle
                cx={videoFootDots.p1.x * 100}
                cy={videoFootDots.p1.y * 100}
                r="1.9"
                fill="rgba(167,139,250,0.45)"
                stroke="#a78bfa"
                strokeWidth="0.7"
              />
            )}
            {videoFootDots.p2 && (
              <circle
                cx={videoFootDots.p2.x * 100}
                cy={videoFootDots.p2.y * 100}
                r="1.9"
                fill="rgba(251,146,60,0.45)"
                stroke="#fb923c"
                strokeWidth="0.7"
              />
            )}
          </svg>
        )}

        {/* 4 角透視多邊形 ＋ 真實 WSF 紅線對齊網格 */}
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
            {projectedGridLines.map((ln, idx) => (
              <line key={idx} x1={ln.x1} y1={ln.y1} x2={ln.x2} y2={ln.y2} stroke="#f43f5e" strokeWidth="0.7" opacity="0.9" />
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

        {/* 掃描進度覆蓋層 */}
        {isDeepScanning && (
          <div className="absolute inset-0 bg-slate-950/80 backdrop-blur-xs flex flex-col items-center justify-center gap-3 p-6">
            <Loader2 size={32} className="text-emerald-400 animate-spin" />
            <div className="text-sm font-black text-white">{scanStageLabel || 'V2 分析中...'}</div>
            <div className="w-56 h-2 rounded-full bg-slate-800 overflow-hidden">
              <div className="h-full bg-emerald-400 transition-all duration-150" style={{ width: `${scanProgress}%` }} />
            </div>
            <div className="text-xs font-mono text-emerald-300">{scanProgress}%</div>
          </div>
        )}

        {/* 影片上方懸浮播放／暫停快捷按鈕 */}
        {videoUrl && corners.length === 4 && !showCornerOverlay && !isDeepScanning && (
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
            <div className="text-sm font-black text-white">上傳固定機位壁球比賽影片（建議保留收音）</div>
            <p className="text-xs text-slate-400 max-w-sm leading-relaxed">
              V2 引擎自動扣除玻璃門縫與背景、抓雙人輪廓＋球衣鎖定，並透過 Web Audio 聲波聽聲辨拍，精準重建 3D 球路！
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
              {activeShot ? activeHitterName : deepAnalysis ? 'V2 精準同步回放中' : '請先對齊 4 角並按「開始 V2 精準分析」'}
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
                  onClick={handleRunV2Analysis}
                  className="px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black flex items-center gap-1.5 disabled:opacity-40 shadow-md"
                >
                  {isDeepScanning ? <Loader2 size={13} className="animate-spin" /> : <Brain size={13} />}
                  {isDeepScanning ? `分析中 ${scanProgress}%` : '開始 V2 精準分析'}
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
                  onClick={() => setIsMuted((m) => !m)}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] font-bold flex items-center gap-1"
                >
                  <Volume2 size={12} /> {isMuted ? '影片靜音' : '影片有聲'}
                </button>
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
