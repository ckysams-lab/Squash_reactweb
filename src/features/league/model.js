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
 * 依 WSF 官方錦標賽規則排序：
 * 1. 積分 (leaguePoints)
 * 2. 兩名同分時優先看對戰勝負 (Head-to-Head)
 * 3. 局數淨勝差 (pointsDiff)
 * 4. 細分淨勝差 (rallyDiff)
 * 5. 勝局總數 (pointsFor)
 * @returns {Object<string, Array>} 以 groupName 為 key 的排序後積分榜
 */
export const computeTournamentStandings = (matches) => {
  if (!matches || matches.length === 0) return {};
  const standingsData = {};
  const h2hByGroup = {}; // groupKey -> { `${a}__${b}`: winnerId }

  const getOrCreate = (id, name, groupKey, isExternal) => {
    if (!standingsData[groupKey]) standingsData[groupKey] = {};
    if (!standingsData[groupKey][id]) {
      standingsData[groupKey][id] = {
        id, name: name || '未知', played: 0, wins: 0, losses: 0,
        pointsFor: 0, pointsAgainst: 0, pointsDiff: 0,
        rallyFor: 0, rallyAgainst: 0, rallyDiff: 0,
        leaguePoints: 0, isExternal,
      };
    }
    return standingsData[groupKey][id];
  };

  matches.forEach((match) => {
    if (match.status !== 'completed') return;
    const groupKey = match.groupName || '所有比賽';
    if (!h2hByGroup[groupKey]) h2hByGroup[groupKey] = {};
    const p1Score = parseInt(match.score1, 10) || 0;
    const p2Score = parseInt(match.score2, 10) || 0;

    // 解析細分（若未存 totalPoints1/2，則從 gameScoresStr 解析）
    let r1 = Number(match.totalPoints1) || 0;
    let r2 = Number(match.totalPoints2) || 0;
    if (r1 === 0 && r2 === 0 && match.gameScoresStr && !match.walkover) {
      String(match.gameScoresStr)
        .split(/[,，\s]+/)
        .filter(Boolean)
        .forEach((seg) => {
          const [a, b] = seg.split(/[-:]/).map((n) => parseInt(n.trim(), 10));
          if (!Number.isNaN(a) && !Number.isNaN(b)) {
            r1 += a;
            r2 += b;
          }
        });
    }

    const player1 = getOrCreate(match.player1Id, match.player1Name, groupKey, false);
    player1.played += 1;

    if (match.player2Id || match.player2Name) {
      const player2 = getOrCreate(match.player2Id, match.player2Name, groupKey, false);
      if (match.player1Id !== match.player2Id) player2.played += 1;

      player1.pointsFor += p1Score; player1.pointsAgainst += p2Score;
      player2.pointsFor += p2Score; player2.pointsAgainst += p1Score;
      player1.rallyFor += r1; player1.rallyAgainst += r2;
      player2.rallyFor += r2; player2.rallyAgainst += r1;

      if (p1Score > p2Score) {
        player1.wins += 1; player1.leaguePoints += 3; player2.losses += 1;
        h2hByGroup[groupKey][`${match.player1Id}__${match.player2Id}`] = match.player1Id;
        h2hByGroup[groupKey][`${match.player2Id}__${match.player1Id}`] = match.player1Id;
      } else if (p2Score > p1Score) {
        player2.wins += 1; player2.leaguePoints += 3; player1.losses += 1;
        h2hByGroup[groupKey][`${match.player1Id}__${match.player2Id}`] = match.player2Id;
        h2hByGroup[groupKey][`${match.player2Id}__${match.player1Id}`] = match.player2Id;
      } else {
        player1.leaguePoints += 1; player2.leaguePoints += 1;
      }
    } else {
      player1.wins += 1; player1.leaguePoints += 3;
    }
  });

  const result = {};
  Object.keys(standingsData).forEach((groupKey) => {
    const h2h = h2hByGroup[groupKey] || {};
    const list = Object.values(standingsData[groupKey]).map((p) => {
      p.pointsDiff = p.pointsFor - p.pointsAgainst;
      p.rallyDiff = p.rallyFor - p.rallyAgainst;
      return p;
    });

    // 統計各積分桶人數，僅在「兩名選手同分」時依 WSF 規則啟用 H2H 裁決
    const ptsCount = {};
    list.forEach((p) => { ptsCount[p.leaguePoints] = (ptsCount[p.leaguePoints] || 0) + 1; });

    result[groupKey] = list.sort((a, b) => {
      if (b.leaguePoints !== a.leaguePoints) return b.leaguePoints - a.leaguePoints;
      if (ptsCount[a.leaguePoints] === 2) {
        const winner = h2h[`${a.id}__${b.id}`];
        if (winner === a.id) return -1;
        if (winner === b.id) return 1;
      }
      if (b.pointsDiff !== a.pointsDiff) return b.pointsDiff - a.pointsDiff;
      if (b.rallyDiff !== a.rallyDiff) return b.rallyDiff - a.rallyDiff;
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

/** 將 HH:MM 轉為自 00:00 起的分鐘數 */
const parseTimeMins = (timeStr) => {
  if (!timeStr || typeof timeStr !== 'string' || !timeStr.includes(':')) return null;
  const [h, m] = timeStr.split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return null;
  return h * 60 + m;
};

/**
 * 選手撞場與休息不足自動偵測（Player Schedule Conflict Detector）
 * 檢查同一天內未完賽場次，若同一名選手兩場比賽間隔小於 minRestMins（預設 25 分鐘），立即標記警示。
 */
export const detectScheduleConflicts = (matches = [], minRestMins = 25) => {
  const conflictsByMatchId = {};
  const scheduled = (matches || []).filter(
    (m) => m && m.status !== 'completed' && m.date && m.time && m.player1Id && m.player2Id && m.player1Id !== 'BYE' && m.player2Id !== 'BYE'
  );

  // 依「日期 + 選手 ID」分組
  const byDayPlayer = new Map();
  scheduled.forEach((m) => {
    const mins = parseTimeMins(m.time);
    if (mins === null) return;
    [
      { id: m.player1Id, name: m.player1Name || '選手' },
      { id: m.player2Id, name: m.player2Name || '選手' },
    ].forEach((p) => {
      const key = `${m.date}__${p.id}`;
      if (!byDayPlayer.has(key)) byDayPlayer.set(key, []);
      byDayPlayer.get(key).push({ match: m, mins, playerName: p.name });
    });
  });

  byDayPlayer.forEach((entries) => {
    if (entries.length < 2) return;
    entries.sort((a, b) => a.mins - b.mins);
    for (let i = 0; i < entries.length - 1; i += 1) {
      const cur = entries[i];
      const next = entries[i + 1];
      const diff = next.mins - cur.mins;
      if (diff < minRestMins) {
        const msg = diff === 0
          ? `${cur.playerName} 同時段撞場 (${cur.match.time})`
          : `${cur.playerName} 連場休息僅 ${diff} 分鐘 (${cur.match.time} → ${next.match.time})`;
        if (!conflictsByMatchId[cur.match.id]) conflictsByMatchId[cur.match.id] = [];
        if (!conflictsByMatchId[next.match.id]) conflictsByMatchId[next.match.id] = [];
        if (!conflictsByMatchId[cur.match.id].includes(msg)) conflictsByMatchId[cur.match.id].push(msg);
        if (!conflictsByMatchId[next.match.id].includes(msg)) conflictsByMatchId[next.match.id].push(msg);
      }
    }
  });

  return {
    conflictCount: Object.keys(conflictsByMatchId).length,
    conflictsByMatchId,
  };
};

/**
 * 智能無衝突自動排場引擎（Tournament Director Auto-Scheduler）
 * 將所有待賽場次自動分配至多座球場，保證絕不讓同一名選手同時段撞場或連場無休息。
 */
export const autoScheduleMatches = (
  matches = [],
  { startDate, startTime = '09:00', numCourts = 2, durationMins = 25 } = {}
) => {
  const safeCourts = Math.max(1, Math.min(12, Number(numCourts) || 2));
  const safeDur = Math.max(10, Math.min(90, Number(durationMins) || 25));
  const baseMins = parseTimeMins(startTime) ?? 9 * 60;
  const dateStr = startDate || new Date().toISOString().slice(0, 10);

  const pending = (matches || [])
    .filter((m) => m && m.status !== 'completed' && m.player1Id && m.player2Id && m.player1Id !== 'BYE' && m.player2Id !== 'BYE')
    .sort((a, b) => (a.round || 0) - (b.round || 0) || (a.bracketMatchNumber || 0) - (b.bracketMatchNumber || 0));

  const courtNextFree = Array.from({ length: safeCourts }, () => baseMins);
  const playerBusyUntil = new Map(); // playerId -> freeAtMins
  const updates = [];

  pending.forEach((m) => {
    const p1Free = playerBusyUntil.get(m.player1Id) ?? baseMins;
    const p2Free = playerBusyUntil.get(m.player2Id) ?? baseMins;
    const earliestPlayer = Math.max(p1Free, p2Free);

    // 找出最早可開打（同時滿足球場空檔與雙方選手皆已休息完畢）的球場
    let bestCourt = 0;
    let bestStart = Infinity;
    for (let c = 0; c < safeCourts; c += 1) {
      const candidate = Math.max(courtNextFree[c], earliestPlayer);
      if (candidate < bestStart) {
        bestStart = candidate;
        bestCourt = c;
      }
    }

    const hh = String(Math.floor(bestStart / 60) % 24).padStart(2, '0');
    const mm = String(bestStart % 60).padStart(2, '0');
    updates.push({
      id: m.id,
      date: dateStr,
      time: `${hh}:${mm}`,
      venue: `Court ${bestCourt + 1}`,
    });

    courtNextFree[bestCourt] = bestStart + safeDur;
    // 選手完賽後至少保留 1 個時段（safeDur）再打下一場，杜絕連打
    playerBusyUntil.set(m.player1Id, bestStart + safeDur * 2);
    playerBusyUntil.set(m.player2Id, bestStart + safeDur * 2);
  });

  return updates;
};

/**
 * 產生可直接貼上 WhatsApp 群組的賽事戰報與賽程總覽文字
 */
export const buildTournamentWhatsAppSummary = (tournamentName, matches = [], standingsByGroup = {}) => {
  const valid = (matches || []).filter((m) => m && m.player1Id !== 'BYE' && m.player2Id !== 'BYE');
  const completed = valid.filter((m) => m.status === 'completed');
  const upcoming = valid
    .filter((m) => m.status !== 'completed' && m.player1Id && m.player2Id)
    .sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999') || (a.time || '99:99').localeCompare(b.time || '99:99'));

  const lines = [
    `🏆 ${tournamentName || '壁球聯賽'} — 即時賽況戰報`,
    `📊 賽事進度：已完成 ${completed.length} / ${valid.length} 場`,
    '',
  ];

  // 積分榜前三名
  const groupKeys = Object.keys(standingsByGroup || {});
  if (groupKeys.length > 0) {
    lines.push('🥇 最新積分榜（前 3 名）：');
    groupKeys.forEach((g) => {
      const top3 = (standingsByGroup[g] || []).slice(0, 3);
      if (top3.length === 0) return;
      const summary = top3.map((p, i) => `${i + 1}.${p.name}(${p.leaguePoints}分)`).join('｜');
      lines.push(`• ${g}：${summary}`);
    });
    lines.push('');
  }

  // 最近 5 場完賽結果
  if (completed.length > 0) {
    lines.push('✅ 最新完賽賽果：');
    completed.slice(-5).forEach((m) => {
      const detail = m.gameScoresStr ? ` (${m.gameScoresStr})` : '';
      lines.push(`• ${m.player1Name} ${m.score1}-${m.score2} ${m.player2Name}${detail}`);
    });
    lines.push('');
  }

  // 接下來 5 場待賽時間與場地
  if (upcoming.length > 0) {
    lines.push('⏰ 接下來賽程：');
    upcoming.slice(0, 5).forEach((m) => {
      const court = m.venue && m.venue !== 'TBD' ? m.venue : '待定場地';
      lines.push(`• ${m.date || ''} ${m.time || 'TBD'}｜${court}｜${m.player1Name} vs ${m.player2Name}`);
    });
  }

  return lines.join('\n').trim();
};

/**
 * 開啟可列印的官方 A4 場地賽程張貼單 (Official A4 Order of Play Sheet)
 */
export const printOrderOfPlaySheet = (tournamentName, matches = []) => {
  if (typeof window === 'undefined') return false;
  const courts = buildOrderOfPlay(matches);
  const esc = (s) =>
    String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

  const courtHtml = courts
    .map(
      ({ court, matches: list }) => `
      <section class="court-block">
        <h2>${esc(court)} (${list.length} 場)</h2>
        <table>
          <thead>
            <tr>
              <th style="width:15%">日期 / 時間</th>
              <th style="width:16%">組別</th>
              <th style="width:28%">選手一</th>
              <th style="width:28%">選手二</th>
              <th style="width:13%">比數</th>
            </tr>
          </thead>
          <tbody>
            ${list
              .map(
                (m) => `
              <tr>
                <td>${esc(m.date || 'TBD')} <b>${esc(m.time || '')}</b></td>
                <td>${esc(m.groupName || '')}</td>
                <td>${m.player1Seed ? `[${esc(m.player1Seed)}] ` : ''}${esc(m.player1Name || '待定')}</td>
                <td>${m.player2Seed ? `[${esc(m.player2Seed)}] ` : ''}${esc(m.player2Name || '待定')}</td>
                <td class="score-cell">${m.status === 'completed' ? `${esc(m.score1)} - ${esc(m.score2)}` : '____ - ____'}</td>
              </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </section>`
    )
    .join('');

  const win = window.open('', '_blank', 'width=900,height=700');
  if (!win) return false;
  win.document.write(`<!DOCTYPE html>
<html lang="zh-Hant">
<head>
  <meta charset="utf-8" />
  <title>${esc(tournamentName || '壁球聯賽')} — 官方場地賽程表</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Noto Sans TC", sans-serif; color: #0f172a; margin: 20px; }
    header { display: flex; justify-content: space-between; align-items: baseline; border-bottom: 2px solid #0f172a; padding-bottom: 8px; margin-bottom: 16px; }
    h1 { font-size: 20px; margin: 0; }
    .meta { font-size: 12px; color: #475569; }
    .court-block { margin-bottom: 20px; page-break-inside: avoid; }
    h2 { font-size: 14px; background: #0f172a; color: #fff; padding: 6px 10px; margin: 0; border-radius: 4px 4px 0 0; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; }
    th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; }
    th { background: #f1f5f9; font-weight: 700; }
    .score-cell { text-align: center; font-family: monospace; font-weight: 700; }
    @media print { body { margin: 10mm; } }
  </style>
</head>
<body>
  <header>
    <h1>🏆 ${esc(tournamentName || '壁球聯賽')} — 官方場地時間表 (Order of Play)</h1>
    <div class="meta">列印時間：${esc(new Date().toLocaleString('zh-HK'))}</div>
  </header>
  ${courtHtml || '<p>目前尚無排定賽程。</p>'}
  <script>window.onload = function () { window.print(); };</script>
</body>
</html>`);
  win.document.close();
  return true;
};

/**
 * 依 WSF 標準交叉規則，從小組積分榜自動產出淘汰賽種子名單（避免同組前兩名在首輪相撞）
 * 例如 2 組各取前 2 名（A1, A2, B1, B2）→ 依種子順序回傳 [A1, B1, A2, B2]（經 buildSeedOrder(4) [1,4,3,2] 即成 A1 vs B2、B1 vs A2！）
 */
export const buildKnockoutSeedsFromPools = (standingsByGroup = {}, topNPerGroup = 2) => {
  const groupKeys = Object.keys(standingsByGroup || {}).sort();
  if (groupKeys.length === 0) return [];
  const qualifiers = [];
  for (let rankIdx = 0; rankIdx < topNPerGroup; rankIdx += 1) {
    // 奇數排名（第 1 名）順向收集、偶數排名（第 2 名）同向收集後交由 buildSeedOrder 自動交叉對位
    const rowAtRank = [];
    groupKeys.forEach((g) => {
      const p = standingsByGroup[g]?.[rankIdx];
      if (p) {
        rowAtRank.push({
          id: p.id,
          name: p.name,
          pool: g,
          poolRank: rankIdx + 1,
          leaguePoints: p.leaguePoints || 0,
          pointsDiff: p.pointsDiff || 0,
        });
      }
    });
    // 同名次內依積分與局差排種子高低
    rowAtRank.sort((a, b) => b.leaguePoints - a.leaguePoints || b.pointsDiff - a.pointsDiff);
    qualifiers.push(...rowAtRank);
  }
  return qualifiers;
};

/**
 * 計算兩名選手在全系統所有已完賽聯賽／大賽中的歷史交手紀錄 (Head-to-Head)
 */
export const computePairwiseH2H = (allMatches = [], p1Id, p2Id) => {
  if (!p1Id || !p2Id || p1Id === 'BYE' || p2Id === 'BYE') {
    return { total: 0, p1Wins: 0, p2Wins: 0 };
  }
  let p1Wins = 0;
  let p2Wins = 0;
  (allMatches || []).forEach((m) => {
    if (!m || m.status !== 'completed') return;
    const isPair =
      (m.player1Id === p1Id && m.player2Id === p2Id) ||
      (m.player1Id === p2Id && m.player2Id === p1Id);
    if (!isPair) return;
    if (m.winnerId === p1Id) p1Wins += 1;
    else if (m.winnerId === p2Id) p2Wins += 1;
  });
  return { total: p1Wins + p2Wins, p1Wins, p2Wins };
};
