// src/features/tactics/aiEngine.js — 擬真壁球實戰模擬引擎（體力消耗、重心失衡落點誤差、反應計時、對手預判截擊與 3 大真實球風）

import { T_POINT, buildAutoBallWaypoints } from './patterns';

export const AI_ARCHETYPES = {
  retriever: {
    id: 'retriever',
    label: '磨王防守型',
    en: 'The Retriever',
    speed: 1.18,
    staminaDrain: 0.65,
    volleyAggression: 0.35,
    deception: 0.25,
    reach: 96,
    tinRate: 0.03,
    scoutTip: '體力極佳、救球覆蓋超大，很難一拍打死；必須用「多拍調動＋前場緊貼放短」耗光他重心！',
  },
  hunter: {
    id: 'hunter',
    label: '截擊搶攻型',
    en: 'Volley Hunter',
    speed: 1.05,
    staminaDrain: 1.0,
    volleyAggression: 0.85,
    deception: 0.4,
    reach: 82,
    tinRate: 0.08,
    scoutTip: '死守 T 點前壓！只要你回球偏中路或連續打同一邊，他會立刻提前預判空中截擊；破解法：高吊球過頭壓後牆！',
  },
  trickster: {
    id: 'trickster',
    label: '假動作詭變型',
    en: 'Deception Artist',
    speed: 0.96,
    staminaDrain: 1.15,
    volleyAggression: 0.58,
    deception: 0.88,
    reach: 78,
    tinRate: 0.11,
    scoutTip: '在前場極具威脅、愛打停頓反推與進攻 Boast；破解法：用貼牆深直線把他鎖死在後場，別給他前場空間！',
  },
};

export const DUEL_SHOT_CHOICES = [
  { id: 'drive', label: '貼牆直線', keyHint: '1', animMs: 680, hint: '快節奏壓後場、耗對手體力' },
  { id: 'crosscourt', label: '深斜線', keyHint: '2', animMs: 740, hint: '拉開對角空檔，小心偏中被截擊' },
  { id: 'drop', label: '前場放短', keyHint: '3', animMs: 780, hint: '對手失衡或退後時殺招；自己失衡易下網' },
  { id: 'boast', label: '側牆 Boast', keyHint: '4', animMs: 820, hint: '受迫救球或突襲前場對角' },
  { id: 'lob', label: '高吊球 Lob', keyHint: '5', animMs: 1280, hint: '拖慢節奏、回滿 T 點與喘氣回體力' },
];

export function computeWallTightness(x = 50) {
  const distFromCenter = Math.abs(x - 50);
  return Math.max(0, Math.min(1, +(distFromCenter / 42).toFixed(2)));
}

/**
 * 依據跑動距離、體力與反應時間計算擊球當下的重心狀態
 */
export function computeBalanceState({ sprintDist = 0, stamina = 100, reactionRatio = 0.5 }) {
  // reactionRatio: 0 = 提早搶點到位，1 = 壓線勉強撈球
  const stress = sprintDist * 0.45 + (100 - stamina) * 0.45 + reactionRatio * 36;
  if (stress >= 62) return { state: 'off_balance', label: '重心失衡', scatter: 16 };
  if (stress >= 38) return { state: 'stretched', label: '飛身勉強救球', scatter: 8 };
  return { state: 'stable', label: '重心穩健', scatter: 2 };
}

/**
 * 模擬真實落點誤差（受體力、失衡與壓線反應影響，不再百發百中）
 */
export function applyRealisticScatter(target, scatter = 2, rng = Math.random) {
  if (scatter <= 0) return { x: target.x, y: target.y };
  const dx = (rng() * 2 - 1) * scatter;
  const dy = (rng() * 2 - 1) * scatter * 0.85;
  return {
    x: Math.max(6, Math.min(94, Math.round(target.x + dx))),
    y: Math.max(12, Math.min(146, Math.round(target.y + dy))),
  };
}

/**
 * 評估玩家在真實壓迫下的擊球：包含體力消耗、重心失衡誤差、AI 讀習慣預判截擊、以及多拍施壓累積
 */
export function evaluatePlayerShot({
  from,
  target,
  oppPos,
  shotType = 'drive',
  archetypeId = 'hunter',
  playerStamina = 100,
  aiStamina = 100,
  playerBalance = 'stable',
  reactionRatio = 0.4,
  recentPlayerZones = [],
  rng = Math.random,
}) {
  const arch = AI_ARCHETYPES[archetypeId] || AI_ARCHETYPES.hunter;
  const balanceInfo =
    playerBalance === 'off_balance'
      ? { state: 'off_balance', scatter: 16 }
      : playerBalance === 'stretched'
      ? { state: 'stretched', scatter: 8 }
      : computeBalanceState({ sprintDist: 10, stamina: playerStamina, reactionRatio });

  // 套用真實落點偏差（失衡或慢拍時球容易飄向中路變鬆球！）
  const actualTarget = applyRealisticScatter(target, balanceInfo.scatter, rng);
  const tightness = computeWallTightness(actualTarget.x);
  const isFront = actualTarget.y <= 52;
  const isDeep = actualTarget.y >= 114;
  const isPlayerDeep = from.y >= 110;
  const isLooseMiddle = tightness < 0.42 && actualTarget.y > 38 && actualTarget.y < 124;

  // 檢查是否重複打同一邊（對手會讀你的習慣並提前預判！）
  const side = actualTarget.x < 50 ? 'L' : 'R';
  const isPredictable = recentPlayerZones.length >= 2 && recentPlayerZones.slice(-2).every((z) => z === side);

  // 1. 下網失誤（TIN）機率：失衡強放短球、壓線勉強進攻風險飆升
  let tinProb = 0.015;
  if (shotType === 'drop' && isPlayerDeep) tinProb += 0.28;
  if (shotType === 'drop' && balanceInfo.state === 'off_balance') tinProb += 0.34;
  if (balanceInfo.state === 'off_balance' && shotType !== 'lob' && shotType !== 'boast') tinProb += 0.14;
  if (reactionRatio >= 0.92) tinProb += 0.16;

  if (rng() < tinProb) {
    return {
      outcome: 'player_error',
      quality: 12,
      tightness,
      actualTarget,
      isLooseMiddle: false,
      isIntercepted: false,
      playerStaminaNext: Math.max(10, playerStamina - 8),
      aiStaminaNext: Math.min(100, aiStamina + 6),
      feedback:
        balanceInfo.state === 'off_balance'
          ? '💥 失衡強打下網 (TIN)！重心不穩時切忌硬放短球或硬殺，應改用「高吊球 Lob」或「側牆 Boast」爭取回位時間！'
          : '💥 球撞到紅色 Tin 板失誤！從後場強放短球容錯率極低，先壓深直線逼出機會球再進攻！',
      ballPath: [from, { x: Math.round((from.x + actualTarget.x) / 2), y: 4 }, { x: actualTarget.x, y: 24 }],
      p1End: from,
      p2End: oppPos,
    };
  }

  // 2. 計算球質與跑動消耗
  const oppSprint = Math.hypot(actualTarget.x - oppPos.x, actualTarget.y - oppPos.y);
  const p1End =
    shotType === 'lob'
      ? { x: T_POINT.x, y: T_POINT.y }
      : shotType === 'drop'
      ? { x: 48, y: 74 }
      : { x: Math.round(T_POINT.x + (from.x < 50 ? -4 : 4)), y: T_POINT.y };

  const playerRecoveryDist = Math.hypot(p1End.x - from.x, p1End.y - from.y);
  const playerStaminaNext = Math.max(
    12,
    Math.min(100, Math.round(playerStamina - playerRecoveryDist * 0.12 + (shotType === 'lob' ? 10 : 0)))
  );
  const aiStaminaNext = Math.max(
    10,
    Math.min(100, Math.round(aiStamina - oppSprint * 0.16 * arch.staminaDrain))
  );

  let quality = 44 + tightness * 28 + Math.min(24, oppSprint * 0.22);
  if ((shotType === 'drive' || shotType === 'lob') && isDeep) quality += 10;
  if (shotType === 'drop' && isFront && oppPos.y >= 95) quality += 16;
  if (isLooseMiddle) quality -= 30;
  if (isPredictable) quality -= 14;
  quality = Math.max(10, Math.min(100, Math.round(quality)));

  const ballPath = buildAutoBallWaypoints(from, actualTarget, shotType);

  // 3. 檢查對手是否「提前預判空中截擊（Volley Interception）」
  const canIntercept =
    (isLooseMiddle || isPredictable) &&
    shotType !== 'lob' &&
    Math.hypot(oppPos.x - T_POINT.x, oppPos.y - T_POINT.y) < 36 &&
    rng() < arch.volleyAggression;

  if (canIntercept) {
    const interceptPt = {
      x: Math.round(actualTarget.x * 0.55 + oppPos.x * 0.45),
      y: Math.max(46, Math.min(92, Math.round(actualTarget.y * 0.5 + 34))),
    };
    return {
      outcome: 'continue',
      quality: Math.min(quality, 35),
      tightness,
      actualTarget: interceptPt,
      isLooseMiddle: true,
      isIntercepted: true,
      playerStaminaNext,
      aiStaminaNext,
      aiBalanceNext: 'stable',
      feedback: isPredictable
        ? `⚡ 被對手看穿球路！你連續打向同一側，${arch.label}直接提前跨步「空中截擊」！`
        : `⚠️ 球飄向中路鬆球！${arch.label}不等球落地，直接從 T 點搶前「空中截擊」！`,
      ballPath: [from, ballPath[1], interceptPt],
      p1End,
      p2End: interceptPt,
    };
  }

  // 4. 判斷致勝球（真實壁球必須對手「跑距夠遠＋體力下降或角度極貼牆」才能直接打死）
  const effectiveReach = arch.reach * (0.68 + (aiStamina / 100) * 0.35);
  const isCleanWinner =
    !isLooseMiddle &&
    !isPredictable &&
    tightness >= 0.68 &&
    oppSprint >= effectiveReach &&
    (isFront || isDeep);

  if (isCleanWinner) {
    return {
      outcome: 'player_winner',
      quality: Math.max(93, quality),
      tightness,
      actualTarget,
      isLooseMiddle: false,
      isIntercepted: false,
      playerStaminaNext,
      aiStaminaNext,
      feedback: `🔥 壓垮防線致勝球 (WINNER)！對手體力見底（${aiStamina}%）且被拉出 ${Math.round(oppSprint)} 單位大空檔，徹底救不到！`,
      ballPath,
      p1End,
      p2End: {
        x: Math.round(oppPos.x + (actualTarget.x - oppPos.x) * 0.58),
        y: Math.round(oppPos.y + (actualTarget.y - oppPos.y) * 0.58),
      },
    };
  }

  const aiBal = computeBalanceState({ sprintDist: oppSprint, stamina: aiStaminaNext, reactionRatio: 0.45 });
  const feedback =
    aiBal.state === 'off_balance'
      ? `💪 漂亮施壓！把 ${arch.label} 拉到重心失衡（體力 ${aiStaminaNext}%），他這拍只能勉強救球，準備抓機會球！`
      : balanceInfo.state === 'off_balance'
      ? '😮‍💨 失衡中勉強救回，球路略有偏移，快搶回 T 點準備下一拍！'
      : '✅ 紮實貼牆球！持續壓迫並注意變化左右節奏！';

  return {
    outcome: 'continue',
    quality,
    tightness,
    actualTarget,
    isLooseMiddle,
    isIntercepted: false,
    playerStaminaNext,
    aiStaminaNext,
    aiBalanceNext: aiBal.state,
    feedback,
    ballPath,
    p1End,
    p2End: actualTarget,
  };
}

/**
 * 依據 3 大真實球風 + 當前體力／重心狀態，決定 AI 的擬真反擊
 */
export function chooseAiReply({
  aiPos,
  playerPos,
  incomingQuality = 60,
  isLooseIncoming = false,
  isIntercepted = false,
  archetypeId = 'hunter',
  aiStamina = 100,
  aiBalance = 'stable',
  playerStamina = 100,
  rng = Math.random,
}) {
  const arch = AI_ARCHETYPES[archetypeId] || AI_ARCHETYPES.hunter;

  // 1. AI 失衡或體力過低時，真實出現受迫失誤（TIN）或勉強回出鬆球
  const aiTinProb = arch.tinRate + (aiBalance === 'off_balance' ? 0.18 : 0) + (aiStamina < 30 ? 0.14 : 0);
  if (incomingQuality >= 78 && rng() < aiTinProb) {
    return {
      outcome: 'ai_error',
      shotType: 'boast',
      shotName: `${arch.label} 失衡救球下網 (TIN)`,
      animMs: 750,
      feedback: `🎯 持續多拍壓迫奏效！${arch.label} 體力耗損且重心失衡，救球直接撞板下網！`,
      ballPath: [aiPos, { x: aiPos.x < 50 ? 6 : 94, y: 4 }, { x: 50, y: 26 }],
      p1End: playerPos,
      p2End: aiPos,
      playerBalanceNext: 'stable',
      target: { x: 50, y: 26 },
    };
  }

  // 2. AI 空中截擊或抓到玩家鬆球 → 致命反殺或極度施壓！
  if (isLooseIncoming || isIntercepted) {
    const attackLeft = playerPos.x >= 50;
    const target = attackLeft ? { x: 10, y: 24 } : { x: 90, y: 24 };
    const shotType = arch.id === 'trickster' && rng() < 0.5 ? 'drive' : 'drop';
    const finalTarget = shotType === 'drive' ? { x: attackLeft ? 10 : 90, y: 140 } : target;
    const distPlayer = Math.hypot(finalTarget.x - playerPos.x, finalTarget.y - playerPos.y);

    if ((isIntercepted || distPlayer >= 60 || playerStamina < 45) && rng() < arch.volleyAggression + 0.15) {
      return {
        outcome: 'ai_winner',
        shotType: shotType === 'drop' ? 'kill' : 'volley',
        shotName: isIntercepted ? `${arch.label} 預判截擊絕殺！` : `${arch.label} 懲罰鬆球一拍致勝！`,
        animMs: 650,
        feedback: `💀 被 ${arch.label} 抓到鬆球一拍反殺！真實比賽中球一旦飄進中路，幾乎沒有補救機會。`,
        ballPath: buildAutoBallWaypoints(aiPos, finalTarget, shotType),
        p1End: {
          x: Math.round(playerPos.x + (finalTarget.x - playerPos.x) * 0.48),
          y: Math.round(playerPos.y + (finalTarget.y - playerPos.y) * 0.48),
        },
        p2End: { x: 50, y: 76 },
        playerBalanceNext: 'off_balance',
        target: finalTarget,
      };
    }

    return {
      outcome: 'continue',
      shotType,
      shotName: `${arch.label} 強攻壓迫！`,
      animMs: 680,
      feedback: '🔥 對手正在搶攻！你有 3.5 秒內必須決定要高吊解圍還是反放短！',
      ballPath: buildAutoBallWaypoints(aiPos, finalTarget, shotType),
      p1End: finalTarget,
      p2End: { x: 50, y: 78 },
      playerBalanceNext: distPlayer > 50 ? 'off_balance' : 'stretched',
      target: finalTarget,
    };
  }

  // 3. AI 自己重心失衡 → 真實回出「偏中路鬆球」或「高吊／Boast 救命球」（獎勵玩家多拍拉扯！）
  if (aiBalance === 'off_balance') {
    const giveOpportunity = rng() < 0.55;
    const target = giveOpportunity
      ? { x: 42 + Math.round(rng() * 16), y: 74 } // 真正的機會球！
      : { x: aiPos.x < 50 ? 86 : 14, y: 130 };
    const shotType = giveOpportunity ? 'boast' : 'lob';
    return {
      outcome: 'continue',
      shotType,
      shotName: giveOpportunity ? `${arch.label} 勉強救球回出鬆球！` : `${arch.label} 高吊球喘息回位`,
      animMs: shotType === 'lob' ? 1220 : 840,
      feedback: giveOpportunity
        ? '⚡ 機會球出現！對手失衡救球飄到中前場，快趁他還沒回 T 一拍打穿對角死角！'
        : '對手用高吊球拖慢節奏回 T，趁高點截擊或壓深直線繼續消耗他體力！',
      ballPath: buildAutoBallWaypoints(aiPos, target, shotType),
      p1End: target,
      p2End: { x: 50, y: 92 },
      playerBalanceNext: 'stable',
      target,
    };
  }

  // 4. 依 3 種真實球風選擇代表性反擊球路
  const goRight = playerPos.x < 50;
  let shotType = 'drive';
  let target = { x: goRight ? 89 : 11, y: 134 };
  let shotName = `${arch.label} 貼牆深直線`;

  if (arch.id === 'retriever') {
    const useLob = rng() < 0.45;
    shotType = useLob ? 'lob' : 'drive';
    target = { x: goRight ? 89 : 11, y: 138 };
    shotName = useLob ? '磨王高弧度深吊球' : '磨王高穩定貼牆直線';
  } else if (arch.id === 'trickster') {
    const useDrop = rng() < 0.55;
    shotType = useDrop ? 'drop' : 'boast';
    target = { x: goRight ? 88 : 12, y: 28 };
    shotName = useDrop ? '詭變停頓前場放短！' : '詭變進攻側牆 Boast！';
  } else {
    // hunter
    const useDrop = playerPos.y > 102 && rng() < 0.5;
    shotType = useDrop ? 'drop' : 'crosscourt';
    target = useDrop ? { x: goRight ? 88 : 12, y: 28 } : { x: goRight ? 90 : 10, y: 128 };
    shotName = useDrop ? '截擊手快節奏前場放短' : '截擊手平快深斜線壓迫';
  }

  const playerSprint = Math.hypot(target.x - playerPos.x, target.y - playerPos.y);
  const pBal = computeBalanceState({ sprintDist: playerSprint, stamina: playerStamina, reactionRatio: 0.4 });

  return {
    outcome: 'continue',
    shotType,
    shotName,
    animMs: shotType === 'lob' ? 1220 : 700,
    feedback:
      pBal.state === 'off_balance'
        ? `⚠️ ${shotName} 把你拉出大空檔！你現在「重心失衡」，建議用高吊球或 Boast 穩住節奏！`
        : `${shotName}！把握 3.5 秒反應時間，選好球路反擊！`,
    ballPath: buildAutoBallWaypoints(aiPos, target, shotType),
    p1End: target,
    p2End: { x: 50, y: 83 },
    playerBalanceNext: pBal.state,
    target,
  };
}

export function gradeDuelPerformance({ playerScore, aiScore, winners, looseBalls, errors }) {
  const won = playerScore > aiScore;
  if (won && looseBalls <= 1 && errors <= 1) {
    return { grade: 'S', title: 'PSA 職業級實戰頭腦', color: 'text-amber-400' };
  }
  if (won) {
    return { grade: 'A', title: '校隊控場主力', color: 'text-emerald-400' };
  }
  if (winners >= 2) {
    return { grade: 'B', title: '進攻潛力新星', color: 'text-blue-400' };
  }
  return { grade: 'C', title: '實戰磨練中（多用深直線＋高吊球控 T！）', color: 'text-slate-300' };
}
