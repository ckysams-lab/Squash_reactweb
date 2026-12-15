// src/features/tactics/patterns.js — WSF 國際標準壁球場座標系統、8 套 PSA 職業經典球路庫與 60fps 動畫插值引擎

// WSF 標準球場比例：寬 6.4m × 長 9.75m → 座標空間 100 × 152
export const COURT_W = 100;
export const COURT_H = 152;
export const SHORT_LINE_Y = 85;
export const T_POINT = { x: 50, y: 85 };

export const SHOT_STYLE_META = {
  drive: { label: '貼牆直線 Drive', color: '#38bdf8', arc: 0.25 },
  crosscourt: { label: '深斜線 Cross-Court', color: '#818cf8', arc: 0.35 },
  drop: { label: '前場放短 Drop', color: '#34d399', arc: 0.15 },
  boast: { label: '側牆球 Boast', color: '#f472b6', arc: 0.2 },
  lob: { label: '高吊球 Lob', color: '#fbbf24', arc: 0.85 },
  volley: { label: '高壓截擊 Volley', color: '#fb7185', arc: 0.18 },
  kill: { label: '絕殺平擊 Kill', color: '#f97316', arc: 0.1 },
};

/**
 * 依起點、目標落點與球路類型，自動計算包含前牆／側牆反彈點的真實壁球飛行路徑
 */
export function buildAutoBallWaypoints(from, to, shotType = 'drive') {
  const start = { x: Number(from?.x ?? 50), y: Number(from?.y ?? 85) };
  const end = { x: Number(to?.x ?? 12), y: Number(to?.y ?? 135) };

  if (shotType === 'boast') {
    // 2-Wall Boast：先打向同側或對側牆，再彈前牆，最後落向前場對角
    const sideWallX = start.x < 50 ? 2 : 98;
    const sideWallY = Math.max(22, Math.min(120, start.y - 26));
    const frontWallX = start.x < 50 ? Math.min(82, Math.max(55, end.x)) : Math.max(18, Math.min(45, end.x));
    return [start, { x: sideWallX, y: sideWallY }, { x: frontWallX, y: 2 }, end];
  }

  // 直線 / 斜線 / 放短 / 高吊 / 截擊：擊向前牆 (y = 2) 後反彈至落點
  let frontX;
  if (shotType === 'drive' || shotType === 'drop') {
    frontX = (start.x + end.x) / 2;
  } else {
    // 斜線與高吊：前牆擊球點偏中線，產生對角折射
    frontX = start.x * 0.35 + end.x * 0.65;
  }
  frontX = Math.max(6, Math.min(94, Math.round(frontX)));
  return [start, { x: frontX, y: 2 }, end];
}

/**
 * 8 套 PSA 職業巡迴賽經典戰術球路庫
 */
export const PSA_PRO_PATTERNS = [
  {
    id: 'psa-length-to-drop',
    title: '經典壓後場接放短',
    enTitle: 'Tight Length → Volley Drop',
    category: '基礎進攻',
    level: '初階～中階',
    summary: '壁球最核心的得分公式：先用緊貼側牆的深直線把對手鎖在後場，逼出回球過短後，立刻在 T 點截擊前場緊貼短球致勝。',
    initialP1: { x: 16, y: 118 },
    initialP2: { x: 52, y: 84 },
    quiz: {
      stepIndex: 2,
      question: '紅方被壓在後左角勉強打出偏中路鬆球，你正站在 T 點，下一拍職業選手會打向哪裡？',
      options: [
        { id: 'A', x: 11, y: 26, label: '前左緊貼放短', isCorrect: true, feedback: '答對了！紅方重心遠在後左角，高點截擊放短貼左牆直接得分！' },
        { id: 'B', x: 50, y: 95, label: '打回中路', isCorrect: false, feedback: '打回中路會讓對手輕鬆回到 T 點反擊，浪費了絕佳進攻機會。' },
        { id: 'C', x: 86, y: 132, label: '後右深斜線', isCorrect: false, feedback: '雖然安全，但讓對手有時間跑救，不如直接前左放短一拍致勝。' },
      ],
    },
    steps: [
      {
        hitter: 1,
        shotType: 'drive',
        shotName: '反手緊貼深直線',
        ballPath: [{ x: 16, y: 118 }, { x: 10, y: 2 }, { x: 11, y: 140 }],
        p1End: { x: 48, y: 84 },
        p2End: { x: 15, y: 138 },
        tip: '藍方打出貼左牆的深直線，球落於後左角死位，同時迅速搶回 T 點！',
      },
      {
        hitter: 2,
        shotType: 'crosscourt',
        shotName: '被動回球偏中路（鬆球）',
        ballPath: [{ x: 15, y: 138 }, { x: 34, y: 2 }, { x: 42, y: 78 }],
        p1End: { x: 40, y: 76 },
        p2End: { x: 32, y: 112 },
        tip: '紅方在後角受壓，回球高度與角度不夠深，球飛經 T 點附近形成絕佳截擊機會。',
      },
      {
        hitter: 1,
        shotType: 'drop',
        shotName: 'T 點截擊前左緊貼放短',
        ballPath: [{ x: 40, y: 76 }, { x: 10, y: 2 }, { x: 10, y: 28 }],
        p1End: { x: 46, y: 66 },
        p2End: { x: 24, y: 74 },
        tip: '藍方不等球落地直接高點截擊放短，球輕觸前牆後死貼左牆兩次落地得分！',
      },
    ],
  },
  {
    id: 'psa-lob-serve-volley',
    title: '高吊發球搶 T 截擊',
    enTitle: 'High Lob Serve & Volley Trap',
    category: '發球搶攻',
    level: '初階～進階',
    summary: '利用高弧度貼側牆發球破壞對手接發球節奏，直接佔領 T 點封鎖直線與斜線。',
    initialP1: { x: 78, y: 98 },
    initialP2: { x: 22, y: 122 },
    quiz: {
      stepIndex: 2,
      question: '紅方被迫打出二牆 Boast 救球，你搶先到達前右場，此時最大空檔在哪裡？',
      options: [
        { id: 'A', x: 88, y: 138, label: '後右深直線', isCorrect: true, feedback: '答對了！紅方正往中前場趕，強力貼右牆直線直接打穿他身後的大空檔！' },
        { id: 'B', x: 78, y: 36, label: '再放前右短球', isCorrect: false, feedback: '對手正在往前衝，放前右反而送到他拍前被反放短。' },
        { id: 'C', x: 50, y: 82, label: '平打中路', isCorrect: false, feedback: '平打中路直接送到對手懷裡，立刻喪失主動權。' },
      ],
    },
    steps: [
      {
        hitter: 1,
        shotType: 'lob',
        shotName: '右區高吊貼左牆發球',
        ballPath: [{ x: 78, y: 98 }, { x: 44, y: 2 }, { x: 10, y: 132 }],
        p1End: { x: 50, y: 84 },
        p2End: { x: 12, y: 132 },
        tip: '高弧度發球精準擦過左牆落入後角，迫使接發球方無法舒適發力，藍方立刻站穩 T 點。',
      },
      {
        hitter: 2,
        shotType: 'boast',
        shotName: '受壓防守側牆 Boast',
        ballPath: [{ x: 12, y: 132 }, { x: 2, y: 105 }, { x: 72, y: 2 }, { x: 78, y: 42 }],
        p1End: { x: 74, y: 44 },
        p2End: { x: 45, y: 92 },
        tip: '紅方被貼牆球困住，被迫擊出防守型二牆 Boast 救球。',
      },
      {
        hitter: 1,
        shotType: 'drive',
        shotName: '前場直線重壓空檔',
        ballPath: [{ x: 74, y: 44 }, { x: 88, y: 2 }, { x: 89, y: 142 }],
        p1End: { x: 52, y: 82 },
        p2End: { x: 78, y: 128 },
        tip: '藍方提前預判上前，一拍強力正手貼右牆直線直接打穿對手身後空檔！',
      },
    ],
  },
  {
    id: 'psa-boast-lob-recovery',
    title: '二牆側牆救球 → 挑高奪回 T 點',
    enTitle: '2-Wall Boast → Cross-Court Lob',
    category: '防守反擊',
    level: '中階～進階',
    summary: '陷入絕境時如何轉守為攻：先以二牆 Boast 脫困，再識破對手放短，用高弧度對角挑高球瞬間反奪 T 點主導權！',
    initialP1: { x: 14, y: 142 },
    initialP2: { x: 50, y: 82 },
    quiz: {
      stepIndex: 2,
      question: '你全力衝到前右角救起紅方的放短球，紅方正虎視眈眈守在 T 點，最佳解圍球路是？',
      options: [
        { id: 'A', x: 12, y: 138, label: '高吊對角後左', isCorrect: true, feedback: '答對了！高弧度對角挑高球越過對手頭頂落入後左死角，幫你爭取完整時間奪回 T 點！' },
        { id: 'B', x: 84, y: 34, label: '勉強反放短', isCorrect: false, feedback: '重心不穩時反放短極易下網（Tin），且紅方就在 T 點一步到位。' },
        { id: 'C', x: 52, y: 78, label: '平抽中場', isCorrect: false, feedback: '平抽高度太低會直接被守在 T 點的紅方截擊絕殺！' },
      ],
    },
    steps: [
      {
        hitter: 1,
        shotType: 'boast',
        shotName: '後左角二牆側牆脫困',
        ballPath: [{ x: 14, y: 142 }, { x: 2, y: 112 }, { x: 74, y: 2 }, { x: 80, y: 40 }],
        p1End: { x: 44, y: 96 },
        p2End: { x: 78, y: 40 },
        tip: '藍方在深後角無法直線回球，利用左側牆反彈前牆打出高容錯 Boast，爭取回中路時間。',
      },
      {
        hitter: 2,
        shotType: 'drop',
        shotName: '紅方順勢前場放短',
        ballPath: [{ x: 78, y: 40 }, { x: 88, y: 2 }, { x: 84, y: 30 }],
        p1End: { x: 80, y: 32 },
        p2End: { x: 52, y: 74 },
        tip: '紅方上前輕放前右短球，企圖調動藍方全場奔跑。',
      },
      {
        hitter: 1,
        shotType: 'lob',
        shotName: '前右角高弧度對角挑高球',
        ballPath: [{ x: 80, y: 32 }, { x: 38, y: 2 }, { x: 11, y: 140 }],
        p1End: { x: 50, y: 84 },
        p2End: { x: 18, y: 136 },
        tip: '藍方放慢節奏打出越過對手頭頂的高吊斜線，逼退紅方至後左角，成功反奪 T 點！',
      },
    ],
  },
  {
    id: 'psa-hold-and-flick',
    title: 'PSA 假動作停頓反推直線',
    enTitle: 'Deceptive Hold & Flick Drive',
    category: '進階欺騙',
    level: '進階～校隊主力',
    summary: '職業選手最常用的前場欺騙技：早早拉拍做出放短假動作，等對手重心啟動往前衝的瞬間，手腕彈推深直線穿越！',
    initialP1: { x: 22, y: 42 },
    initialP2: { x: 52, y: 78 },
    quiz: {
      stepIndex: 2,
      question: '紅方以為你要繼續放短，重心已經往前衝到前中場！停頓半拍後你該打向哪裡？',
      options: [
        { id: 'A', x: 11, y: 140, label: '彈推後左深直線', isCorrect: true, feedback: '漂亮！假動作騙出對手前衝重心後，手腕彈推貼左牆深直線直接穿越！' },
        { id: 'B', x: 16, y: 26, label: '繼續放短', isCorrect: false, feedback: '對手已經提前往前衝封網，繼續放短剛好正中下懷。' },
        { id: 'C', x: 50, y: 66, label: '輕推中前場', isCorrect: false, feedback: '球落在紅方身邊，會立刻被對方一拍 Kill 結束回合。' },
      ],
    },
    steps: [
      {
        hitter: 1,
        shotType: 'drop',
        shotName: '前場放短建立節奏印象',
        ballPath: [{ x: 22, y: 42 }, { x: 12, y: 2 }, { x: 14, y: 30 }],
        p1End: { x: 46, y: 72 },
        p2End: { x: 18, y: 34 },
        tip: '先打一記標準前場短球，讓紅方潛意識提防前場。',
      },
      {
        hitter: 2,
        shotType: 'drop',
        shotName: '紅方反放短對抗',
        ballPath: [{ x: 18, y: 34 }, { x: 14, y: 2 }, { x: 18, y: 38 }],
        p1End: { x: 18, y: 38 },
        p2End: { x: 46, y: 64 },
        tip: '紅方選擇回敬反放短，並且重心壓得非常靠前準備繼續封網。',
      },
      {
        hitter: 1,
        shotType: 'kill',
        shotName: '停頓半拍 → 手腕彈推深直線！',
        ballPath: [{ x: 18, y: 38 }, { x: 10, y: 2 }, { x: 10, y: 142 }],
        p1End: { x: 48, y: 82 },
        p2End: { x: 34, y: 88 },
        tip: '藍方刻意停頓 0.3 秒讓紅方重心前傾，突然手腕加速彈推貼牆深直線，紅方完全失位！',
      },
    ],
  },
  {
    id: 'psa-backhand-channel-nick',
    title: '反手通道連壓 → 斜線突襲',
    enTitle: 'Backhand Channel → Cross-Court Kill',
    category: '節奏變化',
    level: '中階～進階',
    summary: '連續兩拍反手貼牆深球把對手重心釘死在左半場，第三拍突然加速打向右側大空檔。',
    initialP1: { x: 18, y: 112 },
    initialP2: { x: 48, y: 84 },
    quiz: {
      stepIndex: 2,
      question: '紅方被你連續反手直線鎖在左側，回位明顯偏左，右側空蕩蕩！下一步該打哪裡？',
      options: [
        { id: 'A', x: 88, y: 124, label: '平快斜線穿越右側', isCorrect: true, feedback: '神準！抓住對手站位偏左的破綻，平快斜線直接撕裂右側大空檔！' },
        { id: 'B', x: 14, y: 128, label: '繼續反手直線', isCorrect: false, feedback: '紅方已經提前在左側等直線了，無法製造威脅。' },
        { id: 'C', x: 46, y: 92, label: '打向 T 點附近', isCorrect: false, feedback: '送球到中路等於把主動權拱手讓人。' },
      ],
    },
    steps: [
      {
        hitter: 1,
        shotType: 'drive',
        shotName: '第 1 拍：反手貼牆深直線',
        ballPath: [{ x: 18, y: 112 }, { x: 9, y: 2 }, { x: 11, y: 138 }],
        p1End: { x: 46, y: 84 },
        p2End: { x: 14, y: 136 },
        tip: '先確立反手直線壓迫，把紅方徹底逼入後左通道。',
      },
      {
        hitter: 2,
        shotType: 'drive',
        shotName: '紅方勉強反手直線對拉',
        ballPath: [{ x: 14, y: 136 }, { x: 12, y: 2 }, { x: 18, y: 102 }],
        p1End: { x: 20, y: 100 },
        p2End: { x: 34, y: 92 },
        tip: '紅方預期繼續反手對拉，回位偏向左側，右側留下巨大空檔！',
      },
      {
        hitter: 1,
        shotType: 'crosscourt',
        shotName: '平快斜線穿越右側大空檔',
        ballPath: [{ x: 20, y: 100 }, { x: 64, y: 2 }, { x: 90, y: 124 }],
        p1End: { x: 50, y: 84 },
        p2End: { x: 62, y: 106 },
        tip: '藍方抓住紅方偏左站位，一記低平快速斜線穿過中場，球擦右牆落地得分！',
      },
    ],
  },
  {
    id: 'psa-volley-one-two',
    title: '高壓雙拍連擊（截擊放短 → 絕殺）',
    enTitle: 'High-Tempo Volley 1–2 Combo',
    category: '高壓快攻',
    level: '進階～校隊主力',
    summary: '用極高節奏剝奪對手思考與呼吸時間：T 點截擊壓前場，再於中前場直接截擊平擊絕殺。',
    initialP1: { x: 48, y: 82 },
    initialP2: { x: 84, y: 130 },
    quiz: {
      stepIndex: 3,
      question: '紅方救完前左短球後勉強挑出半場高球，重心還卡在左側，絕殺點在哪裡？',
      options: [
        { id: 'A', x: 89, y: 40, label: '前右低平絕殺 Kill', isCorrect: true, feedback: '完美終結！貼著 Tin 上方打出高速前右 Kill，對手完全無力回天！' },
        { id: 'B', x: 18, y: 50, label: '打回前左', isCorrect: false, feedback: '紅方人就站在前左，打回前左等於直接餵球。' },
        { id: 'C', x: 50, y: 115, label: '慢速高球回中路', isCorrect: false, feedback: '放慢節奏給了紅方喘息與重新歸位的時間。' },
      ],
    },
    steps: [
      {
        hitter: 2,
        shotType: 'crosscourt',
        shotName: '紅方高球試圖解圍',
        ballPath: [{ x: 84, y: 130 }, { x: 42, y: 2 }, { x: 28, y: 74 }],
        p1End: { x: 28, y: 74 },
        p2End: { x: 52, y: 96 },
        tip: '紅方從後右打出斜線解圍球，但高度略低被藍方提前攔截。',
      },
      {
        hitter: 1,
        shotType: 'volley',
        shotName: '第 1 擊：反手截擊前左短球',
        ballPath: [{ x: 28, y: 74 }, { x: 10, y: 2 }, { x: 12, y: 26 }],
        p1End: { x: 44, y: 66 },
        p2End: { x: 16, y: 32 },
        tip: '藍方高速截擊放短，逼迫紅方全力衝刺救球。',
      },
      {
        hitter: 2,
        shotType: 'drive',
        shotName: '紅方勉強挑球未過中線',
        ballPath: [{ x: 16, y: 32 }, { x: 26, y: 2 }, { x: 34, y: 64 }],
        p1End: { x: 34, y: 64 },
        p2End: { x: 26, y: 58 },
        tip: '紅方重心不穩，回球短且落在藍方正手攻擊區。',
      },
      {
        hitter: 1,
        shotType: 'kill',
        shotName: '第 2 擊：前右低平重砲絕殺！',
        ballPath: [{ x: 34, y: 64 }, { x: 88, y: 2 }, { x: 92, y: 42 }],
        p1End: { x: 48, y: 76 },
        p2End: { x: 42, y: 62 },
        tip: '藍方貼著低板線（Tin 上方）打出高速對角 Kill，直接終結回合！',
      },
    ],
  },
];

/**
 * 線性插值輔助
 */
function lerp(a, b, t) {
  return a + (b - a) * t;
}

/**
 * 計算折線路徑上進度 t (0..1) 的精準座標與已走過的軌跡點
 */
export function samplePolyline(points = [], t = 0) {
  if (!points || points.length === 0) return { x: 50, y: 85, trail: [] };
  if (points.length === 1) return { x: points[0].x, y: points[0].y, trail: [points[0]] };

  const clamped = Math.max(0, Math.min(1, t));
  const segLengths = [];
  let totalLen = 0;

  for (let i = 0; i < points.length - 1; i += 1) {
    const dx = points[i + 1].x - points[i].x;
    const dy = points[i + 1].y - points[i].y;
    const len = Math.hypot(dx, dy);
    segLengths.push(len);
    totalLen += len;
  }

  if (totalLen === 0) return { x: points[0].x, y: points[0].y, trail: [points[0]] };

  const targetDist = clamped * totalLen;
  let acc = 0;
  const trail = [points[0]];

  for (let i = 0; i < segLengths.length; i += 1) {
    const segLen = segLengths[i];
    if (acc + segLen >= targetDist || i === segLengths.length - 1) {
      const localT = segLen > 0 ? (targetDist - acc) / segLen : 1;
      const cur = {
        x: lerp(points[i].x, points[i + 1].x, localT),
        y: lerp(points[i].y, points[i + 1].y, localT),
      };
      trail.push(cur);
      return { x: cur.x, y: cur.y, trail };
    }
    acc += segLen;
    trail.push(points[i + 1]);
  }

  const last = points[points.length - 1];
  return { x: last.x, y: last.y, trail: points };
}

/**
 * 計算動畫某一拍、某一進度 t (0..1) 下：球座標、球高度縮放（模擬高吊弧線）、雙方球員即時位置
 */
export function interpolateRallyFrame(pattern, stepIndex = 0, t = 0) {
  const steps = pattern?.steps || [];
  if (steps.length === 0) {
    return {
      ball: { x: 50, y: 85, scale: 1, trail: [] },
      p1: pattern?.initialP1 || { x: 44, y: 86 },
      p2: pattern?.initialP2 || { x: 56, y: 86 },
      step: null,
    };
  }

  const safeIdx = Math.max(0, Math.min(steps.length - 1, stepIndex));
  const step = steps[safeIdx];
  const prevStep = safeIdx > 0 ? steps[safeIdx - 1] : null;

  const p1Start = prevStep ? prevStep.p1End : (pattern.initialP1 || { x: 44, y: 86 });
  const p2Start = prevStep ? prevStep.p2End : (pattern.initialP2 || { x: 56, y: 86 });

  // 平滑緩動（Ease-In-Out）讓球員跑動自然不僵硬
  const eased = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  const p1 = {
    x: lerp(p1Start.x, step.p1End.x, eased),
    y: lerp(p1Start.y, step.p1End.y, eased),
  };
  const p2 = {
    x: lerp(p2Start.x, step.p2End.x, eased),
    y: lerp(p2Start.y, step.p2End.y, eased),
  };

  const ballSample = samplePolyline(step.ballPath, t);
  const arcFactor = SHOT_STYLE_META[step.shotType]?.arc ?? 0.25;
  // 拋物線視覺高度縮放（高吊球在中段明顯放大，模擬升空感）
  const elevation = Math.sin(Math.PI * Math.max(0, Math.min(1, t))) * arcFactor;
  const scale = 1 + elevation * 0.9;

  return {
    ball: { x: ballSample.x, y: ballSample.y, scale, trail: ballSample.trail },
    p1,
    p2,
    step,
  };
}

/**
 * 即時計算雙方 T 點控制優勢百分比（T-Dominance）與對手失位暴露的最大進攻空檔（Open Court Radar）
 */
export function computeTDominance(p1 = T_POINT, p2 = T_POINT) {
  const d1 = Math.hypot((p1.x ?? 50) - T_POINT.x, (p1.y ?? 85) - T_POINT.y);
  const d2 = Math.hypot((p2.x ?? 50) - T_POINT.x, (p2.y ?? 85) - T_POINT.y);

  // 距離 T 點越近分數越高
  const s1 = 1 / (1 + d1 / 28);
  const s2 = 1 / (1 + d2 / 28);
  const total = s1 + s2 || 1;
  const p1Pct = Math.max(15, Math.min(85, Math.round((s1 / total) * 100)));
  const p2Pct = 100 - p1Pct;

  // 若有一方明顯偏離 T 點（距離 > 34），找出該失位方最難覆蓋的對角空檔
  const corners = [
    { x: 14, y: 26, label: '前左空檔' },
    { x: 86, y: 26, label: '前右空檔' },
    { x: 14, y: 136, label: '後左空檔' },
    { x: 86, y: 136, label: '後右空檔' },
  ];

  let openZone = null;
  const pressured = d2 > d1 ? { who: 2, pos: p2, dist: d2 } : { who: 1, pos: p1, dist: d1 };
  if (pressured.dist >= 34) {
    let best = corners[0];
    let maxDist = -1;
    corners.forEach((c) => {
      const dist = Math.hypot(c.x - pressured.pos.x, c.y - pressured.pos.y);
      if (dist > maxDist) {
        maxDist = dist;
        best = c;
      }
    });
    openZone = { ...best, targetOf: pressured.who === 2 ? 1 : 2 };
  }

  return { p1Pct, p2Pct, d1: Math.round(d1), d2: Math.round(d2), openZone };
}
