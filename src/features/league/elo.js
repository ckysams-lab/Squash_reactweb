// src/features/league/elo.js — 統一專業壁球 Elo 評級引擎與自動成就徽章計算（純函式）

export const BASE_K = 32;
export const MIN_ELO_DELTA = 4;

export const MATCH_WEIGHTS = {
  internal_challenge: 1.0,
  round_robin: 1.0,
  friendly_match: 1.2,
  tournament: 1.35,
  inter_school: 1.5,
  regional_elite: 2.0,
};

export const getGradeLevel = (classStr) => {
  if (!classStr || typeof classStr !== 'string') return 0;
  const match = classStr.match(/\d+/);
  return match ? parseInt(match[0], 10) : 0;
};

/**
 * 標準 Elo 預期勝率公式
 */
export function calculateExpectedScore(ratingA = 1000, ratingB = 1000) {
  return 1 / (1 + Math.pow(10, (ratingB - ratingA) / 400));
}

/**
 * 計算局數淨勝加成（Margin of Victory Multiplier）
 * 永遠 >= 1.0：險勝獲得標準 Elo（不倒扣），完勝則給予適度統治力加成。
 */
export function calculateMovMultiplier({ winnerGames = 0, loserGames = 0, winnerPoints = 0, totalPoints = 0 }) {
  const gameDiff = Math.max(0, winnerGames - loserGames);
  let mult = 1.0;
  if (gameDiff >= 3) mult = 1.25;
  else if (gameDiff === 2) mult = 1.12;
  else mult = 1.0;

  const pointRatio = totalPoints > 0 ? winnerPoints / totalPoints : 0.5;
  if (pointRatio >= 0.65) {
    mult = Math.min(1.3, +(mult + 0.05).toFixed(2));
  }
  return mult;
}

/**
 * 直接計算兩名選手對賽的標準壁球 Elo 變動（供排行榜快捷登錄與聯賽結算共用）
 * - 勝負永遠優先由「局數 (Games)」決定，局數平手才比較總小分。
 * - 同積分選手對決（例如 1000 vs 1000）：勝方至少 +16 / 負方 -16，完勝可達 +20 / -20。
 * - 勝方永遠加分（最低 +4），絕不會因局分接近而出現 0 分或倒扣。
 */
export function calculateDirectMatchElo({
  playerRating = 1000,
  oppRating = 1000,
  playerGames = 0,
  oppGames = 0,
  playerTotalPoints = 0,
  oppTotalPoints = 0,
  weight = 1.0,
  winnerGradeBonus = 1.0,
}) {
  const K = BASE_K * (Number(weight) || 1.0);
  const expectedPlayer = calculateExpectedScore(playerRating, oppRating);

  // 罕見完全平手（局數與小分皆相等）：套用標準 Elo 和局公式 (S = 0.5)
  if (playerGames === oppGames && playerTotalPoints === oppTotalPoints) {
    const drawDelta = Math.round(K * (0.5 - expectedPlayer));
    return {
      isDraw: true,
      isPlayerWinner: false,
      expectedPlayer,
      movMultiplier: 1.0,
      playerDelta: drawDelta,
      oppDelta: -drawDelta,
    };
  }

  const isPlayerWinner =
    playerGames !== oppGames ? playerGames > oppGames : playerTotalPoints > oppTotalPoints;

  const winnerRating = isPlayerWinner ? playerRating : oppRating;
  const loserRating = isPlayerWinner ? oppRating : playerRating;
  const winnerGames = isPlayerWinner ? playerGames : oppGames;
  const loserGames = isPlayerWinner ? oppGames : playerGames;
  const winnerPoints = isPlayerWinner ? playerTotalPoints : oppTotalPoints;
  const totalPoints = playerTotalPoints + oppTotalPoints;

  const expectedWinner = calculateExpectedScore(winnerRating, loserRating);
  const movMultiplier = calculateMovMultiplier({
    winnerGames,
    loserGames,
    winnerPoints,
    totalPoints,
  });

  const baseDelta = K * (1 - expectedWinner);
  const coreDelta = Math.max(MIN_ELO_DELTA, Math.round(baseDelta * movMultiplier));
  const winnerDelta = Math.max(MIN_ELO_DELTA, Math.round(coreDelta * (winnerGradeBonus || 1.0)));
  const loserDelta = -coreDelta;

  return {
    isDraw: false,
    isPlayerWinner,
    expectedPlayer,
    movMultiplier,
    playerDelta: isPlayerWinner ? winnerDelta : loserDelta,
    oppDelta: isPlayerWinner ? loserDelta : winnerDelta,
    winnerDelta,
    loserDelta,
  };
}

/**
 * 計算單場聯賽 / 錦標賽 / 裁判台比賽的 Elo 積分變動與自動解鎖之成就徽章。
 */
export function calculateMatchEloSettlement({
  match,
  totalP1 = 0,
  totalP2 = 0,
  score1 = 0,
  score2 = 0,
  students = [],
  achievements = [],
  weightOverride = null,
}) {
  const isP1Winner = score1 !== score2 ? score1 > score2 : totalP1 > totalP2;
  const winnerId = isP1Winner ? match.player1Id : match.player2Id;
  const loserId = isP1Winner ? match.player2Id : match.player1Id;

  const isP1Internal = students.some((s) => s.id === match.player1Id);
  const isP2Internal = match.player2Id ? students.some((s) => s.id === match.player2Id) : false;

  if (!isP1Internal && !isP2Internal) {
    return { bothExternal: true };
  }

  const winner = students.find((s) => s.id === winnerId) || null;
  const loser = students.find((s) => s.id === loserId) || null;

  const p1Student = students.find((s) => s.id === match.player1Id);
  const p2Student = students.find((s) => s.id === match.player2Id);
  const p1Elo = isP1Internal ? (p1Student?.totalPoints ?? p1Student?.points ?? 1000) : (match.extElo || 1000);
  const p2Elo = isP2Internal ? (p2Student?.totalPoints ?? p2Student?.points ?? 1000) : (match.extElo || 1000);
  const winnerElo = isP1Winner ? p1Elo : p2Elo;
  const loserElo = isP1Winner ? p2Elo : p1Elo;

  let gradeBonus = 1.0;
  let gradeMsg = '';
  if (winner && loser) {
    const winnerGrade = getGradeLevel(winner.class);
    const loserGrade = getGradeLevel(loser.class);
    if (winnerGrade > 0 && loserGrade > 0 && winnerGrade < loserGrade) {
      const diff = loserGrade - winnerGrade;
      gradeBonus = 1.0 + diff * 0.1;
      gradeMsg = `\n👦 越級挑戰成功！(+${diff * 10}% 額外加成)`;
    }
  }

  const inferredWeight =
    weightOverride ??
    (match.matchType?.includes('tournament')
      ? MATCH_WEIGHTS.tournament
      : match.matchType?.includes('friendly')
      ? MATCH_WEIGHTS.friendly_match
      : MATCH_WEIGHTS.internal_challenge);

  const direct = calculateDirectMatchElo({
    playerRating: p1Elo,
    oppRating: p2Elo,
    playerGames: score1,
    oppGames: score2,
    playerTotalPoints: totalP1,
    oppTotalPoints: totalP2,
    weight: inferredWeight,
    winnerGradeBonus: gradeBonus,
  });

  const winnerGames = isP1Winner ? score1 : score2;
  const loserGames = isP1Winner ? score2 : score1;
  const winnerPoints = isP1Winner ? totalP1 : totalP2;
  const totalPointsMatch = totalP1 + totalP2;

  let autoBadgesToAward = [];
  let badgeMsg = '';

  if (winner) {
    if (winnerGames === 3 && loserGames === 0 && totalPointsMatch - winnerPoints <= 10) {
      autoBadgesToAward.push({ badgeId: 'flawless_victory', level: 1, name: '完美壓制' });
    }
    if (loserElo - winnerElo >= 100) {
      autoBadgesToAward.push({ badgeId: 'giant_killer', level: 1, name: '越級打怪' });
    }
    if (winnerGames === 3 && loserGames === 2) {
      autoBadgesToAward.push({ badgeId: 'clutch_master', level: 1, name: '極限反殺' });
    }

    const existingIds = achievements.filter((ach) => ach.studentId === winner.id).map((ach) => ach.badgeId);
    autoBadgesToAward = autoBadgesToAward.filter((b) => !existingIds.includes(b.badgeId));

    if (autoBadgesToAward.length > 0) {
      badgeMsg = `\n🏅 系統自動解鎖成就：${autoBadgesToAward.map((b) => `「${b.name}」`).join(', ')}`;
    }
  }

  return {
    bothExternal: false,
    winnerId,
    loserId,
    winner,
    loser,
    winnerDelta: direct.winnerDelta,
    loserDelta: direct.loserDelta,
    hybridDominance: direct.movMultiplier,
    gradeMsg,
    badgeMsg,
    autoBadgesToAward,
  };
}
