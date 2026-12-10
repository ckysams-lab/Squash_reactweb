// src/features/league/model.js — 聯賽的純函式（可獨立測試，無 React / Firestore 依賴）
import { sanitizeCsvCell } from '../../utils/helpers';

/** 建立空的團體賽單打（rubber）陣列 */
export const createEmptyRubbers = (size) =>
  Array.from({ length: size }).map((_, i) => ({
    id: `rubber_${i}`, p1Id: '', p1Name: '', p2Id: '', p2Name: '', score1: 0, score2: 0, status: 'pending',
  }));

/** 時間字串加分鐘，回傳 HH:MM */
export const addMins = (timeStr, mins) => {
  if (!timeStr) return '00:00';
  const [h, m] = timeStr.split(':').map(Number);
  const total = h * 60 + m + mins;
  const nh = Math.floor(total / 60) % 24;
  const nm = total % 60;
  return `${String(nh).padStart(2, '0')}:${String(nm).padStart(2, '0')}`;
};

/** 找出最早可用的場地索引 */
export const getEarliestCourt = (courts) => {
  let minIdx = 0;
  let minMins = 24 * 60;
  courts.forEach((timeStr, idx) => {
    const [h, m] = timeStr.split(':').map(Number);
    const mins = h * 60 + m;
    if (mins < minMins) { minMins = mins; minIdx = idx; }
  });
  return minIdx;
};

/** 取得所有場地中最晚的時間字串 */
export const getMaxTime = (courts) => {
  let maxMins = 0;
  let maxStr = '00:00';
  courts.forEach((timeStr) => {
    const [h, m] = timeStr.split(':').map(Number);
    const mins = h * 60 + m;
    if (mins > maxMins) { maxMins = mins; maxStr = timeStr; }
  });
  return maxStr;
};

/** 依 groupName 將賽事分組 */
export const groupMatchesBy = (matches, defaultKey = '所有比賽') => {
  const groups = {};
  (matches || []).forEach((match) => {
    const key = match.groupName || defaultKey;
    if (!groups[key]) groups[key] = [];
    groups[key].push(match);
  });
  return groups;
};

/**
 * 由已完賽的賽事計算分組積分榜（勝 3 分、和 1 分、負 0 分）。
 * @returns {Object<string, Array>} 以 groupName 為 key 的排序後積分榜
 */
export const computeTournamentStandings = (matches) => {
  if (!matches || matches.length === 0) return {};
  const standingsData = {};

  const getOrCreate = (id, name, groupKey, isExternal) => {
    if (!standingsData[groupKey]) standingsData[groupKey] = {};
    if (!standingsData[groupKey][id]) {
      standingsData[groupKey][id] = {
        id, name: name || '未知', played: 0, wins: 0, losses: 0,
        pointsFor: 0, pointsAgainst: 0, pointsDiff: 0, leaguePoints: 0, isExternal,
      };
    }
    return standingsData[groupKey][id];
  };

  matches.forEach((match) => {
    if (match.status !== 'completed') return;
    const groupKey = match.groupName || '所有比賽';
    const p1Score = parseInt(match.score1, 10) || 0;
    const p2Score = parseInt(match.score2, 10) || 0;

    const player1 = getOrCreate(match.player1Id, match.player1Name, groupKey, false);
    player1.played += 1;

    if (match.player2Id || match.player2Name) {
      const player2 = getOrCreate(match.player2Id, match.player2Name, groupKey, false);
      if (match.player1Id !== match.player2Id) player2.played += 1;

      player1.pointsFor += p1Score; player1.pointsAgainst += p2Score;
      player2.pointsFor += p2Score; player2.pointsAgainst += p1Score;

      if (p1Score > p2Score) { player1.wins += 1; player1.leaguePoints += 3; player2.losses += 1; }
      else if (p2Score > p1Score) { player2.wins += 1; player2.leaguePoints += 3; player1.losses += 1; }
      else { player1.leaguePoints += 1; player2.leaguePoints += 1; }
    } else {
      player1.wins += 1; player1.leaguePoints += 3;
    }
  });

  const result = {};
  Object.keys(standingsData).forEach((groupKey) => {
    result[groupKey] = Object.values(standingsData[groupKey])
      .map((p) => { p.pointsDiff = p.pointsFor - p.pointsAgainst; return p; })
      .sort((a, b) => {
        if (b.leaguePoints !== a.leaguePoints) return b.leaguePoints - a.leaguePoints;
        if (b.pointsDiff !== a.pointsDiff) return b.pointsDiff - a.pointsDiff;
        return b.pointsFor - a.pointsFor;
      });
  });
  return result;
};

/**
 * 由團體賽各單打結果計算總比分與勝方。
 * @returns {{ score1:number, score2:number, status:'completed'|'scheduled', winnerId:string|null }}
 */
export const computeTeamLineupResult = (rubbers, teamSize, match) => {
  let s1 = 0; let s2 = 0; let isCompleted = true;
  rubbers.forEach((r, i) => {
    if (i < teamSize) {
      if (r.score1 > r.score2) s1++;
      else if (r.score2 > r.score1) s2++;
      if (r.score1 === 0 && r.score2 === 0) isCompleted = false;
    }
  });
  const winnerId = isCompleted ? (s1 > s2 ? match.player1Id : match.player2Id) : null;
  return { score1: s1, score2: s2, status: isCompleted ? 'completed' : 'scheduled', winnerId };
};

/**
 * 產生標準 WSF / PSA 淘汰賽種子序：
 * 確保 1 號與 2 號種子分居上下半區（總決賽才碰頭），3/4 號分居四強不同區。
 * 例如：
 *   4 強 → [1, 4, 3, 2]
 *   8 強 → [1, 8, 5, 4, 3, 6, 7, 2]
 *  16 強 → [1, 16, 9, 8, 5, 12, 13, 4, 3, 14, 11, 6, 7, 10, 15, 2]
 * @returns {number[]} 種子編號序列
 */
export const buildSeedOrder = (size) => {
  if (size <= 1) return [1];
  let pl = [1, 2];
  while (pl.length < size) {
    const nextSize = pl.length * 2;
    const sum = nextSize + 1;
    const next = [];
    pl.forEach((seed, idx) => {
      if (idx % 2 === 0) {
        next.push(seed, sum - seed);
      } else {
        next.push(sum - seed, seed);
      }
    });
    pl = next;
  }
  return pl;
};

/** 依參賽人數決定 bracket 大小（4/8/16/32） */
export const bracketSizeFor = (count) => {
  if (count > 16) return 32;
  if (count > 8) return 16;
  if (count > 4) return 8;
  return 4;
};

/**
 * 計算賽事整體進度儀表板數據（總場次、已完賽、進行中、待賽、完成率）
 */
export const computeTournamentProgress = (matches = [], liveMatches = []) => {
  const valid = (matches || []).filter((m) => m && m.player1Id !== 'BYE' && m.player2Id !== 'BYE');
  const liveIds = new Set((liveMatches || []).map((lm) => lm.leagueMatchId).filter(Boolean));
  const total = valid.length;
  const completed = valid.filter((m) => m.status === 'completed').length;
  const live = valid.filter((m) => m.status !== 'completed' && liveIds.has(m.id)).length;
  const remaining = Math.max(0, total - completed);
  const percent = total > 0 ? Math.round((completed / total) * 100) : 0;
  return { total, completed, live, remaining, percent };
};

/**
 * 解析逐局比數陣列 [{ p1, p2 }, ...]，自動計算大局數、總得分與格式化字串。
 */
export const parseGameScoresSummary = (games = []) => {
  let score1 = 0;
  let score2 = 0;
  let totalPoints1 = 0;
  let totalPoints2 = 0;
  const validStrings = [];

  (games || []).forEach((g) => {
    const p1 = Number(g?.p1);
    const p2 = Number(g?.p2);
    if (Number.isNaN(p1) || Number.isNaN(p2)) return;
    if (p1 === 0 && p2 === 0) return;
    totalPoints1 += p1;
    totalPoints2 += p2;
    validStrings.push(`${p1}-${p2}`);
    if (p1 > p2) score1 += 1;
    else if (p2 > p1) score2 += 1;
  });

  const winnerSlot = score1 > score2 ? 'player1' : score2 > score1 ? 'player2' : null;
  return {
    score1,
    score2,
    totalPoints1,
    totalPoints2,
    gameScoresStr: validStrings.join(', '),
    winnerSlot,
    validGamesCount: validStrings.length,
  };
};

/**
 * 將現有 gameScoresStr（例如 "11-7, 9-11, 11-5"）還原為可編輯的逐局陣列。
 */
export const parseGameScoresString = (str = '', targetSlots = 5) => {
  const parsed = [];
  String(str || '')
    .split(/[,;，]+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .forEach((seg) => {
      const [a, b] = seg.split(/[-:]/).map((n) => parseInt(n.trim(), 10));
      if (!Number.isNaN(a) && !Number.isNaN(b)) {
        parsed.push({ p1: String(a), p2: String(b) });
      }
    });
  while (parsed.length < targetSlots) {
    parsed.push({ p1: '', p2: '' });
  }
  return parsed.slice(0, Math.max(targetSlots, parsed.length));
};

/**
 * 建構小組循環賽「對戰交叉矩陣 (Cross-Table / Head-to-Head Matrix)」
 * @returns {{ players: Array<{id:string, name:string}>, cells: Object<string, Object<string, {match:object, myScore:number, oppScore:number, result:'W'|'L'|'D'|'PENDING'}>> }}
 */
export const buildHeadToHeadMatrix = (matches = []) => {
  const playerMap = new Map();
  (matches || []).forEach((m) => {
    if (m.player1Id && m.player1Id !== 'BYE' && !playerMap.has(m.player1Id)) {
      playerMap.set(m.player1Id, { id: m.player1Id, name: m.player1Name || '未知' });
    }
    if (m.player2Id && m.player2Id !== 'BYE' && !playerMap.has(m.player2Id)) {
      playerMap.set(m.player2Id, { id: m.player2Id, name: m.player2Name || '未知' });
    }
  });

  const players = Array.from(playerMap.values());
  const cells = {};
  players.forEach((p) => {
    cells[p.id] = {};
  });

  (matches || []).forEach((m) => {
    if (!m.player1Id || !m.player2Id || m.player1Id === 'BYE' || m.player2Id === 'BYE') return;
    if (!cells[m.player1Id] || !cells[m.player2Id]) return;

    if (m.status === 'completed') {
      const s1 = Number(m.score1) || 0;
      const s2 = Number(m.score2) || 0;
      cells[m.player1Id][m.player2Id] = {
        match: m,
        myScore: s1,
        oppScore: s2,
        result: s1 > s2 ? 'W' : s1 < s2 ? 'L' : 'D',
      };
      cells[m.player2Id][m.player1Id] = {
        match: m,
        myScore: s2,
        oppScore: s1,
        result: s2 > s1 ? 'W' : s2 < s1 ? 'L' : 'D',
      };
    } else {
      cells[m.player1Id][m.player2Id] = { match: m, myScore: null, oppScore: null, result: 'PENDING' };
      cells[m.player2Id][m.player1Id] = { match: m, myScore: null, oppScore: null, result: 'PENDING' };
    }
  });

  return { players, cells };
};

/**
 * 建構專業「場地時間表 (Order of Play)」：依場地分欄並依日期與時間排序。
 */
export const buildOrderOfPlay = (matches = []) => {
  const byCourt = {};
  (matches || []).forEach((m) => {
    if (!m || m.player1Id === 'BYE' || m.player2Id === 'BYE') return;
    const courtName = m.venue && m.venue !== 'TBD' ? m.venue : '待分配場地';
    if (!byCourt[courtName]) byCourt[courtName] = [];
    byCourt[courtName].push(m);
  });

  const sortMatches = (a, b) => {
    const dCmp = (a.date || '9999-99-99').localeCompare(b.date || '9999-99-99');
    if (dCmp !== 0) return dCmp;
    const tCmp = (a.time || '99:99').localeCompare(b.time || '99:99');
    if (tCmp !== 0) return tCmp;
    return (a.bracketMatchNumber || 0) - (b.bracketMatchNumber || 0);
  };

  return Object.keys(byCourt)
    .sort((a, b) => {
      if (a === '待分配場地') return 1;
      if (b === '待分配場地') return -1;
      return a.localeCompare(b, undefined, { numeric: true });
    })
    .map((court) => ({
      court,
      matches: byCourt[court].sort(sortMatches),
    }));
};

/**
 * 為每一個已建立的聯賽／大賽分組建構完整積分榜（包含尚未完賽的選手），
 * 方便同時並排比較各聯賽排名、勝率、局差與近況。
 */
export const computeAllLeagueTables = (allMatches = []) => {
  const byTournament = new Map();

  (allMatches || []).forEach((m) => {
    if (!m || !m.tournamentName) return;
    if (m.matchType?.includes('bracket')) return; // 淘汰賽不列入循環積分表
    if (m.player1Id === 'BYE' || m.player2Id === 'BYE') return;

    const tName = m.tournamentName;
    if (!byTournament.has(tName)) {
      byTournament.set(tName, {
        tournamentName: tName,
        isTournamentGroupStage: Boolean(m.matchType?.includes('tournament_round_robin')),
        groups: new Map(),
        totalMatches: 0,
        completedMatches: 0,
      });
    }
    const tEntry = byTournament.get(tName);
    tEntry.totalMatches += 1;
    if (m.status === 'completed') tEntry.completedMatches += 1;

    const gName = m.groupName || '所有比賽';
    if (!tEntry.groups.has(gName)) {
      tEntry.groups.set(gName, {
        groupName: gName,
        players: new Map(),
        totalMatches: 0,
        completedMatches: 0,
      });
    }
    const gEntry = tEntry.groups.get(gName);
    gEntry.totalMatches += 1;
    if (m.status === 'completed') gEntry.completedMatches += 1;

    const ensurePlayer = (id, name) => {
      if (!id) return null;
      if (!gEntry.players.has(id)) {
        gEntry.players.set(id, {
          id,
          name: name || '未知',
          played: 0,
          wins: 0,
          losses: 0,
          pointsFor: 0,
          pointsAgainst: 0,
          pointsDiff: 0,
          leaguePoints: 0,
          winRate: 0,
          form: [],
        });
      }
      return gEntry.players.get(id);
    };

    const p1 = ensurePlayer(m.player1Id, m.player1Name);
    const p2 = ensurePlayer(m.player2Id, m.player2Name);

    if (m.status === 'completed' && p1) {
      const s1 = parseInt(m.score1, 10) || 0;
      const s2 = parseInt(m.score2, 10) || 0;
      p1.played += 1;
      p1.pointsFor += s1;
      p1.pointsAgainst += s2;

      if (p2 && m.player1Id !== m.player2Id) {
        p2.played += 1;
        p2.pointsFor += s2;
        p2.pointsAgainst += s1;

        if (s1 > s2) {
          p1.wins += 1;
          p1.leaguePoints += 3;
          p1.form.push('W');
          p2.losses += 1;
          p2.form.push('L');
        } else if (s2 > s1) {
          p2.wins += 1;
          p2.leaguePoints += 3;
          p2.form.push('W');
          p1.losses += 1;
          p1.form.push('L');
        } else {
          p1.leaguePoints += 1;
          p2.leaguePoints += 1;
          p1.form.push('D');
          p2.form.push('D');
        }
      } else {
        p1.wins += 1;
        p1.leaguePoints += 3;
        p1.form.push('W');
      }
    }
  });

  return Array.from(byTournament.values())
    .sort((a, b) => b.tournamentName.localeCompare(a.tournamentName))
    .map((t) => ({
      tournamentName: t.tournamentName,
      isTournamentGroupStage: t.isTournamentGroupStage,
      totalMatches: t.totalMatches,
      completedMatches: t.completedMatches,
      progressPercent: t.totalMatches > 0 ? Math.round((t.completedMatches / t.totalMatches) * 100) : 0,
      groups: Array.from(t.groups.values())
        .sort((a, b) => a.groupName.localeCompare(b.groupName))
        .map((g) => {
          const rows = Array.from(g.players.values())
            .map((p) => ({
              ...p,
              pointsDiff: p.pointsFor - p.pointsAgainst,
              winRate: p.played > 0 ? Math.round((p.wins / p.played) * 100) : 0,
              form: p.form.slice(-5),
            }))
            .sort(
              (a, b) =>
                b.leaguePoints - a.leaguePoints ||
                b.pointsDiff - a.pointsDiff ||
                b.pointsFor - a.pointsFor ||
                b.wins - a.wins ||
                a.name.localeCompare(b.name)
            );
          return {
            groupName: g.groupName,
            totalMatches: g.totalMatches,
            completedMatches: g.completedMatches,
            rows,
          };
        }),
    }));
};

/**
 * 匯出完整賽事成績總表 CSV（含各局細分與防公式注入）
 */
export const buildTournamentExportCsv = (tournamentName, matches = []) => {
  const header = ['賽事名稱', '組別/輪次', '日期', '時間', '場地', '選手一', '選手二', '大局比數', '各局細分', '勝方', '狀態'];
  const rows = (matches || [])
    .filter((m) => m.player1Id !== 'BYE' && m.player2Id !== 'BYE')
    .map((m) => {
      const winnerName =
        m.status === 'completed'
          ? m.winnerId === m.player1Id
            ? m.player1Name
            : m.winnerId === m.player2Id
            ? m.player2Name
            : ''
          : '';
      const scoreText = m.status === 'completed' ? `${m.score1 ?? 0} - ${m.score2 ?? 0}` : '未完賽';
      const statusText = m.status === 'completed' ? (m.walkover ? '棄權/傷退' : '已完賽') : '待賽';
      return [
        tournamentName || m.tournamentName || '',
        m.groupName || '',
        m.date || 'TBD',
        m.time || 'TBD',
        m.venue || 'TBD',
        m.player1Name || '待定',
        m.player2Name || '待定',
        scoreText,
        m.gameScoresStr || '',
        winnerName,
        statusText,
      ]
        .map(sanitizeCsvCell)
        .join(',');
    });
  return `\uFEFF${header.join(',')}\n${rows.join('\n')}\n`;
};
