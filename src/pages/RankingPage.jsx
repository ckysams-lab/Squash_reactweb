// src/pages/RankingPage.jsx (Version 3.0 - Modern PSA World Tour Luxury Ranking Center)

import React, { useState, useMemo } from 'react';
import {
  Search, Trophy as TrophyIcon, Crown, Trash2, Swords, X, Target,
  Plus, Minus, Flame, Sparkles, Copy, Medal, Layers, TrendingUp
} from 'lucide-react';
import { BADGE_DATA } from '../constants/data';
import { parseSquashClasses, isStudentInTrainingClass } from '../features/classes/model';
import { calculateDirectMatchElo, MATCH_WEIGHTS } from '../features/league/elo';
import { useFeedback } from '../context/FeedbackContext';

export default function RankingPage({
  role,
  rankedStudents = [],
  setShowPlayerCard,
  deleteItem,
  adjustPoints,
  leagueMatches = [],
}) {
  const { toast, confirmDialog, promptDialog } = useFeedback();

  // --- 頁面專屬搜尋與分組篩選（下放至本頁避免打字時重繪整個 AppShell）---
  const [searchTerm, setSearchTerm] = useState('');
  const [genderFilter, setGenderFilter] = useState('ALL'); // 'ALL' | 'M' | 'F'
  const [classFilter, setClassFilter] = useState('ALL');

  // --- 既有：對戰室與定級彈窗狀態 ---
  const [matchModalData, setMatchModalData] = useState(null);
  const [matchType, setMatchType] = useState('internal_challenge');
  const [isExternal, setIsExternal] = useState(false);
  const [opponentId, setOpponentId] = useState('');
  const [externalOppName, setExternalOppName] = useState('');
  const [externalOppRating, setExternalOppRating] = useState('1000');
  const [gameScores, setGameScores] = useState([
    { p: '', o: '' }, { p: '', o: '' }, { p: '', o: '' }, { p: '', o: '' }, { p: '', o: '' },
  ]);
  const [calibrationModalData, setCalibrationModalData] = useState(null);
  const [calibrationTier, setCalibrationTier] = useState('1000');

  const availableClasses = useMemo(() => {
    const set = new Set();
    rankedStudents.forEach((s) => {
      parseSquashClasses(s.squashClass).forEach((c) => set.add(c));
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [rankedStudents]);

  // 預先計算每位隊員的戰績、勝率、近期 5 場 Form 與連勝火焰
  const statsByStudentId = useMemo(() => {
    const map = {};
    const completed = (leagueMatches || []).filter((m) => m.status === 'completed');

    rankedStudents.forEach((s) => {
      const sMatches = completed
        .filter(
          (m) =>
            m.player1Id === s.id ||
            m.player2Id === s.id ||
            m.player1Name === s.name ||
            m.player2Name === s.name
        )
        .sort((a, b) => {
          const dateA = new Date(a.date || 0).getTime() || 0;
          const dateB = new Date(b.date || 0).getTime() || 0;
          if (dateB !== dateA) return dateB - dateA;
          return (b.time || '').localeCompare(a.time || '');
        });

      let wins = 0;
      let losses = 0;
      let streak = 0;
      let countingStreak = true;

      const recentFive = [];
      sMatches.forEach((m, idx) => {
        const isWin =
          m.winnerId === s.id ||
          (m.winnerId === m.player1Id && m.player1Name === s.name) ||
          (m.winnerId === m.player2Id && m.player2Name === s.name);
        if (isWin) {
          wins += 1;
          if (countingStreak) streak += 1;
        } else {
          losses += 1;
          countingStreak = false;
        }
        if (idx < 5) {
          recentFive.push({ id: m.id, date: m.date, isWin });
        }
      });

      const played = wins + losses;
      map[s.id] = {
        wins,
        losses,
        played,
        winRate: played > 0 ? Math.round((wins / played) * 100) : null,
        streak,
        recentFive: recentFive.reverse(),
      };
    });

    return map;
  }, [rankedStudents, leagueMatches]);

  // 套用搜尋、性別與訓練班篩選後的排行榜
  const displayStudents = useMemo(() => {
    const q = searchTerm.trim();
    const qUpper = q.toUpperCase();
    return (rankedStudents || []).filter((s) => {
      if (q && !(s.name || '').includes(q) && !(s.class || '').toUpperCase().includes(qUpper)) {
        return false;
      }
      if (genderFilter !== 'ALL') {
        const g = String(s.gender || '').toUpperCase();
        if (genderFilter === 'M' && g !== 'M' && g !== '男') return false;
        if (genderFilter === 'F' && g !== 'F' && g !== '女') return false;
      }
      if (role === 'admin' && classFilter !== 'ALL' && !isStudentInTrainingClass(s, classFilter)) {
        return false;
      }
      return true;
    });
  }, [rankedStudents, searchTerm, genderFilter, classFilter, role]);

  // 頒獎台依目前分組（未搜尋時）動態呈現該組前三名
  const podiumStudents = useMemo(() => {
    const base = rankedStudents.filter((s) => {
      if (genderFilter !== 'ALL') {
        const g = String(s.gender || '').toUpperCase();
        if (genderFilter === 'M' && g !== 'M' && g !== '男') return false;
        if (genderFilter === 'F' && g !== 'F' && g !== '女') return false;
      }
      if (role === 'admin' && classFilter !== 'ALL' && !isStudentInTrainingClass(s, classFilter)) return false;
      return true;
    });
    return base.slice(0, 3);
  }, [rankedStudents, genderFilter, classFilter, role]);

  const maxPoints = useMemo(
    () => Math.max(100, ...displayStudents.map((s) => Number(s.totalPoints) || 0)),
    [displayStudents]
  );

  const avgPoints = useMemo(() => {
    if (displayStudents.length === 0) return 0;
    const sum = displayStudents.reduce((acc, s) => acc + (Number(s.totalPoints) || 0), 0);
    return Math.round(sum / displayStudents.length);
  }, [displayStudents]);

  const handleCopyTopLineup = () => {
    const top = displayStudents.slice(0, 5);
    if (top.length === 0) {
      toast.info('目前清單沒有可複製的隊員。');
      return;
    }
    const scopeLabel = [
      genderFilter === 'M' ? '男子組' : genderFilter === 'F' ? '女子組' : '全隊',
      classFilter !== 'ALL' ? classFilter : '',
    ]
      .filter(Boolean)
      .join(' • ');
    let text = `🏆 BCKLAS 壁球校隊排行榜（${scopeLabel} Top ${top.length}）\n\n`;
    top.forEach((s, idx) => {
      text += `${idx + 1}. ${s.name} (${s.class} ${s.classNo}) — ${s.totalPoints} 分\n`;
    });
    navigator.clipboard
      .writeText(text)
      .then(() => toast.success('已複製目前榜單前 5 名至剪貼簿！'))
      .catch(() => toast.error('複製失敗，請稍後再試。'));
  };

  const openMatchModal = (student) => {
    setMatchModalData(student);
    setGameScores([{ p: '', o: '' }, { p: '', o: '' }, { p: '', o: '' }, { p: '', o: '' }, { p: '', o: '' }]);
    setOpponentId('');
    setIsExternal(false);
    setExternalOppName('');
  };

  const handleScoreChange = (idx, field, val) => {
    const newScores = [...gameScores];
    newScores[idx][field] = val;
    setGameScores(newScores);
  };

  const handleManualAdjust = async (student, isAdd) => {
    const actionStr = isAdd ? '加分' : '扣分';
    const valStr = await promptDialog({
      title: `${student.name} — 手動${actionStr}`,
      message: `請輸入要為 ${student.name} ${actionStr}的數值（正整數）：`,
      defaultValue: '10',
      inputType: 'number',
      required: true,
      validate: (v) => {
        const n = parseInt(v, 10);
        return Number.isNaN(n) || n <= 0 ? '請輸入有效的正整數！' : null;
      },
    });
    if (valStr === null) return;
    const val = parseInt(valStr, 10);

    const finalVal = isAdd ? val : -val;
    const confirmed = await confirmDialog({
      title: `確認${actionStr}`,
      message: `確認為 ${student.name} ${actionStr} ${val} 分？`,
      confirmText: '確定',
    });
    if (confirmed) {
      if (typeof adjustPoints === 'function') {
        adjustPoints(student.id, finalVal, `教練手動${actionStr}`);
        toast.success(`成功為 ${student.name} ${actionStr} ${val} 分！`);
      } else {
        toast.error('系統錯誤：找不到 adjustPoints 函數。');
      }
    }
  };

  const totalP = gameScores.reduce((sum, g) => sum + (parseInt(g.p, 10) || 0), 0);
  const totalO = gameScores.reduce((sum, g) => sum + (parseInt(g.o, 10) || 0), 0);
  const totalPointsMatch = totalP + totalO;
  const playerGames = gameScores.reduce((cnt, g) => {
    const p = parseInt(g.p, 10);
    const o = parseInt(g.o, 10);
    return !Number.isNaN(p) && !Number.isNaN(o) && p > o ? cnt + 1 : cnt;
  }, 0);
  const oppGames = gameScores.reduce((cnt, g) => {
    const p = parseInt(g.p, 10);
    const o = parseInt(g.o, 10);
    return !Number.isNaN(p) && !Number.isNaN(o) && o > p ? cnt + 1 : cnt;
  }, 0);

  let currentOpponent = null;
  let oppRatingForPredict = 1000;
  if (!isExternal && opponentId) {
    currentOpponent = rankedStudents.find((s) => s.id === opponentId);
    if (currentOpponent) oppRatingForPredict = currentOpponent.totalPoints || 1000;
  } else if (isExternal) {
    oppRatingForPredict = parseInt(externalOppRating, 10);
  }

  const playerRatingForPredict = matchModalData?.totalPoints || 1000;
  const predictedWinRate = 1 / (1 + Math.pow(10, (oppRatingForPredict - playerRatingForPredict) / 400));
  const selectedWeight = MATCH_WEIGHTS[matchType] || 1.0;

  const eloPreview =
    totalPointsMatch > 0
      ? calculateDirectMatchElo({
          playerRating: playerRatingForPredict,
          oppRating: oppRatingForPredict,
          playerGames,
          oppGames,
          playerTotalPoints: totalP,
          oppTotalPoints: totalO,
          weight: selectedWeight,
        })
      : null;

  let h2hP1Wins = 0;
  let h2hP2Wins = 0;
  if (matchModalData && !isExternal && opponentId && Array.isArray(leagueMatches)) {
    leagueMatches.forEach((m) => {
      if (m.status === 'completed') {
        const matchPlayersId = [m.player1Id, m.player2Id];
        const matchPlayersName = [m.player1Name, m.player2Name];
        const isP1InMatch = matchPlayersId.includes(matchModalData.id) || matchPlayersName.includes(matchModalData.name);
        const isP2InMatch = matchPlayersId.includes(opponentId) || matchPlayersName.includes(currentOpponent?.name);
        if (isP1InMatch && isP2InMatch) {
          if (m.winnerId === matchModalData.id || (m.player1Name === matchModalData.name && m.winnerId === m.player1Id)) h2hP1Wins++;
          else h2hP2Wins++;
        }
      }
    });
  }

  const handleMatchSubmit = () => {
    if (totalPointsMatch === 0) return toast.warning('請輸入至少一局的比分！');
    const player = matchModalData;
    const playerRating = player.totalPoints || 1000;
    let oppRating;
    let opponentNameForAlert;

    if (!isExternal) {
      if (!opponentId) return toast.warning('請選擇校內對手！');
      const opponent = rankedStudents.find((s) => s.id === opponentId);
      if (!opponent) return;
      oppRating = opponent.totalPoints || 1000;
      opponentNameForAlert = opponent.name;
    } else {
      if (!externalOppRating) return toast.warning('請選擇外部對手的預估實力！');
      oppRating = parseInt(externalOppRating, 10);
      opponentNameForAlert = externalOppName.trim() || '未知外部對手';
    }

    const settlement = calculateDirectMatchElo({
      playerRating,
      oppRating,
      playerGames,
      oppGames,
      playerTotalPoints: totalP,
      oppTotalPoints: totalO,
      weight: MATCH_WEIGHTS[matchType] || 1.0,
    });

    const playerDelta = settlement.playerDelta;
    const oppDelta = settlement.oppDelta;

    if (typeof adjustPoints === 'function') {
      adjustPoints(player.id, playerDelta);
      if (!isExternal) adjustPoints(opponentId, oppDelta);
      toast.success(
        `標準壁球 Elo 結算成功（${playerGames}-${oppGames}）！\n${player.name}: ${playerDelta >= 0 ? '+' + playerDelta : playerDelta} 分\n${
          !isExternal ? opponentNameForAlert + ': ' + (oppDelta >= 0 ? '+' + oppDelta : oppDelta) + ' 分' : '(外校生不紀錄積分)'
        }`
      );
    } else {
      toast.error('找不到 adjustPoints 函數！');
    }
    setMatchModalData(null);
  };

  const handleCalibrationSubmit = () => {
    const player = calibrationModalData;
    const currentPoints = player.totalPoints || 1000;
    const targetPoints = parseInt(calibrationTier, 10);
    const delta = targetPoints - currentPoints;
    if (delta === 0) {
      toast.info('目標積分與目前積分相同，無需調整！');
      setCalibrationModalData(null);
      return;
    }
    if (typeof adjustPoints === 'function') {
      adjustPoints(player.id, delta);
      toast.success(`初始評級設定成功！${player.name} 積分由 ${currentPoints} 調整為 ${targetPoints} 分。`);
    } else {
      toast.error('找不到 adjustPoints 函數！');
    }
    setCalibrationModalData(null);
  };

  const completedTotalMatches = useMemo(
    () => (leagueMatches || []).filter((m) => m.status === 'completed').length,
    [leagueMatches]
  );

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-700 relative font-bold">
      {/* 🌌 PSA World Tour 深色奢華頂部英雄看板 */}
      <div className="relative rounded-[2.5rem] sm:rounded-[3rem] bg-gradient-to-br from-slate-950 via-slate-900 to-indigo-950 p-6 sm:p-10 text-white shadow-2xl overflow-hidden border border-white/10">
        {/* 環境光暈裝飾 */}
        <div className="pointer-events-none absolute -top-24 -right-24 w-80 h-80 rounded-full bg-amber-500/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 -left-24 w-80 h-80 rounded-full bg-blue-600/20 blur-3xl" />

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-400/15 border border-amber-400/30 text-amber-300 text-[11px] font-black uppercase tracking-widest">
              <Sparkles size={12} /> BCKLAS Official Power Rankings
            </div>
            <h2 className="text-3xl sm:text-4xl font-black tracking-tight flex items-center gap-3">
              <TrophyIcon className="text-amber-400" size={32} /> 校隊實力積分排行榜
            </h2>
            <p className="text-slate-400 text-xs sm:text-sm max-w-xl">
              即時 Elo 動態評級、近期 5 場實戰狀態燈與連勝火焰追蹤 — 點擊任意隊員即可開啟專屬球員卡
            </p>
          </div>

          <div className="grid grid-cols-3 gap-3 sm:gap-4 shrink-0">
            <div className="bg-white/5 backdrop-blur-md border border-white/10 rounded-2xl px-4 py-3 text-center">
              <p className="text-[10px] uppercase tracking-widest text-slate-400">上榜人數</p>
              <p className="text-2xl sm:text-3xl font-black font-mono text-white mt-0.5">{displayStudents.length}</p>
            </div>
            <div className="bg-white/5 backdrop-blur-md border border-white/10 rounded-2xl px-4 py-3 text-center">
              <p className="text-[10px] uppercase tracking-widest text-slate-400">平均積分</p>
              <p className="text-2xl sm:text-3xl font-black font-mono text-blue-300 mt-0.5">{avgPoints}</p>
            </div>
            <div className="bg-white/5 backdrop-blur-md border border-white/10 rounded-2xl px-4 py-3 text-center">
              <p className="text-[10px] uppercase tracking-widest text-slate-400">累計完賽</p>
              <p className="text-2xl sm:text-3xl font-black font-mono text-amber-300 mt-0.5">{completedTotalMatches}</p>
            </div>
          </div>
        </div>

        {/* 🏆 冠軍榮耀頒獎台（內嵌於深色舞台，金銀銅質感拉滿） */}
        {podiumStudents.length > 0 && (
          <div className="relative z-10 grid grid-cols-1 md:grid-cols-3 gap-5 mt-10 pt-6 items-end">
            {podiumStudents.map((s, i) => {
              const st = statsByStudentId[s.id] || {};
              const isGold = i === 0;
              const isSilver = i === 1;

              const orderClass = isGold ? 'md:order-2 md:-translate-y-4' : isSilver ? 'md:order-1' : 'md:order-3';
              const cardTheme = isGold
                ? 'bg-gradient-to-b from-amber-400/20 via-amber-500/10 to-slate-900/90 border-amber-400/50 shadow-[0_0_40px_rgba(251,191,36,0.2)]'
                : isSilver
                ? 'bg-gradient-to-b from-slate-300/15 via-slate-400/5 to-slate-900/90 border-slate-300/30'
                : 'bg-gradient-to-b from-orange-400/15 via-orange-500/5 to-slate-900/90 border-orange-400/30';
              const accentText = isGold ? 'text-amber-300' : isSilver ? 'text-slate-200' : 'text-orange-300';
              const badgePill = isGold
                ? 'bg-gradient-to-r from-amber-400 to-yellow-300 text-amber-950'
                : isSilver
                ? 'bg-gradient-to-r from-slate-200 to-slate-300 text-slate-900'
                : 'bg-gradient-to-r from-orange-400 to-amber-500 text-orange-950';
              const rankTitle = isGold ? 'NO.1 CHAMPION' : isSilver ? 'NO.2 RUNNER-UP' : 'NO.3 BRONZE';

              return (
                <div
                  key={s.id}
                  onClick={() => setShowPlayerCard && setShowPlayerCard(s)}
                  className={`relative rounded-[2rem] border p-6 text-center cursor-pointer transition-all duration-300 hover:-translate-y-2 ${orderClass} ${cardTheme}`}
                >
                  {isGold && (
                    <div className="absolute -top-6 left-1/2 -translate-x-1/2 text-amber-300 drop-shadow-[0_0_12px_rgba(251,191,36,0.8)]">
                      <Crown size={40} fill="currentColor" strokeWidth={1.5} />
                    </div>
                  )}

                  <div className="flex justify-center mb-3 mt-1">
                    <div className="relative">
                      <div
                        className={`w-20 h-20 rounded-full overflow-hidden flex items-center justify-center text-3xl font-black border-2 bg-slate-800 ${
                          isGold ? 'border-amber-300 ring-4 ring-amber-400/20' : isSilver ? 'border-slate-300' : 'border-orange-300'
                        }`}
                      >
                        {s.photo_url ? (
                          <img src={s.photo_url} alt={s.name} loading="lazy" decoding="async" className="w-full h-full object-cover" />
                        ) : (
                          <span className={accentText}>{s.name?.[0]}</span>
                        )}
                      </div>
                      <span className={`absolute -bottom-2.5 left-1/2 -translate-x-1/2 whitespace-nowrap px-3 py-0.5 rounded-full text-[9px] font-black tracking-widest shadow-md ${badgePill}`}>
                        {rankTitle}
                      </span>
                    </div>
                  </div>

                  <h3 className="text-xl font-black text-white mt-4 truncate">{s.name}</h3>
                  <p className="text-[11px] text-slate-400 uppercase tracking-widest mt-0.5">
                    {s.class} ({s.classNo}) {st.winRate !== null ? `• 勝率 ${st.winRate}%` : ''}
                  </p>

                  <div className="my-4">
                    <div className={`text-4xl sm:text-5xl font-black font-mono tracking-tight ${accentText}`}>
                      {s.totalPoints}
                    </div>
                    <p className="text-[10px] text-slate-400 uppercase tracking-[0.2em] mt-0.5">Elo Points</p>
                  </div>

                  <div className="flex items-center justify-center gap-2 flex-wrap">
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/10 text-xs font-black text-white/90">
                      <span>{BADGE_DATA[s.badge]?.icon}</span>
                      <span>{s.badge || '無'}</span>
                    </span>
                    {st.streak >= 2 && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-orange-500/20 border border-orange-400/40 text-orange-300 text-[11px] font-black">
                        <Flame size={12} /> {st.streak} 連勝
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 🎛️ 現代化分組篩選與排行榜主體 */}
      <div className="bg-white rounded-[2.5rem] border border-slate-100 shadow-xl shadow-slate-200/40 overflow-hidden">
        {/* 頂部篩選工具列 */}
        <div className="p-5 sm:p-7 border-b border-slate-100 bg-slate-50/70 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-2.5">
              {/* 性別分組膠囊 */}
              <div className="flex bg-slate-200/70 p-1 rounded-xl">
                {[
                  { id: 'ALL', label: '全體總榜' },
                  { id: 'M', label: '男子組' },
                  { id: 'F', label: '女子組' },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setGenderFilter(tab.id)}
                    className={`min-h-[40px] px-3.5 py-2 rounded-lg text-xs font-black transition-all ${
                      genderFilter === tab.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {/* 訓練班篩選（僅教練可見，避免學員查看其他同學所屬班別） */}
              {role === 'admin' && availableClasses.length > 0 && (
                <div className="relative">
                  <Layers size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                  <select
                    value={classFilter}
                    onChange={(e) => setClassFilter(e.target.value)}
                    className="min-h-[42px] pl-8 pr-4 py-2 bg-white border border-slate-200 rounded-xl text-xs font-black text-slate-700 outline-none focus:border-blue-500 cursor-pointer shadow-xs"
                  >
                    <option value="ALL">全部訓練班</option>
                    {availableClasses.map((cls) => (
                      <option key={cls} value={cls}>{cls}</option>
                    ))}
                  </select>
                </div>
              )}

              <button
                type="button"
                onClick={handleCopyTopLineup}
                className="min-h-[42px] px-3.5 py-2 bg-white border border-slate-200 hover:border-blue-400 hover:text-blue-600 text-slate-600 rounded-xl text-xs font-black flex items-center gap-1.5 transition-all shadow-xs"
                title="複製目前分組前 5 名出賽名單"
              >
                <Copy size={13} /> 複製 Top 5
              </button>
            </div>

            {/* 搜尋框 */}
            <div className="relative w-full lg:w-72">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
              <input
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="搜尋姓名或班別..."
                className="w-full min-h-[44px] bg-white border border-slate-200 rounded-2xl py-2.5 pl-11 pr-4 text-sm font-bold outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100 transition-all shadow-xs"
              />
            </div>
          </div>
        </div>

        {/* 現代化排行榜列表 */}
        {displayStudents.length === 0 ? (
          <div className="py-20 text-center text-slate-400 font-bold">
            找不到符合篩選條件的隊員資料。
          </div>
        ) : (
          <>
          {/* 手機端免橫掃卡片版（390px 單手清晰閱讀 Elo、近 5 場與教練按鈕） */}
          <div className="md:hidden divide-y divide-slate-100">
            {displayStudents.map((s, i) => {
              const st = statsByStudentId[s.id] || { wins: 0, losses: 0, played: 0, winRate: null, streak: 0, recentFive: [] };
              const pts = Number(s.totalPoints) || 0;
              const powerPct = Math.max(8, Math.min(100, Math.round((pts / maxPoints) * 100)));
              const rankBadgeStyle =
                i === 0
                  ? 'bg-gradient-to-br from-amber-400 to-yellow-500 text-amber-950 shadow-sm'
                  : i === 1
                  ? 'bg-gradient-to-br from-slate-200 to-slate-300 text-slate-800'
                  : i === 2
                  ? 'bg-gradient-to-br from-orange-300 to-amber-500 text-white'
                  : 'bg-slate-100 text-slate-600';

              return (
                <div
                  key={`mob-${s.id}`}
                  onClick={() => setShowPlayerCard && setShowPlayerCard(s)}
                  className={`p-4 space-y-3 active:bg-blue-50/40 transition-colors cursor-pointer ${i === 0 ? 'bg-amber-50/25' : 'bg-white'}`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className={`inline-flex w-9 h-9 shrink-0 items-center justify-center rounded-xl text-xs font-black ${rankBadgeStyle}`}>
                        {i === 0 ? <Medal size={16} /> : i + 1}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-black text-base text-[#0B1B3A] truncate">{s.name}</span>
                          {st.streak >= 2 && (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-orange-100 text-orange-600 text-[10px] font-black">
                              <Flame size={10} /> {st.streak}連勝
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] font-bold text-slate-400">
                          {s.class} ({s.classNo}){s.badge ? ` · ${s.badge}` : ''}
                        </p>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <span className={`font-mono text-2xl font-black leading-none ${i === 0 ? 'text-amber-600' : 'text-[#0B1B3A]'}`}>
                        {pts}
                      </span>
                      <div className="w-16 h-1.5 bg-slate-100 rounded-full overflow-hidden mt-1.5 ml-auto">
                        <div
                          className={`h-full rounded-full ${i === 0 ? 'bg-amber-400' : 'bg-[#0B1B3A]'}`}
                          style={{ width: `${powerPct}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <div className="flex items-center gap-1">
                      {st.recentFive.length === 0 ? (
                        <span className="text-[10px] text-slate-300 font-bold">尚無對賽</span>
                      ) : (
                        st.recentFive.map((m) => (
                          <span
                            key={m.id}
                            className={`w-5 h-5 rounded-md text-[10px] font-black inline-flex items-center justify-center text-white ${
                              m.isWin ? 'bg-emerald-500' : 'bg-rose-500'
                            }`}
                          >
                            {m.isWin ? 'W' : 'L'}
                          </span>
                        ))
                      )}
                    </div>

                    {role === 'admin' && (
                      <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                        <button type="button" onClick={() => openMatchModal(s)} className="min-w-[38px] min-h-[38px] flex items-center justify-center bg-emerald-50 text-emerald-700 rounded-xl" aria-label="輸入對賽"><Swords size={15} /></button>
                        <button type="button" onClick={() => handleManualAdjust(s, true)} className="min-w-[38px] min-h-[38px] flex items-center justify-center bg-blue-50 text-blue-700 rounded-xl" aria-label="加分"><Plus size={15} /></button>
                        <button type="button" onClick={() => handleManualAdjust(s, false)} className="min-w-[38px] min-h-[38px] flex items-center justify-center bg-orange-50 text-orange-700 rounded-xl" aria-label="扣分"><Minus size={15} /></button>
                        <button type="button" onClick={() => setCalibrationModalData(s)} className="min-w-[38px] min-h-[38px] flex items-center justify-center bg-amber-50 text-amber-700 rounded-xl" aria-label="定級"><Target size={15} /></button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="text-[10px] text-slate-400 uppercase tracking-[0.18em] bg-white border-b border-slate-100 font-black">
                  <th className="px-5 py-4 text-center w-20">排名</th>
                  <th className="px-4 py-4">隊員與班別</th>
                  <th className="px-4 py-4 text-center hidden md:table-cell">戰績 / 勝率</th>
                  <th className="px-4 py-4 text-center">近 5 場狀態</th>
                  <th className="px-4 py-4 text-center hidden sm:table-cell">章別</th>
                  <th className="px-5 py-4 text-right min-w-[150px]">Elo 戰力積分</th>
                  {role === 'admin' && <th className="px-5 py-4 text-center">教練操作</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100/80">
                {displayStudents.map((s, i) => {
                  const st = statsByStudentId[s.id] || { wins: 0, losses: 0, played: 0, winRate: null, streak: 0, recentFive: [] };
                  const pts = Number(s.totalPoints) || 0;
                  const powerPct = Math.max(8, Math.min(100, Math.round((pts / maxPoints) * 100)));
                  const classes = parseSquashClasses(s.squashClass);

                  const rankBadgeStyle =
                    i === 0
                      ? 'bg-gradient-to-br from-amber-400 to-yellow-500 text-amber-950 shadow-md shadow-amber-200 ring-2 ring-amber-200'
                      : i === 1
                      ? 'bg-gradient-to-br from-slate-200 to-slate-300 text-slate-800 shadow-sm'
                      : i === 2
                      ? 'bg-gradient-to-br from-orange-300 to-amber-500 text-white shadow-sm'
                      : 'bg-slate-100 text-slate-500';

                  const barGradient =
                    i === 0
                      ? 'from-amber-400 to-yellow-500'
                      : i === 1
                      ? 'from-slate-400 to-slate-500'
                      : i === 2
                      ? 'from-orange-400 to-amber-500'
                      : 'from-blue-500 to-indigo-500';

                  return (
                    <tr
                      key={s.id}
                      onClick={() => setShowPlayerCard && setShowPlayerCard(s)}
                      className={`group transition-all cursor-pointer ${
                        i === 0
                          ? 'bg-amber-50/30 hover:bg-amber-50/60'
                          : 'hover:bg-blue-50/40'
                      }`}
                    >
                      {/* 排名 */}
                      <td className="px-5 py-4 text-center">
                        <span className={`inline-flex w-10 h-10 items-center justify-center rounded-2xl text-sm font-black transition-transform group-hover:scale-110 ${rankBadgeStyle}`}>
                          {i === 0 ? <Medal size={18} /> : i + 1}
                        </span>
                      </td>

                      {/* 隊員資料 */}
                      <td className="px-4 py-4">
                        <div className="flex items-center gap-3.5">
                          <div className="w-12 h-12 rounded-2xl overflow-hidden bg-gradient-to-br from-slate-100 to-slate-200 flex shrink-0 items-center justify-center text-lg font-black text-slate-500 border-2 border-white shadow-sm group-hover:ring-2 group-hover:ring-blue-400 transition-all">
                            {s.photo_url ? (
                              <img src={s.photo_url} alt={s.name} loading="lazy" decoding="async" className="w-full h-full object-cover" />
                            ) : (
                              s.name?.[0]
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-black text-base sm:text-lg text-slate-800 group-hover:text-blue-700 transition-colors truncate">
                                {s.name}
                              </span>
                              {st.streak >= 2 && (
                                <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-orange-100 text-orange-600 text-[10px] font-black">
                                  <Flame size={11} /> {st.streak}連勝
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                              <span className="text-[11px] text-slate-400 font-bold uppercase tracking-wider">
                                {s.class} ({s.classNo})
                              </span>
                              {role === 'admin' && classes.slice(0, 2).map((c) => (
                                <span key={c} className="text-[10px] px-2 py-0.5 rounded-md bg-blue-50 text-blue-600 font-black">
                                  {c}
                                </span>
                              ))}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* 戰績與勝率 */}
                      <td className="px-4 py-4 text-center hidden md:table-cell">
                        {st.played > 0 ? (
                          <div className="inline-flex flex-col items-center">
                            <span className="font-mono text-xs font-black text-slate-700">
                              <span className="text-emerald-600">{st.wins}W</span> - <span className="text-rose-500">{st.losses}L</span>
                            </span>
                            <span className="text-[10px] font-bold text-slate-400 flex items-center gap-0.5 mt-0.5">
                              <TrendingUp size={10} className="text-emerald-500" /> {st.winRate}%
                            </span>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-300 font-bold">尚無對賽</span>
                        )}
                      </td>

                      {/* 近 5 場狀態燈 */}
                      <td className="px-4 py-4 text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          {st.recentFive.length === 0 ? (
                            <span className="text-[10px] text-slate-300 font-bold tracking-widest">- - - - -</span>
                          ) : (
                            <>
                              {st.recentFive.map((m) => (
                                <span
                                  key={m.id}
                                  title={`${m.date || ''} ${m.isWin ? '勝' : '負'}`}
                                  className={`w-5 h-5 rounded-lg text-[10px] font-black inline-flex items-center justify-center text-white shadow-xs transition-transform group-hover:scale-110 ${
                                    m.isWin
                                      ? 'bg-emerald-500 shadow-emerald-200'
                                      : 'bg-rose-500 shadow-rose-200'
                                  }`}
                                >
                                  {m.isWin ? 'W' : 'L'}
                                </span>
                              ))}
                              {Array.from({ length: 5 - st.recentFive.length }).map((_, idx) => (
                                <span key={`empty-${idx}`} className="w-5 h-5 rounded-lg bg-slate-100 border border-slate-200/70 inline-block" />
                              ))}
                            </>
                          )}
                        </div>
                      </td>

                      {/* 章別 */}
                      <td className="px-4 py-4 text-center hidden sm:table-cell">
                        <div className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-xl border text-xs font-black shadow-xs ${BADGE_DATA[s.badge]?.bg} ${BADGE_DATA[s.badge]?.color} ${BADGE_DATA[s.badge]?.border}`}>
                          <span>{BADGE_DATA[s.badge]?.icon}</span>
                          <span>{s.badge || '無'}</span>
                        </div>
                      </td>

                      {/* 積分與視覺戰力條 */}
                      <td className="px-5 py-4 text-right">
                        <div className="inline-flex flex-col items-end w-full max-w-[140px]">
                          <span className={`font-mono text-2xl sm:text-3xl font-black leading-none ${i === 0 ? 'text-amber-600' : 'text-blue-600'}`}>
                            {pts}
                          </span>
                          <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden mt-2">
                            <div
                              className={`h-full rounded-full bg-gradient-to-r ${barGradient} transition-all duration-700`}
                              style={{ width: `${powerPct}%` }}
                            />
                          </div>
                        </div>
                      </td>

                      {/* 教練操作 */}
                      {role === 'admin' && (
                        <td className="px-5 py-4">
                          <div className="flex justify-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                            <button onClick={() => openMatchModal(s)} className="p-2 bg-emerald-50 text-emerald-600 rounded-xl hover:bg-emerald-600 hover:text-white transition-all shadow-xs" title="輸入對賽成績 (Elo計算)"><Swords size={15} /></button>
                            <button onClick={() => handleManualAdjust(s, true)} className="p-2 bg-blue-50 text-blue-600 rounded-xl hover:bg-blue-600 hover:text-white transition-all shadow-xs" title="手動加分"><Plus size={15} /></button>
                            <button onClick={() => handleManualAdjust(s, false)} className="p-2 bg-orange-50 text-orange-600 rounded-xl hover:bg-orange-600 hover:text-white transition-all shadow-xs" title="手動扣分"><Minus size={15} /></button>
                            <button onClick={() => setCalibrationModalData(s)} className="p-2 bg-amber-50 text-amber-600 rounded-xl hover:bg-amber-600 hover:text-white transition-all shadow-xs" title="設定初始評級 (定級)"><Target size={15} /></button>
                            <button onClick={() => deleteItem('students', s.id)} className="p-2 bg-red-50 text-red-500 rounded-xl hover:bg-red-600 hover:text-white transition-all shadow-xs" title="永久刪除"><Trash2 size={15} /></button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          </>
        )}
      </div>

      {/* Match Modal (包含 Tale of the Tape) */}
      {matchModalData && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-white rounded-[2rem] shadow-2xl w-full max-w-xl overflow-hidden border border-slate-100 max-h-[90vh] overflow-y-auto">
            <div className="p-6 bg-slate-50 border-b flex justify-between items-center sticky top-0 z-10">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-blue-600 text-white rounded-xl shadow-md"><Swords size={20} /></div>
                <h3 className="text-xl font-black text-slate-800">賽前預測與對戰室</h3>
              </div>
              <button onClick={() => setMatchModalData(null)} className="p-2 text-slate-400 hover:bg-slate-200 rounded-full transition-all"><X size={20} /></button>
            </div>
            <div className="p-6 space-y-5">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-[10px] font-bold text-blue-500 uppercase tracking-widest mb-1 block">主角球員 (本校)</label>
                  <div className="p-3 bg-blue-50 border border-blue-100 text-blue-700 rounded-xl font-black">{matchModalData.name}</div>
                </div>
                <div>
                  <label className="flex items-center justify-between text-[10px] font-bold text-orange-500 uppercase tracking-widest mb-1">
                    <span>選擇對手</span>
                    <label className="flex items-center gap-1 cursor-pointer text-slate-400 hover:text-orange-500">
                      <input type="checkbox" checked={isExternal} onChange={(e) => setIsExternal(e.target.checked)} className="rounded" />
                      外校
                    </label>
                  </label>
                  {!isExternal ? (
                    <select className="w-full p-3 bg-orange-50 border border-orange-100 rounded-xl font-black text-orange-700 outline-none focus:border-orange-500 transition-all" value={opponentId} onChange={(e) => { setOpponentId(e.target.value); setMatchType('internal_challenge'); }}>
                      <option value="">-- 點擊選擇校內對手 --</option>
                      {rankedStudents.filter((s) => s.id !== matchModalData.id).map((s) => (<option key={s.id} value={s.id}>{s.name} (積分: {s.totalPoints || 1000})</option>))}
                    </select>
                  ) : (
                    <div className="space-y-2 animate-in fade-in">
                      <input type="text" placeholder="外校選手名稱 (例: 男拔-陳大文)" className="w-full p-3 bg-white border border-orange-200 rounded-xl font-bold text-slate-700 outline-none focus:border-orange-500 text-sm" value={externalOppName} onChange={(e) => setExternalOppName(e.target.value)} />
                      <select className="w-full p-3 bg-white border border-orange-200 rounded-xl font-bold text-slate-700 outline-none text-sm" value={externalOppRating} onChange={(e) => setExternalOppRating(e.target.value)}>
                        <option value="800">預估實力: 新手起步 (~800分)</option>
                        <option value="1000">預估實力: 一般水準 (~1000分)</option>
                        <option value="1300">預估實力: 學界種子 (~1300分)</option>
                        <option value="1600">預估實力: 區際精英 (~1600分)</option>
                      </select>
                    </div>
                  )}
                </div>
              </div>

              {(opponentId || isExternal) && (
                <div className="bg-slate-900 rounded-2xl p-5 shadow-inner relative overflow-hidden animate-in zoom-in-95 duration-300">
                  <h4 className="text-center font-black text-slate-400 uppercase tracking-[0.3em] text-[10px] mb-4">Tale of the Tape</h4>
                  <div className="flex justify-between items-center text-white mb-2 relative z-10">
                    <div className="text-center">
                      <div className="text-2xl font-black text-blue-400 font-mono">{playerRatingForPredict}</div>
                      <div className="text-[10px] text-slate-400 uppercase tracking-widest">Elo Rating</div>
                    </div>
                    <div className="px-4 py-1 rounded-full bg-slate-800 border border-slate-700 text-xs font-black text-slate-300">VS</div>
                    <div className="text-center">
                      <div className="text-2xl font-black text-orange-400 font-mono">{oppRatingForPredict}</div>
                      <div className="text-[10px] text-slate-400 uppercase tracking-widest">{isExternal ? '預估 Elo' : 'Elo Rating'}</div>
                    </div>
                  </div>
                  <div className="mt-6 relative z-10">
                    <div className="flex justify-between text-[10px] font-bold text-white mb-1 uppercase tracking-wider">
                      <span className="text-blue-400">勝率預測: {(predictedWinRate * 100).toFixed(1)}%</span>
                      <span className="text-orange-400">{((1 - predictedWinRate) * 100).toFixed(1)}%</span>
                    </div>
                    <div className="w-full h-3 bg-slate-800 rounded-full overflow-hidden flex">
                      <div className="bg-blue-500 h-full transition-all duration-1000" style={{ width: `${predictedWinRate * 100}%` }} />
                      <div className="bg-orange-500 h-full transition-all duration-1000" style={{ width: `${(1 - predictedWinRate) * 100}%` }} />
                    </div>
                  </div>
                  {!isExternal && (
                    <div className="mt-5 pt-4 border-t border-slate-700 flex justify-center items-center gap-8 relative z-10 animate-in fade-in">
                      <div className="text-center"><div className="text-lg font-black text-blue-400">{h2hP1Wins}</div><div className="text-[9px] text-slate-500 uppercase tracking-widest">Wins</div></div>
                      <div className="text-[10px] text-slate-400 font-bold bg-slate-800 px-3 py-1 rounded-full">歷史對戰 (H2H)</div>
                      <div className="text-center"><div className="text-lg font-black text-orange-400">{h2hP2Wins}</div><div className="text-[9px] text-slate-500 uppercase tracking-widest">Wins</div></div>
                    </div>
                  )}
                </div>
              )}

              <div>
                <label className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-2 block mt-2">比賽波幅與重要性 (K-Factor)</label>
                <select className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-700 outline-none focus:border-blue-500" value={matchType} onChange={(e) => setMatchType(e.target.value)}>
                  <option value="internal_challenge">日常校內挑戰賽 (常規波動 x1.0)</option>
                  <option value="friendly_match">友誼賽/交流賽 (中度波動 x1.2)</option>
                  <option value="inter_school">學界官方比賽 (高度波動 x1.5)</option>
                  <option value="regional_elite">區際/全港錦標賽 (極度波動 x2.0)</option>
                </select>
              </div>

              <div className="pt-2">
                <label className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-3 block">輸入每局分數（以局數定勝負，同級對決固定有 ±16 分起跳變動）</label>
                <div className="space-y-3 bg-slate-50 p-5 rounded-[1.5rem] border border-slate-200 shadow-inner">
                  <div className="flex text-[10px] font-black text-slate-400 uppercase tracking-widest text-center px-4 mb-2">
                    <div className="flex-1 text-blue-600 text-left">主角得分</div><div className="w-12">VS</div><div className="flex-1 text-orange-600 text-right">對手得分</div>
                  </div>
                  {[1, 2, 3, 4, 5].map((gameNum, idx) => (
                    <div key={gameNum} className="flex items-center justify-between gap-3">
                      <span className="text-xs font-black text-slate-300 w-6">G{gameNum}</span>
                      <input type="number" min="0" placeholder="-" className="w-full p-3 text-center bg-white border border-slate-200 rounded-xl font-black text-blue-600 focus:border-blue-500 shadow-sm" value={gameScores[idx].p} onChange={(e) => handleScoreChange(idx, 'p', e.target.value)} />
                      <span className="text-slate-300 font-bold">-</span>
                      <input type="number" min="0" placeholder="-" className="w-full p-3 text-center bg-white border border-slate-200 rounded-xl font-black text-orange-600 focus:border-orange-500 shadow-sm" value={gameScores[idx].o} onChange={(e) => handleScoreChange(idx, 'o', e.target.value)} />
                    </div>
                  ))}
                </div>
              </div>
            </div>
            <div className="p-6 bg-slate-50 border-t flex flex-wrap justify-between items-center gap-3 sticky bottom-0">
              <div className="text-xs font-bold text-slate-500">
                {eloPreview ? (
                  <span className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded-md bg-slate-200/80 text-slate-700 font-black tabular-nums">
                      局數 {playerGames} - {oppGames}
                    </span>
                    <span className={`font-black tabular-nums ${eloPreview.playerDelta >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                      主角 {eloPreview.playerDelta >= 0 ? `+${eloPreview.playerDelta}` : eloPreview.playerDelta}
                    </span>
                    {!isExternal && (
                      <span className={`font-black tabular-nums ${eloPreview.oppDelta >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                        / 對手 {eloPreview.oppDelta >= 0 ? `+${eloPreview.oppDelta}` : eloPreview.oppDelta}
                      </span>
                    )}
                  </span>
                ) : (
                  '輸入局分後即時顯示預估 Elo 變動'
                )}
              </div>
              <div className="flex gap-2">
                <button onClick={() => setMatchModalData(null)} className="px-6 py-3 rounded-xl font-bold text-slate-500 hover:bg-slate-200 transition-all">取消</button>
                <button onClick={handleMatchSubmit} className="px-6 py-3 rounded-xl font-black bg-blue-600 text-white hover:bg-blue-700 shadow-md hover:shadow-lg transition-all">確認結算</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Calibration Modal */}
      {calibrationModalData && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-white rounded-[2rem] shadow-2xl w-full max-w-md overflow-hidden border border-slate-100">
            <div className="p-6 bg-amber-50 border-b border-amber-100 flex justify-between items-center">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-amber-200 text-amber-700 rounded-xl"><Target size={20} /></div>
                <h3 className="text-xl font-black text-slate-800">設定初始評級</h3>
              </div>
              <button onClick={() => setCalibrationModalData(null)} className="p-2 text-slate-400 hover:bg-amber-200/50 rounded-full transition-all"><X size={20} /></button>
            </div>
            <div className="p-6 space-y-6">
              <div className="text-sm text-slate-600 font-bold bg-slate-50 p-4 rounded-xl border">
                為 <span className="text-amber-600">{calibrationModalData.name}</span> 設定基準積分。<br /><br />
                目前積分：<span className="text-lg text-blue-600 font-black">{calibrationModalData.totalPoints || 1000} 分</span>
              </div>
              <div>
                <select className="w-full p-4 bg-white border-2 border-amber-200 rounded-xl font-bold text-slate-700 outline-none focus:border-amber-500 text-lg" value={calibrationTier} onChange={(e) => setCalibrationTier(e.target.value)}>
                  <option value="800">800 分 - 發展梯隊</option>
                  <option value="1000">1000 分 - 基礎梯隊</option>
                  <option value="1300">1300 分 - 校隊儲備</option>
                  <option value="1600">1600 分 - 校隊主力</option>
                  <option value="2000">2000 分 - 精英梯隊</option>
                </select>
              </div>
            </div>
            <div className="p-6 bg-slate-50 border-t flex justify-end gap-3">
              <button onClick={() => setCalibrationModalData(null)} className="px-6 py-3 rounded-xl font-bold text-slate-500 hover:bg-slate-200 transition-all">取消</button>
              <button onClick={handleCalibrationSubmit} className="px-6 py-3 rounded-xl font-black bg-amber-500 text-white hover:bg-amber-600 shadow-md transition-all">確認套用</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
