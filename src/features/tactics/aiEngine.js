// src/features/tactics/aiEngine.js — 壁球人機戰術對弈 AI 大腦引擎（球質評分、鬆球懲罰、AI 智慧反擊）

import { T_POINT, buildAutoBallWaypoints } from './patterns';

export const AI_DIFFICULTIES = {
  beginner: { id: 'beginner', label: '新手 AI', reach: 64, punishRate: 0.35, errorRate: 0.16, desc: '節奏適中，偶爾回出鬆球讓你練習搶攻' },
  club: { id: 'club', label: '校隊主力 AI', reach: 78, punishRate: 0.72, errorRate: 0.06, desc: '穩健控 T，會懲罰偏中路的鬆球' },
  psa: { id: 'psa', label: 'PSA 職業 AI', reach: 92, punishRate: 0.95, errorRate: 0.02, desc: '極致壓迫與截擊反殺，考驗真功夫' },
};

export const DUEL_SHOT_CHOICES = [
  { id: 'drive', label: '貼牆直線', hint: '高穩定壓後場、搶 T 首選' },
  { id: 'crosscourt', label: '深斜線', hint: '大角度調動對手左右奔跑' },
  { id: 'drop', label: '前場放短', hint: '對手在後場時一拍致勝，後場強放易下網' },
  { id: 'boast', label: '側牆 Boast', hint: '救球脫困或對手退太深時突襲前場' },
  { id: 'lob', label: '高吊球 Lob', hint: '拖慢節奏、奪回 T 點的神技' },
];

/**
 * 計算擊球落點的「貼牆度」（0 = 正中路大鬆球，1 = 緊貼左右側牆）
 */
export function computeWallTightness(x = 50) {
  const distFromCenter = Math.abs(x - 50); // 0..50
  return Math.max(0, Math.min(1, +(distFromCenter / 42).toFixed(2)));
}

/**
 * 評估玩家（藍方 A）點擊落點與球路的實戰品質，並決定此拍是否致勝、失誤或繼續回合
 */
export function evaluatePlayerShot({
  from,
  target,
  oppPos,
  shotType = 'drive',
  difficulty = 'club',
  rng = Math.random,
}) {
  const diff = AI_DIFFICULTIES[difficulty] || AI_DIFFICULTIES.club;
  const tightness = computeWallTightness(target.x);
  const oppDistToTarget = Math.hypot(target.x - oppPos.x, target.y - oppPos.y);
  const isDeepTarget = target.y >= 115;
  const isFrontTarget = target.y <= 52;
  const isPlayerDeep = from.y >= 112;
  const isLooseMiddle = tightness < 0.38 && target.y > 42 && target.y < 122;

  // 1. 計算下網失誤風險（從深後場硬放短球或殺球風險較高）
  let tinRisk = 0.02;
  if (shotType === 'drop' && isPlayerDeep) tinRisk = 0.34;
  else if (shotType === 'drop' && tightness > 0.85) tinRisk = 0.08;
  else if (shotType === 'boast' && !isFrontTarget) tinRisk = 0.14;

  if (rng() < tinRisk) {
    return {
      outcome: 'player_error',
      quality: 15,
      tightness,
      isLooseMiddle: false,
      feedback: '💥 下網失誤 (TIN)！從深後場或受壓位置強行放短風險極高，建議先用深直線或高吊球奪回 T 點！',
      ballPath: [from, { x: Math.round((from.x + target.x) / 2), y: 4 }, { x: target.x, y: Math.min(40, target.y) }],
      p1End: { x: from.x, y: from.y },
      p2End: oppPos,
    };
  }

  // 2. 計算綜合球質分數 (0..100)
  let quality = 45;
  quality += tightness * 26;
  quality += Math.min(28, oppDistToTarget * 0.24);
  if ((shotType === 'drive' || shotType === 'lob') && isDeepTarget) quality += 12;
  if (shotType === 'drop' && isFrontTarget && oppPos.y >= 92) quality += 16;
  if (shotType === 'boast' && isFrontTarget && oppPos.y >= 98) quality += 12;
  if (isLooseMiddle) quality -= 28;
  quality = Math.max(10, Math.min(100, Math.round(quality)));

  // 玩家擊球後的回 T 跑位（若打高吊或深球回 T 較完整；若打短球稍靠前）
  const p1End =
    shotType === 'drop'
      ? { x: 48, y: 74 }
      : shotType === 'lob'
      ? { x: T_POINT.x, y: T_POINT.y }
      : { x: Math.round(T_POINT.x + (from.x < 50 ? -3 : 3)), y: T_POINT.y };

  const ballPath = buildAutoBallWaypoints(from, target, shotType);

  // 3. 判斷是否直接打出致勝球（對手無法在兩跳前到達）
  const winnerThreshold = diff.reach + (isFrontTarget ? 10 : 18);
  const isCleanWinner =
    !isLooseMiddle &&
    tightness >= 0.62 &&
    oppDistToTarget >= winnerThreshold &&
    (isFrontTarget || isDeepTarget);

  if (isCleanWinner) {
    return {
      outcome: 'player_winner',
      quality: Math.max(92, quality),
      tightness,
      isLooseMiddle: false,
      feedback: `🔥 漂亮致勝球 (WINNER)！緊貼側牆打穿對手 ${Math.round(oppDistToTarget)} 單位大空檔，AI 完全救不到！`,
      ballPath,
      p1End,
      p2End: {
        x: Math.round(oppPos.x + (target.x - oppPos.x) * 0.62),
        y: Math.round(oppPos.y + (target.y - oppPos.y) * 0.62),
      },
    };
  }

  // 回合繼續：AI 衝向落點準備反擊
  const feedback = isLooseMiddle
    ? '⚠️ 危險鬆球！落點太偏中路，小心 AI 搶佔 T 點直接反殺！'
    : quality >= 75
    ? '✅ 高品質貼牆球！成功拉扯對手並奪回 T 點優勢！'
    : '👍 穩定過渡球，持續保持貼牆與回 T 節奏！';

  return {
    outcome: 'continue',
    quality,
    tightness,
    isLooseMiddle,
    feedback,
    ballPath,
    p1End,
    p2End: { x: target.x, y: target.y },
  };
}

/**
 * AI（紅方 B）根據當前站位、玩家站位與來球品質，計算最合理的戰術反擊
 */
export function chooseAiReply({
  aiPos,
  playerPos,
  incomingQuality = 60,
  isLooseIncoming = false,
  difficulty = 'club',
  rng = Math.random,
}) {
  const diff = AI_DIFFICULTIES[difficulty] || AI_DIFFICULTIES.club;

  // 若玩家打出極高品質壓迫球，新手/校隊 AI 有機會失誤下網
  if (incomingQuality >= 84 && rng() < diff.errorRate * 2.2) {
    return {
      outcome: 'ai_error',
      shotType: 'boast',
      shotName: 'AI 受壓救球下網 (TIN)',
      feedback: '🎯 你的高壓球路逼出 AI 失誤下網！藍方拿下一分！',
      ballPath: [aiPos, { x: aiPos.x < 50 ? 6 : 94, y: 4 }, { x: 50, y: 28 }],
      p1End: playerPos,
      p2End: aiPos,
      target: { x: 50, y: 28 },
    };
  }

  // 1. 玩家給出中路鬆球 → AI 依難度發動致命反殺！
  if (isLooseIncoming && rng() < diff.punishRate) {
    const attackFrontLeft = playerPos.x >= 50;
    const target = attackFrontLeft ? { x: 11, y: 24 } : { x: 89, y: 24 };
    const shotType = playerPos.y > 76 ? 'drop' : 'kill';
    const ballPath = buildAutoBallWaypoints(aiPos, target, shotType);
    const distPlayer = Math.hypot(target.x - playerPos.x, target.y - playerPos.y);

    if (distPlayer >= 54 || difficulty === 'psa') {
      return {
        outcome: 'ai_winner',
        shotType,
        shotName: shotType === 'drop' ? 'AI 截擊緊貼放短絕殺' : 'AI 中場重砲 Kill',
        feedback: '💀 遭到 AI 反殺！因為上一拍回球太偏中路（鬆球），AI 直接在 T 點一拍終結回合！',
        ballPath,
        p1End: {
          x: Math.round(playerPos.x + (target.x - playerPos.x) * 0.55),
          y: Math.round(playerPos.y + (target.y - playerPos.y) * 0.55),
        },
        p2End: { x: 50, y: 76 },
        target,
      };
    }

    return {
      outcome: 'continue',
      shotType,
      shotName: 'AI 趁鬆球壓迫前場',
      feedback: '⚡ AI 抓住你的鬆球發動前場進攻，快想辦法高吊解圍或反放短！',
      ballPath,
      p1End: { x: target.x, y: target.y },
      p2End: { x: 50, y: 78 },
      target,
    };
  }

  // 2. AI 被壓在深角受迫 → 打出高吊球或防守 Boast 爭取回 T
  if (aiPos.y >= 122 && incomingQuality >= 74) {
    const useLob = rng() > 0.4;
    const target = useLob
      ? { x: aiPos.x < 50 ? 88 : 12, y: 134 }
      : { x: aiPos.x < 50 ? 82 : 18, y: 38 };
    const shotType = useLob ? 'lob' : 'boast';
    return {
      outcome: 'continue',
      shotType,
      shotName: useLob ? 'AI 高吊解圍至後角' : 'AI 二牆側牆 Boast 救球',
      feedback: useLob
        ? 'AI 被你壓在後角，打出高吊球拖慢節奏回 T。輪到你組織下一拍進攻！'
        : 'AI 被迫打出防守側牆 Boast！快衝上前場打穿他身後的空檔！',
      ballPath: buildAutoBallWaypoints(aiPos, target, shotType),
      p1End: { x: target.x, y: target.y },
      p2End: { x: 50, y: 88 },
      target,
    };
  }

  // 3. 一般相持局面：AI 找離玩家最遠的角落打貼牆深直線或斜線
  const goRight = playerPos.x < 50;
  const isPlayerBack = playerPos.y > 105;
  let shotType = 'drive';
  let target;

  if (isPlayerBack && rng() < 0.45) {
    shotType = 'drop';
    target = { x: goRight ? 88 : 12, y: 30 };
  } else if (difficulty === 'beginner' && rng() < 0.35) {
    // 新手 AI 偶爾回出偏中路鬆球給學員練習抓機會
    shotType = 'crosscourt';
    target = { x: 46 + Math.round((rng() - 0.5) * 16), y: 78 };
  } else {
    shotType = rng() < 0.55 ? 'drive' : 'crosscourt';
    target = { x: goRight ? 89 : 11, y: 132 };
  }

  return {
    outcome: 'continue',
    shotType,
    shotName:
      shotType === 'drop'
        ? 'AI 前場放短調動'
        : shotType === 'drive'
        ? 'AI 貼牆深直線壓迫'
        : 'AI 對角斜線調動',
    feedback:
      target.x > 34 && target.x < 66
        ? '💡 機會來了！AI 回了一記偏中路鬆球，快抓緊機會打空檔得分！'
        : '輪到你反擊！選擇球路並點擊球場目標落點。',
    ballPath: buildAutoBallWaypoints(aiPos, target, shotType),
    p1End: { x: target.x, y: target.y },
    p2End: { x: 50, y: 84 },
    target,
  };
}

/**
 * 計算整場 5 分制人機對弈的戰術 IQ 評級
 */
export function gradeDuelPerformance({ playerScore, aiScore, winners, looseBalls, errors }) {
  const won = playerScore > aiScore;
  if (won && looseBalls <= 1 && errors <= 1) {
    return { grade: 'S', title: 'PSA 戰術大師', color: 'text-amber-400' };
  }
  if (won) {
    return { grade: 'A', title: '校隊控場主力', color: 'text-emerald-400' };
  }
  if (winners >= 2) {
    return { grade: 'B', title: '進攻潛力新星', color: 'text-blue-400' };
  }
  return { grade: 'C', title: '戰術見習生（多打貼牆深球！）', color: 'text-slate-300' };
}
