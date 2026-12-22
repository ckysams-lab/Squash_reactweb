// src/features/hawkeye/visionV2.js — 固定鏡頭壁球 V2 雙核視覺＋音訊追蹤引擎
// 1. 自動空場背景建模（Pixel-wise Median Background）：完全扣除玻璃門縫、五金鉸鏈與靜止牆面
// 2. 雙人前景輪廓聚類（2-Means Silhouette Clustering）：取雙腳最底端投影至 WSF 球場＋胸口球衣 RGB 鎖定
// 3. Web Audio 音訊擊球聲波偵測（High-Pass Percussive Impact Detector）：聽聲辨拍，精準鎖定每一拍毫秒時間
// 4. 靜音影片備援（Turnaround Lunge Detector）：偵測衝刺至角落折返瞬間作為擊球點

import { projectPointHomography, matchPlayersWithJerseyColor } from './courtVision';

/**
 * 從多張均勻採樣的影片影格 RGBA 陣列中，計算每個像素的中位數 RGB，自動生成「無人的乾淨空球場背景」
 */
export function buildMedianBackground(frameRgbaList = [], width = 160, height = 90) {
  const count = frameRgbaList.length;
  if (count === 0) return null;
  const pixelCount = width * height;
  const bg = new Uint8ClampedArray(pixelCount * 3);
  const rBuf = new Uint8Array(count);
  const gBuf = new Uint8Array(count);
  const bBuf = new Uint8Array(count);
  const mid = count >> 1;

  for (let p = 0; p < pixelCount; p += 1) {
    const idx4 = p * 4;
    for (let f = 0; f < count; f += 1) {
      const fr = frameRgbaList[f];
      rBuf[f] = fr[idx4];
      gBuf[f] = fr[idx4 + 1];
      bBuf[f] = fr[idx4 + 2];
    }
    rBuf.sort();
    gBuf.sort();
    bBuf.sort();
    const idx3 = p * 3;
    bg[idx3] = rBuf[mid];
    bg[idx3 + 1] = gBuf[mid];
    bg[idx3 + 2] = bBuf[mid];
  }
  return bg;
}

/**
 * 判斷點 (nx, ny) 是否在 4 角校正區（含上方人身上半身延伸區，同時排除後牆下方觀眾）
 */
function isInsideCourtRoi(nx, ny, corners) {
  if (!corners || corners.length !== 4) return true;
  const minX = Math.min(corners[0].x, corners[3].x) - 0.04;
  const maxX = Math.max(corners[1].x, corners[2].x) + 0.04;
  const topY = Math.max(0.02, Math.min(corners[0].y, corners[1].y) - 0.24); // 含站在前牆時的人身上半身
  const botY = Math.min(0.99, Math.max(corners[2].y, corners[3].y) + 0.02); // 排除後牆外觀眾
  return nx >= minX && nx <= maxX && ny >= topY && ny <= botY;
}

/**
 * 使用「背景相減＋水平雙波峰分離」從單張畫面中精準抓出兩名球員的球鞋踩地位置與球衣主色
 * - 絕不將同一名球員上下拆成兩人！即使一人穿深色近鏡頭、一人穿淺色靠近白牆，也能各自獨立鎖定。
 */
export function detectTwoPlayersFromForeground({
  rgba,
  bgRgb,
  width = 160,
  height = 90,
  corners = [],
  homographyH = null,
  prevCenters = null,
  diffThreshold = 42,
}) {
  if (!rgba || !bgRgb || !homographyH) return { players: [], centers: prevCenters };

  const fgPts = [];
  const colHist = new Float32Array(width);

  for (let y = 0; y < height; y += 1) {
    const ny = y / height;
    for (let x = 0; x < width; x += 1) {
      const nx = x / width;
      if (!isInsideCourtRoi(nx, ny, corners)) continue;
      const p = y * width + x;
      const idx4 = p * 4;
      const idx3 = p * 3;
      const dr = Math.abs(rgba[idx4] - bgRgb[idx3]);
      const dg = Math.abs(rgba[idx4 + 1] - bgRgb[idx3 + 1]);
      const db = Math.abs(rgba[idx4 + 2] - bgRgb[idx3 + 2]);
      if (dr + dg + db >= diffThreshold) {
        fgPts.push({
          x,
          nx,
          ny,
          r: rgba[idx4],
          g: rgba[idx4 + 1],
          b: rgba[idx4 + 2],
        });
        colHist[x] += 1;
      }
    }
  }

  if (fgPts.length < 14) {
    return { players: [], centers: prevCenters };
  }

  // 對 X 軸前景柱狀圖做平滑，找出兩個「彼此水平分離」的真實人影波峰（避免把同一人上下切兩半）
  const smoothHist = new Float32Array(width);
  for (let x = 0; x < width; x += 1) {
    let sum = 0;
    let cnt = 0;
    for (let dx = -3; dx <= 3; dx += 1) {
      const xx = x + dx;
      if (xx >= 0 && xx < width) {
        sum += colHist[xx];
        cnt += 1;
      }
    }
    smoothHist[x] = sum / cnt;
  }

  // 找第一高波峰（主球員）
  let peak1X = -1;
  let peak1Val = 0;
  for (let x = 0; x < width; x += 1) {
    if (smoothHist[x] > peak1Val) {
      peak1Val = smoothHist[x];
      peak1X = x;
    }
  }

  // 在距離第一波峰至少 10% 畫面寬度以外，找第二高波峰（另一名球員，即使遠處穿淺衣變小也能抓到！）
  const minPeakSepPx = Math.max(8, Math.round(width * 0.1));
  let peak2X = -1;
  let peak2Val = 0;
  for (let x = 0; x < width; x += 1) {
    if (Math.abs(x - peak1X) < minPeakSepPx) continue;
    if (smoothHist[x] > peak2Val) {
      peak2Val = smoothHist[x];
      peak2X = x;
    }
  }

  // 僅依 X 座標將前景分給最近的水平波峰（徹底杜絕同人上下分裂成兩個人偶！）
  const hasTwoPeaks = peak2X >= 0 && peak2Val >= Math.max(1.2, peak1Val * 0.12);
  let rawClusters;
  if (hasTwoPeaks) {
    const c1 = [];
    const c2 = [];
    const maxBandPx = Math.round(width * 0.18);
    for (let i = 0; i < fgPts.length; i += 1) {
      const pt = fgPts[i];
      const d1 = Math.abs(pt.x - peak1X);
      const d2 = Math.abs(pt.x - peak2X);
      if (d1 <= d2 && d1 <= maxBandPx) c1.push(pt);
      else if (d2 < d1 && d2 <= maxBandPx) c2.push(pt);
    }
    rawClusters = [c1, c2];
  } else {
    rawClusters = [fgPts];
  }

  const extractPlayer = (pts) => {
    if (!pts || pts.length < 12) return null;
    const byY = [...pts].sort((a, b) => a.ny - b.ny);
    // 取人影最底端 86%–96% 作為真實球鞋踩地位置
    const footStart = Math.floor(byY.length * 0.86);
    const footEnd = Math.max(footStart + 1, Math.floor(byY.length * 0.96));
    let fx = 0;
    let fy = 0;
    const fCount = footEnd - footStart;
    for (let i = footStart; i < footEnd; i += 1) {
      fx += byY[i].nx;
      fy += byY[i].ny;
    }
    fx /= fCount;
    fy /= fCount;

    const proj = projectPointHomography(homographyH, fx, fy);
    // 嚴格限定雙腳必須落在 4 角球場地板範圍內（徹底排除玻璃門外觀眾！）
    if (!proj || proj.x < -4 || proj.x > 104 || proj.y < -4 || proj.y > 155) return null;

    const shirtStart = Math.floor(byY.length * 0.22);
    const shirtEnd = Math.max(shirtStart + 1, Math.floor(byY.length * 0.55));
    let sr = 0;
    let sg = 0;
    let sb = 0;
    const sCount = shirtEnd - shirtStart;
    for (let i = shirtStart; i < shirtEnd; i += 1) {
      sr += byY[i].r;
      sg += byY[i].g;
      sb += byY[i].b;
    }

    return {
      pos: {
        x: Math.max(2, Math.min(98, +proj.x.toFixed(2))),
        y: Math.max(4, Math.min(148, +proj.y.toFixed(2))),
      },
      screenFoot: { x: +fx.toFixed(4), y: +fy.toFixed(4) },
      color: { r: sr / sCount, g: sg / sCount, b: sb / sCount },
      area: pts.length,
    };
  };

  const players = rawClusters.map(extractPlayer).filter(Boolean);
  const nextCenters = hasTwoPeaks
    ? [{ nx: peak1X / width, ny: 0.5 }, { nx: peak2X / width, ny: 0.5 }]
    : [{ nx: peak1X / width, ny: 0.5 }, prevCenters?.[1] || null];
  return { players, centers: nextCenters };
}

/**
 * 純演算法：從單聲道 PCM 音訊樣本偵測壁球清脆擊球「啪！」聲的時間點（秒）
 * 使用一階高通差分濾波器濾除腳步聲與冷氣低頻底噪，抓取突發高頻脈衝峰值
 */
export function detectAudioHitPeaksFromPcm(
  pcmSamples,
  sampleRate = 44100,
  { minGapSec = 0.72, sensitivity = 3.2 } = {}
) {
  if (!pcmSamples || pcmSamples.length < sampleRate * 0.2) return [];
  const winSize = Math.max(256, Math.round(sampleRate * 0.02)); // 20ms 視窗
  const numWins = Math.floor(pcmSamples.length / winSize);
  if (numWins < 10) return [];

  const energies = new Float32Array(numWins);
  let prevSample = 0;

  for (let w = 0; w < numWins; w += 1) {
    let sumSq = 0;
    const base = w * winSize;
    for (let i = 0; i < winSize; i += 1) {
      const cur = pcmSamples[base + i];
      const hp = cur - 0.92 * prevSample; // 高通差分濾波：凸顯清脆擊球瞬態聲
      prevSample = cur;
      sumSq += hp * hp;
    }
    energies[w] = Math.sqrt(sumSq / winSize);
  }

  // 計算全域底噪中位數與最大峰值
  const sorted = Array.from(energies).sort((a, b) => a - b);
  const globalMedian = sorted[Math.floor(sorted.length * 0.5)] || 0;
  const globalP90 = sorted[Math.floor(sorted.length * 0.9)] || 0;
  const globalMax = sorted[sorted.length - 1] || 0;
  if (globalMax < 0.02) return []; // 靜音影片

  const minFloor = Math.max(globalMedian * sensitivity, globalP90 * 0.65, 0.02);
  const hits = [];
  let lastHitSec = -99;

  for (let w = 2; w < numWins - 2; w += 1) {
    const e = energies[w];
    if (e < minFloor) continue;
    // 必須是局部峰值
    if (e < energies[w - 1] || e < energies[w + 1]) continue;

    // 與前後 0.5 秒局部底噪比較，確認是「突發尖峰」而非持續吵雜聲
    const lo = Math.max(0, w - 25);
    const hi = Math.min(numWins - 1, w + 25);
    let localSum = 0;
    for (let k = lo; k <= hi; k += 1) localSum += energies[k];
    const localAvg = localSum / (hi - lo + 1);
    if (e < localAvg * 2.15) continue;

    const tSec = +((w * winSize) / sampleRate).toFixed(2);
    if (tSec - lastHitSec >= minGapSec) {
      hits.push(tSec);
      lastHitSec = tSec;
    }
  }

  return hits;
}

/**
 * 瀏覽器端直接解碼上傳的比賽影片音軌，呼叫 detectAudioHitPeaksFromPcm 取得所有擊球時間點
 */
export async function extractAudioHitTimestampsFromFile(videoFile) {
  if (!videoFile || typeof window === 'undefined') return [];
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return [];
  let ctx = null;
  try {
    const buf = await videoFile.arrayBuffer();
    ctx = new AudioCtx();
    const audioBuffer = await ctx.decodeAudioData(buf);
    const channelData = audioBuffer.getChannelData(0);
    return detectAudioHitPeaksFromPcm(channelData, audioBuffer.sampleRate);
  } catch {
    // 影片無音軌或瀏覽器不支援該音訊編碼時優雅降級
    return [];
  } finally {
    if (ctx && typeof ctx.close === 'function') {
      ctx.close().catch(() => {});
    }
  }
}

/**
 * V2 深度分析總成：結合「背景相減雙人軌跡（雙向平滑）」與「音訊擊球聲波（或折返點備援）」
 * 重建高精準度雙人 3D 走位與「直指對手真實接球位置」的 3D 球路！
 */
export function buildV2DeepAnalysis(rawFrames = [], audioHitTimes = []) {
  if (!Array.isArray(rawFrames) || rawFrames.length === 0) {
    return { frames: [], shots: [], hitSource: 'none' };
  }

  // 1. 雙向零延遲平滑雙人軌跡
  const smoothSeries = (getter) => {
    const pts = rawFrames.map(getter);
    const fwd = [];
    let prev = null;
    for (let i = 0; i < pts.length; i += 1) {
      const p = pts[i];
      if (p) {
        prev = prev ? { x: prev.x * 0.52 + p.x * 0.48, y: prev.y * 0.52 + p.y * 0.48 } : p;
        fwd.push(prev);
      } else {
        fwd.push(prev);
      }
    }
    const out = new Array(pts.length).fill(null);
    let next = null;
    for (let i = pts.length - 1; i >= 0; i -= 1) {
      const p = fwd[i];
      if (p) {
        next = next ? { x: next.x * 0.52 + p.x * 0.48, y: next.y * 0.52 + p.y * 0.48 } : p;
        out[i] = { x: +next.x.toFixed(2), y: +next.y.toFixed(2) };
      }
    }
    return out;
  };

  const p1Smooth = smoothSeries((f) => f.p1);
  const p2Smooth = smoothSeries((f) => f.p2);
  const frames = rawFrames.map((f, i) => ({
    t: f.t,
    p1: p1Smooth[i],
    p2: p2Smooth[i],
  }));

  const findNearestFrame = (t) => {
    let best = frames[0];
    let bestDiff = Math.abs(frames[0].t - t);
    for (let i = 1; i < frames.length; i += 1) {
      const d = Math.abs(frames[i].t - t);
      if (d < bestDiff) {
        bestDiff = d;
        best = frames[i];
      }
    }
    return best;
  };

  // 計算距離 T 點的遠近（擊球當下通常離 T 點較遠的一方正在角落打球，另一方守在 T 點附近）
  const distToT = (p) => (p ? Math.hypot(p.x - 50, p.y - 85) : 0);

  const hitEvents = [];
  let hitSource = 'audio';

  if (Array.isArray(audioHitTimes) && audioHitTimes.length >= 2) {
    // 使用真實音訊擊球聲波時間點！
    let prevHitter = null;
    audioHitTimes.forEach((ht) => {
      const fr = findNearestFrame(ht);
      if (!fr || (!fr.p1 && !fr.p2)) return;
      const d1 = distToT(fr.p1);
      const d2 = distToT(fr.p2);
      // 優先輪流擊球；若其中一人明顯在角落（離 T 點比對手遠超過 18 單位）則依實際位置判定
      let hitter;
      if (prevHitter === null) {
        hitter = d1 >= d2 ? 1 : 2;
      } else if (Math.abs(d1 - d2) > 18) {
        hitter = d1 >= d2 ? 1 : 2;
      } else {
        hitter = prevHitter === 1 ? 2 : 1;
      }
      const fromPos = hitter === 1 ? fr.p1 : fr.p2;
      if (fromPos) {
        hitEvents.push({ t: ht, hitter, fromPos });
        prevHitter = hitter;
      }
    });
  } else {
    // 靜音影片備援：偵測球員衝刺到離 T 點最遠處並開始折返的「角落擊球折返點」
    hitSource = 'turnaround';
    let lastT = -99;
    let lastH = null;
    for (let i = 2; i < frames.length - 2; i += 1) {
      const f = frames[i];
      if (f.t - lastT < 1.05) continue;
      const d1Prev = distToT(frames[i - 2].p1);
      const d1Cur = distToT(f.p1);
      const d1Next = distToT(frames[i + 2].p1);
      const p1Turn = f.p1 && d1Cur >= 28 && d1Cur >= d1Prev + 4 && d1Cur >= d1Next + 3;

      const d2Prev = distToT(frames[i - 2].p2);
      const d2Cur = distToT(f.p2);
      const d2Next = distToT(frames[i + 2].p2);
      const p2Turn = f.p2 && d2Cur >= 28 && d2Cur >= d2Prev + 4 && d2Cur >= d2Next + 3;

      if (!p1Turn && !p2Turn) continue;
      const hitter = p1Turn && (!p2Turn || d1Cur >= d2Cur) ? 1 : 2;
      if (lastH === hitter && f.t - lastT < 1.8) continue;
      const fromPos = hitter === 1 ? f.p1 : f.p2;
      if (fromPos) {
        hitEvents.push({ t: f.t, hitter, fromPos });
        lastT = f.t;
        lastH = hitter;
      }
    }
  }

  // 依「下一拍對手真實接球位置」重建精準 3D 反彈球路
  const shots = hitEvents.map((hit, k) => {
    const nextHit = hitEvents[k + 1];
    let bounce = null;
    if (nextHit && nextHit.hitter !== hit.hitter && nextHit.t - hit.t <= 3.6) {
      bounce = nextHit.fromPos;
    } else {
      const look = findNearestFrame(hit.t + 0.9);
      bounce = hit.hitter === 1 ? look?.p2 : look?.p1;
    }

    const from = hit.fromPos;
    const target = bounce || { x: from.x < 50 ? 14 : 86, y: 132 };
    const isServe = k === 0 && from.y >= 80 && from.y <= 118 && (from.x <= 32 || from.x >= 68);

    let shotType = 'Drive';
    let wallZ = 1.9;
    if (isServe) {
      shotType = 'Serve';
      wallZ = 2.85;
    } else if (target.y < 52) {
      shotType = 'Drop';
      wallZ = 0.85;
    } else if (Math.abs(from.x - target.x) > 34) {
      shotType = 'Cross-Court';
      wallZ = 2.15;
    } else if (from.y >= 52 && from.y <= 92) {
      shotType = 'Volley';
      wallZ = 1.45;
    } else if (target.y > 125 && nextHit && nextHit.t - hit.t >= 1.8) {
      shotType = 'Lob';
      wallZ = 3.5;
    }

    const dy1 = Math.max(1, from.y - 2);
    const dy2 = Math.max(1, target.y - 2);
    const wallX = Math.max(6, Math.min(94, (from.x * dy2 + target.x * dy1) / (dy1 + dy2)));

    return {
      id: `v2_${k}_${Math.round(hit.t * 100)}`,
      t: hit.t,
      endT: nextHit ? Math.min(hit.t + 1.8, nextHit.t) : hit.t + 1.6,
      hitter: hit.hitter,
      shotType,
      from: { x: from.x, y: from.y, z: shotType === 'Volley' ? 1.35 : 0.95 },
      wall: { x: wallX, y: 2, z: wallZ },
      bounce: { x: target.x, y: target.y, z: 0.06 },
    };
  });

  return { frames, shots, hitSource };
}

export { matchPlayersWithJerseyColor };
