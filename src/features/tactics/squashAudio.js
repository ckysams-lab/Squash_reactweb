// src/features/tactics/squashAudio.js — 零外部音檔 Web Audio 擬真壁球場館音效合成引擎
// 即時合成：球拍擊球 (Thwack)、玻璃前牆回音 (Wall Pop)、地板彈跳 (Bounce)、Tin 金屬聲 (Tin Clank)、致勝提示音

let audioCtx = null;

function getAudioContext() {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    try {
      audioCtx = new Ctx();
    } catch {
      return null;
    }
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

/** 球拍擊球聲（清脆拍線震動 + 短促低頻爆發） */
export function playRacketStrike(shotType = 'drive') {
  const ctx = getAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime;
  const isSoft = shotType === 'drop' || shotType === 'lob';
  const isHard = shotType === 'kill' || shotType === 'volley';

  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(isHard ? 260 : isSoft ? 175 : 220, now);
  osc.frequency.exponentialRampToValueAtTime(68, now + 0.065);

  gain.gain.setValueAtTime(isSoft ? 0.14 : isHard ? 0.3 : 0.22, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.08);
}

/** 玻璃前牆撞擊聲（壁球場獨有的空心清脆迴響） */
export function playWallImpact(shotType = 'drive') {
  const ctx = getAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime;
  const isSoft = shotType === 'drop';
  const isHard = shotType === 'kill' || shotType === 'volley';

  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(isHard ? 440 : isSoft ? 310 : 370, now);
  osc.frequency.exponentialRampToValueAtTime(115, now + 0.09);

  gain.gain.setValueAtTime(isSoft ? 0.12 : isHard ? 0.28 : 0.2, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.12);
}

/** 地板第一落點輕響 */
export function playFloorBounce() {
  const ctx = getAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime;

  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(160, now);
  osc.frequency.exponentialRampToValueAtTime(70, now + 0.045);

  gain.gain.setValueAtTime(0.11, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.06);
}

/** 撞擊紅色 Tin 板金屬悶響（下網失誤） */
export function playTinClank() {
  const ctx = getAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime;

  [195, 293, 412].forEach((freq, idx) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = idx === 0 ? 'sawtooth' : 'square';
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.65, now + 0.24);

    gain.gain.setValueAtTime(0.11 / (idx + 1), now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.28);
  });
}

/** 致勝得分清亮和弦 */
export function playWinnerChime() {
  const ctx = getAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime;

  [523.25, 659.25, 783.99].forEach((freq, idx) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    const start = now + idx * 0.055;
    osc.frequency.setValueAtTime(freq, start);
    gain.gain.setValueAtTime(0.12, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.24);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + 0.26);
  });
}

/** 依球路類型回傳真實 PSA 參考擊球初速 (km/h) */
export function estimateShotSpeedKmh(shotType = 'drive') {
  const map = {
    kill: 218,
    volley: 192,
    drive: 176,
    crosscourt: 168,
    serve: 158,
    boast: 134,
    lob: 88,
    drop: 64,
    tin: 142,
  };
  return map[shotType] || 165;
}
