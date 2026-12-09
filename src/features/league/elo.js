// src/features/league/elo.js — 聯賽混合統治力 Elo 結算與自動成就徽章計算（純函式）

export const getGradeLevel = (classStr) => {
  if (!classStr || typeof classStr !== 'string') return 0;
  const match = classStr.match(/\d+/);
  return match ? parseInt(match[0], 10) : 0;
};

/**
 * 計算單場聯賽的 Elo 積分變動與自動解鎖之成就徽章。
 */
export function calculateMatchEloSettlement({
  match,
  totalP1,
  totalP2,
  score1,
  score2,
  students = [],
  achievements = [],
}) {
  const isP1Winner = totalP1 > totalP2;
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

  const expectedWinnerScore = 1 / (1 + Math.pow(10, (loserElo - winnerElo) / 400));

  const winnerGames = isP1Winner ? score1 : score2;
  const loserGames = isP1Winner ? score2 : score1;
  const gameDiff = winnerGames - loserGames;

  let gameFactor = 1.0;
  if (gameDiff >= 3) gameFactor = 1.2;
  else if (gameDiff === 2) gameFactor = 1.0;
  else if (gameDiff <= 1) gameFactor = 0.8;

  const winnerPoints = isP1Winner ? totalP1 : totalP2;
  const totalPointsMatch = totalP1 + totalP2;
  const pointRatio = totalPointsMatch > 0 ? winnerPoints / totalPointsMatch : 0.5;

  let pointFactor = 1.0;
  if (pointRatio > 0.6) pointFactor = 1.2;
  else if (pointRatio < 0.55) pointFactor = 0.8;

  const hybridDominance = gameFactor * pointFactor;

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

  const K = 30;
  const baseDelta = K * (1 - expectedWinnerScore);
  const winnerDelta = Math.round(baseDelta * hybridDominance * gradeBonus);
  const loserDelta = -Math.round(baseDelta * hybridDominance);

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
    winnerDelta,
    loserDelta,
    hybridDominance,
    gradeMsg,
    badgeMsg,
    autoBadgesToAward,
  };
}
