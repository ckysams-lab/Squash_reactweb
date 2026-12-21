// src/features/swing/biomechanics.js — 高精度壁球揮拍 33 點骨架生物力學引擎（EMA 平滑濾波、正/反/截擊模式、3D 轉體角、三階段拆解）
// 對應 MediaPipe Pose Landmarker 33 關鍵點索引：
// 11: 左肩, 12: 右肩, 13: 左肘, 14: 右肘, 15: 左腕, 16: 右腕
// 23: 左髖, 24: 右髖, 25: 左膝, 26: 右膝, 27: 左踝, 28: 右踝

export const POSE_CONNECTIONS = [
  [11, 12], [11, 23], [12, 24], [23, 24], // 軀幹
  [11, 13], [13, 15], // 左臂
  [12, 14], [14, 16], // 右臂
  [23, 25], [25, 27], // 左腿
  [24, 26], [26, 28], // 右腿
];

export const SWING_SHOT_MODES = [
  { id: 'fh', label: '正手直線', kneeMin: 92, kneeMax: 138, sideMin: 38, prepMin: 0.05 },
  { id: 'bh', label: '反手直線', kneeMin: 92, kneeMax: 138, sideMin: 42, prepMin: 0.08 },
  { id: 'volley', label: '中場截擊', kneeMin: 120, kneeMax: 162, sideMin: 30, prepMin: 0.12 },
];

export function getSwingShotMode(modeId = 'fh') {
  return SWING_SHOT_MODES.find((m) => m.id === modeId) || SWING_SHOT_MODES[0];
}

/**
 * EMA 指數移動平均濾波：消除高速揮拍時骨架關節抖動，同時保留手腕瞬間加速反應
 */
export function smoothLandmarksEMA(prevLandmarks, rawLandmarks, alpha = 0.55) {
  if (!Array.isArray(rawLandmarks) || rawLandmarks.length === 0) return rawLandmarks;
  if (!Array.isArray(prevLandmarks) || prevLandmarks.length !== rawLandmarks.length) {
    return rawLandmarks.map((p) => ({ ...p }));
  }
  return rawLandmarks.map((pt, idx) => {
    const prev = prevLandmarks[idx];
    // 手腕 (15, 16) 與手肘 (13, 14) 採用較高 alpha (0.78) 避免拖影漏抓峰值速度
    const a = idx >= 13 && idx <= 16 ? Math.max(alpha, 0.78) : alpha;
    return {
      x: prev.x + (pt.x - prev.x) * a,
      y: prev.y + (pt.y - prev.y) * a,
      z: (prev.z ?? 0) + ((pt.z ?? 0) - (prev.z ?? 0)) * a,
      visibility: pt.visibility ?? 1,
    };
  });
}

/**
 * 計算三點夾角（以 b 為頂點，回傳 0..180 度）
 */
export function angleBetween3Points(a, b, c) {
  if (!a || !b || !c) return null;
  const v1x = a.x - b.x;
  const v1y = a.y - b.y;
  const v2x = c.x - b.x;
  const v2y = c.y - b.y;
  const mag1 = Math.hypot(v1x, v1y);
  const mag2 = Math.hypot(v2x, v2y);
  if (mag1 < 1e-5 || mag2 < 1e-5) return null;
  const cos = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (mag1 * mag2)));
  return Math.round((Math.acos(cos) * 180) / Math.PI);
}

/**
 * 分析單一幀的壁球揮拍高精度生物力學指標（支援正手／反手／截擊不同標準與 3D 轉體深度）
 */
export function analyzeSquashSwingFrame(
  landmarks,
  { handedness = 'right', shotMode = 'fh', prevWrist = null, dtMs = 33 } = {}
) {
  if (!Array.isArray(landmarks) || landmarks.length < 29) {
    return null;
  }

  const mode = getSwingShotMode(shotMode);
  const isRight = handedness !== 'left';
  const lShoulder = landmarks[11];
  const rShoulder = landmarks[12];
  const domShoulder = isRight ? rShoulder : lShoulder;
  const domElbow = isRight ? landmarks[14] : landmarks[13];
  const domWrist = isRight ? landmarks[16] : landmarks[15];
  const lHip = landmarks[23];
  const rHip = landmarks[24];
  const lKnee = landmarks[25];
  const rKnee = landmarks[26];
  const lAnkle = landmarks[27];
  const rAnkle = landmarks[28];

  // 關鍵點信心度過濾（若上半身核心關節被嚴重遮擋，回傳低信心標記避免誤報）
  const keyVis = [lShoulder, rShoulder, domElbow, domWrist].map((p) => p?.visibility ?? 1);
  const avgConfidence = +(keyVis.reduce((a, b) => a + b, 0) / keyVis.length).toFixed(2);
  if (avgConfidence < 0.35) {
    return null;
  }

  const midShoulderY = (lShoulder.y + rShoulder.y) / 2;
  const midHipY = (lHip.y + rHip.y) / 2;
  const torsoLen = Math.max(0.08, Math.abs(midHipY - midShoulderY));

  // 1. 引拍準備高度（正值＝高於肩線）
  const wristAboveShoulderRatio = +((domShoulder.y - domWrist.y) / torsoLen).toFixed(2);
  const elbowAngle = angleBetween3Points(domShoulder, domElbow, domWrist) ?? 120;
  let prepStatus = 'warn';
  let prepLabel = '引拍高度中等';
  if (wristAboveShoulderRatio >= mode.prepMin) {
    prepStatus = 'good';
    prepLabel = shotMode === 'volley' ? '截擊高點準備到位' : '拍頭高舉到位';
  } else if (wristAboveShoulderRatio < -0.3) {
    prepStatus = 'bad';
    prepLabel = '持拍手過低（易晚引拍）';
  }

  // 2. 側身轉肩角度（結合 2D 投影壓縮與 MediaPipe 3D z 軸深度差，大幅提高側身判準！）
  const shoulderDx = Math.abs(lShoulder.x - rShoulder.x);
  const shoulderDz = Math.abs((lShoulder.z ?? 0) - (rShoulder.z ?? 0));
  let sideOnAngleDeg;
  if (shoulderDz > 0.02) {
    // 使用真實 3D 深度與水平寬度求反切角度（0°=完全正面, 90°=完全側身）
    sideOnAngleDeg = Math.round(Math.max(0, Math.min(90, (Math.atan2(shoulderDz * 1.4, Math.max(0.02, shoulderDx)) * 180) / Math.PI)));
  } else {
    const shoulderWidthRatio = shoulderDx / torsoLen;
    sideOnAngleDeg = Math.round(Math.max(0, Math.min(90, (1 - Math.min(1, shoulderWidthRatio / 0.78)) * 90)));
  }
  let stanceStatus = 'warn';
  let stanceLabel = '側身角度偏淺';
  if (sideOnAngleDeg >= mode.sideMin) {
    stanceStatus = 'good';
    stanceLabel = '側身轉肩紮實';
  } else if (sideOnAngleDeg < 20) {
    stanceStatus = 'bad';
    stanceLabel = '身體過於正面（未側身）';
  }

  // 3. 弓箭步前膝角度（截擊模式允許較高站位，正反手直線要求壓低重心）
  const leftKneeDeg = angleBetween3Points(lHip, lKnee, lAnkle) ?? 175;
  const rightKneeDeg = angleBetween3Points(rHip, rKnee, rAnkle) ?? 175;
  const frontKneeDeg = Math.min(leftKneeDeg, rightKneeDeg);
  let lungeStatus = 'warn';
  let lungeLabel = '重心略高';
  if (frontKneeDeg >= mode.kneeMin && frontKneeDeg <= mode.kneeMax) {
    lungeStatus = 'good';
    lungeLabel = shotMode === 'volley' ? '截擊彈性站姿穩健' : '重心壓低穩定';
  } else if (frontKneeDeg > mode.kneeMax + 12) {
    lungeStatus = 'bad';
    lungeLabel = '膝蓋過直（重心浮高）';
  } else if (frontKneeDeg < mode.kneeMin - 8) {
    lungeStatus = 'warn';
    lungeLabel = '膝蓋過深（注意負擔）';
  }

  // 4. 手腕揮速（軀幹單位/秒）＋ 隨揮高度
  let wristSpeed = 0;
  if (prevWrist && dtMs > 0) {
    const dist = Math.hypot(domWrist.x - prevWrist.x, domWrist.y - prevWrist.y);
    wristSpeed = +((dist / torsoLen) / (dtMs / 1000)).toFixed(2);
  }
  const followHigh = wristAboveShoulderRatio >= 0.12;
  let followStatus = 'warn';
  let followLabel = '揮速溫和';
  if (wristSpeed >= 4.2 || (wristSpeed >= 2.6 && followHigh)) {
    followStatus = 'good';
    followLabel = '爆發加速與隨揮出色';
  } else if (wristSpeed < 1.2 && !followHigh) {
    followStatus = 'warn';
    followLabel = '等待揮拍加速';
  }

  return {
    wrist: { x: domWrist.x, y: domWrist.y },
    shoulderY: domShoulder.y,
    avgConfidence,
    wristAboveShoulderRatio,
    elbowAngle,
    prepStatus,
    prepLabel,
    sideOnAngleDeg,
    stanceStatus,
    stanceLabel,
    frontKneeDeg,
    lungeStatus,
    lungeLabel,
    wristSpeed,
    followHigh,
    followStatus,
    followLabel,
  };
}

/**
 * 彙整揮拍三階段拆解（引拍 Prep → 擊球 Impact → 隨揮 Follow-Through）與完整診斷評分
 */
export function summarizeSwingSession(frames = [], shotMode = 'fh') {
  const mode = getSwingShotMode(shotMode);
  if (!Array.isArray(frames) || frames.length === 0) {
    return {
      score: 0,
      grade: '-',
      frameCount: 0,
      peakWristSpeed: 0,
      bestPrepRatio: 0,
      bestSideOnDeg: 0,
      deepestKneeDeg: 180,
      phases: null,
      speedCurve: [],
      tips: ['請開啟鏡頭或上傳 5–10 秒揮拍影片開始分析。'],
    };
  }

  // 找出擊球最高峰幀索引（Impact Index）
  let peakIdx = 0;
  for (let i = 1; i < frames.length; i += 1) {
    if ((frames[i].wristSpeed || 0) > (frames[peakIdx].wristSpeed || 0)) {
      peakIdx = i;
    }
  }

  const prepSlice = frames.slice(0, Math.max(1, peakIdx + 1));
  const impactFrame = frames[peakIdx];
  const followSlice = frames.slice(peakIdx);

  const prepBestHeight = +Math.max(...prepSlice.map((f) => f.wristAboveShoulderRatio ?? -1)).toFixed(2);
  const followBestHeight = +Math.max(...followSlice.map((f) => f.wristAboveShoulderRatio ?? -1)).toFixed(2);
  const peakWristSpeed = +(impactFrame.wristSpeed || 0).toFixed(2);
  const bestPrepRatio = +Math.max(...frames.map((f) => f.wristAboveShoulderRatio ?? -1)).toFixed(2);
  const bestSideOnDeg = Math.max(...frames.map((f) => f.sideOnAngleDeg || 0));
  const deepestKneeDeg = Math.min(...frames.map((f) => f.frontKneeDeg || 180));

  // 四項指標依所選球種標準計分（各佔 25 分）
  const prepPts = bestPrepRatio >= mode.prepMin ? 25 : bestPrepRatio >= -0.1 ? 18 : 10;
  const stancePts = bestSideOnDeg >= mode.sideMin ? 25 : bestSideOnDeg >= 24 ? 17 : 10;
  const lungePts = deepestKneeDeg >= mode.kneeMin && deepestKneeDeg <= mode.kneeMax ? 25 : deepestKneeDeg <= mode.kneeMax + 14 ? 17 : 10;
  const speedPts = peakWristSpeed >= 4.5 ? 25 : peakWristSpeed >= 2.8 ? 19 : 12;

  const score = prepPts + stancePts + lungePts + speedPts;
  const grade = score >= 90 ? 'S' : score >= 78 ? 'A' : score >= 64 ? 'B' : 'C';

  const tips = [];
  if (prepPts < 25) {
    tips.push(`【${mode.label}・引拍】引拍手腕高度不足，移動到位前應更早將拍頭舉高過肩。`);
  }
  if (stancePts < 25) {
    tips.push(`【${mode.label}・側身】最大側身僅 ${bestSideOnDeg}°（目標 ≥ ${mode.sideMin}°），建議雙肩更明確轉向側牆。`);
  }
  if (lungePts < 25) {
    tips.push(
      deepestKneeDeg > mode.kneeMax
        ? `【${mode.label}・重心】最深膝角 ${deepestKneeDeg}° 偏高，跨步時可再壓低至 ${mode.kneeMin}°–${mode.kneeMax}°。`
        : `【${mode.label}・重心】弓箭步過深（${deepestKneeDeg}°），注意前膝穩定與核心支撐。`
    );
  }
  if (followBestHeight < 0.08) {
    tips.push('【隨揮收拍】擊球後手腕隨揮偏低，順勢收高過肩更能控制直線長度與貼牆精準度。');
  } else if (speedPts < 25) {
    tips.push('【揮拍加速】擊球瞬間可加強前臂內旋與手腕鞭打加速。');
  }
  if (tips.length === 0) {
    tips.push(`${mode.label}四項生物力學指標全數達標！引拍、側身、重心與隨揮流暢穩定！`);
  }

  // 取最後 32 幀手腕速度作為迷你波形圖數據
  const speedCurve = frames.slice(-32).map((f) => f.wristSpeed || 0);

  return {
    score,
    grade,
    frameCount: frames.length,
    peakWristSpeed,
    bestPrepRatio,
    bestSideOnDeg,
    deepestKneeDeg,
    phases: {
      prepOk: prepBestHeight >= mode.prepMin,
      prepText: prepBestHeight >= mode.prepMin ? '引拍高舉到位' : '引拍偏低',
      impactKnee: impactFrame.frontKneeDeg,
      impactSpeed: peakWristSpeed,
      followOk: followBestHeight >= 0.08,
      followText: followBestHeight >= 0.08 ? '隨揮收高過肩' : '隨揮收拍偏低',
    },
    speedCurve,
    tips,
  };
}

/**
 * 評估單一揮拍峰值事件的即時單拍評分 (0..100)，供多拍自動切分列表使用
 */
export function scoreSingleSwingEvent(metrics, shotMode = 'fh') {
  if (!metrics) return 0;
  const mode = getSwingShotMode(shotMode);
  const prepPts = (metrics.wristAboveShoulderRatio ?? -1) >= mode.prepMin ? 25 : (metrics.wristAboveShoulderRatio ?? -1) >= -0.1 ? 18 : 10;
  const stancePts = (metrics.sideOnAngleDeg || 0) >= mode.sideMin ? 25 : (metrics.sideOnAngleDeg || 0) >= 24 ? 17 : 10;
  const knee = metrics.frontKneeDeg || 180;
  const lungePts = knee >= mode.kneeMin && knee <= mode.kneeMax ? 25 : knee <= mode.kneeMax + 14 ? 17 : 10;
  const speedPts = (metrics.wristSpeed || 0) >= 4.5 ? 25 : (metrics.wristSpeed || 0) >= 2.8 ? 19 : 12;
  return prepPts + stancePts + lungePts + speedPts;
}
