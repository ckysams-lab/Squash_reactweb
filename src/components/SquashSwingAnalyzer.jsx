// src/components/SquashSwingAnalyzer.jsx — AI 壁球揮拍動作分析室（Google MediaPipe Pose 本地端 33 點骨架追蹤）
// 支援：上傳揮拍影片（0.25x/0.5x/1x 慢動作＋逐幀微調）、即時手機鏡頭、4 大壁球生物力學指標與截圖匯出

import React, { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import {
  Camera, Upload, Play, Pause, RotateCcw, Download, Loader2,
  CheckCircle2, AlertTriangle, XCircle, FlipHorizontal2, Video, Activity, SkipBack, SkipForward,
  Save, TrendingUp, Zap, Trash2, User, Columns2, PenTool, Eraser, X
} from 'lucide-react';
import { collection, onSnapshot, addDoc, deleteDoc, doc, query, where, serverTimestamp } from 'firebase/firestore';
import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision';
import {
  POSE_CONNECTIONS,
  SWING_SHOT_MODES,
  smoothLandmarksEMA,
  analyzeSquashSwingFrame,
  summarizeSwingSession,
  scoreSingleSwingEvent,
} from '../features/swing/biomechanics';
import { useFeedback } from '../context/FeedbackContext';

const MEDIAPIPE_WASM_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm';
const POSE_MODEL_FULL_URL =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task';
const POSE_MODEL_LITE_URL =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';

const STATUS_UI = {
  good: {
    ring: 'border-emerald-200 bg-emerald-50/70 text-emerald-900',
    badge: 'bg-emerald-600 text-white',
    icon: CheckCircle2,
    stroke: '#10b981',
  },
  warn: {
    ring: 'border-amber-200 bg-amber-50/70 text-amber-900',
    badge: 'bg-amber-500 text-slate-950',
    icon: AlertTriangle,
    stroke: '#f59e0b',
  },
  bad: {
    ring: 'border-rose-200 bg-rose-50/70 text-rose-900',
    badge: 'bg-rose-600 text-white',
    icon: XCircle,
    stroke: '#f43f5e',
  },
};

export default function SquashSwingAnalyzer({
  role = 'admin',
  currentUserInfo = null,
  students = [],
  db = null,
  appId = '',
}) {
  const { toast } = useFeedback();

  const [sourceMode, setSourceMode] = useState('video'); // 'video' | 'camera'
  const [shotMode, setShotMode] = useState('fh'); // 'fh' | 'bh' | 'volley'
  const [handedness, setHandedness] = useState('right'); // 'right' | 'left'
  const [facingMode, setFacingMode] = useState('environment'); // 'user' | 'environment'
  const [playbackRate, setPlaybackRate] = useState(0.5);
  const [isPlaying, setIsPlaying] = useState(false);
  const [videoUrl, setVideoUrl] = useState('');
  const [refVideoUrl, setRefVideoUrl] = useState(''); // 並排對比參考影片（職業選手或自己先前影片）
  const [cameraActive, setCameraActive] = useState(false);

  const [engineStatus, setEngineStatus] = useState('loading'); // 'loading' | 'ready' | 'error'
  const [engineErrorMsg, setEngineErrorMsg] = useState('');
  const [liveMetrics, setLiveMetrics] = useState(null);
  const [sessionReport, setSessionReport] = useState(() => summarizeSwingSession([]));
  const [peakSnapshotUrl, setPeakSnapshotUrl] = useState('');
  const [detectedSwings, setDetectedSwings] = useState([]); // [{ id, index, timeSec, score, speed, knee }]

  // 擊球定格紅筆標註狀態
  const [annotateMode, setAnnotateMode] = useState(false);
  const [annotateStrokes, setAnnotateStrokes] = useState([]); // [[{x,y},...]]
  const [activeAnnoStroke, setActiveAnnoStroke] = useState(null);

  // 雲端學員檔案綁定與歷史進步紀錄
  const [selectedStudentId, setSelectedStudentId] = useState(() =>
    role === 'student' ? currentUserInfo?.id || '' : ''
  );
  const [coachNote, setCoachNote] = useState('');
  const [isSavingRecord, setIsSavingRecord] = useState(false);
  const [historyRecords, setHistoryRecords] = useState([]);

  const videoRef = useRef(null);
  const refVideoRef = useRef(null);
  const canvasRef = useRef(null);
  const annoSvgRef = useRef(null);
  const landmarkerRef = useRef(null);
  const streamRef = useRef(null);
  const rafRef = useRef(null);
  const lastVideoTimeRef = useRef(-1);
  const lastTsRef = useRef(0);
  const lastSwingDetectMsRef = useRef(0);
  const prevWristRef = useRef(null);
  const smoothedLandmarksRef = useRef(null);
  const wristTrailRef = useRef([]);
  const sessionFramesRef = useRef([]);
  const peakSpeedRef = useRef(0);
  const handednessRef = useRef(handedness);
  const shotModeRef = useRef(shotMode);
  handednessRef.current = handedness;
  shotModeRef.current = shotMode;

  useEffect(() => {
    if (role === 'student' && currentUserInfo?.id) {
      setSelectedStudentId(currentUserInfo.id);
    }
  }, [role, currentUserInfo?.id]);

  // 訂閱雲端揮拍分析歷史紀錄（學員端嚴格只查詢屬於自己 studentId 的紀錄）
  useEffect(() => {
    if (!db || !appId) return undefined;
    if (role === 'student' && !currentUserInfo?.id) return undefined;
    const colRef = collection(db, 'artifacts', appId, 'public', 'data', 'swing_analyses');
    const qRef = role === 'student' ? query(colRef, where('studentId', '==', currentUserInfo.id)) : colRef;
    const unsub = onSnapshot(
      qRef,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
        setHistoryRecords(list);
      },
      () => {}
    );
    return () => unsub();
  }, [db, appId, role, currentUserInfo?.id]);

  const studentHistory = useMemo(() => {
    if (!selectedStudentId) return [];
    return historyRecords.filter((r) => r.studentId === selectedStudentId);
  }, [historyRecords, selectedStudentId]);

  const latestSavedRecord = studentHistory[0] || null;
  const scoreDelta =
    latestSavedRecord && sessionReport.frameCount > 0
      ? sessionReport.score - (Number(latestSavedRecord.score) || 0)
      : null;

  // 1. 初始化 Google MediaPipe PoseLandmarker Full 高精度模型（不支援時自動降級 Lite / CPU）
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        setEngineStatus('loading');
        const vision = await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_URL);
        let landmarker = null;
        const attempts = [
          { modelAssetPath: POSE_MODEL_FULL_URL, delegate: 'GPU' },
          { modelAssetPath: POSE_MODEL_FULL_URL, delegate: 'CPU' },
          { modelAssetPath: POSE_MODEL_LITE_URL, delegate: 'CPU' },
        ];
        for (const baseOptions of attempts) {
          try {
            landmarker = await PoseLandmarker.createFromOptions(vision, {
              baseOptions,
              runningMode: 'VIDEO',
              numPoses: 1,
              minPoseDetectionConfidence: 0.5,
              minPosePresenceConfidence: 0.5,
              minTrackingConfidence: 0.5,
            });
            break;
          } catch {
            // 嘗試下一個降級組合
          }
        }
        if (!landmarker) throw new Error('All MediaPipe model attempts failed');
        if (cancelled) {
          landmarker.close();
          return;
        }
        landmarkerRef.current = landmarker;
        setEngineStatus('ready');
      } catch (err) {
        console.error('MediaPipe Pose init failed:', err);
        if (!cancelled) {
          setEngineStatus('error');
          setEngineErrorMsg('AI 骨架模型載入失敗，請確認網絡連線後重新整理頁面。');
        }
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

  // 停止攝影機串流
  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  // 釋放上傳的物件 URL 與攝影機
  useEffect(() => {
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      stopCamera();
      if (videoUrl) URL.revokeObjectURL(videoUrl);
      if (refVideoUrl) URL.revokeObjectURL(refVideoUrl);
    };
  }, [stopCamera, videoUrl, refVideoUrl]);

  // 繪製 33 點骨架、持拍手腕揮拍軌跡與膝蓋角度
  const drawOverlay = useCallback((landmarks, metrics) => {
    const canvas = canvasRef.current;
    const video = videoRef.current;
    if (!canvas || !video) return;
    const w = video.videoWidth || 640;
    const h = video.videoHeight || 480;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, w, h);
    if (!landmarks || landmarks.length < 29) return;

    const isRight = handednessRef.current !== 'left';
    const domWristIdx = isRight ? 16 : 15;

    // 0. 繪製理想肩線水平參考虛線（讓學員一眼看清引拍與隨揮是否高過肩線）
    if (metrics?.shoulderY) {
      const sy = metrics.shoulderY * h;
      ctx.save();
      ctx.setLineDash([6, 6]);
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, sy);
      ctx.lineTo(w, sy);
      ctx.stroke();
      ctx.restore();
    }

    // 1. 持拍手腕加速軌跡（最近 16 幀）
    const trail = wristTrailRef.current;
    if (trail.length >= 2) {
      ctx.beginPath();
      ctx.moveTo(trail[0].x * w, trail[0].y * h);
      for (let i = 1; i < trail.length; i += 1) {
        ctx.lineTo(trail[i].x * w, trail[i].y * h);
      }
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.85)';
      ctx.lineWidth = Math.max(3, w * 0.006);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();
    }

    // 2. 身體骨架連線（依整體姿勢狀態變色）
    const mainColor =
      metrics?.lungeStatus === 'good' && metrics?.prepStatus === 'good'
        ? '#10b981'
        : metrics?.lungeStatus === 'bad' || metrics?.prepStatus === 'bad'
        ? '#f43f5e'
        : '#38bdf8';

    ctx.lineWidth = Math.max(2.5, w * 0.0045);
    POSE_CONNECTIONS.forEach(([a, b]) => {
      const pa = landmarks[a];
      const pb = landmarks[b];
      if (!pa || !pb) return;
      ctx.beginPath();
      ctx.moveTo(pa.x * w, pa.y * h);
      ctx.lineTo(pb.x * w, pb.y * h);
      ctx.strokeStyle = a === domWristIdx || b === domWristIdx ? '#fbbf24' : mainColor;
      ctx.stroke();
    });

    // 3. 關鍵關節圓點
    [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28].forEach((idx) => {
      const pt = landmarks[idx];
      if (!pt) return;
      ctx.beginPath();
      ctx.arc(pt.x * w, pt.y * h, idx === domWristIdx ? Math.max(6, w * 0.01) : Math.max(4, w * 0.0065), 0, Math.PI * 2);
      ctx.fillStyle = idx === domWristIdx ? '#fbbf24' : '#ffffff';
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2;
      ctx.stroke();
    });

    // 4. 在膝蓋旁標示即時彎曲角度
    if (metrics) {
      const kneePt = landmarks[25].y > landmarks[26].y ? landmarks[25] : landmarks[26];
      const kx = kneePt.x * w + 12;
      const ky = kneePt.y * h;
      ctx.font = `bold ${Math.max(14, Math.round(w * 0.024))}px sans-serif`;
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(kx - 4, ky - 18, 66, 24);
      ctx.fillStyle = STATUS_UI[metrics.lungeStatus]?.stroke || '#38bdf8';
      ctx.fillText(`${metrics.frontKneeDeg}°`, kx + 4, ky);
    }
  }, []);

  // 單幀偵測函式（供即時迴圈與手動逐幀微調共用）
  const runPoseOnCurrentFrame = useCallback(() => {
    const video = videoRef.current;
    const landmarker = landmarkerRef.current;
    if (!video || !landmarker || video.readyState < 2) return;

    const nowMs = performance.now();
    if (nowMs <= lastTsRef.current) return;
    const dtMs = Math.max(16, nowMs - (lastTsRef.current || nowMs - 33));
    lastTsRef.current = nowMs;

    try {
      const res = landmarker.detectForVideo(video, nowMs);
      const rawLandmarks = res?.landmarks?.[0];
      if (!rawLandmarks) {
        drawOverlay(null, null);
        return;
      }

      // 套用 EMA 濾波去抖動，提升高速揮拍角度與骨架穩定度
      const landmarks = smoothLandmarksEMA(smoothedLandmarksRef.current, rawLandmarks, 0.55);
      smoothedLandmarksRef.current = landmarks;

      const metrics = analyzeSquashSwingFrame(landmarks, {
        handedness: handednessRef.current,
        shotMode: shotModeRef.current,
        prevWrist: prevWristRef.current,
        dtMs,
      });
      if (metrics) {
        prevWristRef.current = metrics.wrist;
        wristTrailRef.current = [...wristTrailRef.current.slice(-15), metrics.wrist];
        sessionFramesRef.current = [...sessionFramesRef.current.slice(-240), metrics];
        setLiveMetrics(metrics);
        if (sessionFramesRef.current.length % 6 === 0 || sessionFramesRef.current.length === 1) {
          setSessionReport(summarizeSwingSession(sessionFramesRef.current, shotModeRef.current));
        }
      }
      drawOverlay(landmarks, metrics);

      // ⚡ 多拍揮拍自動切分偵測（揮速 >= 3.2 且間隔 >= 650ms 記錄為獨立一拍，點擊即可秒跳該拍）
      if (metrics && metrics.wristSpeed >= 3.2 && nowMs - lastSwingDetectMsRef.current > 650) {
        lastSwingDetectMsRef.current = nowMs;
        const singleScore = scoreSingleSwingEvent(metrics, shotModeRef.current);
        const tSec = sourceMode === 'video' ? +(video.currentTime || 0).toFixed(1) : null;
        setDetectedSwings((prev) => [
          ...prev.slice(-11),
          {
            id: `${nowMs}`,
            index: prev.length + 1,
            timeSec: tSec,
            score: singleScore,
            speed: metrics.wristSpeed,
            knee: metrics.frontKneeDeg,
          },
        ]);
      }

      // ⚡ 自動捕捉「擊球最高峰瞬間」定格縮圖（免手動拉進度條找擊球瞬間！）
      if (metrics && metrics.wristSpeed >= 2.2 && metrics.wristSpeed > peakSpeedRef.current + 0.15) {
        peakSpeedRef.current = metrics.wristSpeed;
        const overlay = canvasRef.current;
        if (video.videoWidth > 0 && overlay) {
          const thumbW = 480;
          const thumbH = Math.round((video.videoHeight / video.videoWidth) * thumbW);
          const off = document.createElement('canvas');
          off.width = thumbW;
          off.height = thumbH;
          const octx = off.getContext('2d');
          octx.drawImage(video, 0, 0, thumbW, thumbH);
          octx.drawImage(overlay, 0, 0, thumbW, thumbH);
          setPeakSnapshotUrl(off.toDataURL('image/jpeg', 0.82));
        }
      }
    } catch {
      // 忽略偶發跳幀錯誤
    }
  }, [drawOverlay]);

  // 主 30–60fps 偵測迴圈
  useEffect(() => {
    const active = engineStatus === 'ready' && (cameraActive || (sourceMode === 'video' && isPlaying));
    if (!active) return undefined;

    const loop = () => {
      const video = videoRef.current;
      if (video && video.readyState >= 2) {
        if (sourceMode === 'camera' || video.currentTime !== lastVideoTimeRef.current) {
          lastVideoTimeRef.current = video.currentTime;
          runPoseOnCurrentFrame();
        }
      }
      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [engineStatus, cameraActive, sourceMode, isPlaying, runPoseOnCurrentFrame]);

  // 切換播放倍速（同步套用到並排對比影片）
  useEffect(() => {
    if (videoRef.current && sourceMode === 'video') {
      videoRef.current.playbackRate = playbackRate;
    }
    if (refVideoRef.current && sourceMode === 'video') {
      refVideoRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate, sourceMode]);

  const resetAnalysis = () => {
    prevWristRef.current = null;
    smoothedLandmarksRef.current = null;
    wristTrailRef.current = [];
    sessionFramesRef.current = [];
    peakSpeedRef.current = 0;
    lastSwingDetectMsRef.current = 0;
    setPeakSnapshotUrl('');
    setDetectedSwings([]);
    setAnnotateStrokes([]);
    setActiveAnnoStroke(null);
    setLiveMetrics(null);
    setSessionReport(summarizeSwingSession([], shotModeRef.current));
    if (canvasRef.current) {
      const ctx = canvasRef.current.getContext('2d');
      ctx?.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
    }
  };

  const handleSaveSwingRecord = async () => {
    if (!db || !appId) return;
    if (!selectedStudentId) {
      toast.warning('請先選擇要存檔的學員！');
      return;
    }
    if (sessionReport.frameCount === 0) {
      toast.warning('請先播放影片或開啟鏡頭偵測至少一次揮拍再存檔。');
      return;
    }
    const targetStudent =
      students.find((s) => s.id === selectedStudentId) ||
      (currentUserInfo?.id === selectedStudentId ? currentUserInfo : null);

    setIsSavingRecord(true);
    try {
      await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'swing_analyses'), {
        studentId: selectedStudentId,
        studentName: targetStudent?.name || '學員',
        handedness,
        score: sessionReport.score,
        grade: sessionReport.grade,
        bestSideOnDeg: sessionReport.bestSideOnDeg,
        deepestKneeDeg: sessionReport.deepestKneeDeg,
        peakWristSpeed: sessionReport.peakWristSpeed,
        bestPrepRatio: sessionReport.bestPrepRatio,
        note: coachNote.trim() || sessionReport.tips[0] || '',
        createdAtMs: Date.now(),
        createdAt: serverTimestamp(),
      });
      toast.success(`已將本次 AI 揮拍診斷（${sessionReport.grade} 級 · ${sessionReport.score} 分）存檔至 ${targetStudent?.name || '學員'} 檔案！`);
      setCoachNote('');
    } catch (err) {
      console.error('Save swing analysis failed:', err);
      toast.error('儲存失敗，請確認 Firestore 規則已更新並檢查網絡連線。');
    } finally {
      setIsSavingRecord(false);
    }
  };

  const handleDeleteRecord = async (recordId) => {
    if (!db || !appId || role !== 'admin') return;
    try {
      await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'swing_analyses', recordId));
      toast.success('已刪除該筆揮拍紀錄。');
    } catch {
      toast.error('刪除失敗。');
    }
  };

  // 啟動即時鏡頭
  const handleStartCamera = async (nextFacing = facingMode) => {
    if (engineStatus !== 'ready') {
      toast.info('AI 骨架模型載入中，請稍候 2 秒再啟動鏡頭。');
      return;
    }
    stopCamera();
    resetAnalysis();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: nextFacing, width: { ideal: 960 }, height: { ideal: 720 } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.src = '';
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraActive(true);
    } catch (err) {
      console.error('Camera start failed:', err);
      toast.error('無法開啟鏡頭，請確認已允許瀏覽器相機權限，或改用「上傳揮拍影片」模式。');
    }
  };

  // 上傳本地揮拍影片
  const handleVideoFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    stopCamera();
    resetAnalysis();
    if (videoUrl) URL.revokeObjectURL(videoUrl);
    const nextUrl = URL.createObjectURL(file);
    setVideoUrl(nextUrl);
    setSourceMode('video');
    setIsPlaying(false);
    toast.success('影片已載入！按播放或切換 0.25x 慢動作開始 AI 骨架分析。');
  };

  const handleRefVideoFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (refVideoUrl) URL.revokeObjectURL(refVideoUrl);
    setRefVideoUrl(URL.createObjectURL(file));
    toast.success('已載入並排對比參考影片！播放與慢動作倍速將自動同步。');
  };

  const handleTogglePlay = async () => {
    const video = videoRef.current;
    if (!video || !videoUrl) return;
    if (video.paused) {
      video.playbackRate = playbackRate;
      await video.play();
      if (refVideoRef.current && refVideoUrl) {
        refVideoRef.current.playbackRate = playbackRate;
        refVideoRef.current.play().catch(() => {});
      }
      setIsPlaying(true);
    } else {
      video.pause();
      if (refVideoRef.current) refVideoRef.current.pause();
      setIsPlaying(false);
      setSessionReport(summarizeSwingSession(sessionFramesRef.current, shotModeRef.current));
    }
  };

  const handleStepFrame = (deltaSec) => {
    const video = videoRef.current;
    if (!video || !videoUrl) return;
    video.pause();
    if (refVideoRef.current) {
      refVideoRef.current.pause();
      refVideoRef.current.currentTime = Math.max(0, Math.min(refVideoRef.current.duration || 0, refVideoRef.current.currentTime + deltaSec));
    }
    setIsPlaying(false);
    video.currentTime = Math.max(0, Math.min(video.duration || 0, video.currentTime + deltaSec));
    setTimeout(() => runPoseOnCurrentFrame(), 90);
  };

  const handleJumpToSwing = (timeSec) => {
    const video = videoRef.current;
    if (!video || timeSec === null || timeSec === undefined) return;
    video.pause();
    if (refVideoRef.current) refVideoRef.current.pause();
    setIsPlaying(false);
    video.currentTime = Math.max(0, timeSec - 0.15);
    setTimeout(() => runPoseOnCurrentFrame(), 90);
  };

  // 定格圖紅筆標註事件
  const getAnnoPt = (e) => {
    if (!annoSvgRef.current) return null;
    const rect = annoSvgRef.current.getBoundingClientRect();
    return {
      x: +(((e.clientX - rect.left) / rect.width) * 100).toFixed(2),
      y: +(((e.clientY - rect.top) / rect.height) * 100).toFixed(2),
    };
  };

  const handleDownloadAnnotatedPeak = () => {
    if (!peakSnapshotUrl) return;
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = img.width;
      c.height = img.height;
      const ctx = c.getContext('2d');
      ctx.drawImage(img, 0, 0);
      ctx.strokeStyle = '#f43f5e';
      ctx.lineWidth = Math.max(3, img.width * 0.008);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      annotateStrokes.forEach((stroke) => {
        if (stroke.length < 2) return;
        ctx.beginPath();
        ctx.moveTo((stroke[0].x / 100) * c.width, (stroke[0].y / 100) * c.height);
        for (let i = 1; i < stroke.length; i += 1) {
          ctx.lineTo((stroke[i].x / 100) * c.width, (stroke[i].y / 100) * c.height);
        }
        ctx.stroke();
      });
      const a = document.createElement('a');
      a.href = c.toDataURL('image/png');
      a.download = `squash_swing_annotated_${new Date().toISOString().slice(0, 10)}.png`;
      a.click();
      toast.success('已下載紅筆標註定格圖，可直接傳給學員！');
    };
    img.src = peakSnapshotUrl;
  };

  // 下載目前畫面＋骨架分析截圖 PNG
  const handleDownloadSnapshot = () => {
    const video = videoRef.current;
    const overlay = canvasRef.current;
    if (!video || !overlay || video.readyState < 2) {
      toast.info('請先載入影片或開啟鏡頭再匯出分析截圖。');
      return;
    }
    const out = document.createElement('canvas');
    out.width = video.videoWidth || 640;
    out.height = video.videoHeight || 480;
    const ctx = out.getContext('2d');
    ctx.drawImage(video, 0, 0, out.width, out.height);
    ctx.drawImage(overlay, 0, 0, out.width, out.height);
    const link = document.createElement('a');
    link.href = out.toDataURL('image/png');
    link.download = `squash_swing_analysis_${new Date().toISOString().slice(0, 10)}.png`;
    link.click();
    toast.success('已下載 AI 揮拍骨架分析截圖！可直接傳給學員或家長檢討。');
  };

  const metricCards = [
    {
      title: '① 引拍準備高度',
      value: liveMetrics ? (liveMetrics.wristAboveShoulderRatio >= 0 ? '高於肩線' : '低於肩線') : '—',
      sub: liveMetrics ? liveMetrics.prepLabel : '待偵測',
      status: liveMetrics?.prepStatus || 'warn',
    },
    {
      title: '② 側身轉肩角度',
      value: liveMetrics ? `${liveMetrics.sideOnAngleDeg}°` : '—',
      sub: liveMetrics ? liveMetrics.stanceLabel : '理想 ≥ 38°',
      status: liveMetrics?.stanceStatus || 'warn',
    },
    {
      title: '③ 弓箭步膝角',
      value: liveMetrics ? `${liveMetrics.frontKneeDeg}°` : '—',
      sub: liveMetrics ? liveMetrics.lungeLabel : '理想 95°–135°',
      status: liveMetrics?.lungeStatus || 'warn',
    },
    {
      title: '④ 揮拍速度指數',
      value: liveMetrics ? `${liveMetrics.wristSpeed}` : '—',
      sub: liveMetrics ? liveMetrics.followLabel : '手腕加速峰值',
      status: liveMetrics?.followStatus || 'warn',
    },
  ];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* 左側：影片／即時鏡頭 ＋ 33 點 AI 骨架畫布 */}
      <div className="lg:col-span-7 bg-white rounded-3xl border border-slate-200/80 p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex bg-slate-100 p-1 rounded-xl border border-slate-200">
            <button
              type="button"
              onClick={() => {
                stopCamera();
                setSourceMode('video');
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-black flex items-center gap-1.5 transition-all ${
                sourceMode === 'video' ? 'bg-slate-900 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Video size={13} /> 上傳揮拍影片
            </button>
            <button
              type="button"
              onClick={() => {
                setSourceMode('camera');
                handleStartCamera(facingMode);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-black flex items-center gap-1.5 transition-all ${
                sourceMode === 'camera' ? 'bg-blue-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Camera size={13} /> 即時鏡頭練習
            </button>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <div className="flex bg-slate-100 p-0.5 rounded-lg border border-slate-200">
              {SWING_SHOT_MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    setShotMode(m.id);
                    if (sessionFramesRef.current.length > 0) {
                      setSessionReport(summarizeSwingSession(sessionFramesRef.current, m.id));
                    }
                  }}
                  className={`px-2 py-1 rounded-md text-[11px] font-black transition-all ${
                    shotMode === m.id ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setHandedness((h) => (h === 'right' ? 'left' : 'right'))}
              className="px-2.5 py-1.5 rounded-lg text-[11px] font-black bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center gap-1"
            >
              <FlipHorizontal2 size={12} /> {handedness === 'right' ? '右手' : '左手'}
            </button>
            <button
              type="button"
              onClick={handleDownloadSnapshot}
              className="px-2.5 py-1.5 rounded-lg text-[11px] font-black bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 flex items-center gap-1"
              title="下載目前畫面與骨架分析截圖"
            >
              <Download size={12} /> 截圖
            </button>
          </div>
        </div>

        {/* 引擎狀態條 */}
        {engineStatus === 'loading' && (
          <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-blue-800 text-xs font-bold flex items-center gap-2">
            <Loader2 size={14} className="animate-spin shrink-0" />
            正在載入 Google MediaPipe 33 點 AI 骨架引擎（僅首次載入需約 2–3 秒，運算完全在你的裝置本機執行）...
          </div>
        )}
        {engineStatus === 'error' && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold">
            {engineErrorMsg}
          </div>
        )}

        {/* 影像＋骨架疊加容器（載入對比影片時自動切換左右並排雙畫面） */}
        <div className={sourceMode === 'video' && refVideoUrl ? 'grid grid-cols-2 gap-2' : ''}>
          <div className="relative rounded-2xl overflow-hidden bg-slate-950 border-2 border-slate-800 aspect-[4/3] flex items-center justify-center">
            <video
              ref={videoRef}
              src={sourceMode === 'video' ? videoUrl || undefined : undefined}
              playsInline
              muted
              loop
              onEnded={() => {
                setIsPlaying(false);
                setSessionReport(summarizeSwingSession(sessionFramesRef.current, shotModeRef.current));
              }}
              className={`w-full h-full object-contain ${sourceMode === 'camera' && facingMode === 'user' ? 'scale-x-[-1]' : ''}`}
            />
            <canvas
              ref={canvasRef}
              className={`absolute inset-0 w-full h-full object-contain pointer-events-none ${
                sourceMode === 'camera' && facingMode === 'user' ? 'scale-x-[-1]' : ''
              }`}
            />
            {sourceMode === 'video' && refVideoUrl && (
              <span className="absolute top-2 left-2 px-2 py-0.5 rounded bg-blue-600/90 text-white text-[10px] font-black">
                學員 AI 骨架
              </span>
            )}

            {/* 尚未載入影片或未啟動鏡頭的引導層 */}
            {((sourceMode === 'video' && !videoUrl) || (sourceMode === 'camera' && !cameraActive)) && (
              <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center space-y-3 bg-slate-950/85">
                <Activity size={34} className="text-blue-400" />
                <div className="text-sm font-black text-white">
                  {sourceMode === 'video' ? '上傳 5–10 秒壁球揮拍影片（建議側面拍攝）' : '開啟手機或電腦鏡頭即時偵測揮拍姿勢'}
                </div>
                <p className="text-xs text-slate-400 max-w-sm leading-relaxed">
                  影片與鏡頭畫面 100% 留在本機運算，不會上傳至任何伺服器。支援 0.25x 慢動作逐幀檢視引拍、側身與弓箭步角度。
                </p>
                {sourceMode === 'video' ? (
                  <label className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-black cursor-pointer flex items-center gap-2 shadow-lg">
                    <Upload size={14} /> 選擇手機／電腦影片
                    <input type="file" accept="video/*" onChange={handleVideoFileChange} className="hidden" />
                  </label>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleStartCamera(facingMode)}
                    className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-black flex items-center gap-2 shadow-lg"
                  >
                    <Camera size={14} /> 啟動鏡頭
                  </button>
                )}
              </div>
            )}
          </div>

          {sourceMode === 'video' && refVideoUrl && (
            <div className="relative rounded-2xl overflow-hidden bg-slate-950 border-2 border-indigo-700 aspect-[4/3] flex items-center justify-center">
              <video ref={refVideoRef} src={refVideoUrl} playsInline muted loop className="w-full h-full object-contain" />
              <span className="absolute top-2 left-2 px-2 py-0.5 rounded bg-indigo-600/90 text-white text-[10px] font-black">
                對比參考影片
              </span>
              <button
                type="button"
                onClick={() => {
                  URL.revokeObjectURL(refVideoUrl);
                  setRefVideoUrl('');
                }}
                className="absolute top-2 right-2 p-1 rounded-lg bg-slate-900/80 text-white hover:bg-rose-600"
                title="關閉對比影片"
              >
                <X size={12} />
              </button>
            </div>
          )}
        </div>

        {/* ⚡ 多拍揮拍自動切分列表（點哪一拍就秒跳該拍擊球瞬間！） */}
        {detectedSwings.length > 0 && (
          <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1.5">
            <div className="text-[10px] font-black text-slate-500 flex items-center gap-1">
              <Zap size={11} className="text-amber-500" />
              自動偵測揮拍（共 {detectedSwings.length} 拍{sourceMode === 'video' ? ' · 點擊可秒跳該拍瞬間' : ''}）
            </div>
            <div className="flex flex-wrap gap-1.5">
              {detectedSwings.map((sw) => (
                <button
                  key={sw.id}
                  type="button"
                  onClick={() => handleJumpToSwing(sw.timeSec)}
                  className="px-2.5 py-1 rounded-lg bg-white hover:bg-blue-50 border border-slate-200 hover:border-blue-300 text-[11px] font-black text-slate-700 flex items-center gap-1 transition-all"
                >
                  <span className="text-blue-600">#{sw.index}</span>
                  <span>{sw.score}分</span>
                  {sw.timeSec !== null && <span className="text-[10px] text-slate-400 font-mono">@{sw.timeSec}s</span>}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* 底部控制列：影片慢動作／逐幀微調 OR 鏡頭前後切換 */}
        {sourceMode === 'video' ? (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={!videoUrl}
                onClick={() => handleStepFrame(-0.1)}
                className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 disabled:opacity-40"
                title="倒退 0.1 秒"
              >
                <SkipBack size={14} />
              </button>
              <button
                type="button"
                disabled={!videoUrl || engineStatus !== 'ready'}
                onClick={handleTogglePlay}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black flex items-center gap-1.5 disabled:opacity-40"
              >
                {isPlaying ? <Pause size={14} /> : <Play size={14} />}
                {isPlaying ? '暫停' : '播放分析'}
              </button>
              <button
                type="button"
                disabled={!videoUrl}
                onClick={() => handleStepFrame(0.1)}
                className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 disabled:opacity-40"
                title="前進 0.1 秒"
              >
                <SkipForward size={14} />
              </button>
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              {[0.25, 0.5, 1.0].map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setPlaybackRate(r)}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-black border ${
                    playbackRate === r ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-600 border-slate-200'
                  }`}
                >
                  {r}x
                </button>
              ))}
              <label className="px-2.5 py-1.5 rounded-lg text-[11px] font-black bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 cursor-pointer flex items-center gap-1">
                <Columns2 size={12} /> 並排對比
                <input type="file" accept="video/*" onChange={handleRefVideoFileChange} className="hidden" />
              </label>
              <label className="px-3 py-1.5 rounded-lg text-[11px] font-black bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer flex items-center gap-1">
                <Upload size={12} /> 換片
                <input type="file" accept="video/*" onChange={handleVideoFileChange} className="hidden" />
              </label>
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                const next = facingMode === 'user' ? 'environment' : 'user';
                setFacingMode(next);
                if (cameraActive) handleStartCamera(next);
              }}
              className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-black"
            >
              切換{facingMode === 'user' ? '後置鏡頭（拍學員）' : '前置鏡頭（對鏡自練）'}
            </button>
            <button
              type="button"
              onClick={cameraActive ? stopCamera : () => handleStartCamera(facingMode)}
              className={`px-4 py-2 rounded-xl text-xs font-black text-white ${
                cameraActive ? 'bg-rose-600 hover:bg-rose-700' : 'bg-blue-600 hover:bg-blue-700'
              }`}
            >
              {cameraActive ? '停止鏡頭' : '開啟鏡頭'}
            </button>
          </div>
        )}
      </div>

      {/* 右側：4 大壁球生物力學即時指標 ＋ 揮拍診斷報告 */}
      <div className="lg:col-span-5 space-y-4">
        <div className="grid grid-cols-2 gap-3">
          {metricCards.map((m) => {
            const ui = STATUS_UI[m.status] || STATUS_UI.warn;
            const Icon = ui.icon;
            return (
              <div key={m.title} className={`p-3.5 rounded-2xl border space-y-1 transition-all ${ui.ring}`}>
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[11px] font-black">{m.title}</span>
                  <Icon size={14} />
                </div>
                <div className="text-xl font-black tabular-nums">{m.value}</div>
                <div className="text-[11px] font-semibold opacity-80">{m.sub}</div>
              </div>
            );
          })}
        </div>

        {/* AI 揮拍診斷總結卡 */}
        <div className="bg-white rounded-3xl border border-slate-200/80 p-5 shadow-xs space-y-3.5">
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <div className="text-[11px] font-black uppercase tracking-wider text-blue-600">AI 揮拍生物力學診斷</div>
              <div className="text-lg font-black text-slate-900 mt-0.5 flex items-center gap-2 flex-wrap">
                <span>
                  動作評級：<span className="text-blue-600">{sessionReport.grade}</span>
                </span>
                {sessionReport.frameCount > 0 && (
                  <span className="text-xs font-bold text-slate-400">({sessionReport.score} / 100 分)</span>
                )}
                {scoreDelta !== null && (
                  <span
                    className={`text-[11px] font-black px-2 py-0.5 rounded-full ${
                      scoreDelta > 0
                        ? 'bg-emerald-100 text-emerald-700'
                        : scoreDelta < 0
                        ? 'bg-rose-100 text-rose-700'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {scoreDelta > 0 ? `比上次 +${scoreDelta} 分` : scoreDelta < 0 ? `較上次 ${scoreDelta} 分` : '與上次持平'}
                  </span>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={resetAnalysis}
              className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 text-xs font-bold flex items-center gap-1"
            >
              <RotateCcw size={12} /> 重設
            </button>
          </div>

          {sessionReport.frameCount > 0 && sessionReport.phases && (
            <div className="space-y-2.5">
              {/* 引拍 → 擊球 → 隨揮三階段拆解 */}
              <div className="grid grid-cols-3 gap-2 text-center bg-slate-50 p-3 rounded-2xl border border-slate-100">
                <div>
                  <div className="text-[10px] font-bold text-slate-400">1. 引拍準備</div>
                  <div className={`text-xs font-black mt-0.5 ${sessionReport.phases.prepOk ? 'text-emerald-600' : 'text-amber-600'}`}>
                    {sessionReport.phases.prepText}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-bold text-slate-400">2. 擊球瞬間</div>
                  <div className="text-xs font-black text-slate-800 mt-0.5">
                    膝 {sessionReport.phases.impactKnee}° · 速 {sessionReport.phases.impactSpeed}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-bold text-slate-400">3. 隨揮收拍</div>
                  <div className={`text-xs font-black mt-0.5 ${sessionReport.phases.followOk ? 'text-emerald-600' : 'text-amber-600'}`}>
                    {sessionReport.phases.followText}
                  </div>
                </div>
              </div>

              {/* 手腕揮速加速波形迷你圖 */}
              {sessionReport.speedCurve?.length >= 3 && (() => {
                const maxV = Math.max(5, ...sessionReport.speedCurve);
                const pts = sessionReport.speedCurve
                  .map((v, i, arr) => `${((i / (arr.length - 1)) * 200).toFixed(1)},${(36 - (v / maxV) * 32).toFixed(1)}`)
                  .join(' ');
                return (
                  <div className="px-3 py-2 rounded-xl bg-slate-950 text-white space-y-1">
                    <div className="flex items-center justify-between text-[10px] font-mono text-slate-400">
                      <span>手腕揮速加速曲線</span>
                      <span className="text-amber-400 font-black">峰值 {sessionReport.peakWristSpeed}</span>
                    </div>
                    <svg viewBox="0 0 200 40" className="w-full h-9 overflow-visible">
                      <polyline fill="none" stroke="#fbbf24" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" points={pts} />
                    </svg>
                  </div>
                );
              })()}
            </div>
          )}

          <div className="space-y-2">
            <div className="text-xs font-black text-slate-700">具體改善建議：</div>
            {sessionReport.tips.map((tip, idx) => (
              <div key={idx} className="p-3 rounded-xl bg-slate-50 border border-slate-200/70 text-xs font-medium text-slate-700 leading-relaxed">
                • {tip}
              </div>
            ))}
          </div>

          {/* ⚡ 自動捕捉擊球最高峰瞬間定格 ＋ 教練紅筆標註 */}
          {peakSnapshotUrl && (
            <div className="pt-3 border-t border-slate-100 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-black text-amber-700 flex items-center gap-1">
                  <Zap size={13} className="text-amber-500" /> 自動捕捉擊球瞬間（峰值 {sessionReport.peakWristSpeed}）
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setAnnotateMode((v) => !v)}
                    className={`px-2 py-1 rounded-lg text-[10px] font-black flex items-center gap-1 border ${
                      annotateMode ? 'bg-rose-600 text-white border-rose-600' : 'bg-slate-100 text-slate-700 border-slate-200'
                    }`}
                  >
                    <PenTool size={11} /> {annotateMode ? '畫筆中' : '紅筆標註'}
                  </button>
                  {annotateStrokes.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setAnnotateStrokes([])}
                      className="px-2 py-1 rounded-lg text-[10px] font-black bg-slate-100 text-slate-600 hover:bg-rose-50 hover:text-rose-600 flex items-center gap-1"
                    >
                      <Eraser size={11} /> 清除
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleDownloadAnnotatedPeak}
                    className="px-2 py-1 rounded-lg text-[10px] font-black bg-blue-50 text-blue-700 hover:bg-blue-100 flex items-center gap-1"
                  >
                    <Download size={11} /> 下載
                  </button>
                </div>
              </div>
              <div className="relative rounded-xl overflow-hidden border border-slate-200 bg-slate-950">
                <img
                  src={peakSnapshotUrl}
                  alt="Peak swing impact frame"
                  className="w-full object-contain max-h-52 select-none pointer-events-none"
                />
                <svg
                  ref={annoSvgRef}
                  viewBox="0 0 100 100"
                  preserveAspectRatio="none"
                  onPointerDown={(e) => {
                    if (!annotateMode) return;
                    const pt = getAnnoPt(e);
                    if (!pt) return;
                    e.currentTarget.setPointerCapture?.(e.pointerId);
                    setActiveAnnoStroke([pt]);
                  }}
                  onPointerMove={(e) => {
                    if (!annotateMode || !activeAnnoStroke) return;
                    const pt = getAnnoPt(e);
                    if (!pt) return;
                    setActiveAnnoStroke((prev) => (prev ? [...prev, pt] : null));
                  }}
                  onPointerUp={() => {
                    if (!annotateMode || !activeAnnoStroke) return;
                    if (activeAnnoStroke.length > 1) setAnnotateStrokes((prev) => [...prev, activeAnnoStroke]);
                    setActiveAnnoStroke(null);
                  }}
                  className={`absolute inset-0 w-full h-full ${
                    annotateMode ? 'pointer-events-auto cursor-crosshair touch-none' : 'pointer-events-none'
                  }`}
                >
                  {annotateStrokes.map((st, idx) => (
                    <polyline
                      key={idx}
                      points={st.map((p) => `${p.x},${p.y}`).join(' ')}
                      fill="none"
                      stroke="#f43f5e"
                      strokeWidth="1.4"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  ))}
                  {activeAnnoStroke && (
                    <polyline
                      points={activeAnnoStroke.map((p) => `${p.x},${p.y}`).join(' ')}
                      fill="none"
                      stroke="#f43f5e"
                      strokeWidth="1.4"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  )}
                </svg>
              </div>
            </div>
          )}

          {/* 💾 雲端存檔至學員檔案 ＋ 歷史進步紀錄 */}
          {db && appId && (
            <div className="pt-3 border-t border-slate-100 space-y-2.5">
              <div className="text-xs font-black text-slate-700 flex items-center gap-1.5">
                <TrendingUp size={14} className="text-blue-600" /> 儲存至學員檔案・追蹤動作進步
              </div>
              {role === 'admin' && (
                <div className="relative">
                  <User size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <select
                    value={selectedStudentId}
                    onChange={(e) => setSelectedStudentId(e.target.value)}
                    className="w-full pl-8 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 outline-none focus:border-blue-500"
                  >
                    <option value="">選擇學員...</option>
                    {[...students]
                      .sort((a, b) => (a.name || '').localeCompare(b.name || ''))
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} {s.class ? `(${s.class})` : ''}
                        </option>
                      ))}
                  </select>
                </div>
              )}
              <div className="flex gap-2">
                <input
                  type="text"
                  value={coachNote}
                  onChange={(e) => setCoachNote(e.target.value)}
                  placeholder="教練／自練備註（選填）"
                  className="flex-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium outline-none focus:border-blue-500"
                />
                <button
                  type="button"
                  disabled={isSavingRecord || sessionReport.frameCount === 0 || !selectedStudentId}
                  onClick={handleSaveSwingRecord}
                  className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black flex items-center gap-1.5 disabled:opacity-40 shrink-0"
                >
                  {isSavingRecord ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}
                  存檔
                </button>
              </div>

              {studentHistory.length > 0 && (
                <div className="space-y-1.5 pt-1 max-h-40 overflow-y-auto">
                  {studentHistory.slice(0, 5).map((r) => (
                    <div key={r.id} className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200/70 flex items-center justify-between gap-2 text-[11px]">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 font-black text-slate-800">
                          <span className="px-1.5 py-0.5 rounded bg-blue-100 text-blue-700 text-[10px]">{r.grade} 級</span>
                          <span>{r.score} 分</span>
                          <span className="text-slate-400 font-normal">
                            · 側身 {r.bestSideOnDeg}° · 膝角 {r.deepestKneeDeg}°
                          </span>
                        </div>
                        {r.note && <p className="text-[10px] text-slate-500 truncate mt-0.5">{r.note}</p>}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="text-[10px] text-slate-400 font-mono">
                          {r.createdAtMs ? new Date(r.createdAtMs).toISOString().slice(5, 10) : ''}
                        </span>
                        {role === 'admin' && (
                          <button
                            type="button"
                            onClick={() => handleDeleteRecord(r.id)}
                            className="p-1 text-slate-400 hover:text-rose-600"
                            title="刪除此筆紀錄"
                          >
                            <Trash2 size={12} />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
