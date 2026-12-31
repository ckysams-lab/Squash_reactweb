// src/features/league/boxLeague.js — 對標 ClubLocker / RankedIn 的組別升降循環賽（Box League）核心引擎

/**
 * 將 0-based 索引轉為標準 Box 名稱：0 -> "Box A", 1 -> "Box B", ..., 25 -> "Box Z", 26 -> "Box AA"
 */
export function formatBoxName(index = 0) {
  let n = Math.max(0, Math.floor(Number(index) || 0));
  let letters = '';
  do {
    letters = String.fromCharCode(65 + (n % 26)) + letters;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return `Box ${letters}`;
}

/**
 * 解析組別名稱是否為 Box League 組別（例如 "Box A"、"Box B (挑戰組)"），回傳 0-based 索引；非 Box 回傳 -1
 */
export function parseBoxIndex(groupName = '') {
  const match = String(groupName || '').trim().match(/^Box\s+([A-Z]+)(?:\b|\s|\()/i);
  if (!match) return -1;
  const letters = match[1].toUpperCase();
  let idx = 0;
  for (let i = 0; i < letters.length; i++) {
    idx = idx * 26 + (letters.charCodeAt(i) - 64);
  }
  return idx - 1;
}

export const MAX_BOX_SIZE = 10;

/**
 * 依據目標每組人數切分總人數，並自動平衡尾組（避免尾組只剩 1–2 人無法打循環賽，且嚴格不超過 MAX_BOX_SIZE 10 人上限）
 */
export function computeBalancedBoxSizes(totalPlayers, targetBoxSize = 4) {
  const total = Math.max(0, Math.floor(Number(totalPlayers) || 0));
  const size = Math.min(MAX_BOX_SIZE, Math.max(3, Math.floor(Number(targetBoxSize) || 4)));
  if (total === 0) return [];
  if (total <= size) return [total];

  const sizes = [];
  let remaining = total;
  while (remaining > 0) {
    const chunk = Math.min(size, remaining);
    sizes.push(chunk);
    remaining -= chunk;
  }

  // 若尾組僅 1 人：未達 10 人上限時併入前一組（例 4 + 1 -> 5）；若前一組已滿 10 人則均分最後兩組（例 10 + 1 -> 6 + 5）
  if (sizes.length >= 2 && sizes[sizes.length - 1] === 1) {
    if (sizes[sizes.length - 2] + 1 <= MAX_BOX_SIZE) {
      sizes.pop();
      sizes[sizes.length - 1] += 1;
    } else {
      const combined = sizes[sizes.length - 2] + sizes[sizes.length - 1];
      sizes[sizes.length - 2] = Math.ceil(combined / 2);
      sizes[sizes.length - 1] = Math.floor(combined / 2);
    }
  } else if (sizes.length >= 2 && sizes[sizes.length - 1] === 2 && sizes[sizes.length - 2] >= 4) {
    // 若尾組僅 2 人且前一組 >= 4 人，從前一組撥 1 人過去（例如 4 + 2 -> 3 + 3，10 + 2 -> 9 + 3）
    sizes[sizes.length - 2] -= 1;
    sizes[sizes.length - 1] += 1;
  }

  return sizes;
}

/**
 * 首期開賽：將隊員按 Elo 積分由高至低自動編入 Box A、Box B、Box C...
 */
export function seedInitialBoxes(players = [], { boxSize = 4 } = {}) {
  const uniqueMap = new Map();
  (Array.isArray(players) ? players : []).forEach((p) => {
    if (!p?.id) return;
    const elo = Number(p.totalPoints ?? p.points) || 0;
    if (!uniqueMap.has(p.id)) {
      uniqueMap.set(p.id, { ...p, elo });
    }
  });

  const sorted = Array.from(uniqueMap.values()).sort((a, b) => {
    if (b.elo !== a.elo) return b.elo - a.elo;
    const clsCmp = String(a.class || '').localeCompare(String(b.class || ''));
    if (clsCmp !== 0) return clsCmp;
    return String(a.name || '').localeCompare(String(b.name || ''));
  });

  const sizes = computeBalancedBoxSizes(sorted.length, boxSize);
  const boxes = [];
  let cursor = 0;

  sizes.forEach((count, boxIndex) => {
    const groupName = formatBoxName(boxIndex);
    const slice = sorted.slice(cursor, cursor + count).map((p, seedInBox) => ({
      id: p.id,
      name: p.name || '未命名',
      class: p.class || '',
      classNo: p.classNo ?? '',
      points: p.elo,
      seedInBox: seedInBox + 1,
      movement: 'seed',
      fromGroup: null,
    }));
    boxes.push({
      boxIndex,
      groupName,
      players: slice,
    });
    cursor += count;
  });

  return boxes;
}

/**
 * 月結自動升降班引擎：根據上一期各 Box 積分榜排名，自動將每組前 promoteCount 名升上一格、尾 relegateCount 名降下一格
 * @param {Array<{ groupName: string, standings: Array<{ id: string, name: string, class?: string }> }>} previousBoxes
 */
export function computeNextCycleBoxes(previousBoxes = [], { promoteCount = 1, relegateCount = 1 } = {}) {
  const validBoxes = (Array.isArray(previousBoxes) ? previousBoxes : [])
    .filter((b) => Array.isArray(b?.standings) && b.standings.length > 0)
    .map((b, idx) => {
      const parsedIdx = parseBoxIndex(b.groupName);
      return {
        ...b,
        sortIdx: parsedIdx >= 0 ? parsedIdx : idx,
      };
    })
    .sort((a, b) => a.sortIdx - b.sortIdx);

  const numBoxes = validBoxes.length;
  if (numBoxes === 0) return [];

  const pCap = Math.max(1, Math.floor(Number(promoteCount) || 1));
  const rCap = Math.max(1, Math.floor(Number(relegateCount) || 1));

  // 為每個新 Box 準備三個桶：[由上組降落, 留在本組, 由下組升上]
  const buckets = Array.from({ length: numBoxes }, () => ({
    relegatedIn: [],
    stayed: [],
    promotedIn: [],
  }));

  validBoxes.forEach((box, idx) => {
    const list = box.standings;
    const len = list.length;
    const upCount = idx === 0 ? 0 : Math.min(pCap, Math.floor(len / 2));
    const downCount = idx === numBoxes - 1 ? 0 : Math.min(rCap, Math.max(0, Math.min(Math.floor(len / 2), len - upCount)));

    list.forEach((player, pos) => {
      const entryBase = {
        id: player.id,
        name: player.name || '未命名',
        class: player.class && player.class !== 'EXT' ? player.class : '',
        prevRank: pos + 1,
        fromGroup: box.groupName,
      };

      if (pos < upCount) {
        buckets[idx - 1].promotedIn.push({ ...entryBase, movement: 'promoted' });
      } else if (pos >= len - downCount && downCount > 0) {
        buckets[idx + 1].relegatedIn.push({ ...entryBase, movement: 'relegated' });
      } else {
        buckets[idx].stayed.push({ ...entryBase, movement: 'stayed' });
      }
    });
  });

  return buckets.map((bucket, boxIndex) => ({
    boxIndex,
    groupName: formatBoxName(boxIndex),
    players: [...bucket.relegatedIn, ...bucket.stayed, ...bucket.promotedIn],
  }));
}

/**
 * 判斷某名次在 Box 積分榜中屬於「升班區 (promotion)」、「降班區 (relegation)」或一般名次 (null)
 */
export function resolveBoxZone(
  rank,
  totalPlayers,
  { boxIndex = -1, totalBoxes = 0, promoteCount = 1, relegateCount = 1 } = {}
) {
  if (boxIndex < 0 || totalBoxes < 2 || totalPlayers < 3) return null;
  const pCap = Math.max(1, Math.floor(Number(promoteCount) || 1));
  const rCap = Math.max(1, Math.floor(Number(relegateCount) || 1));

  const upCount = boxIndex === 0 ? 0 : Math.min(pCap, Math.floor(totalPlayers / 2));
  const downCount =
    boxIndex >= totalBoxes - 1
      ? 0
      : Math.min(rCap, Math.max(0, Math.min(Math.floor(totalPlayers / 2), totalPlayers - upCount)));

  if (upCount > 0 && rank <= upCount) return 'promotion';
  if (downCount > 0 && rank > totalPlayers - downCount) return 'relegation';
  return null;
}

/**
 * 由分好的 Boxes 產生完整單循環對戰 Payload 清單（相容現有 league_matches 集合結構）
 */
export function buildBoxRoundRobinPayloads(
  boxes = [],
  { tournamentName = '', promoteCount = 1, relegateCount = 1 } = {}
) {
  const cleanTournament = String(tournamentName || '').trim();
  if (!cleanTournament) return [];

  const activeBoxes = (Array.isArray(boxes) ? boxes : []).filter(
    (b) => Array.isArray(b?.players) && b.players.length >= 2
  );
  const totalBoxes = activeBoxes.length;
  const payloads = [];

  activeBoxes.forEach((box, idx) => {
    const groupName = box.groupName || formatBoxName(idx);
    const players = box.players;
    for (let i = 0; i < players.length; i++) {
      for (let j = i + 1; j < players.length; j++) {
        const p1 = players[i];
        const p2 = players[j];
        if (!p1?.id || !p2?.id || p1.id === p2.id) continue;
        payloads.push({
          tournamentName: cleanTournament,
          groupName,
          matchType: 'internal',
          isTeamMatch: false,
          isBoxLeague: true,
          boxIndex: idx,
          totalBoxes,
          promoteCount: Number(promoteCount) || 1,
          relegateCount: Number(relegateCount) || 1,
          player1Id: p1.id,
          player1Name: p1.name,
          player2Id: p2.id,
          player2Name: p2.name,
          status: 'scheduled',
          score1: 0,
          score2: 0,
          winnerId: null,
          date: 'TBD',
          time: 'TBD',
          venue: 'TBD',
        });
      }
    }
  });

  return payloads;
}

/**
 * 自動推算下一期 Box League 建議賽事名稱（例如「2026年1月 Box League」->「2026年2月 Box League」）
 */
export function suggestNextBoxCycleName(currentName = '') {
  const raw = String(currentName || '').trim();
  if (!raw) {
    const now = new Date();
    return `${now.getFullYear()}年${now.getMonth() + 1}月 校隊升降級 Box League`;
  }

  // 匹配 YYYY年M月
  const ymMatch = raw.match(/(\d{4})年\s*(\d{1,2})月/);
  if (ymMatch) {
    let year = Number(ymMatch[1]);
    let month = Number(ymMatch[2]) + 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
    return raw.replace(ymMatch[0], `${year}年${month}月`);
  }

  // 匹配 第 X 期 / Cycle X
  const cycleMatch = raw.match(/第\s*(\d+)\s*期/);
  if (cycleMatch) {
    const nextNum = Number(cycleMatch[1]) + 1;
    return raw.replace(cycleMatch[0], `第 ${nextNum} 期`);
  }

  return `${raw} (新一期)`;
}
