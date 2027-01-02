// src/components/MatchHawkEyeAnalyzer.jsx — 比賽影片去死球精華播放器 ＋ 專屬訓練 AI 模型（Colab JSON / 雲端 GPU API）3D 數位孿生對接室
import React, { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import {
  Upload, Play, Pause, RotateCcw, Crosshair, Radar, Scissors, FastForward,
  Loader2, Sparkles, CheckCircle2, Eye, EyeOff, Volume2, FileJson, Cloud, Copy
} from 'lucide-react';
import {
  WSF_T_LOGICAL,
  computeInverseHomographyMatrix,
  getProjectedCourtGridLines,
  projectPointHomography,
  logicalDistToMeters,
  computePlayerCourtMetrics,
  detectActiveRallies,
  applyKalman2DSmoothing,
  computeAdvancedSquashAnalytics,
  buildDemoHawkEyeTrack,
  buildDeepAnalysisFromTimeline,
  interpolatePose,
  interpolateBall3D,
} from '../features/hawkeye/courtVision';
import {
  extractAudioHitTimestampsFromFile,
  buildV2DeepAnalysis,
} from '../features/hawkeye/visionV2';
import HawkEye3DCourt from './HawkEye3DCourt';
import HawkEyeHeatmapCanvas from './HawkEyeHeatmapCanvas';
import { useFeedback } from '../context/FeedbackContext';

const CORNER_LABELS = ['1. 前左角', '2. 前右角', '3. 後右角', '4. 後左角'];
const DEFAULT_GLASS_CORNERS = [
  { x: 0.28, y: 0.42 },
  { x: 0.72, y: 0.42 },
  { x: 0.92, y: 0.92 },
  { x: 0.08, y: 0.92 },
];
const CLOUD_API_STORAGE_KEY = 'squash_hawkeye_cloud_api_url';

function formatTimeSec(sec = 0) {
  const s = Math.max(0, Math.floor(sec));
  const mm = Math.floor(s / 60);
  const ss = String(s % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

/** 依時間點在訓練模型輸出的時間軸中做線性插值，達成 60fps 零延遲同步回放（含 13 點骨架與真實 3D 壁球） */
function sampleTrackFrameAtTime(frames, t) {
  if (!frames || frames.length === 0) {
    return { p1: null, p2: null, k1: null, k2: null, ball: null, ballTrail: [] };
  }
  const collectBallTrail = (endIdx, curBall) => {
    const trail = [];
    for (let i = Math.max(0, endIdx - 7); i <= endIdx; i += 1) {
      const fr = frames[i];
      if (!fr || t - fr.t > 0.72) continue;
      if (Array.isArray(fr.b) && fr.b.length >= 3) {
        trail.push({ x: Number(fr.b[0]), y: Number(fr.b[1]), z: Number(fr.b[2]) });
      }
    }
    if (curBall) trail.push(curBall);
    return trail;
  };

  if (t <= frames[0].t) {
    const b0 = interpolateBall3D(frames[0].b, frames[0].b, 0, 0);
    return { p1: frames[0].p1, p2: frames[0].p2, k1: frames[0].k1 || null, k2: frames[0].k2 || null, ball: b0, ballTrail: b0 ? [b0] : [] };
  }
  const last = frames[frames.length - 1];
  if (t >= last.t) {
    const bl = interpolateBall3D(last.b, last.b, 0, 0);
    return { p1: last.p1, p2: last.p2, k1: last.k1 || null, k2: last.k2 || null, ball: bl, ballTrail: collectBallTrail(frames.length - 1, bl) };
  }

  let lo = 0;
  let hi = frames.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (frames[mid].t <= t) lo = mid;
    else hi = mid;
  }
  const a = frames[lo];
  const b = frames[hi];
  const dt = Math.max(0, b.t - a.t);
  const frac = dt > 0 ? Math.max(0, Math.min(1, (t - a.t) / dt)) : 0;
  const interp = (pa, pb) => {
    if (pa && pb) return { x: pa.x + (pb.x - pa.x) * frac, y: pa.y + (pb.y - pa.y) * frac };
    return pa || pb || null;
  };
  const ball = interpolateBall3D(a.b, b.b, frac, dt);
  return {
    p1: interp(a.p1, b.p1),
    p2: interp(a.p2, b.p2),
    k1: interpolatePose(a.k1, b.k1, frac),
    k2: interpolatePose(a.k2, b.k2, frac),
    ball,
    ballTrail: collectBallTrail(lo, ball),
  };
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
  const [showCornerOverlay, setShowCornerOverlay] = useState(false);
  const [showShotLine, setShowShotLine] = useState(true);
  const [skipDeadTime, setSkipDeadTime] = useState(true);

  const [isScanningRallies, setIsScanningRallies] = useState(false);
  const [scanProgress, setScanProgress] = useState(0);
  const [rallyResult, setRallyResult] = useState({ rallies: [], activeSec: 0, deadTimeSavedPct: 0 });

  // 雲端 GPU API 網址（優先讀本機暫存，其次讀 Vercel 全站環境變數 VITE_HAWKEYE_API_URL）
  const [cloudApiUrl, setCloudApiUrl] = useState(() => {
    const envDefault = (import.meta.env.VITE_HAWKEYE_API_URL || '').trim();
    try {
      return localStorage.getItem(CLOUD_API_STORAGE_KEY) || envDefault;
    } catch {
      return envDefault;
    }
  });
  const [apiHealth, setApiHealth] = useState(null); // null | 'checking' | 'ok' | 'error'
  const [isCallingCloud, setIsCallingCloud] = useState(false);
  const [cloudStatus, setCloudStatus] = useState({ state: 'idle', message: '', elapsedSec: 0 });
  const [trainedTrack, setTrainedTrack] = useState(null); // { frames, shots, modelName, hitSource }

  const [liveCourtPos, setLiveCourtPos] = useState({ p1: null, p2: null, k1: null, k2: null, ball: null, ballTrail: [] });
  const [activeShot, setActiveShot] = useState(null);
  const [p1Metrics, setP1Metrics] = useState(() => computePlayerCourtMetrics([]));
  const [p2Metrics, setP2Metrics] = useState(() => computePlayerCourtMetrics([]));

  const videoRef = useRef(null);
  const videoBoxRef = useRef(null);
  const videoFileRef = useRef(null);
  const resultAnchorRef = useRef(null);
  const rafRef = useRef(null);
  const lastShotIdRef = useRef('');

  const invHomographyH = useMemo(
    () => (corners.length === 4 ? computeInverseHomographyMatrix(corners) : null),
    [corners]
  );

  const projectedGridLines = useMemo(
    () => (invHomographyH ? getProjectedCourtGridLines(invHomographyH) : []),
    [invHomographyH]
  );

  const videoFootDots = useMemo(() => {
    if (!invHomographyH || !trainedTrack) return { p1: null, p2: null };
    return {
      p1: liveCourtPos.p1 ? projectPointHomography(invHomographyH, liveCourtPos.p1.x, liveCourtPos.p1.y) : null,
      p2: liveCourtPos.p2 ? projectPointHomography(invHomographyH, liveCourtPos.p2.x, liveCourtPos.p2.y) : null,
    };
  }, [invHomographyH, trainedTrack, liveCourtPos.p1, liveCourtPos.p2]);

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

  const syncTrackAtTime = useCallback(
    (curT) => {
      if (!trainedTrack) return;
      setLiveCourtPos(sampleTrackFrameAtTime(trainedTrack.frames, curT));

      if (!showShotLine) {
        if (lastShotIdRef.current) {
          lastShotIdRef.current = '';
          setActiveShot(null);
        }
        return;
      }

      const curShot = (trainedTrack.shots || []).find((s) => curT >= s.t && curT <= s.endT) || null;
      const shotId = curShot?.id || '';
      if (shotId !== lastShotIdRef.current) {
        lastShotIdRef.current = shotId;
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
    [trainedTrack, showShotLine]
  );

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

        if (trainedTrack) {
          syncTrackAtTime(curT);
        }
      }
      rafRef.current = requestAnimationFrame(loop);
    };

    rafRef.current = requestAnimationFrame(loop);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [isPlaying, trainedTrack, syncTrackAtTime, skipDeadTime, rallyResult.rallies]);

  const applyImportedTrackPayload = useCallback(
    async (payload) => {
      if (!payload || !Array.isArray(payload.frames) || payload.frames.length === 0) {
        toast.error('檔案格式不符：找不到有效的 frames 追蹤資料。');
        return;
      }
      let finalFrames = payload.frames;
      let finalShots = Array.isArray(payload.shots) ? payload.shots : [];
      let hitSource = 'model';

      // 若模型已回傳真實骨架手腕揮拍速度 s1/s2，優先用骨架揮拍峰值重建精準 3D 球路；否則以音軌聲波補齊
      if (finalShots.length === 0) {
        const hasWristSignals = finalFrames.some((f) => (f?.s1 || 0) > 0 || (f?.s2 || 0) > 0);
        if (hasWristSignals) {
          const deepPose = buildDeepAnalysisFromTimeline(finalFrames);
          finalFrames = deepPose.frames;
          finalShots = deepPose.shots;
          hitSource = 'pose_wrist';
        } else {
          const audioHits = videoFileRef.current
            ? await extractAudioHitTimestampsFromFile(videoFileRef.current)
            : [];
          const enriched = buildV2DeepAnalysis(finalFrames, audioHits);
          finalFrames = enriched.frames;
          finalShots = enriched.shots;
          hitSource = enriched.hitSource;
        }
      }

      // 透過 2D 卡爾曼濾波器平滑球員軌跡，消除遮擋瞬間跳幀
      const smoothedFrames = applyKalman2DSmoothing(finalFrames);

      const ballTrackedCount = smoothedFrames.filter((f) => Array.isArray(f?.b) && f.b.length >= 3).length;
      const ballTrackedPct =
        typeof payload.ballTrackedPct === 'number'
          ? payload.ballTrackedPct
          : Math.round((ballTrackedCount / Math.max(1, smoothedFrames.length)) * 1000) / 10;
      const hasPoseSkeleton = smoothedFrames.some((f) => Array.isArray(f?.k1) || Array.isArray(f?.k2));

      const trackObj = {
        frames: smoothedFrames,
        shots: finalShots,
        modelName: payload.model || 'Custom YOLO',
        ballEngine: payload.ballEngine || null,
        ballTrackedPct,
        hasPoseSkeleton,
        hitSource,
      };
      setTrainedTrack(trackObj);
      setP1Metrics(computePlayerCourtMetrics(smoothedFrames.map((f) => f.p1).filter(Boolean)));
      setP2Metrics(computePlayerCourtMetrics(smoothedFrames.map((f) => f.p2).filter(Boolean)));
      lastShotIdRef.current = '';
      setLiveCourtPos(sampleTrackFrameAtTime(smoothedFrames, currentTime));
      toast.success(
        `已載入 3D 數位孿生數據（${smoothedFrames.length} 幀${hasPoseSkeleton ? ' · 真人骨架' : ''}${ballTrackedCount > 0 ? ` · 壁球追蹤 ${ballTrackedPct}%` : ''}）！`
      );
    },
    [currentTime, toast]
  );

  const handleLoadDemoTrack = useCallback(() => {
    const demo = buildDemoHawkEyeTrack();
    setTrainedTrack({
      frames: demo.frames,
      shots: demo.shots,
      modelName: demo.sourceLabel,
      hitSource: 'demo',
    });
    setP1Metrics(computePlayerCourtMetrics(demo.frames.map((f) => f.p1).filter(Boolean)));
    setP2Metrics(computePlayerCourtMetrics(demo.frames.map((f) => f.p2).filter(Boolean)));
    lastShotIdRef.current = '';
    setLiveCourtPos(sampleTrackFrameAtTime(demo.frames, 4.2));
    setActiveShot(demo.shots[2] || null);
    toast.success('已載入 PSA 示範比賽數據！可即時瀏覽 3D 球場、連續高斯熱力圖與戰術指標。');
  }, [toast]);

  const p1Points = useMemo(
    () => (trainedTrack?.frames || []).map((f) => f.p1).filter(Boolean),
    [trainedTrack]
  );
  const p2Points = useMemo(
    () => (trainedTrack?.frames || []).map((f) => f.p2).filter(Boolean),
    [trainedTrack]
  );
  const advancedAnalytics = useMemo(
    () => computeAdvancedSquashAnalytics(trainedTrack?.frames, trainedTrack?.shots),
    [trainedTrack]
  );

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
    setTrainedTrack(null);
    setLiveCourtPos({ p1: null, p2: null, k1: null, k2: null, ball: null, ballTrail: [] });
    setActiveShot(null);
    setP1Metrics(computePlayerCourtMetrics([]));
    setP2Metrics(computePlayerCourtMetrics([]));
    toast.success('比賽影片已載入！可按「自動去死球」只看純精華回合，或匯入 Colab 訓練模型 JSON 啟動 3D 數位孿生。');
  };

  const handleImportJsonTrack = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      await applyImportedTrackPayload(parsed);
    } catch {
      toast.error('JSON 解析失敗，請確認是 Colab 腳本產出的 squash_ai_track.json。');
    } finally {
      e.target.value = '';
    }
  };

  const normalizeCloudApiUrl = (raw) =>
    String(raw || '')
      .trim()
      .replace(/\/(health|analyze)\/?$/i, '')
      .replace(/\/+$/, '');

  const handleTestCloudApi = async () => {
    const cleanUrl = normalizeCloudApiUrl(cloudApiUrl);
    if (!cleanUrl) {
      toast.warning('請先貼上 Modal 雲端 GPU API 網址！');
      return;
    }
    if (cleanUrl !== cloudApiUrl) setCloudApiUrl(cleanUrl);
    try {
      localStorage.setItem(CLOUD_API_STORAGE_KEY, cleanUrl);
    } catch {
      // ignore
    }
    setApiHealth('checking');
    try {
      const resp = await fetch(`${cleanUrl}/health`, { method: 'GET' });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = await resp.json();
      setApiHealth('ok');
      toast.success(`雲端 GPU API 連線正常！（${data.gpu || 'GPU'} · ${data.model || 'YOLOv8'}）`);
    } catch (err) {
      console.error('Cloud API health check failed:', err);
      setApiHealth('error');
      toast.error(`未能連線到雲端 GPU API（${err?.message || '網絡錯誤'}），請確認網址正確。`);
    }
  };

  const handleAnalyzeWithCloudApi = async () => {
    const cleanUrl = normalizeCloudApiUrl(cloudApiUrl);
    if (!cleanUrl) {
      toast.warning('請先輸入已部署的雲端 GPU API 網址（例如 Modal / RunPod 網址）。');
      return;
    }
    if (!videoFileRef.current) {
      toast.warning('請先選擇比賽影片！');
      return;
    }
    const usedCorners = corners.length === 4 ? corners : DEFAULT_GLASS_CORNERS;
    const fileMb = +(videoFileRef.current.size / (1024 * 1024)).toFixed(1);
    try {
      localStorage.setItem(CLOUD_API_STORAGE_KEY, cleanUrl);
    } catch {
      // ignore
    }

    setIsCallingCloud(true);
    setCloudStatus({
      state: 'running',
      message: `正在上傳影片（${fileMb} MB）至 Modal 伺服器… 0%`,
      elapsedSec: 0,
    });
    const startedAt = Date.now();
    const timerId = window.setInterval(() => {
      setCloudStatus((prev) =>
        prev.state === 'running'
          ? { ...prev, elapsedSec: Math.floor((Date.now() - startedAt) / 1000) }
          : prev
      );
    }, 1000);

    try {
      const form = new FormData();
      form.append('video', videoFileRef.current);
      form.append('corners_json', JSON.stringify(usedCorners));

      // 步驟 1：使用 XMLHttpRequest 上傳影片至 /submit 並顯示即時上傳百分比（0% → 100%）
      const submitRes = await new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', `${cleanUrl}/submit`);
        xhr.upload.onprogress = (evt) => {
          if (evt.lengthComputable) {
            const pct = Math.min(100, Math.round((evt.loaded / evt.total) * 100));
            setCloudStatus((prev) => ({
              ...prev,
              message:
                pct < 100
                  ? `正在上傳影片（${fileMb} MB）至 Modal 伺服器… ${pct}%`
                  : `影片上傳完成（100%），正在喚醒 Modal T4 GPU 背景分析…`,
            }));
          }
        };
        xhr.onload = () => {
          if (xhr.status >= 200 && xhr.status < 300) {
            try {
              resolve(JSON.parse(xhr.responseText));
            } catch {
              reject(new Error('伺服器回傳格式錯誤'));
            }
          } else if (xhr.status === 404) {
            reject(new Error('找不到 /submit 端點 — 請先於 Codespaces 執行 git pull && modal deploy ai-training/modal_app.py'));
          } else {
            reject(new Error(`HTTP ${xhr.status} — ${(xhr.responseText || '').slice(0, 160)}`));
          }
        };
        xhr.onerror = () => reject(new Error('上傳影片時網絡中斷，請檢查連線或縮短影片'));
        xhr.send(form);
      });

      const jobId = submitRes?.jobId;
      if (!jobId) throw new Error('未能取得 Modal 背景任務編號 (jobId)');

      // 步驟 2：每 2 秒輪詢 /status/{jobId}（完全不會觸發 HTTP 逾時或 cancellation signal！）
      setCloudStatus((prev) => ({
        ...prev,
        message: '已進入 Modal NVIDIA T4 GPU 背景分析中…（完成後自動顯示 3D 球場）',
      }));

      let finalData = null;
      for (let attempt = 0; attempt < 300; attempt += 1) {
        await new Promise((r) => setTimeout(r, 2000));
        const stResp = await fetch(`${cleanUrl}/status/${encodeURIComponent(jobId)}`);
        if (!stResp.ok) throw new Error(`查詢狀態失敗 HTTP ${stResp.status}`);
        const stJson = await stResp.json();
        if (stJson.status === 'done' && stJson.result) {
          finalData = stJson.result;
          break;
        }
        if (stJson.status === 'error') {
          throw new Error(stJson.detail || 'Modal GPU 運算發生錯誤');
        }
      }

      if (!finalData) throw new Error('等待 GPU 分析逾時（超過 10 分鐘）');

      await applyImportedTrackPayload(finalData);
      const validP1 = (finalData.frames || []).filter((f) => f?.p1).length;
      const validP2 = (finalData.frames || []).filter((f) => f?.p2).length;
      const ballPctLabel =
        typeof finalData.ballTrackedPct === 'number'
          ? ` · 壁球追蹤 ${finalData.ballTrackedPct}%`
          : '';
      setCloudStatus({
        state: 'done',
        message: `分析完成！共回傳 ${finalData.frames?.length || 0} 幀（${p1Name} ${validP1} 幀、${p2Name} ${validP2} 幀${ballPctLabel}）`,
        elapsedSec: Math.floor((Date.now() - startedAt) / 1000),
      });
      setTimeout(() => {
        resultAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 120);
    } catch (err) {
      console.error('Cloud GPU API call failed:', err);
      const errMsg = err?.message || '網絡連線中斷或逾時';
      setCloudStatus({
        state: 'error',
        message: `雲端 GPU 分析失敗：${errMsg}（影片大小 ${fileMb} MB）`,
        elapsedSec: Math.floor((Date.now() - startedAt) / 1000),
      });
      toast.error(`雲端 GPU 分析失敗：${errMsg}`);
    } finally {
      window.clearInterval(timerId);
      setIsCallingCloud(false);
    }
  };

  const handleCopyCornersForColab = async () => {
    if (corners.length !== 4) {
      toast.warning('請先在影片上點出 4 個地板角！');
      return;
    }
    const snippet = `CORNERS_NORM = [\n${corners.map((c) => `    [${c.x}, ${c.y}],`).join('\n')}\n]`;
    try {
      await navigator.clipboard.writeText(snippet);
      toast.success('已複製 4 角座標！直接貼到 Google Colab 的 CORNERS_NORM 即可。');
    } catch {
      toast.info(snippet);
    }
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
    if (!videoUrl || !showCornerOverlay || corners.length >= 4 || draggingCornerIdx !== null) return;
    const pt = getNormalizedBoxPt(e);
    if (!pt) return;
    const next = [...corners, pt];
    setCorners(next);
    if (next.length === 4) {
      toast.success('🎯 4 角設定完成！可拖曳黃點對齊地板紅線，再點「複製 4 角給 Colab」。');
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

  // SwingVision 級自動去死球・切出純精華回合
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
        toast.success(`🎥 已切出 ${detected.rallies.length} 個純精華回合，自動省下 ${detected.deadTimeSavedPct}% 死球時間！`);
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
          <span className="text-xs font-black tracking-wide">比賽純精華剪輯 ＋ 3D 數位孿生對接室</span>
          {trainedTrack && (
            <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
              已載入訓練模型 ({trainedTrack.modelName})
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

      {/* 選配：4 角紅線對齊工具（供匯出座標給 Google Colab / 雲端 GPU API） */}
      {videoUrl && showCornerOverlay && (
        <div className="px-4 py-2 bg-slate-900/95 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="flex items-center gap-1.5 font-bold">
            <Crosshair size={13} className="text-amber-400 shrink-0" />
            {corners.length < 4 ? (
              <span>
                點選影片地板 <b className="text-amber-300">{CORNER_LABELS[corners.length]}</b>（{corners.length}/4）
              </span>
            ) : (
              <span className="text-emerald-400 flex items-center gap-1">
                <CheckCircle2 size={13} /> 拖曳黃點讓紅線對齊球場短線與中線
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {corners.length < 4 && (
              <button
                type="button"
                onClick={() => setCorners(DEFAULT_GLASS_CORNERS)}
                className="px-2.5 py-1 rounded-lg bg-violet-600 hover:bg-violet-500 text-white font-black"
              >
                套用後牆預設
              </button>
            )}
            {corners.length === 4 && (
              <button
                type="button"
                onClick={handleCopyCornersForColab}
                className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-black flex items-center gap-1"
              >
                <Copy size={11} /> 複製 4 角給 Colab
              </button>
            )}
            {corners.length > 0 && (
              <button
                type="button"
                onClick={() => setCorners([])}
                className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold flex items-center gap-1"
              >
                <RotateCcw size={11} /> 重設
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowCornerOverlay(false)}
              className="px-2 py-1 rounded-lg bg-slate-800 text-slate-300 font-bold"
            >
              收起
            </button>
          </div>
        </div>
      )}

      {/* ===== 上半部：比賽影片播放器（iOS Safari 相容、零黑邊） ===== */}
      <div
        ref={videoBoxRef}
        onClick={handleVideoCornerClick}
        onPointerMove={handleCornerPointerMove}
        onPointerUp={handleCornerPointerUp}
        onPointerLeave={handleCornerPointerUp}
        style={{ aspectRatio: videoUrl ? `${videoAspect}` : '16 / 9' }}
        className={`relative bg-black w-full min-h-[210px] flex items-center justify-center overflow-hidden touch-none ${
          videoUrl && showCornerOverlay && corners.length < 4 ? 'cursor-crosshair' : ''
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
            try {
              if (v.currentTime === 0) v.currentTime = 0.05;
            } catch {
              // ignore
            }
          }}
          onEnded={() => setIsPlaying(false)}
          className="w-full h-full object-contain pointer-events-none"
        />

        {/* 匯入訓練模型後，於影片上顯示雙腳鎖定圓環 */}
        {videoUrl && trainedTrack && !showCornerOverlay && (videoFootDots.p1 || videoFootDots.p2) && (
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 w-full h-full pointer-events-none">
            {videoFootDots.p1 && (
              <circle cx={videoFootDots.p1.x * 100} cy={videoFootDots.p1.y * 100} r="1.9" fill="rgba(167,139,250,0.45)" stroke="#a78bfa" strokeWidth="0.7" />
            )}
            {videoFootDots.p2 && (
              <circle cx={videoFootDots.p2.x * 100} cy={videoFootDots.p2.y * 100} r="1.9" fill="rgba(251,146,60,0.45)" stroke="#fb923c" strokeWidth="0.7" />
            )}
          </svg>
        )}

        {/* 4 角紅線對齊網格 */}
        {videoUrl && showCornerOverlay && corners.length > 0 && (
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

        {videoUrl &&
          showCornerOverlay &&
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
            >
              {i + 1}
            </button>
          ))}

        {videoUrl && !showCornerOverlay && (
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
            <div className="text-sm font-black text-white">上傳壁球比賽影片</div>
            <p className="text-xs text-slate-400 max-w-sm leading-relaxed">
              支援一鍵「自動去死球・切出純精華回合」，並可匯入您用 Google Colab / 雲端 GPU 訓練的 YOLOv8 模型數據，同步驅動下方 3D 球場！
            </p>
            <label className="px-5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-black cursor-pointer flex items-center gap-2 shadow-lg">
              <Upload size={14} /> 選擇比賽影片
              <input type="file" accept="video/*" onChange={handleVideoUpload} className="hidden" />
            </label>
          </div>
        )}
      </div>

      {/* ===== 中間：分段回合進度條（自動去死球精華） ===== */}
      <div className="px-4 py-3 bg-[#0a101d] border-y border-slate-800/70">
        {rallyResult.rallies.length > 0 ? (
          <div className="space-y-2">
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
                      if (trainedTrack) syncTrackAtTime(r.start);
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
            <div className="flex items-center justify-between text-[10px] font-bold text-emerald-400">
              <span>🎥 已切出 {rallyResult.rallies.length} 個純精華回合（總活躍 {rallyResult.activeSec}s）</span>
              <span>已自動省下 {rallyResult.deadTimeSavedPct}% 死球時間</span>
            </div>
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
                if (trainedTrack) syncTrackAtTime(v);
              }}
              className="flex-1 h-1.5 accent-white cursor-pointer"
            />
            <span className="text-[10px] font-mono text-slate-400 w-9 text-right">{formatTimeSec(duration)}</span>
          </div>
        )}
      </div>

      {/* ===== 下半部：播放與去死球控制列 ＋ 專屬 AI 模型 3D 數位孿生對接區 ===== */}
      <div className="p-4 sm:p-5 bg-[#0a101d] space-y-4">
        {videoUrl && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={isScanningRallies}
                onClick={handleTogglePlay}
                className="px-3.5 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-black flex items-center gap-1.5 disabled:opacity-40"
              >
                {isPlaying ? <Pause size={13} /> : <Play size={13} />}
                {isPlaying ? '暫停' : '播放'}
              </button>
              <button
                type="button"
                disabled={isScanningRallies}
                onClick={handleAutoScanRallies}
                className="px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
              >
                {isScanningRallies ? <Loader2 size={13} className="animate-spin" /> : <Scissors size={13} />}
                {isScanningRallies ? `掃描精華 ${scanProgress}%` : '自動去死球・切純精華'}
              </button>
              {cloudApiUrl.trim() && (
                <button
                  type="button"
                  disabled={isCallingCloud}
                  onClick={handleAnalyzeWithCloudApi}
                  className="px-3.5 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
                >
                  {isCallingCloud ? <Loader2 size={13} className="animate-spin" /> : <Cloud size={13} />}
                  {isCallingCloud ? 'Modal GPU 分析中...' : '雲端 GPU 一鍵分析'}
                </button>
              )}
              <label className="px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold cursor-pointer flex items-center gap-1.5">
                <FileJson size={13} /> 匯入 AI 追蹤檔 (.json)
                <input type="file" accept="application/json,.json" onChange={handleImportJsonTrack} className="hidden" />
              </label>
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
              <button
                type="button"
                onClick={() => setShowCornerOverlay((v) => !v)}
                className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] font-bold flex items-center gap-1"
              >
                {showCornerOverlay ? <EyeOff size={12} /> : <Eye size={12} />}
                {showCornerOverlay ? '隱藏 4 角' : '4 角校正'}
              </button>
              <button
                type="button"
                onClick={() => setIsMuted((m) => !m)}
                className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] font-bold flex items-center gap-1"
              >
                <Volume2 size={12} /> {isMuted ? '靜音' : '有聲'}
              </button>
            </div>
          </div>
        )}

        {cloudStatus.state !== 'idle' && (
          <div
            className={`px-4 py-3 rounded-xl border text-xs font-semibold flex items-center justify-between gap-3 ${
              cloudStatus.state === 'running'
                ? 'bg-sky-500/10 border-sky-500/35 text-sky-200'
                : cloudStatus.state === 'error'
                ? 'bg-rose-500/15 border-rose-500/40 text-rose-200'
                : 'bg-emerald-500/15 border-emerald-500/35 text-emerald-200'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              {cloudStatus.state === 'running' && <Loader2 size={14} className="animate-spin shrink-0 text-sky-400" />}
              {cloudStatus.state === 'done' && <CheckCircle2 size={14} className="shrink-0 text-emerald-400" />}
              <span className="break-all">{cloudStatus.message}</span>
            </div>
            <span className="font-mono text-[11px] opacity-80 tabular-nums shrink-0">
              {cloudStatus.elapsedSec}s
            </span>
          </div>
        )}

        {trainedTrack ? (
          /* ===== 已匯入專屬訓練模型：顯示完整 Two Dots AI 3D 數位孿生球場 ===== */
          <div ref={resultAnchorRef} className="space-y-3 pt-2 border-t border-slate-800/80">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className={`text-xs font-bold ${activeShot ? activeHitterColor : 'text-slate-400'}`}>
                  {activeShot ? activeHitterName : '訓練模型同步回放中'}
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
              p1Pose={liveCourtPos.k1}
              p2Pose={liveCourtPos.k2}
              ballPos={liveCourtPos.ball}
              ballTrail={liveCourtPos.ballTrail}
              activeShot={showShotLine ? activeShot : null}
            />

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <div className="flex flex-wrap items-center gap-2 text-slate-400">
                <span>可拖曳上方 3D 球場調整視角</span>
                {trainedTrack.hasPoseSkeleton && (
                  <span className="px-2 py-0.5 rounded-md bg-violet-500/15 text-violet-300 border border-violet-500/30 font-bold">
                    真人可動骨架 ON
                  </span>
                )}
                {trainedTrack.ballTrackedPct > 0 && (
                  <span className="px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-300 border border-amber-500/30 font-bold">
                    壁球追蹤 {trainedTrack.ballTrackedPct}%
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setShowShotLine((v) => !v)}
                className={`px-2.5 py-1 rounded-lg font-black border ${
                  showShotLine ? 'bg-amber-400/20 text-amber-300 border-amber-400/40' : 'bg-slate-800 text-slate-400 border-slate-700'
                }`}
              >
                戰術球路箭咀 {showShotLine ? 'ON' : 'OFF'}
              </button>
            </div>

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
                  <div className="text-[11px] font-bold text-orange-300">{p2Name}</div>
                  <div className="text-[10px] text-slate-400 font-mono">
                    前{p2Metrics.frontPct}% · 中{p2Metrics.midPct}% · 後{p2Metrics.backPct}%
                  </div>
                </div>
                <div className="text-right font-mono">
                  <div className="text-sm font-bold text-white">T 控制 {p2Metrics.tControlPct}%</div>
                  <div className="text-[11px] font-semibold text-orange-300">總跑動 {p2Metrics.distanceMeters} m</div>
                </div>
              </div>
            </div>

            {/* ===== PSA 進階戰術分析（借鏡 simpleheat 連續高斯熱力圖 + Cross-Court-Analytics） ===== */}
            <div className="pt-3 border-t border-slate-800/80 space-y-3">
              <div className="flex items-center justify-between">
                <div className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
                  <Radar size={14} className="text-[#F3D98B]" /> PSA 進階戰術分析（2D 卡爾曼平滑 ＋ 高斯熱力圖）
                </div>
                <span className="text-[10px] font-mono text-slate-400">{trainedTrack.modelName}</span>
              </div>

              {/* 連續高斯熱力圖（雙方對比） */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <HawkEyeHeatmapCanvas points={p1Points} title={`${p1Name} 站位熱力圖`} accentColor="#a78bfa" />
                <HawkEyeHeatmapCanvas points={p2Points} title={`${p2Name} 站位熱力圖`} accentColor="#fb923c" />
              </div>

              {/* 回 T 點速度與衝刺表現對比 */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="p-3 rounded-xl bg-slate-900/90 border border-slate-800">
                  <div className="text-[10px] text-slate-400">{p1Name} 平均回 T 時間</div>
                  <div className="text-lg font-mono font-bold text-violet-300 tabular-nums mt-0.5">
                    {advancedAnalytics.p1.avgTimeToTSec !== null ? `${advancedAnalytics.p1.avgTimeToTSec}s` : '—'}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-slate-900/90 border border-slate-800">
                  <div className="text-[10px] text-slate-400">{p2Name} 平均回 T 時間</div>
                  <div className="text-lg font-mono font-bold text-orange-300 tabular-nums mt-0.5">
                    {advancedAnalytics.p2.avgTimeToTSec !== null ? `${advancedAnalytics.p2.avgTimeToTSec}s` : '—'}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-slate-900/90 border border-slate-800">
                  <div className="text-[10px] text-slate-400">{p1Name} 最高衝刺</div>
                  <div className="text-lg font-mono font-bold text-white tabular-nums mt-0.5">
                    {advancedAnalytics.p1.peakSpeedMs} <span className="text-xs font-normal text-slate-400">m/s</span>
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-slate-900/90 border border-slate-800">
                  <div className="text-[10px] text-slate-400">{p2Name} 最高衝刺</div>
                  <div className="text-lg font-mono font-bold text-white tabular-nums mt-0.5">
                    {advancedAnalytics.p2.peakSpeedMs} <span className="text-xs font-normal text-slate-400">m/s</span>
                  </div>
                </div>
              </div>

              {/* 雙方球種分佈統計 */}
              {(advancedAnalytics.p1.shots.total > 0 || advancedAnalytics.p2.shots.total > 0) && (
                <div className="p-3.5 rounded-xl bg-slate-900/90 border border-slate-800 space-y-2.5">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-slate-300">
                    <span>球種戰術分佈</span>
                    <span className="font-mono text-slate-400 tabular-nums">
                      {p1Name} {advancedAnalytics.p1.shots.total} 拍 vs {p2Name} {advancedAnalytics.p2.shots.total} 拍
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    {[
                      { key: 'Drive', label: '直線球 Drive' },
                      { key: 'Cross-Court', label: '斜線球 Cross' },
                      { key: 'Drop', label: '前場小球 Drop' },
                      { key: 'Volley', label: '截擊 Volley' },
                      { key: 'Lob', label: '高吊球 Lob' },
                    ].map((st) => {
                      const c1 = advancedAnalytics.p1.shots.counts[st.key] || 0;
                      const c2 = advancedAnalytics.p2.shots.counts[st.key] || 0;
                      const sum = Math.max(1, c1 + c2);
                      return (
                        <div key={st.key} className="grid grid-cols-12 items-center gap-2 text-[11px]">
                          <span className="col-span-4 text-slate-400 truncate">{st.label}</span>
                          <span className="col-span-1 text-right font-mono font-bold text-violet-300 tabular-nums">{c1}</span>
                          <div className="col-span-6 h-2 rounded-full bg-slate-800 overflow-hidden flex">
                            <div className="h-full bg-violet-400" style={{ width: `${(c1 / sum) * 100}%` }} />
                            <div className="h-full bg-orange-400" style={{ width: `${(c2 / sum) * 100}%` }} />
                          </div>
                          <span className="col-span-1 font-mono font-bold text-orange-300 tabular-nums">{c2}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        ) : (
          /* ===== 尚未匯入訓練模型：乾淨引導連接 Colab / 雲端 GPU 模型 或 預覽示範 ===== */
          <div className="p-4 rounded-2xl bg-slate-900/70 border border-slate-800 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex-1 min-w-[220px]">
                <div className="text-xs font-bold text-violet-300">3D 數位孿生球場 ＋ 連續高斯熱力圖</div>
                <p className="text-[11px] text-slate-400 mt-1 leading-relaxed">
                  可匯入 Google Colab / Modal GPU 產出的 <code className="text-emerald-300">squash_ai_track.json</code>，或點擊右側立即載入示範比賽數據預覽 3D 球場與熱力圖分析！
                </p>
              </div>
              <button
                type="button"
                onClick={handleLoadDemoTrack}
                className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-[#F3D98B] text-xs font-semibold flex items-center gap-1.5 transition-colors shrink-0"
              >
                <Sparkles size={13} /> 載入 PSA 示範比賽數據
              </button>
            </div>

            <div className="flex flex-col sm:flex-row gap-2 pt-1">
              <input
                type="url"
                value={cloudApiUrl}
                onChange={(e) => {
                  setCloudApiUrl(e.target.value);
                  setApiHealth(null);
                }}
                placeholder="貼上 Modal 雲端 GPU API 網址（例如 https://ckysams-lab--squash-hawkeye-gpu-fastapi-app.modal.run）"
                className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs font-mono text-slate-200 outline-none focus:border-violet-500"
              />
              <button
                type="button"
                disabled={apiHealth === 'checking' || !cloudApiUrl.trim()}
                onClick={handleTestCloudApi}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold border flex items-center justify-center gap-1.5 disabled:opacity-40 shrink-0 transition-colors ${
                  apiHealth === 'ok'
                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50'
                    : apiHealth === 'error'
                    ? 'bg-rose-500/20 text-rose-300 border-rose-500/50'
                    : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                }`}
              >
                {apiHealth === 'checking' ? (
                  <Loader2 size={13} className="animate-spin" />
                ) : (
                  <CheckCircle2 size={13} />
                )}
                {apiHealth === 'ok' ? '已連線' : apiHealth === 'error' ? '連線失敗' : '測試連線'}
              </button>
              {videoUrl && (
                <button
                  type="button"
                  disabled={isCallingCloud || !cloudApiUrl.trim()}
                  onClick={handleAnalyzeWithCloudApi}
                  className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-40 shrink-0"
                >
                  {isCallingCloud ? <Loader2 size={13} className="animate-spin" /> : <Cloud size={13} />}
                  {isCallingCloud ? '雲端 GPU 分析中...' : '送交雲端 GPU 分析'}
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
