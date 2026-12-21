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
 * 依嚴格物理「鏡像反射定理（入射角＝反射角）」計算前牆與側牆的真實反彈路徑
 * - 單牆球路：將落點對前牆 (y = 2) 做鏡像反射，求直線交點作為精準前牆撞擊點
 * - 二牆 Boast：對前牆與側牆做雙重鏡像反射，求出嚴格符合入射角＝反射角的側牆與前牆撞擊點
 */
export function buildAutoBallWaypoints(from, to, shotType = 'drive') {
  const WALL_Y = 2;
  const start = { x: Number(from?.x ?? 50), y: Number(from?.y ?? 85) };
  const end = { x: Number(to?.x ?? 12), y: Number(to?.y ?? 135) };

  if (shotType === 'boast') {
    // 2-Wall Boast 雙鏡像反射：先撞起點同側牆 (sideWallX)，再反彈前牆 (WALL_Y)，落至 end
    const sideWallX = start.x < 50 ? 2 : 98;
    // 1) 將 end 對前牆 (y = WALL_Y) 鏡像 -> e1
    const e1 = { x: end.x, y: 2 * WALL_Y - end.y };
    // 2) 將 e1 對側牆 (x = sideWallX) 鏡像 -> e2
    const e2 = { x: 2 * sideWallX - e1.x, y: e1.y };

    const dx = e2.x - start.x;
    const dy = e2.y - start.y;
    let sideWallY = Math.max(18, Math.min(132, start.y - 24));
    if (Math.abs(dx) > 0.001) {
      const tSide = (sideWallX - start.x) / dx;
      if (tSide > 0 && tSide < 1) {
        sideWallY = Math.max(14, Math.min(138, Math.round(start.y + dy * tSide)));
      }
    }

    // 3) 由側牆撞擊點連向 e1，求與前牆 (y = WALL_Y) 交點
    const fdx = e1.x - sideWallX;
    const fdy = e1.y - sideWallY;
    let frontWallX = start.x < 50 ? 64 : 36;
    if (Math.abs(fdy) > 0.001) {
      const tFront = (WALL_Y - sideWallY) / fdy;
      if (tFront > 0 && tFront < 1) {
        frontWallX = Math.max(8, Math.min(92, Math.round(sideWallX + fdx * tFront)));
      }
    }

    return [start, { x: sideWallX, y: sideWallY }, { x: frontWallX, y: WALL_Y }, end];
  }

  // 單前牆反射（直線 / 斜線 / 放短 / 高吊 / 截擊 / 絕殺）：
  // 嚴格鏡像反射公式：frontX = (x1 * dy2 + x2 * dy1) / (dy1 + dy2)
  const dy1 = Math.max(1, start.y - WALL_Y);
  const dy2 = Math.max(1, end.y - WALL_Y);
  const rawFrontX = (start.x * dy2 + end.x * dy1) / (dy1 + dy2);
  const frontX = Math.max(5, Math.min(95, Math.round(rawFrontX)));
  return [start, { x: frontX, y: WALL_Y }, end];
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
  {
    id: 'psa-attacking-boast',
    title: '三牆進攻側牆突襲',
    enTitle: 'Attacking 2-Wall Boast Surprise',
    category: '進階欺騙',
    level: '進階～校隊主力',
    summary: '當對手重心被壓在後場防深直線時，在中場突然擊出貼前牆的進攻型側牆球（Attacking Boast），瞬間打亂對手腳步。',
    initialP1: { x: 78, y: 92 },
    initialP2: { x: 52, y: 98 },
    quiz: {
      stepIndex: 1,
      question: '紅方重心退得太深（接近後場中線）提防你的正手深直線，此時最出其不意的突襲球路是？',
      options: [
        { id: 'A', x: 14, y: 30, label: '進攻側牆球打向前左', isCorrect: true, feedback: '神來一筆！紅方重心太靠後，進攻側牆球從右牆彈前牆落到前左死角，徹底打穿防線！' },
        { id: 'B', x: 88, y: 136, label: '正手深直線', isCorrect: false, feedback: '紅方已經退後專等你的深直線，這球正中對方下懷。' },
        { id: 'C', x: 50, y: 112, label: '打向後中路', isCorrect: false, feedback: '直接打到紅方拍前，失去主動權。' },
      ],
    },
    steps: [
      {
        hitter: 2,
        shotType: 'drive',
        shotName: '紅方正手深直線偏短',
        ballPath: [{ x: 84, y: 130 }, { x: 86, y: 2 }, { x: 78, y: 92 }],
        p1End: { x: 78, y: 92 },
        p2End: { x: 52, y: 102 },
        tip: '紅方回球深度不夠且習慣性退得太靠後，前場完全放空。',
      },
      {
        hitter: 1,
        shotType: 'boast',
        shotName: '中場進攻型側牆球（Attacking Boast）',
        ballPath: [{ x: 78, y: 92 }, { x: 98, y: 62 }, { x: 24, y: 2 }, { x: 14, y: 30 }],
        p1End: { x: 48, y: 74 },
        p2End: { x: 30, y: 68 },
        tip: '藍方利用右側牆折射前牆，球低平落向前左角，紅方從後場衝刺根本來不及！',
      },
    ],
  },
  {
    id: 'psa-fh-channel-bh-drop',
    title: '正手通道壓迫 → 反手截擊放短',
    enTitle: 'Forehand Channel → BH Volley Drop',
    category: '基礎進攻',
    level: '初階～中階',
    summary: '先在正手右側連打兩拍深球拉開空間，趁對手回球偏斜線過中路時，直接反手截擊前左短球得分。',
    initialP1: { x: 82, y: 110 },
    initialP2: { x: 50, y: 84 },
    quiz: {
      stepIndex: 2,
      question: '你用正手深直線把紅方壓死在後右角，紅方勉強打出偏中路的斜線球，你人在 T 點該怎麼處理？',
      options: [
        { id: 'A', x: 12, y: 26, label: '反手截擊前左短球', isCorrect: true, feedback: '教科書級別！紅方遠在後右角，對角前左角是全場最遠的空檔，一拍截擊放短直接拿分！' },
        { id: 'B', x: 86, y: 134, label: '再打回後右', isCorrect: false, feedback: '紅方人就在後右，打回去等於放過大好空檔。' },
        { id: 'C', x: 50, y: 88, label: '輕推中場', isCorrect: false, feedback: '送球給對手輕鬆重整站位。' },
      ],
    },
    steps: [
      {
        hitter: 1,
        shotType: 'drive',
        shotName: '正手貼右牆深直線',
        ballPath: [{ x: 82, y: 110 }, { x: 90, y: 2 }, { x: 89, y: 140 }],
        p1End: { x: 50, y: 84 },
        p2End: { x: 86, y: 138 },
        tip: '藍方打出高品質正手貼牆深球，把紅方徹底釘在後右角並迅速搶回 T 點。',
      },
      {
        hitter: 2,
        shotType: 'crosscourt',
        shotName: '紅方斜線回球過於偏中',
        ballPath: [{ x: 86, y: 138 }, { x: 56, y: 2 }, { x: 44, y: 76 }],
        p1End: { x: 44, y: 76 },
        p2End: { x: 72, y: 118 },
        tip: '紅方斜線角度不夠寬，球直接飛經藍方反手截擊區！',
      },
      {
        hitter: 1,
        shotType: 'drop',
        shotName: '反手截擊前左角致勝短球',
        ballPath: [{ x: 44, y: 76 }, { x: 11, y: 2 }, { x: 12, y: 26 }],
        p1End: { x: 46, y: 66 },
        p2End: { x: 48, y: 84 },
        tip: '藍方高點截擊對角前左放短，利用最大對角線距離直接得分！',
      },
    ],
  },
  {
    id: 'psa-return-aggressive-drive',
    title: '接發球反手截擊搶攻',
    enTitle: 'Aggressive Volley Return of Serve',
    category: '發球搶攻',
    level: '中階～進階',
    summary: '接發球不要等球彈後牆！提前一步反手截擊把球直接壓回發球方身後，開局第一拍就奪取主動權。',
    initialP1: { x: 24, y: 118 },
    initialP2: { x: 82, y: 98 },
    quiz: {
      stepIndex: 1,
      question: '紅方發球高度偏平、沒擦到左牆，你提前上前截擊接發球，最佳落點是？',
      options: [
        { id: 'A', x: 10, y: 140, label: '反手貼牆深直線', isCorrect: true, feedback: '太棒了！截擊貼左牆深直線直接打在紅方剛移向 T 點的逆向腳步上，瞬間奪回主導權！' },
        { id: 'B', x: 50, y: 85, label: '回球到 T 點中路', isCorrect: false, feedback: '紅方發完球正好移到 T 點，打中路等於直接餵給對方攻擊。' },
        { id: 'C', x: 80, y: 98, label: '平打回紅方右側', isCorrect: false, feedback: '球路經過中路容易被紅方正手直接截擊。' },
      ],
    },
    steps: [
      {
        hitter: 2,
        shotType: 'crosscourt',
        shotName: '紅方發球偏平落於中左',
        ballPath: [{ x: 82, y: 98 }, { x: 48, y: 2 }, { x: 24, y: 106 }],
        p1End: { x: 24, y: 106 },
        p2End: { x: 54, y: 84 },
        tip: '紅方發球速度偏快但未貼牆，給了接發球方提前上前截擊的空間。',
      },
      {
        hitter: 1,
        shotType: 'volley',
        shotName: '提前截擊反手貼牆深直線',
        ballPath: [{ x: 24, y: 106 }, { x: 10, y: 2 }, { x: 10, y: 140 }],
        p1End: { x: 48, y: 84 },
        p2End: { x: 22, y: 132 },
        tip: '藍方不等球落地直接反手截擊壓深直線，一拍把發球方逼進後左死角！',
      },
    ],
  },
  {
    id: 'psa-defensive-crosscourt-reset',
    title: '十字高吊防禦回 T 演練',
    enTitle: 'Defensive Cross-Court Reset',
    category: '防守反擊',
    level: '初階～中階',
    summary: '被動救球時切忌硬拚低平球！透過高弧度對角深球拖慢節奏，為自己爭取完整回到 T 點的黃金 1.5 秒。',
    initialP1: { x: 16, y: 36 },
    initialP2: { x: 48, y: 74 },
    quiz: {
      stepIndex: 1,
      question: '你全力撲救前左短球時重心極低，紅方正守在 T 點等截擊，最聰明的防守球路是？',
      options: [
        { id: 'A', x: 88, y: 140, label: '高弧度挑高後右對角', isCorrect: true, feedback: '滿分防守！高吊球越過紅方球拍高度落至後右角，讓你從容跑回 T 點重啟攻防！' },
        { id: 'B', x: 14, y: 30, label: '低重心勉強反放短', isCorrect: false, feedback: '重心不穩極易下網失誤，就算過網也會被 T 點的紅方輕鬆反殺。' },
        { id: 'C', x: 48, y: 72, label: '用力平抽過中場', isCorrect: false, feedback: '平抽球會直接飛到紅方拍前被一拍截擊絕殺！' },
      ],
    },
    steps: [
      {
        hitter: 2,
        shotType: 'drop',
        shotName: '紅方前左放短施壓',
        ballPath: [{ x: 48, y: 74 }, { x: 12, y: 2 }, { x: 14, y: 32 }],
        p1End: { x: 14, y: 32 },
        p2End: { x: 48, y: 72 },
        tip: '紅方放短把藍方拉到最前左角，自己穩穩守住中場 T 點。',
      },
      {
        hitter: 1,
        shotType: 'lob',
        shotName: '高弧度越頂對角挑高球',
        ballPath: [{ x: 14, y: 32 }, { x: 64, y: 2 }, { x: 88, y: 140 }],
        p1End: { x: 50, y: 85 },
        p2End: { x: 82, y: 136 },
        tip: '藍方穩住拍面打出高弧度越頂斜線，球緩慢飛向後右深角，藍方輕鬆奪回 T 點！',
      },
    ],
  },
  {
    id: 'psa-real-6shot-grind',
    title: '【實戰還原】6 拍高壓消耗 → 逼出鬆球絕殺',
    enTitle: 'Real Match 6-Shot Pressure Grind',
    category: '實戰相持',
    level: '校隊主力～公開賽',
    summary: '真實比賽極少一拍打死！完整還原 6 拍高強度攻防：直線拉扯 → 勉強救球彈後牆 → 前場反放短攻防 → 磨到對手失衡回鬆球 → 最後一拍終結！',
    initialP1: { x: 18, y: 120 },
    initialP2: { x: 50, y: 84 },
    quiz: {
      stepIndex: 5,
      question: '經歷前 5 拍極限拉扯後，紅方體力見底勉強從前左撈出偏中路鬆球，重心完全卡在左側！最後一拍怎麼收尾？',
      options: [
        { id: 'A', x: 90, y: 138, label: '強力正手深直線打穿右側', isCorrect: true, feedback: '實戰教科書！前 5 拍把對手磨到失衡，最後一拍不需要冒險打貼板短球，一記穩健高速正手深直線直接終結！' },
        { id: 'B', x: 18, y: 42, label: '再放回前左', isCorrect: false, feedback: '紅方人就站在前左，放回前左會被對手反手一拍反殺。' },
        { id: 'C', x: 50, y: 92, label: '慢慢打回中路', isCorrect: false, feedback: '白白浪費前 5 拍辛辛苦苦累積出來的體力與站位優勢！' },
      ],
    },
    steps: [
      {
        hitter: 1,
        shotType: 'drive',
        shotName: '第 1 拍：重壓反手深直線（彈後牆）',
        ballPath: [{ x: 18, y: 120 }, { x: 11, y: 2 }, { x: 12, y: 150 }, { x: 16, y: 132 }],
        p1End: { x: 48, y: 85 },
        p2End: { x: 16, y: 132 },
        tip: '真實比賽中球常撞擊後牆反彈出來，紅方必須退到最深處轉身借力救球。',
      },
      {
        hitter: 2,
        shotType: 'boast',
        shotName: '第 2 拍：紅方受壓二牆 Boast 脫困',
        ballPath: [{ x: 16, y: 132 }, { x: 2, y: 108 }, { x: 76, y: 2 }, { x: 82, y: 44 }],
        p1End: { x: 80, y: 46 },
        p2End: { x: 48, y: 94 },
        tip: '紅方被逼出防守型側牆球，但球速不慢，藍方必須全力衝刺前右救球。',
      },
      {
        hitter: 1,
        shotType: 'drop',
        shotName: '第 3 拍：藍方前右緊貼放短反施壓',
        ballPath: [{ x: 80, y: 46 }, { x: 88, y: 2 }, { x: 84, y: 28 }],
        p1End: { x: 50, y: 74 },
        p2End: { x: 82, y: 32 },
        tip: '藍方不給喘息空間，直接放短把剛回到中場的紅方再度拉往最前右角！',
      },
      {
        hitter: 2,
        shotType: 'crosscourt',
        shotName: '第 4 拍：紅方飛身硬撈對角前左',
        ballPath: [{ x: 82, y: 32 }, { x: 22, y: 2 }, { x: 16, y: 34 }],
        p1End: { x: 18, y: 36 },
        p2End: { x: 54, y: 78 },
        tip: '真實實戰不會乖乖送分！紅方低重心硬撈出反放短斜線，反而考驗藍方的二次啟動！',
      },
      {
        hitter: 1,
        shotType: 'lob',
        shotName: '第 5 拍：藍方聰明挑高壓回後左角',
        ballPath: [{ x: 18, y: 36 }, { x: 14, y: 2 }, { x: 12, y: 144 }],
        p1End: { x: 50, y: 84 },
        p2End: { x: 18, y: 140 },
        tip: '藍方重心偏低不硬拚，冷靜打出高吊直線重奪 T 點，紅方體力瞬間掉入紅區！',
      },
      {
        hitter: 1,
        shotType: 'kill',
        shotName: '第 6 拍：抓住失衡鬆球 → 正手深直線終結！',
        ballPath: [{ x: 46, y: 82 }, { x: 88, y: 2 }, { x: 90, y: 138 }],
        p1End: { x: 50, y: 82 },
        p2End: { x: 34, y: 108 },
        tip: '前 5 拍把對手完全磨垮，第 6 拍一記乾淨俐落的正手深直線打穿右側大空檔，真實比賽就是這樣贏下來的！',
      },
    ],
  },
  // ===== 5 場真實 PSA 世界前十（Top 10）經典大賽實戰拆解 =====
  {
    id: 'psa-top10-farag-vs-coll',
    title: '🏆 PSA 前十實戰 #1：Farag vs Coll（高吊破解截擊）',
    enTitle: 'Ali Farag vs Paul Coll · British Open / El Gouna',
    category: 'PSA 前十實戰',
    level: 'PSA 世界前十 · 男子經典',
    summary: 'CrossCourt 數據揭密：一般球員對 Ali Farag 每 20 拍才挑高 1 次，但 Paul Coll 每 7 拍就刻意挑高 1 次，用大寬度高球把 Farag 逼離 T 點、封殺他的反手截擊放短，再由 Farag 透過精準二牆與截擊反制！',
    initialP1: { x: 14, y: 128 },
    initialP2: { x: 50, y: 80 },
    quiz: {
      stepIndex: 4,
      question: '【實戰抉擇】你是 Ali Farag（藍方），剛剛用高吊球把 Paul Coll 逼到後右角，Coll 被迫打出二牆防守 Boast！球飛向前左中段，你的最佳進攻？',
      options: [
        { id: 'A', x: 10, y: 20, label: '搶前一步反手貼牆截擊放短 (Volley Drop)', isCorrect: true, feedback: 'Farag 招牌絕殺！Coll 剛從後右角啟動重心偏後，一拍貼近左牆與 Tin 板的反手截擊放短直接鎖死！' },
        { id: 'B', x: 52, y: 92, label: '順勢推回中場', isCorrect: false, feedback: '把球推回中場正好送進 Paul Coll 最擅長的體能拉鋸節奏。' },
        { id: 'C', x: 88, y: 138, label: '強行平擊斜線去後右', isCorrect: false, feedback: 'Coll 人本來就在右側回位中，斜線很容易被他截擊或輕鬆回位。' },
      ],
    },
    steps: [
      {
        hitter: 1,
        shotType: 'drive',
        shotName: '第 1 拍（Farag）：反手極致貼牆長球（距牆 15cm）',
        ballPath: [{ x: 14, y: 128 }, { x: 6, y: 2 }, { x: 7, y: 136 }],
        p1End: { x: 48, y: 84 },
        p2End: { x: 12, y: 134 },
        tip: '真實 PSA 長球第一落點必須越過發球格（Y>115）且緊貼側牆，不給對手任何輕鬆揮拍空間。',
      },
      {
        hitter: 2,
        shotType: 'crosscourt',
        shotName: '第 2 拍（Coll）：1/7 高頻大寬度高斜線（貼右牆）',
        ballPath: [{ x: 12, y: 134 }, { x: 56, y: 2 }, { x: 96, y: 112 }, { x: 90, y: 144 }],
        p1End: { x: 88, y: 138 },
        p2End: { x: 50, y: 82 },
        tip: 'Coll 的關鍵破解術：球撞前牆中右偏高處（約 2.6m），大角度掠過 Farag 頭頂後在發球格後方擦右牆死在後右角，徹底封殺 Farag 的 T 點截擊！',
      },
      {
        hitter: 1,
        shotType: 'lob',
        shotName: '第 3 拍（Farag）：正手後場高吊解危（手銬戰術）',
        ballPath: [{ x: 88, y: 138 }, { x: 86, y: 2 }, { x: 93, y: 146 }],
        p1End: { x: 48, y: 84 },
        p2End: { x: 90, y: 142 },
        tip: 'Farag 不硬拚球速，用極高弧線（接近 4m）直線高吊把 Coll 鎖死在後右角，自己從容搶回 T 點。',
      },
      {
        hitter: 2,
        shotType: 'boast',
        shotName: '第 4 拍（Coll）：後右角受壓二牆 Boast 脫困',
        ballPath: [{ x: 90, y: 142 }, { x: 98, y: 116 }, { x: 24, y: 2 }, { x: 16, y: 42 }],
        p1End: { x: 18, y: 44 },
        p2End: { x: 52, y: 92 },
        tip: 'Coll 被鎖死後角改用二牆救球（先撞右牆再折向前牆左方），雖然過網但球速偏慢給了 Farag 上前時間。',
      },
      {
        hitter: 1,
        shotType: 'drop',
        shotName: '第 5 拍（Farag）：招牌貼牆反手放短（死在前左 Nick）',
        ballPath: [{ x: 18, y: 44 }, { x: 8, y: 2 }, { x: 9, y: 19 }],
        p1End: { x: 46, y: 68 },
        p2End: { x: 24, y: 58 },
        tip: 'Farag 最小化引拍幅度，輕柔切削讓球僅高過 0.48m Tin 板幾公分，兩跳直接死在前左死角！',
      },
    ],
  },
  {
    id: 'psa-top10-elias-vs-farag',
    title: '🏆 PSA 前十實戰 #2：Elias vs Farag（秘魯美洲豹停頓假動作）',
    enTitle: 'Diego Elias vs Ali Farag · 2024 World Champs Cairo SF',
    category: 'PSA 前十實戰',
    level: 'PSA 世界前十 · 2024 世錦賽',
    summary: '2024 開羅世界錦標賽準決賽經典！Diego Elias 憑藉直立早引拍的「Hold 停頓」凍結 Farag 的分腿墊步，先以重壓反手逼出浮球，再於揮拍最後一毫秒打開拍面完成騙重心絕殺！',
    initialP1: { x: 18, y: 108 },
    initialP2: { x: 50, y: 84 },
    quiz: {
      stepIndex: 4,
      question: '【實戰抉擇】你是 Diego Elias（藍方），前 4 拍已透過反手 Hold 讓 Farag 誤判你會再打直線深球而重心微向後退！現在你在中左高點握有停頓空間，最後一拍？',
      options: [
        { id: 'A', x: 11, y: 22, label: '極致 Hold 停頓 → 最後毫秒輕放前左死角短球', isCorrect: true, feedback: '美洲豹神技！因為你直立舉拍完全像要重抽直線，Farag 重心往後退了一步，最後一毫秒打開拍面輕放前左直接定格對手！' },
        { id: 'B', x: 14, y: 138, label: '照常再打一拍反手直線', isCorrect: false, feedback: 'Farag 已經提前退防等你的反手直線，這拍會被他輕鬆接回並拖入消耗戰。' },
        { id: 'C', x: 52, y: 78, label: '平推中路給對手', isCorrect: false, feedback: '把球送到 T 點是對陣 Farag 的最大忌諱！' },
      ],
    },
    steps: [
      {
        hitter: 1,
        shotType: 'drive',
        shotName: '第 1 拍（Elias）：低平反手直線壓迫（建立節奏）',
        ballPath: [{ x: 18, y: 108 }, { x: 9, y: 2 }, { x: 8, y: 142 }],
        p1End: { x: 48, y: 82 },
        p2End: { x: 12, y: 138 },
        tip: 'Elias 先以極省力的直立反手直線把 Farag 釘在左後角，建立「我會持續打深球」的心理暗示。',
      },
      {
        hitter: 2,
        shotType: 'drive',
        shotName: '第 2 拍（Farag）：高質量反手長球反制（拉長回合）',
        ballPath: [{ x: 12, y: 138 }, { x: 10, y: 2 }, { x: 10, y: 132 }],
        p1End: { x: 14, y: 126 },
        p2End: { x: 50, y: 84 },
        tip: 'Farag 深知不能跟 Elias 拚短拍，用低平貼牆直線逼 Elias 退回後場消耗體力。',
      },
      {
        hitter: 1,
        shotType: 'crosscourt',
        shotName: '第 3 拍（Elias）：突然加速平快斜線穿越（調動右側）',
        ballPath: [{ x: 14, y: 126 }, { x: 54, y: 2 }, { x: 94, y: 118 }, { x: 88, y: 142 }],
        p1End: { x: 48, y: 80 },
        p2End: { x: 88, y: 138 },
        tip: 'Elias 沒有再打反手直線，突然甩腕打出一記貼過右牆的快斜線，迫使 Farag 全速橫移救球。',
      },
      {
        hitter: 2,
        shotType: 'crosscourt',
        shotName: '第 4 拍（Farag）：右後場勉強拉高斜線回防（略浮中左）',
        ballPath: [{ x: 88, y: 138 }, { x: 42, y: 2 }, { x: 22, y: 92 }],
        p1End: { x: 24, y: 88 },
        p2End: { x: 52, y: 90 },
        tip: 'Farag 在跑動中回球稍微偏短偏高，雖然搶回 T 點但為了防直線而重心微微後傾。',
      },
      {
        hitter: 1,
        shotType: 'drop',
        shotName: '第 5 拍（Elias）：招牌「Hold 停頓」騙重心 → 前左極致放短！',
        ballPath: [{ x: 24, y: 88 }, { x: 9, y: 2 }, { x: 10, y: 20 }],
        p1End: { x: 46, y: 74 },
        p2End: { x: 44, y: 98 },
        tip: 'Elias 停頓 0.25 秒凍結 Farag 墊步後，手腕輕抖把球貼網放進前左 Nick，成為 2024 世錦賽封王代表作！',
      },
    ],
  },
  {
    id: 'psa-top10-sherbini-vs-gohar',
    title: '🏆 PSA 前十實戰 #3：El Sherbini vs Gohar（雙倍高吊破終結者狂攻）',
    enTitle: 'Nour El Sherbini vs Nouran Gohar · World Champs Final',
    category: 'PSA 前十實戰',
    level: 'PSA 世界前十 · 女子世錦賽決賽',
    summary: '女子壁球最高殿堂宿敵對決！Nouran Gohar「終結者」企圖站死 T 點前方用重砲把回合壓在 10 拍內；El Sherbini「女戰神」在第二局將高吊球比例翻倍，拖長回合至 14 拍以上徹底瓦解重砲！',
    initialP1: { x: 16, y: 120 },
    initialP2: { x: 50, y: 72 },
    quiz: {
      stepIndex: 3,
      question: '【實戰抉擇】你是 Nour El Sherbini（藍方），Gohar 正霸佔 T 點極前方（Y=70）準備截擊你每一顆平擊球！你在前左低點救球，如何瞬間扭轉局勢？',
      options: [
        { id: 'A', x: 90, y: 146, label: '極高弧線斜線高吊 (High Cross Lob) 越過頭頂壓向後右', isCorrect: true, feedback: '世錦賽逆轉關鍵！數據顯示 El Sherbini 翻倍增加高吊球，把前壓的 Gohar 逼退 4 公尺，徹底切斷她的截擊節奏！' },
        { id: 'B', x: 14, y: 120, label: '硬拚球速平抽反手直線', isCorrect: false, feedback: '跟 Gohar 硬拚平擊球速正好落入她的節奏，她在 T 點前方會直接一拍重砲截擊反殺！' },
        { id: 'C', x: 84, y: 36, label: '勉強打低平斜線短球', isCorrect: false, feedback: 'Gohar 就站在前中場，低平斜線會直接送進她的正手重砲殺球區。' },
      ],
    },
    steps: [
      {
        hitter: 2,
        shotType: 'volley',
        shotName: '第 1 拍（Gohar）：T 點極前壓重砲反手截擊長球',
        ballPath: [{ x: 46, y: 72 }, { x: 10, y: 2 }, { x: 9, y: 140 }],
        p1End: { x: 14, y: 136 },
        p2End: { x: 50, y: 70 },
        tip: 'Gohar 站位極靠前，用驚人拍速在中場搶先截擊，剝奪對手反應時間。',
      },
      {
        hitter: 1,
        shotType: 'drive',
        shotName: '第 2 拍（El Sherbini）：毫米級貼牆反手直線穩住防線',
        ballPath: [{ x: 14, y: 136 }, { x: 6, y: 2 }, { x: 7, y: 130 }],
        p1End: { x: 44, y: 88 },
        p2End: { x: 18, y: 112 },
        tip: 'El Sherbini 絕不給寬度角度，用極致貼牆直線讓 Gohar 無法輕鬆打出暴力斜線。',
      },
      {
        hitter: 2,
        shotType: 'drop',
        shotName: '第 3 拍（Gohar）：重砲假動作轉前左強力短球',
        ballPath: [{ x: 18, y: 112 }, { x: 12, y: 2 }, { x: 14, y: 30 }],
        p1End: { x: 16, y: 32 },
        p2End: { x: 48, y: 68 },
        tip: 'Gohar 迫使 El Sherbini 衝向前左低點救球，同時自己死死壓在 T 點最前方等著截擊！',
      },
      {
        hitter: 1,
        shotType: 'lob',
        shotName: '第 4 拍（El Sherbini）：教科書 4 公尺高吊斜線越頂解危！',
        ballPath: [{ x: 16, y: 32 }, { x: 60, y: 2 }, { x: 96, y: 120 }, { x: 90, y: 146 }],
        p1End: { x: 50, y: 82 },
        p2End: { x: 88, y: 142 },
        tip: '這一拍改變整場比賽！超高弧線直接飛過 Gohar 頭頂 1 公尺，貼著右牆死在後右角，El Sherbini 順勢反客為主奪回 T 點！',
      },
      {
        hitter: 2,
        shotType: 'boast',
        shotName: '第 5 拍（Gohar）：退防失衡被迫打出高彈防守 Boast',
        ballPath: [{ x: 88, y: 142 }, { x: 98, y: 118 }, { x: 26, y: 2 }, { x: 20, y: 46 }],
        p1End: { x: 22, y: 48 },
        p2End: { x: 54, y: 96 },
        tip: 'Gohar 慣性被拉向後場，勉強救出的 Boast 高度偏高。',
      },
      {
        hitter: 1,
        shotType: 'kill',
        shotName: '第 6 拍（El Sherbini）：舉拍假放短 → 轉手腕正對角平擊絕殺！',
        ballPath: [{ x: 22, y: 48 }, { x: 78, y: 2 }, { x: 90, y: 62 }],
        p1End: { x: 48, y: 74 },
        p2End: { x: 42, y: 86 },
        tip: 'El Sherbini 利用超強手腕隱藏拍面，趁 Gohar 衝前救短球時平快甩向右側空檔，拿下關鍵冠軍分！',
      },
    ],
  },
  {
    id: 'psa-top10-asal-volley-nick',
    title: '🏆 PSA 前十實戰 #4：Mostafa Asal（狂牛重壓 → 反手截擊斜線 Nick）',
    enTitle: 'Mostafa Asal · British Open Signature Volley Nick',
    category: 'PSA 前十實戰',
    level: 'PSA 世界前十 · 英國公開賽',
    summary: '「狂牛」Mostafa Asal 橫掃英國公開賽的致命三部曲：以爆發力極強的深直線逼出微弱高球 → 憑藉 189cm 臂展在中場提前截擊 → 突然下切打出零預兆的「反手截擊斜線死角 Nick」！',
    initialP1: { x: 84, y: 122 },
    initialP2: { x: 50, y: 84 },
    quiz: {
      stepIndex: 3,
      question: '【實戰抉擇】你是 Mostafa Asal（藍方），剛用兩拍重砲壓迫逼出對手一顆略微飄向中場左側的回球！你已搶進 T 點前方準備空中截擊，哪一拍最具毀滅性？',
      options: [
        { id: 'A', x: 94, y: 34, label: '反手截擊急墜斜線 Nick（直切前右牆地板接縫）', isCorrect: true, feedback: 'Asal 世界第一殺招！從中左高點由上往下急切，球貼過前右牆面直接滾死在右側地板接縫（Nick），連最頂級防守者都來不及啟動！' },
        { id: 'B', x: 16, y: 128, label: '保守輕推回後左角', isCorrect: false, feedback: '白白錯失中場高點截擊的黃金殺球機會，讓對手重新喘氣回位。' },
        { id: 'C', x: 50, y: 88, label: '低平打回中路', isCorrect: false, feedback: '對手就在中後場移動，打中路容易被直接反擊。' },
      ],
    },
    steps: [
      {
        hitter: 1,
        shotType: 'drive',
        shotName: '第 1 拍（Asal）：爆發力正手重砲深直線',
        ballPath: [{ x: 84, y: 122 }, { x: 91, y: 2 }, { x: 92, y: 148 }, { x: 88, y: 132 }],
        p1End: { x: 52, y: 82 },
        p2End: { x: 88, y: 132 },
        tip: 'Asal 用極高擊球初速讓球重撞後牆彈出，同時以龐大身軀牢牢佔據中央通道。',
      },
      {
        hitter: 2,
        shotType: 'crosscourt',
        shotName: '第 2 拍（對手）：受壓反擊深斜線轉往左側',
        ballPath: [{ x: 88, y: 132 }, { x: 44, y: 2 }, { x: 10, y: 128 }],
        p1End: { x: 14, y: 124 },
        p2End: { x: 52, y: 86 },
        tip: '對手試圖把球轉向 Asal 的反手後場，但球速稍遜給了 Asal 充裕發力姿勢。',
      },
      {
        hitter: 1,
        shotType: 'drive',
        shotName: '第 3 拍（Asal）：重壓反手貼牆直線（壓迫對手抬球）',
        ballPath: [{ x: 14, y: 124 }, { x: 8, y: 2 }, { x: 8, y: 144 }],
        p1End: { x: 44, y: 78 },
        p2End: { x: 14, y: 140 },
        tip: 'Asal 擊球後立刻大幅前壓進入 T 點前方（Y=78），準備「狩獵」對手被迫打出的偏高回球！',
      },
      {
        hitter: 2,
        shotType: 'drive',
        shotName: '第 4 拍（對手）：後左極限撈球（略微偏鬆飄過中場）',
        ballPath: [{ x: 14, y: 140 }, { x: 24, y: 2 }, { x: 28, y: 76 }],
        p1End: { x: 30, y: 74 },
        p2End: { x: 36, y: 112 },
        tip: '對手在極限速度下回球未能緊貼側牆，高度正好落在 Asal 最致命的胸口截擊帶！',
      },
      {
        hitter: 1,
        shotType: 'volley',
        shotName: '第 5 拍（Asal）：招牌「反手截擊斜線 Nick」一拍滾死！',
        ballPath: [{ x: 30, y: 74 }, { x: 76, y: 2 }, { x: 96, y: 34 }],
        p1End: { x: 46, y: 76 },
        p2End: { x: 56, y: 88 },
        tip: '狂牛代表作！前傾假裝直線重抽，手腕瞬間橫切斜線直奔前右牆與地板接縫（Nick），球落地完全不彈直接滾死！',
      },
    ],
  },
  {
    id: 'psa-top10-hammamy-vs-gohar',
    title: '🏆 PSA 前十實戰 #5：El Hammamy vs Gohar（高吊重置 → 閃電反放短）',
    enTitle: 'Hania El Hammamy vs Nouran Gohar · PSA Major Final',
    category: 'PSA 前十實戰',
    level: 'PSA 世界前十 · 女子經典攻防',
    summary: '「羚羊」Hania El Hammamy 破解重砲壓迫的黃金公式：絕不跟重砲硬碰硬，先以高吊球破壞對手前壓慣性並迫使其後退，再憑藉驚人爆發力提前判讀回球，打出令對手來不及折返的「閃電反放短 Counter-Drop」！',
    initialP1: { x: 84, y: 34 },
    initialP2: { x: 50, y: 74 },
    quiz: {
      stepIndex: 4,
      question: '【實戰抉擇】你是 Hania El Hammamy（藍方），剛用高吊斜線把 Gohar 拉退到後左角，Gohar 轉身勉強打出一拍前左短球反擊！你靠爆發力飛速趕到前左，Gohar 重心還在後半場回位中，最佳選擇？',
      options: [
        { id: 'A', x: 10, y: 18, label: '閃電直線反放短 (Quick-Hands Counter-Drop) 釘死前左', isCorrect: true, feedback: '羚羊最致命的「變速折返」打法！Gohar 重心剛從後場衝出、腳步尚未站穩，一拍緊貼前左牆的反放短讓她完全無法二次啟動！' },
        { id: 'B', x: 16, y: 130, label: '用力抽回後左角', isCorrect: false, feedback: 'Gohar 原本就站在偏後左的位置，抽回後左剛好送到她的反手重砲區。' },
        { id: 'C', x: 54, y: 80, label: '平推中路過渡', isCorrect: false, feedback: '把球送回中路會讓 Gohar 立刻奪回 T 點主導權！' },
      ],
    },
    steps: [
      {
        hitter: 1,
        shotType: 'lob',
        shotName: '第 1 拍（El Hammamy）：前右低點超高斜線高吊（打斷重砲節奏）',
        ballPath: [{ x: 84, y: 34 }, { x: 40, y: 2 }, { x: 6, y: 118 }, { x: 10, y: 146 }],
        p1End: { x: 50, y: 82 },
        p2End: { x: 12, y: 142 },
        tip: 'El Hammamy 在受壓下用高吊球爭取 2 秒回位時間，同時把前壓的 Gohar 逼退到後左死角。',
      },
      {
        hitter: 2,
        shotType: 'drive',
        shotName: '第 2 拍（Gohar）：後左角暴力反手長球硬壓回來',
        ballPath: [{ x: 12, y: 142 }, { x: 11, y: 2 }, { x: 12, y: 132 }],
        p1End: { x: 16, y: 128 },
        p2End: { x: 48, y: 82 },
        tip: 'Gohar 靠驚人核心力量在後角硬抽回一記高速直線，企圖重新掌控平快節奏。',
      },
      {
        hitter: 1,
        shotType: 'lob',
        shotName: '第 3 拍（El Hammamy）：連續第二拍貼牆直線高吊（磨掉重砲慣性）',
        ballPath: [{ x: 16, y: 128 }, { x: 9, y: 2 }, { x: 8, y: 146 }],
        p1End: { x: 50, y: 80 },
        p2End: { x: 12, y: 144 },
        tip: '不跟力量型對手硬拚平擊，連續兩拍精準高度變化讓 Gohar 的發力節奏完全錯亂！',
      },
      {
        hitter: 2,
        shotType: 'drop',
        shotName: '第 4 拍（Gohar）：急於打破僵局，後左強行放前左短球',
        ballPath: [{ x: 12, y: 144 }, { x: 16, y: 2 }, { x: 18, y: 32 }],
        p1End: { x: 18, y: 34 },
        p2End: { x: 44, y: 102 },
        tip: 'Gohar 因為位置太深，強行打短球時距離前牆過遠，反而給了速度極快的 El Hammamy 搶先截擊的空間！',
      },
      {
        hitter: 1,
        shotType: 'drop',
        shotName: '第 5 拍（El Hammamy）：羚羊閃電「反放短 Counter-Drop」絕殺！',
        ballPath: [{ x: 18, y: 34 }, { x: 8, y: 2 }, { x: 9, y: 17 }],
        p1End: { x: 42, y: 66 },
        p2End: { x: 38, y: 84 },
        tip: 'El Hammamy 靠爆發力搶在高點，手腕輕巧反放進前左牆角，把還在向中場衝刺的 Gohar 徹底釘在原地！',
      },
    ],
  },
];

/**
 * 將任意戰術球路左右鏡像翻轉（支援左手持拍／正反手互換訓練）
 */
export function mirrorPatternHorizontal(pattern) {
  if (!pattern) return pattern;
  const flipPt = (pt) => (pt ? { ...pt, x: COURT_W - pt.x } : pt);
  return {
    ...pattern,
    id: `${pattern.id}-mirror`,
    initialP1: flipPt(pattern.initialP1),
    initialP2: flipPt(pattern.initialP2),
    steps: (pattern.steps || []).map((s) => ({
      ...s,
      ballPath: (s.ballPath || []).map(flipPt),
      p1End: flipPt(s.p1End),
      p2End: flipPt(s.p2End),
      ...(Array.isArray(s.p1Path) ? { p1Path: s.p1Path.map(flipPt) } : {}),
      ...(Array.isArray(s.p2Path) ? { p2Path: s.p2Path.map(flipPt) } : {}),
    })),
    quiz: pattern.quiz
      ? {
          ...pattern.quiz,
          options: (pattern.quiz.options || []).map((o) => ({
            ...o,
            x: COURT_W - o.x,
          })),
        }
      : undefined,
  };
}

/**
 * 6 題動態 WSF Rule 8 裁判判罰模擬情境（Let / Stroke / No Let）
 */
export const WSF_REFEREE_SCENARIOS = [
  {
    id: 'ref-1-loose-middle',
    title: '情境 1：鬆球回彈中路，對手擋住前牆直線',
    ruleRef: 'WSF Rule 8.11.2',
    correctCall: 'stroke',
    conflictPoint: { x: 44, y: 78 },
    question: '紅方打出一記偏中路的鬆球，未及時清開前牆線路；藍方已到位準備擊球，若揮拍將直接打中正前方的紅方！請問裁判該判？',
    explanation: '紅方站在藍方直擊前牆的有效擊球線路上（Front Wall Line），若藍方擊球會直接打中紅方，依 WSF Rule 8.11.2 應直接判藍方得分（Stroke to Blue）！',
    initialP1: { x: 52, y: 86 },
    initialP2: { x: 26, y: 112 },
    steps: [
      {
        hitter: 2,
        shotType: 'crosscourt',
        shotName: '紅方回球偏中路且未清開線路',
        ballPath: [{ x: 26, y: 112 }, { x: 40, y: 2 }, { x: 46, y: 82 }],
        p1End: { x: 46, y: 84 },
        p2End: { x: 44, y: 64 },
        tip: '藍方已就位，紅方正好擋在藍方與前牆之間！',
      },
    ],
  },
  {
    id: 'ref-2-genuine-effort-let',
    title: '情境 2：對手盡力清球但輕微阻擋跑動路線',
    ruleRef: 'WSF Rule 8.6.5',
    correctCall: 'yes_let',
    conflictPoint: { x: 32, y: 72 },
    question: '紅方在前左放短後已盡力往中路清開，但藍方從後場衝刺救球時路線仍被輕微擦擋；藍方若未受阻能救到球，但尚未到達直接致勝位置。該判？',
    explanation: '紅方已作最大努力清球，藍方也具備合理救球能力但距離前牆仍遠、未達必勝位置，依 WSF Rule 8.6.5 應判重打（Yes Let）！',
    initialP1: { x: 48, y: 118 },
    initialP2: { x: 20, y: 42 },
    steps: [
      {
        hitter: 2,
        shotType: 'drop',
        shotName: '紅方前左放短並積極往右側清開',
        ballPath: [{ x: 20, y: 42 }, { x: 14, y: 2 }, { x: 16, y: 34 }],
        p1End: { x: 30, y: 74 },
        p2End: { x: 34, y: 66 },
        tip: '雙方在衝刺路徑上發生輕微交會阻擋，紅方已積極讓位。',
      },
    ],
  },
  {
    id: 'ref-3-unreachable-fishing',
    title: '情境 3：對手打出極貼牆絕殺短球，根本救不到',
    ruleRef: 'WSF Rule 8.8.1',
    correctCall: 'no_let',
    conflictPoint: { x: 76, y: 30 },
    question: '紅方打出極品前右貼牆短球（Nick），藍方遠在後左角慢半拍起動，紅方雖稍微站在中線旁但完全不影響藍方（球已快兩次落地）。藍方舉手要 Let，該判？',
    explanation: '即使沒有任何干擾，藍方也無法在二次落地前完成有效回球（Too good / Unreachable），依 WSF Rule 8.8.1 必須果斷判不重打（No Let）！',
    initialP1: { x: 16, y: 138 },
    initialP2: { x: 52, y: 76 },
    steps: [
      {
        hitter: 2,
        shotType: 'drop',
        shotName: '紅方前右死角絕殺短球',
        ballPath: [{ x: 52, y: 76 }, { x: 90, y: 2 }, { x: 92, y: 24 }],
        p1End: { x: 40, y: 98 },
        p2End: { x: 56, y: 78 },
        tip: '球已極低貼右牆落地，藍方距離過遠無法完成合理回球。',
      },
    ],
  },
  {
    id: 'ref-4-swing-prevented',
    title: '情境 4：對手緊貼身側，完全阻礙正常揮拍空間',
    ruleRef: 'WSF Rule 8.9.1',
    correctCall: 'stroke',
    conflictPoint: { x: 26, y: 92 },
    question: '紅方在左通道擊球後留在原地未清開，藍方準備正常正手／反手揮拍時，發現紅方身體就在自己球拍引拍與揮拍範圍內，為免傷人停止揮拍。該判？',
    explanation: '擊球方有權享有合理且安全的揮拍空間（Reasonable Swing）。若對手未能清開導致擊球方無法安全揮拍，依 WSF Rule 8.9.1 應直接判 Stroke！',
    initialP1: { x: 34, y: 96 },
    initialP2: { x: 22, y: 88 },
    steps: [
      {
        hitter: 2,
        shotType: 'drive',
        shotName: '紅方左路擊球後原地未退開',
        ballPath: [{ x: 22, y: 88 }, { x: 18, y: 2 }, { x: 24, y: 94 }],
        p1End: { x: 26, y: 94 },
        p2End: { x: 22, y: 84 },
        tip: '紅方緊貼在藍方揮拍半徑內，藍方無法安全揮拍！',
      },
    ],
  },
  {
    id: 'ref-5-turning-safety',
    title: '情境 5：球繞過身後，擊球方轉身（Turning）擊球',
    ruleRef: 'WSF Rule 8.13.1',
    correctCall: 'yes_let',
    conflictPoint: { x: 36, y: 124 },
    question: '紅方打出斜線球擦右側牆繞到藍方身後，藍方選擇轉身（Turning）面對來球後，發現紅方正站在前方不敢擊球並主動停拍要球。該判？',
    explanation: '在壁球安全規則中，轉身擊球（Turning）時擊球方必須承擔極高安全責任；只要主動停拍避免打中對手，依 WSF Rule 8.13.1 一律判重打（Yes Let，而非 Stroke）！',
    initialP1: { x: 44, y: 112 },
    initialP2: { x: 52, y: 78 },
    steps: [
      {
        hitter: 2,
        shotType: 'crosscourt',
        shotName: '紅方大斜線繞過藍方身後',
        ballPath: [{ x: 52, y: 78 }, { x: 74, y: 2 }, { x: 32, y: 126 }],
        p1End: { x: 36, y: 124 },
        p2End: { x: 48, y: 82 },
        tip: '藍方轉身追球後主動停拍確保安全，避免發生危險擊中！',
      },
    ],
  },
  {
    id: 'ref-6-wrong-foot-self',
    title: '情境 6：吃晃失位後繞遠路，刻意尋求身體接觸',
    ruleRef: 'WSF Rule 8.8.2',
    correctCall: 'no_let',
    conflictPoint: { x: 56, y: 88 },
    question: '藍方被紅方假動作騙向右側，回頭再衝向左側球路時其實已有清晰直達路線，卻故意貼著紅方身體跑並舉手要求 Let。請問裁判該判？',
    explanation: '擊球方必須盡最大努力沿合理路線救球，不可在有清晰空間時「主動製造身體接觸（Creating Interference）」。依 WSF Rule 8.8.2 應判 No Let！',
    initialP1: { x: 74, y: 86 },
    initialP2: { x: 48, y: 84 },
    steps: [
      {
        hitter: 2,
        shotType: 'drive',
        shotName: '紅方假動作反推左路直線',
        ballPath: [{ x: 48, y: 84 }, { x: 16, y: 2 }, { x: 18, y: 118 }],
        p1End: { x: 56, y: 88 },
        p2End: { x: 52, y: 82 },
        tip: '左路有清晰直達路徑，但藍方吃晃失位後刻意往對手身上靠。',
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
 * 依球種回傳真實比賽節奏的單拍毫秒數（快攻截擊快、高吊球慢，讓影片節奏自然不呆板）
 */
export function getStepDurationMs(step) {
  if (!step) return 1650;
  if (step.outcome === 'error') return 1200;
  switch (step.shotType) {
    case 'kill':
      return 1300;
    case 'volley':
      return 1400;
    case 'drop':
      return 1550;
    case 'drive':
      return 1650;
    case 'crosscourt':
      return 1720;
    case 'boast':
      return 1850;
    case 'lob':
      return 2250;
    default:
      return 1650;
  }
}

/**
 * 將控制點折線以 Catmull-Rom 樣條曲線細分為絲滑弧線，消除手繪折角僵硬感
 */
export function buildSmoothCurvePoints(points = [], subdivisions = 4) {
  if (!Array.isArray(points) || points.length <= 2) return points || [];
  const out = [];
  const n = points.length;
  for (let i = 0; i < n - 1; i += 1) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(n - 1, i + 2)];
    for (let s = 0; s < subdivisions; s += 1) {
      const u = s / subdivisions;
      const u2 = u * u;
      const u3 = u2 * u;
      const x =
        0.5 *
        (2 * p1.x +
          (-p0.x + p2.x) * u +
          (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * u2 +
          (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * u3);
      const y =
        0.5 *
        (2 * p1.y +
          (-p0.y + p2.y) * u +
          (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * u2 +
          (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * u3);
      out.push({
        x: Math.max(4, Math.min(96, x)),
        y: Math.max(8, Math.min(148, y)),
      });
    }
  }
  out.push(points[n - 1]);
  return out;
}

/**
 * 將手繪路徑自動銜接球員上一拍真實起點（避免換拍瞬移），並套用絲滑曲線取樣
 */
function samplePlayerMovement(startPt, endPt, customPath, t) {
  if (Array.isArray(customPath) && customPath.length >= 2) {
    const first = customPath[0];
    const distFromStart = Math.hypot((first.x ?? 50) - startPt.x, (first.y ?? 85) - startPt.y);
    const anchored = distFromStart > 3.5 ? [startPt, ...customPath] : customPath;
    const smoothPts = anchored.length >= 3 ? buildSmoothCurvePoints(anchored, 4) : anchored;
    const sampled = samplePolyline(smoothPts, t);
    return { x: sampled.x, y: sampled.y };
  }
  return { x: lerp(startPt.x, endPt.x, t), y: lerp(startPt.y, endPt.y, t) };
}

/**
 * 計算動畫某一拍、某一進度 t (0..1) 下：球座標、球高度縮放（模擬高吊弧線）、雙方球員即時位置
 * - 擊球方：短暫收拍隨揮 (0..0.10) 後順暢啟動回位，避免還沒打完就飄走
 * - 接球方：短暫分腿反應 (0..0.08) 後加速衝刺到位迎球，帶動下一拍無縫銜接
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

  const clampedT = Math.max(0, Math.min(1, t));
  const smoothStep = (u) => u * u * (3 - 2 * u);

  // 擊球方：先完成 10% 隨揮動作，再流暢回位（到 96% 站穩）
  const hitterRaw = Math.max(0, Math.min(1, (clampedT - 0.1) / 0.86));
  const hitterProgress = smoothStep(hitterRaw);

  // 接球方：0.07 秒反應分腿後加速啟動，於球抵達前平滑衝刺到位（保持連貫慣性不硬煞車）
  const oppRaw = Math.max(0, Math.min(1, (clampedT - 0.07) / 0.93));
  const oppProgress = 1 - Math.pow(1 - oppRaw, 2.2) * (1 - 0.25 * oppRaw);

  const p1T = step.hitter === 1 ? hitterProgress : oppProgress;
  const p2T = step.hitter === 2 ? hitterProgress : oppProgress;

  const p1 = samplePlayerMovement(p1Start, step.p1End, step.p1Path, p1T);
  const p2 = samplePlayerMovement(p2Start, step.p2End, step.p2Path, p2T);

  const ballSample = samplePolyline(step.ballPath, clampedT);
  const arcFactor = SHOT_STYLE_META[step.shotType]?.arc ?? 0.25;
  // 拋物線視覺高度縮放（高吊球在中段明顯放大，模擬升空感）
  const elevation = Math.sin(Math.PI * clampedT) * arcFactor;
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

/**
 * 將教練手繪的原始跑動軌跡點抽稀平滑為 2..maxPoints 個標準 WSF 座標點（省空間且動畫絲滑）
 */
export function simplifyPlayerPath(rawPts = [], maxPoints = 14) {
  if (!Array.isArray(rawPts) || rawPts.length === 0) return [];
  const filtered = [];
  rawPts.forEach((pt) => {
    if (!pt) return;
    const x = Math.max(4, Math.min(96, Math.round(pt.x)));
    const y = Math.max(8, Math.min(148, Math.round(pt.y)));
    if (filtered.length === 0 || Math.hypot(x - filtered[filtered.length - 1].x, y - filtered[filtered.length - 1].y) >= 3) {
      filtered.push({ x, y });
    }
  });
  if (filtered.length <= maxPoints) return filtered;
  const out = [];
  for (let i = 0; i < maxPoints; i += 1) {
    const idx = Math.round((i / (maxPoints - 1)) * (filtered.length - 1));
    out.push(filtered[idx]);
  }
  return out;
}
