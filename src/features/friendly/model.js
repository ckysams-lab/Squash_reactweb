// src/features/friendly/model.js — 校際友誼賽核心純函式（總場數計算、MVP 推算、WhatsApp 邀請與戰報文字）

/**
 * 建立預設空白單打對陣列（預設 5 場單打：1 號至 5 號單打）
 */
export function createEmptyFriendlyRubbers(count = 5) {
  const safe = Math.max(1, Math.min(9, Number(count) || 5));
  return Array.from({ length: safe }, (_, idx) => ({
    order: idx + 1,
    label: `第 ${idx + 1} 號單打`,
    homePlayerId: '',
    homePlayerName: '',
    awayPlayerName: '',
    homeGames: 0,
    awayGames: 0,
    gameScoresStr: '',
    status: 'scheduled', // 'scheduled' | 'live' | 'completed'
  }));
}

/**
 * 統計整場校際友誼賽的雙校總場數、小局總數、賽況狀態與表現最佳球員 (MVP)
 */
export function computeFriendlyTieSummary(rubbers = []) {
  const list = Array.isArray(rubbers) ? rubbers : [];
  let homeWins = 0;
  let awayWins = 0;
  let homeTotalGames = 0;
  let awayTotalGames = 0;
  let completedCount = 0;
  let liveCount = 0;

  let mvp = null;
  let bestMargin = -1;

  list.forEach((r) => {
    const hg = Number(r?.homeGames) || 0;
    const ag = Number(r?.awayGames) || 0;
    homeTotalGames += hg;
    awayTotalGames += ag;

    if (r?.status === 'live') {
      liveCount += 1;
    } else if (r?.status === 'completed') {
      completedCount += 1;
      if (hg > ag) {
        homeWins += 1;
        const margin = hg - ag;
        // 優先表揚高順位且淨勝局最多的主隊勝方作為本場之星
        const scoreRank = margin * 10 + (10 - (r.order || 5));
        if (scoreRank > bestMargin && r.homePlayerName) {
          bestMargin = scoreRank;
          mvp = {
            name: r.homePlayerName,
            side: 'home',
            label: r.label || `第 ${r.order} 號單打`,
            score: `${hg} - ${ag}`,
          };
        }
      } else if (ag > hg) {
        awayWins += 1;
      }
    }
  });

  let overallStatus = 'scheduled';
  if (list.length > 0 && completedCount === list.length) {
    overallStatus = 'completed';
  } else if (liveCount > 0 || completedCount > 0) {
    overallStatus = 'live';
  }

  let winnerSide = null;
  if (overallStatus === 'completed') {
    if (homeWins > awayWins) winnerSide = 'home';
    else if (awayWins > homeWins) winnerSide = 'away';
    else if (homeTotalGames > awayTotalGames) winnerSide = 'home';
    else if (awayTotalGames > homeTotalGames) winnerSide = 'away';
    else winnerSide = 'draw';
  }

  return {
    totalRubbers: list.length,
    completedCount,
    liveCount,
    homeWins,
    awayWins,
    homeTotalGames,
    awayTotalGames,
    overallStatus,
    winnerSide,
    mvp,
  };
}

/**
 * 產生校際友誼賽公開直播網址
 */
export function buildFriendlyPublicUrl(friendlyId, origin = '') {
  const base = origin || (typeof window !== 'undefined' ? window.location.origin : '');
  return `${base}/friendly/${friendlyId}`;
}

/**
 * 產生可直接貼入 WhatsApp 家長群／對手領隊的校際友誼賽直播邀請或戰報文字
 */
export function buildFriendlyWhatsAppMessage(match, publicUrl = '') {
  if (!match) return '';
  const summary = computeFriendlyTieSummary(match.rubbers || []);
  const home = match.homeSchool || '正覺壁球';
  const away = match.awaySchool || '友校';
  const statusTag =
    summary.overallStatus === 'completed'
      ? '🏆 官方完賽戰報'
      : summary.overallStatus === 'live'
      ? '🔴 LIVE 即時激戰中'
      : '📅 校際友誼賽預告';

  const lines = [
    `【校際壁球友誼賽｜${statusTag}】`,
    `🏫 ${home}  ${summary.homeWins} - ${summary.awayWins}  ${away}`,
    `📆 日期：${match.date || 'TBD'} ${match.time || ''}`.trim(),
    `📍 地點：${match.venue || '學校壁球場'}`,
    '',
  ];

  (match.rubbers || []).forEach((r) => {
    const hName = r.homePlayerName || '待定';
    const aName = r.awayPlayerName || '待定';
    const score = r.status === 'scheduled' ? 'vs' : `${r.homeGames ?? 0} - ${r.awayGames ?? 0}`;
    const detail = r.gameScoresStr ? ` (${r.gameScoresStr})` : '';
    const liveBadge = r.status === 'live' ? ' 🔴' : '';
    lines.push(`• ${r.label || `第${r.order}單`}：${hName} ${score} ${aName}${detail}${liveBadge}`);
  });

  if (summary.mvp) {
    lines.push('', `⭐ 本場焦點球星 (MVP)：${summary.mvp.name}（${summary.mvp.label} ${summary.mvp.score}）`);
  }

  if (publicUrl) {
    lines.push('', `📲 免登入即時比分直播＆官方戰報：`, publicUrl);
  }

  return lines.join('\n');
}
