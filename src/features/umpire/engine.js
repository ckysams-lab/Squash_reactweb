// src/features/umpire/engine.js — WSF / PSA 官方壁球裁判規則（含 Rule 14 & 15）、球路統計與雙欄記分紙純函式引擎

export const SHOT_TYPES = [
  { id: 'drive', label: '直線', en: 'Drive', kind: 'winner' },
  { id: 'drop', label: '放短', en: 'Drop', kind: 'winner' },
  { id: 'boast', label: '側牆', en: 'Boast', kind: 'winner' },
  { id: 'volley', label: '截擊', en: 'Volley', kind: 'winner' },
  { id: 'lob', label: '挑高', en: 'Lob', kind: 'winner' },
  { id: 'tin', label: '下網', en: 'Tin', kind: 'error' },
  { id: 'out', label: '出界', en: 'Out', kind: 'error' },
];

export const SHOT_TYPE_MAP = SHOT_TYPES.reduce((acc, s) => {
  acc[s.id] = s;
  return acc;
}, {});

export const WSF_INJURY_TIMERS = [
  { id: 'self_inflicted', label: '自傷 3:00', seconds: 180, countUp: false, rule: 'Rule 14.3.1' },
  { id: 'contributed', label: '碰撞 15:00', seconds: 900, countUp: false, rule: 'Rule 14.3.2' },
  { id: 'blood', label: '流血暫停', seconds: 0, countUp: true, rule: 'Rule 14.4' },
];

/**
 * 判斷目前是否為局點 (Game Ball) 或賽末點 (Match Ball)
 */
export const getBallPointStatus = (score, oppScore, format = 11, myGames = 0, bestOf = 3) => {
  const target = parseInt(format, 10) || 11;
  const gamesNeeded = bestOf === 1 ? 1 : bestOf === 3 ? 2 : 3;
  if (score >= target - 1 && score > oppScore) {
    return myGames >= gamesNeeded - 1 ? 'MATCH BALL' : 'GAME BALL';
  }
  return null;
};

/**
 * 依 WSF 官方裁判術語產生標準英語與中文報分詞（含 Rule 14 & 15）
 * 規則：發球方分數永遠唸在前面（Server's score first）。
 */
export const buildWsfCallScript = ({
  score1 = 0,
  score2 = 0,
  server = 1,
  serveSide = 'R',
  player1 = 'Player 1',
  player2 = 'Player 2',
  games1 = 0,
  games2 = 0,
  format = 11,
  bestOf = 3,
  lastAction = null,
}) => {
  const target = parseInt(format, 10) || 11;
  const serverScore = server === 1 ? score1 : score2;
  const receiverScore = server === 1 ? score2 : score1;
  const sideEn = serveSide === 'L' ? 'Left' : 'Right';
  const sideZh = serveSide === 'L' ? '左發球區' : '右發球區';
  const serverName = server === 1 ? player1 : player2;

  const p1Ball = getBallPointStatus(score1, score2, target, games1, bestOf);
  const p2Ball = getBallPointStatus(score2, score1, target, games2, bestOf);
  const ballStatus = p1Ball || p2Ball;

  // 開局 0-0
  if (score1 === 0 && score2 === 0 && !lastAction) {
    const gameNum = games1 + games2 + 1;
    return {
      en: `Game ${gameNum}. ${serverName} to serve. Love-all, Play.`,
      zh: `第 ${gameNum} 局開始，${serverName} 發球（${sideZh}），0 比 0，Play！`,
      badge: 'PLAY',
    };
  }

  let prefixEn = '';
  let prefixZh = '';

  if (lastAction) {
    const actorName = lastAction.actionBy === 1 ? player1 : player2;
    const oppName = lastAction.actionBy === 1 ? player2 : player1;
    if (lastAction.type === 'let') {
      prefixEn = 'Yes Let. ';
      prefixZh = '重打 (Yes Let)。';
    } else if (lastAction.type === 'stroke') {
      prefixEn = `Stroke to ${actorName}. `;
      prefixZh = `判 ${actorName} 得分 (Stroke)。`;
    } else if (lastAction.type === 'no_let') {
      prefixEn = 'No Let. ';
      prefixZh = '不重打 (No Let)。';
    } else if (lastAction.type === 'conduct_warning') {
      prefixEn = `Conduct Warning, ${actorName}. `;
      prefixZh = `行為警告 (CW 黃牌) — ${actorName}。`;
    } else if (lastAction.type === 'conduct_stroke') {
      prefixEn = `Conduct Stroke against ${actorName}. `;
      prefixZh = `行為判罰失分 (CS 紅牌) — ${actorName}。`;
    } else if (lastAction.type === 'conduct_game') {
      return {
        en: `Conduct Game against ${actorName}. Game to ${oppName}.`,
        zh: `嚴重違規判輸本局 (CG) — ${actorName}，本局判 ${oppName} 勝出！`,
        badge: 'CONDUCT GAME',
      };
    } else if (lastAction.type === 'conduct_match') {
      return {
        en: `Conduct Match against ${actorName}. Match awarded to ${oppName}.`,
        zh: `取消資格判負 (CM) — ${actorName}，全場比賽判 ${oppName} 勝出！`,
        badge: 'CONDUCT MATCH',
      };
    } else if (lastAction.type === 'retired') {
      return {
        en: `${actorName} retired injured. Match to ${oppName}.`,
        zh: `${actorName} 傷退 (RET)，本場比賽由 ${oppName} 勝出。`,
        badge: 'RETIRED',
      };
    } else if (lastAction.type === 'walkover') {
      return {
        en: `${actorName} conceded walkover. Match to ${oppName}.`,
        zh: `${actorName} 棄權 (W/O)，本場比賽由 ${oppName} 勝出。`,
        badge: 'WALKOVER',
      };
    }
    if (lastAction.handOut) {
      prefixEn += 'Hand out. ';
      prefixZh += '換發球。';
    }
  }

  const fmtScoreEn = (a, b) => {
    const sa = a === 0 ? 'Love' : String(a);
    const sb = b === 0 ? 'Love' : String(b);
    if (a === b) return `${sa}-all`;
    return `${sa}-${sb}`;
  };

  let suffixEn = '';
  let suffixZh = '';
  if (score1 === target - 1 && score2 === target - 1) {
    suffixEn = ' (Win by 2 clear points)';
    suffixZh = '（需連贏兩分決勝）';
  } else if (ballStatus === 'MATCH BALL') {
    suffixEn = ', Match ball!';
    suffixZh = '，賽末點！';
  } else if (ballStatus === 'GAME BALL') {
    suffixEn = ', Game ball.';
    suffixZh = '，局點！';
  }

  return {
    en: `${prefixEn}${fmtScoreEn(serverScore, receiverScore)}${suffixEn} (${sideEn})`,
    zh: `${prefixZh}${serverName} 發球（${sideZh}），比數 ${serverScore} 比 ${receiverScore}${suffixZh}`,
    badge: ballStatus || (lastAction?.handOut ? 'HAND OUT' : 'LIVE'),
  };
};

/**
 * 由 pointLog 計算即時雙邊技術統計（致勝球、失誤、Stroke、Let、No Let、行為牌、球路分佈與最高連得）
 */
export const computeLiveMatchStats = (pointLog = []) => {
  const emptyShots = () => ({ drive: 0, drop: 0, boast: 0, volley: 0, lob: 0, tin: 0, out: 0 });
  const stats = {
    p1: {
      winners: 0, errors: 0, strokes: 0, lets: 0, noLets: 0, warnings: 0,
      conductGames: 0, pointsWon: 0, maxStreak: 0, shots: emptyShots(),
    },
    p2: {
      winners: 0, errors: 0, strokes: 0, lets: 0, noLets: 0, warnings: 0,
      conductGames: 0, pointsWon: 0, maxStreak: 0, shots: emptyShots(),
    },
    totalRallies: 0,
    totalTaggedShots: 0,
  };

  let curStreakPlayer = 0;
  let curStreakCount = 0;

  (pointLog || []).forEach((entry) => {
    const actor = entry.actionBy === 1 ? 'p1' : 'p2';
    const opp = entry.actionBy === 1 ? 'p2' : 'p1';
    const type = entry.type;
    const cause = entry.cause;

    if (type === 'conduct_warning') {
      stats[actor].warnings += 1;
      return;
    }
    if (type === 'conduct_game') {
      stats[actor].conductGames += 1;
      stats[actor].warnings += 1;
      return;
    }
    if (type === 'conduct_match' || type === 'retired' || type === 'walkover') {
      return;
    }

    stats.totalRallies += 1;

    if (type === 'let') {
      stats[actor].lets += 1;
      return;
    }

    let scoringNum = 0;
    if (type === 'normal_win') {
      scoringNum = entry.actionBy;
      if (cause === 'winner') stats[actor].winners += 1;
      else if (cause === 'error') stats[opp].errors += 1;
    } else if (type === 'stroke') {
      scoringNum = entry.actionBy;
      stats[actor].strokes += 1;
    } else if (type === 'no_let') {
      scoringNum = entry.actionBy === 1 ? 2 : 1;
      stats[actor].noLets += 1;
    } else if (type === 'conduct_stroke') {
      scoringNum = entry.actionBy === 1 ? 2 : 1;
      stats[actor].warnings += 1;
    }

    // 球路統計：winner 類歸屬得分方，error 類（tin/out）歸屬失誤方
    if (entry.shotType && SHOT_TYPE_MAP[entry.shotType]) {
      const meta = SHOT_TYPE_MAP[entry.shotType];
      const targetKey = meta.kind === 'error' ? opp : actor;
      stats[targetKey].shots[entry.shotType] += 1;
      stats.totalTaggedShots += 1;
    }

    if (scoringNum === 1 || scoringNum === 2) {
      const scorerKey = scoringNum === 1 ? 'p1' : 'p2';
      stats[scorerKey].pointsWon += 1;
      if (curStreakPlayer === scoringNum) {
        curStreakCount += 1;
      } else {
        curStreakPlayer = scoringNum;
        curStreakCount = 1;
      }
      if (curStreakCount > stats[scorerKey].maxStreak) {
        stats[scorerKey].maxStreak = curStreakCount;
      }
    }
  });

  return stats;
};

/**
 * 將 pointLog 轉換為正統 WSF「左右雙欄紙本記分表」資料結構（依局分組）
 */
export const buildWsfTwoColumnByGame = (pointLog = []) => {
  const gamesMap = new Map();

  (pointLog || []).forEach((entry, idx) => {
    const gNum = entry.gameNum || entry.game || 1;
    if (!gamesMap.has(gNum)) {
      gamesMap.set(gNum, []);
    }

    const type = entry.type;
    const isScoreEvent =
      type === 'normal_win' || type === 'stroke' || type === 'no_let' || type === 'conduct_stroke';

    let scorer = 0;
    if (type === 'normal_win' || type === 'stroke') scorer = entry.actionBy;
    else if (type === 'no_let' || type === 'conduct_stroke') scorer = entry.actionBy === 1 ? 2 : 1;

    const codeMap = {
      let: 'L',
      stroke: 'S',
      no_let: 'NL',
      conduct_warning: 'CW',
      conduct_stroke: 'CS',
      conduct_game: 'CG',
      conduct_match: 'CM',
      retired: 'RET',
      walkover: 'W/O',
    };

    const code = codeMap[type] || '';
    const shotLabel = entry.shotType && SHOT_TYPE_MAP[entry.shotType] ? SHOT_TYPE_MAP[entry.shotType].label : '';
    const score1Val = entry.s1 ?? entry.p1Score ?? '';
    const score2Val = entry.s2 ?? entry.p2Score ?? '';

    gamesMap.get(gNum).push({
      index: idx + 1,
      gameNum: gNum,
      time: entry.time || '',
      serveSide: entry.serveSide || '',
      handOut: Boolean(entry.handOut),
      code,
      shotLabel,
      leftScore: isScoreEvent && scorer === 1 ? score1Val : '',
      rightScore: isScoreEvent && scorer === 2 ? score2Val : '',
      leftNote: !isScoreEvent && entry.actionBy === 1 ? code : (isScoreEvent && scorer === 1 && code ? code : ''),
      rightNote: !isScoreEvent && entry.actionBy === 2 ? code : (isScoreEvent && scorer === 2 && code ? code : ''),
      scorer,
      type,
    });
  });

  return Array.from(gamesMap.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([gameNum, rows]) => ({ gameNum, rows }));
};
