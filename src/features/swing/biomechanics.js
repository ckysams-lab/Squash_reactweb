// src/features/swing/biomechanics.js — 壁球揮拍 33 點骨架生物力學分析純函式（可獨立單元測試）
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
 * 分析單一幀的壁球揮拍 4 大生物力學指標
 * @param {Array<{x:number,y:number,z?:number,visibility?:number}>} landmarks MediaPipe 33 點正規化座標（y 向下遞增）
 * @param {{ handedness?: 'right'|'left', prevWrist?: {x:number,y:number}|null, dtMs?: number }} opts
 */
export function analyzeSquashSwingFrame(landmarks, { handedness = 'right', prevWrist = null, dtMs = 33 } = {}) {
  if (!Array.isArray(landmarks) || landmarks.length < 29) {
    return null;
  }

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

  // 軀幹參考高度（用來正規化所有距離，不受人物遠近影響）
  const midShoulderY = (lShoulder.y + rShoulder.y) / 2;
  const midHipY = (lHip.y + rHip.y) / 2;
  const torsoLen = Math.max(0.08, Math.abs(midHipY - midShoulderY));

  // 1. 早期高舉引拍（持拍手腕相對於肩膀的垂直高度：正值＝高於肩、負值＝低於肩）
  // 因為畫面 y 往下增加，(domShoulder.y - domWrist.y) / torsoLen > 0 表示手腕高過肩線
  const wristAboveShoulderRatio = +((domShoulder.y - domWrist.y) / torsoLen).toFixed(2);
  const elbowAngle = angleBetween3Points(domShoulder, domElbow, domWrist) ?? 120;
  let prepStatus = 'warn';
  let prepLabel = '引拍高度中等';
  if (wristAboveShoulderRatio >= 0.05) {
    prepStatus = 'good';
    prepLabel = '拍頭高舉到位';
  } else if (wristAboveShoulderRatio < -0.35) {
    prepStatus = 'bad';
    prepLabel = '持拍手過低（易晚引拍）';
  }

  // 2. 側身轉肩角度（雙肩投影寬度 / 軀幹高度；越側身比例越小，正面面對鏡頭約 0.65~0.85，標準側身約 <= 0.48）
  const shoulderWidthRatio = +(Math.abs(lShoulder.x - rShoulder.x) / torsoLen).toFixed(2);
  const sideOnAngleDeg = Math.round(Math.max(0, Math.min(90, (1 - Math.min(1, shoulderWidthRatio / 0.78)) * 90)));
  let stanceStatus = 'warn';
  let stanceLabel = '側身角度偏淺';
  if (sideOnAngleDeg >= 38) {
    stanceStatus = 'good';
    stanceLabel = '側身轉肩紮實';
  } else if (sideOnAngleDeg < 20) {
    stanceStatus = 'bad';
    stanceLabel = '身體過於正面（未側身）';
  }

  // 3. 跨步弓箭步膝蓋角度（取左右膝蓋較彎曲的一側作為前腳弓箭步角度）
  const leftKneeDeg = angleBetween3Points(lHip, lKnee, lAnkle) ?? 175;
  const rightKneeDeg = angleBetween3Points(rHip, rKnee, rAnkle) ?? 175;
  const frontKneeDeg = Math.min(leftKneeDeg, rightKneeDeg);
  let lungeStatus = 'warn';
  let lungeLabel = '重心略高';
  if (frontKneeDeg >= 90 && frontKneeDeg <= 138) {
    lungeStatus = 'good';
    lungeLabel = '重心壓低穩定';
  } else if (frontKneeDeg > 152) {
    lungeStatus = 'bad';
    lungeLabel = '膝蓋過直（重心浮高）';
  } else if (frontKneeDeg < 85) {
    lungeStatus = 'warn';
    lungeLabel = '膝蓋過深（注意膝關節負擔）';
  }

  // 4. 手腕揮速（正規化軀幹單位/秒）＋ 隨揮完成度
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
    followLabel = '爆發力與隨揮出色';
  } else if (wristSpeed < 1.2 && !followHigh) {
    followStatus = 'warn';
    followLabel = '等待揮拍加速';
  }

  return {
    wrist: { x: domWrist.x, y: domWrist.y },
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
 * 彙整一段揮拍影片／練習過程的完整動作診斷報告（0..100 分 + 具體改善建議）
 */
export function summarizeSwingSession(frames = []) {
  if (!Array.isArray(frames) || frames.length === 0) {
    return {
      score: 0,
      grade: '-',
      frameCount: 0,
      peakWristSpeed: 0,
      bestPrepRatio: 0,
      bestSideOnDeg: 0,
      deepestKneeDeg: 180,
      tips: ['請開啟鏡頭或上傳 5–10 秒揮拍影片開始分析。'],
    };
  }

  const peakWristSpeed = +Math.max(...frames.map((f) => f.wristSpeed || 0)).toFixed(2);
  const bestPrepRatio = +Math.max(...frames.map((f) => f.wristAboveShoulderRatio ?? -1)).toFixed(2);
  const bestSideOnDeg = Math.max(...frames.map((f) => f.sideOnAngleDeg || 0));
  const deepestKneeDeg = Math.min(...frames.map((f) => f.frontKneeDeg || 180));

  // 四項指標各佔 25 分
  const prepPts = bestPrepRatio >= 0.08 ? 25 : bestPrepRatio >= -0.1 ? 18 : 10;
  const stancePts = bestSideOnDeg >= 38 ? 25 : bestSideOnDeg >= 24 ? 17 : 10;
  const lungePts = deepestKneeDeg >= 90 && deepestKneeDeg <= 138 ? 25 : deepestKneeDeg <= 152 ? 17 : 10;
  const speedPts = peakWristSpeed >= 4.5 ? 25 : peakWristSpeed >= 2.8 ? 19 : 12;

  const score = prepPts + stancePts + lungePts + speedPts;
  const grade = score >= 90 ? 'S' : score >= 78 ? 'A' : score >= 64 ? 'B' : 'C';

  const tips = [];
  if (prepPts < 25) {
    tips.push('引拍準備偏低：移動腳步時就要提早將拍頭舉高過肩，避免球來時才倉促拉拍。');
  }
  if (stancePts < 25) {
    tips.push('側身轉肩不足：擊球前雙肩應更明確轉向側牆，才能用核心轉體帶出直線貼牆球速。');
  }
  if (lungePts < 25) {
    tips.push(
      deepestKneeDeg > 138
        ? `重心偏高（最深膝角 ${deepestKneeDeg}°）：最後一步跨步時前腳膝蓋可再壓低至 100°–130° 穩住擊球平台。`
        : `弓箭步過深（${deepestKneeDeg}°）：注意跨步距離與核心支撐，避免前膝超過腳尖造成負擔。`
    );
  }
  if (speedPts < 25) {
    tips.push('揮拍加速與隨揮可更完整：擊球瞬間利用手腕與前臂順勢加速，隨揮自然收高過肩。');
  }
  if (tips.length === 0) {
    tips.push('四項壁球生物力學指標全數達標！引拍高、側身夠、重心穩、揮速流暢，請繼續保持！');
  }

  return {
    score,
    grade,
    frameCount: frames.length,
    peakWristSpeed,
    bestPrepRatio,
    bestSideOnDeg,
    deepestKneeDeg,
    tips,
  };
}
