// src/components/UmpirePanelModal.jsx — 世界級 PSA / WSF 官方壁球裁判控制台 (Pro Umpire Console v5.0)

import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  X, Activity, RotateCcw, Play, Pause, Flag, Crosshair, TrendingDown,
  ListChecks, Sun, Timer, Volume2, VolumeX, ArrowLeftRight, BarChart3,
  AlertTriangle, Download, Plus, Trophy, ShieldAlert
} from 'lucide-react';
import { collection, doc, serverTimestamp, addDoc, updateDoc, writeBatch, increment } from 'firebase/firestore';
import { useFeedback } from '../context/FeedbackContext';
import { sanitizeCsvCell } from '../utils/helpers';
import { calculateMatchEloSettlement } from '../features/league/elo';
import {
  getBallPointStatus,
  buildWsfCallScript,
  computeLiveMatchStats,
} from '../features/umpire/engine';

/** 使用瀏覽器原生 Web Audio 播放清脆提示音（無需外部音效檔） */
function playChime(freq = 880, duration = 0.18) {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.15, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + duration);
  } catch {
    // 瀏覽器靜音政策或未互動時靜默略過
  }
}

const UmpirePanelModal = ({
  onClose,
  activeLeagueMatch,
  setActiveLeagueMatch,
  liveMatches = [],
  leagueMatches = [],
  students = [],
  rankedStudents = [],
  db,
  appId,
}) => {
  const { toast, confirmDialog } = useFeedback();

  const activeLiveList = useMemo(
    () => (liveMatches || []).filter((m) => m.status === 'live'),
    [liveMatches]
  );

  const [selectedLiveId, setSelectedLiveId] = useState(null);
  const [showSetup, setShowSetup] = useState(Boolean(activeLeagueMatch) || activeLiveList.length === 0);

  // 開賽設定
  const [p1Name, setP1Name] = useState(activeLeagueMatch ? activeLeagueMatch.player1Name : '');
  const [p2Name, setP2Name] = useState(activeLeagueMatch ? activeLeagueMatch.player2Name : '');
  const [matchFormat, setMatchFormat] = useState('11');
  const [bestOf, setBestOf] = useState('3');
  const [startingServer, setStartingServer] = useState(1);

  // 裁判輔助狀態
  const [swappedSides, setSwappedSides] = useState(false);
  const [voiceEnabled, setVoiceEnabled] = useState(false);
  const [rightTab, setRightTab] = useState('sheet'); // 'sheet' | 'stats'
  const [wakeLockActive, setWakeLockActive] = useState(false);

  // WSF 官方計時器（熱身 4:00 / 局間 1:30 / 傷停 3:00）
  const [timerLabel, setTimerLabel] = useState('90秒局間');
  const [timeLeft, setTimeLeft] = useState(0);
  const [isTimerRunning, setIsTimerRunning] = useState(false);
  const timerRef = useRef(null);

  // 目前正在執法的場次
  const activeMatch = useMemo(() => {
    if (activeLiveList.length === 0) return null;
    if (selectedLiveId) {
      const found = activeLiveList.find((m) => m.id === selectedLiveId);
      if (found) return found;
    }
    if (activeLeagueMatch) {
      const linked = activeLiveList.find((m) => m.leagueMatchId === activeLeagueMatch.id);
      if (linked) return linked;
    }
    return activeLiveList[0];
  }, [activeLiveList, selectedLiveId, activeLeagueMatch]);

  // 螢幕常亮（Screen Wake Lock）
  useEffect(() => {
    let sentinel = null;
    let cancelled = false;
    const requestLock = async () => {
      try {
        if ('wakeLock' in navigator) {
          sentinel = await navigator.wakeLock.request('screen');
          if (!cancelled) setWakeLockActive(true);
          sentinel.addEventListener('release', () => {
            if (!cancelled) setWakeLockActive(false);
          });
        }
      } catch {
        // 靜默略過
      }
    };
    requestLock();
    return () => {
      cancelled = true;
      if (sentinel) sentinel.release().catch(() => {});
    };
  }, []);

  // 計時器倒數與 WSF 提示音（熱身半場 2:00、剩餘 15 秒、時間到）
  useEffect(() => {
    if (isTimerRunning && timeLeft > 0) {
      timerRef.current = setTimeout(() => {
        const next = timeLeft - 1;
        setTimeLeft(next);
        if (timerLabel === '4分鐘熱身' && next === 120) {
          playChime(660, 0.25);
          toast.info('⏱️ 熱身時間過半（Half-Time），請雙方交換場地熱身！');
        } else if (next === 15) {
          playChime(784, 0.2);
          toast.info('⏱️ 剩餘 15 秒（Fifteen seconds）！');
        } else if (next === 0) {
          playChime(1046, 0.4);
          toast.warning(`⏱️ ${timerLabel} 結束（Time）！`);
          setIsTimerRunning(false);
        }
      }, 1000);
    } else if (timeLeft === 0) {
      setIsTimerRunning(false);
    }
    return () => clearTimeout(timerRef.current);
  }, [isTimerRunning, timeLeft, timerLabel, toast]);

  const formatTime = (seconds) => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  const startPresetTimer = (seconds, label) => {
    setTimerLabel(label);
    setTimeLeft(seconds);
    setIsTimerRunning(true);
    playChime(523, 0.12);
  };

  const speakCall = useCallback((text) => {
    if (!voiceEnabled || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = 'en-GB';
      utter.rate = 1.02;
      window.speechSynthesis.speak(utter);
    } catch {
      // 忽略語音不支援
    }
  }, [voiceEnabled]);

  const startLiveMatch = async () => {
    if (!p1Name.trim() || !p2Name.trim()) return toast.warning('請確認雙方球員姓名');
    try {
      const docRef = await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'live_matches'), {
        player1: p1Name.trim(),
        player2: p2Name.trim(),
        score1: 0,
        score2: 0,
        games1: 0,
        games2: 0,
        server: startingServer,
        serveSide: 'R',
        status: 'live',
        format: parseInt(matchFormat, 10),
        bestOf: parseInt(bestOf, 10),
        matchWinner: null,
        leagueMatchId: activeLeagueMatch ? activeLeagueMatch.id : null,
        pointLog: [],
        gameScores: [],
        startedAt: new Date().toISOString(),
        updatedAt: serverTimestamp(),
      });
      setSelectedLiveId(docRef.id);
      setShowSetup(false);
      if (!activeLeagueMatch) {
        setP1Name('');
        setP2Name('');
      }
      toast.success('裁判轉播台已啟動！');
    } catch (e) {
      console.error(e);
      toast.error('啟動失敗，請檢查網絡連線。');
    }
  };

  // 即時一鍵撤銷上一球（免彈窗阻斷，完整還原發球權與發球區）
  const handleUndoAction = useCallback(async (match) => {
    const currentLog = match?.pointLog || [];
    if (currentLog.length === 0) return;
    const matchRef = doc(db, 'artifacts', appId, 'public', 'data', 'live_matches', match.id);
    const lastAction = currentLog[currentLog.length - 1];
    const currentGameNum = (match.games1 || 0) + (match.games2 || 0) + 1;

    if (lastAction.game && lastAction.game !== currentGameNum) {
      toast.warning('上一球屬於已結算的上一局，無法跨局撤銷。');
      return;
    }

    const newLog = currentLog.slice(0, -1);
    const prevInGame = [...newLog].reverse().find((l) => (l.game || currentGameNum) === currentGameNum);

    await updateDoc(matchRef, {
      score1: prevInGame ? prevInGame.p1Score : 0,
      score2: prevInGame ? prevInGame.p2Score : 0,
      server: lastAction.prevServer || match.server,
      serveSide: lastAction.prevServeSide || 'R',
      pointLog: newLog,
      updatedAt: serverTimestamp(),
    });
    toast.info('已撤銷上一球紀錄');
  }, [db, appId, toast]);

  const handleAction = useCallback(async (match, playerNum, actionType, cause = null) => {
    if (!match || match.matchWinner) return toast.info('比賽已經結束！');
    const matchRef = doc(db, 'artifacts', appId, 'public', 'data', 'live_matches', match.id);
    let newScore1 = match.score1 || 0;
    let newScore2 = match.score2 || 0;
    let newServer = match.server || 1;
    let newServeSide = match.serveSide || 'R';
    let isGameWon = false;
    let handOut = false;

    const awardsPoint =
      actionType === 'normal_win' ||
      actionType === 'stroke' ||
      actionType === 'no_let' ||
      actionType === 'conduct_stroke';

    if (awardsPoint) {
      const scoringPlayer =
        actionType === 'no_let' || actionType === 'conduct_stroke'
          ? playerNum === 1 ? 2 : 1
          : playerNum;

      if (scoringPlayer === 1) newScore1 += 1;
      if (scoringPlayer === 2) newScore2 += 1;

      if (match.server === scoringPlayer) {
        newServeSide = match.serveSide === 'R' ? 'L' : 'R';
      } else {
        newServer = scoringPlayer;
        newServeSide = 'R';
        handOut = true;
      }

      const targetScore = parseInt(match.format, 10) || 11;
      const diff = Math.abs(newScore1 - newScore2);
      if (Math.max(newScore1, newScore2) >= targetScore && diff >= 2) {
        isGameWon = true;
      }
    }

    const newLogEntry = {
      id: Date.now(),
      game: (match.games1 || 0) + (match.games2 || 0) + 1,
      p1Score: newScore1,
      p2Score: newScore2,
      actionBy: playerNum,
      type: actionType,
      cause: cause || actionType,
      handOut,
      serveSide: newServeSide,
      prevServer: match.server,
      prevServeSide: match.serveSide,
      timestamp: new Date().toISOString(),
    };

    let updateData = {
      score1: newScore1,
      score2: newScore2,
      server: newServer,
      serveSide: newServeSide,
      pointLog: [...(match.pointLog || []), newLogEntry],
      updatedAt: serverTimestamp(),
    };

    // 語音播報最新標準裁判口令
    const callScript = buildWsfCallScript({
      score1: newScore1,
      score2: newScore2,
      server: newServer,
      serveSide: newServeSide,
      player1: match.player1,
      player2: match.player2,
      games1: match.games1,
      games2: match.games2,
      format: match.format,
      bestOf: match.bestOf,
      lastAction: newLogEntry,
    });
    speakCall(callScript.en);

    if (isGameWon) {
      const winningPlayerName = newScore1 > newScore2 ? match.player1 : match.player2;
      const gameWinnerNum = newScore1 > newScore2 ? 1 : 2;
      const currentGameScore = { p1: newScore1, p2: newScore2 };
      const newGameScores = [...(match.gameScores || []), currentGameScore];
      updateData.gameScores = newGameScores;

      const confirmed = await confirmDialog({
        title: `第 ${(match.games1 || 0) + (match.games2 || 0) + 1} 局結束`,
        message: `${winningPlayerName} 以 ${newScore1} - ${newScore2} 贏得本局！確認結算並進入下一局嗎？`,
        confirmText: '確認結算本局',
      });
      if (!confirmed) return;

      const newGames1 = gameWinnerNum === 1 ? (match.games1 || 0) + 1 : (match.games1 || 0);
      const newGames2 = gameWinnerNum === 2 ? (match.games2 || 0) + 1 : (match.games2 || 0);
      const gamesNeededToWin = match.bestOf === 1 ? 1 : match.bestOf === 3 ? 2 : 3;

      updateData = {
        ...updateData,
        score1: 0,
        score2: 0,
        games1: newGames1,
        games2: newGames2,
        server: gameWinnerNum,
        serveSide: 'R',
      };

      if (newGames1 === gamesNeededToWin || newGames2 === gamesNeededToWin) {
        const matchWinnerNum = newGames1 === gamesNeededToWin ? 1 : 2;
        updateData.matchWinner = matchWinnerNum;
        playChime(1046, 0.45);

        if (match.leagueMatchId) {
          const lMatch = leagueMatches.find((m) => m.id === match.leagueMatchId);
          if (lMatch) {
            const isP1Win = matchWinnerNum === 1;
            const winnerId = isP1Win ? lMatch.player1Id : lMatch.player2Id;
            const winnerName = isP1Win ? lMatch.player1Name : lMatch.player2Name;
            const winnerSeed = isP1Win ? lMatch.player1Seed : lMatch.player2Seed;
            const loserId = isP1Win ? lMatch.player2Id : lMatch.player1Id;
            const loserName = isP1Win ? lMatch.player2Name : lMatch.player1Name;
            const loserSeed = isP1Win ? lMatch.player2Seed : lMatch.player1Seed;

            const gameScoresStr = newGameScores.map((g) => `${g.p1}-${g.p2}`).join(', ');
            const totalPoints1 = newGameScores.reduce((s, g) => s + (g.p1 || 0), 0);
            const totalPoints2 = newGameScores.reduce((s, g) => s + (g.p2 || 0), 0);

            const batch = writeBatch(db);
            batch.update(doc(db, 'artifacts', appId, 'public', 'data', 'league_matches', lMatch.id), {
              score1: newGames1,
              score2: newGames2,
              totalPoints1,
              totalPoints2,
              winnerId,
              status: 'completed',
              gameScoresStr,
              updatedAt: serverTimestamp(),
            });

            // 淘汰賽晉級（含季軍戰敗方連動）
            if (lMatch.matchType?.includes('bracket')) {
              if (lMatch.nextMatchId) {
                const nextRef = doc(db, 'artifacts', appId, 'public', 'data', 'league_matches', lMatch.nextMatchId);
                batch.update(
                  nextRef,
                  lMatch.nextMatchSlot === 'player1'
                    ? { player1Id: winnerId, player1Name: winnerName, player1Seed: winnerSeed ?? null }
                    : { player2Id: winnerId, player2Name: winnerName, player2Seed: winnerSeed ?? null }
                );
              }
              if (lMatch.nextLoserMatchId) {
                const loserRef = doc(db, 'artifacts', appId, 'public', 'data', 'league_matches', lMatch.nextLoserMatchId);
                batch.update(
                  loserRef,
                  lMatch.nextLoserMatchSlot === 'player1'
                    ? { player1Id: loserId, player1Name: loserName, player1Seed: loserSeed ?? null }
                    : { player2Id: loserId, player2Name: loserName, player2Seed: loserSeed ?? null }
                );
              }
            } else {
              // 校內日常賽：使用標準 Elo 引擎結算
              const settlement = calculateMatchEloSettlement({
                match: lMatch,
                totalP1: totalPoints1,
                totalP2: totalPoints2,
                score1: newGames1,
                score2: newGames2,
                students: rankedStudents.length > 0 ? rankedStudents : students,
                achievements: [],
              });
              if (!settlement.bothExternal) {
                if (settlement.winner) {
                  batch.update(doc(db, 'artifacts', appId, 'public', 'data', 'students', settlement.winner.id), {
                    points: increment(settlement.winnerDelta),
                    lastUpdated: serverTimestamp(),
                  });
                }
                if (settlement.loser) {
                  batch.update(doc(db, 'artifacts', appId, 'public', 'data', 'students', settlement.loser.id), {
                    points: increment(settlement.loserDelta),
                    lastUpdated: serverTimestamp(),
                  });
                }
              }
            }

            await batch.commit();
            toast.success(`全場比賽結束！${winnerName} 獲勝，聯賽戰績與積分已自動結算。`);
          }
        }
      } else {
        // 自動啟動 90 秒局間休息計時器
        startPresetTimer(90, '90秒局間');
      }
    }

    await updateDoc(matchRef, updateData);
  }, [db, appId, leagueMatches, rankedStudents, students, confirmDialog, speakCall, toast]);

  // 鍵盤快捷鍵（筆電／外接鍵盤場邊高速執法）
  useEffect(() => {
    const onKeyDown = (e) => {
      if (!activeMatch || activeMatch.matchWinner) return;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
      if (e.key === '1') {
        handleAction(activeMatch, swappedSides ? 2 : 1, 'normal_win', 'winner');
      } else if (e.key === '2') {
        handleAction(activeMatch, swappedSides ? 1 : 2, 'normal_win', 'winner');
      } else if (e.key.toLowerCase() === 'z') {
        handleUndoAction(activeMatch);
      } else if (e.key.toLowerCase() === 's') {
        setSwappedSides((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeMatch, swappedSides, handleAction, handleUndoAction]);

  const updateServeSide = async (matchId, side) => {
    await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'live_matches', matchId), { serveSide: side });
  };

  const endMatch = async (matchId) => {
    if (await confirmDialog({ title: '下架即時比賽', message: '確定要關閉並下架這場轉播賽事嗎？', confirmText: '下架賽事', danger: true })) {
      await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'live_matches', matchId), { status: 'finished' });
      setActiveLeagueMatch(null);
      setSelectedLiveId(null);
    }
  };

  const exportScoresheetCsv = (match) => {
    const header = ['局數', '選手一得分', '選手二得分', '觸發選手', '判決/原因', '發球區', '換發球', '時間'];
    const rows = (match.pointLog || []).map((l) =>
      [
        `G${l.game || 1}`,
        String(l.p1Score),
        String(l.p2Score),
        l.actionBy === 1 ? match.player1 : match.player2,
        l.cause || l.type,
        l.serveSide || '',
        l.handOut ? 'H/O' : '',
        l.timestamp ? new Date(l.timestamp).toLocaleTimeString() : '',
      ]
        .map(sanitizeCsvCell)
        .join(',')
    );
    const csv = `\uFEFF${header.join(',')}\n${rows.join('\n')}\n`;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Scoresheet_${match.player1}_vs_${match.player2}_${new Date().toISOString().split('T')[0]}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast.success('官方計分紙 CSV 已匯出！');
  };

  const renderCauseBadge = (cause) => {
    const styles = {
      winner: { bg: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40', label: 'W' },
      error: { bg: 'bg-amber-500/20 text-amber-300 border-amber-500/40', label: 'E' },
      stroke: { bg: 'bg-rose-500/20 text-rose-300 border-rose-500/40', label: 'S' },
      let: { bg: 'bg-slate-600/40 text-slate-200 border-slate-500/40', label: 'L' },
      no_let: { bg: 'bg-slate-800 text-slate-300 border-slate-600', label: 'NL' },
      conduct_warning: { bg: 'bg-yellow-400 text-slate-950 border-yellow-300', label: 'CW' },
      conduct_stroke: { bg: 'bg-red-600 text-white border-red-400', label: 'CS' },
    };
    const meta = styles[cause] || { bg: 'bg-slate-700 text-slate-300 border-slate-600', label: String(cause || '').slice(0, 2).toUpperCase() };
    return <span className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold border ${meta.bg}`}>{meta.label}</span>;
  };

  const liveStats = useMemo(() => computeLiveMatchStats(activeMatch?.pointLog || []), [activeMatch?.pointLog]);
  const callScript = useMemo(() => {
    if (!activeMatch) return null;
    const log = activeMatch.pointLog || [];
    return buildWsfCallScript({
      score1: activeMatch.score1,
      score2: activeMatch.score2,
      server: activeMatch.server,
      serveSide: activeMatch.serveSide,
      player1: activeMatch.player1,
      player2: activeMatch.player2,
      games1: activeMatch.games1,
      games2: activeMatch.games2,
      format: activeMatch.format,
      bestOf: activeMatch.bestOf,
      lastAction: log.length > 0 ? log[log.length - 1] : null,
    });
  }, [activeMatch]);

  const playerSlots = activeMatch
    ? swappedSides
      ? [2, 1]
      : [1, 2]
    : [1, 2];

  const sortedStudents = useMemo(
    () => [...(students || [])].sort((a, b) => (a.class || '').localeCompare(b.class || '') || (a.name || '').localeCompare(b.name || '')),
    [students]
  );

  return (
    <div
      className="fixed inset-0 z-[500] bg-slate-950/95 backdrop-blur-md flex items-center justify-center p-1.5 sm:p-4 animate-in fade-in"
      onClick={onClose}
    >
      <div
        className="bg-slate-950 text-slate-100 rounded-2xl w-full max-w-7xl border border-slate-800 shadow-2xl relative flex flex-col max-h-[96vh] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* ===== 頂部 PSA 官方裁判主控條 ===== */}
        <div className="bg-slate-900/95 px-4 sm:px-6 py-3 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-rose-600/20 border border-rose-500/40 text-rose-400 flex items-center justify-center">
              <Activity size={17} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm sm:text-base font-bold tracking-tight text-white">PRO UMPIRE CONSOLE</h3>
                <span className="text-[10px] font-mono uppercase tracking-wider px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">
                  WSF Official
                </span>
                {wakeLockActive && (
                  <span className="hidden sm:inline-flex items-center gap-1 text-[10px] bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 px-2 py-0.5 rounded">
                    <Sun size={10} /> 螢幕常亮
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* 官方計時器快捷列 */}
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="flex items-center gap-1.5 bg-slate-950 border border-slate-800 rounded-xl px-2.5 py-1.5">
              <Timer size={13} className={isTimerRunning ? 'text-amber-400' : 'text-slate-500'} />
              <span className="font-mono font-bold text-sm text-white w-11 text-center">{formatTime(timeLeft)}</span>
              {timeLeft > 0 && (
                <button
                  type="button"
                  onClick={() => setIsTimerRunning((r) => !r)}
                  className="p-1 rounded bg-slate-800 text-slate-300 hover:text-white"
                  title={isTimerRunning ? '暫停' : '繼續'}
                >
                  {isTimerRunning ? <Pause size={11} /> : <Play size={11} />}
                </button>
              )}
              <div className="h-3.5 w-px bg-slate-800 mx-0.5" />
              <button type="button" onClick={() => startPresetTimer(240, '4分鐘熱身')} className="px-2 py-0.5 text-[11px] font-semibold rounded bg-slate-800/80 text-slate-300 hover:bg-slate-700">4:00 熱身</button>
              <button type="button" onClick={() => startPresetTimer(90, '90秒局間')} className="px-2 py-0.5 text-[11px] font-semibold rounded bg-amber-500/20 text-amber-300 hover:bg-amber-500/30">1:30 局間</button>
              <button type="button" onClick={() => startPresetTimer(180, '3分鐘傷停')} className="px-2 py-0.5 text-[11px] font-semibold rounded bg-rose-500/20 text-rose-300 hover:bg-rose-500/30">3:00 傷停</button>
            </div>

            <button
              type="button"
              onClick={() => setVoiceEnabled((v) => !v)}
              className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold border flex items-center gap-1.5 transition-colors ${
                voiceEnabled ? 'bg-blue-600/25 text-blue-300 border-blue-500/40' : 'bg-slate-800 text-slate-400 border-slate-700 hover:text-white'
              }`}
              title="開啟／關閉英語語音裁判報分"
            >
              {voiceEnabled ? <Volume2 size={14} /> : <VolumeX size={14} />}
              <span className="hidden md:inline">語音報分</span>
            </button>

            <button
              type="button"
              onClick={() => setSwappedSides((s) => !s)}
              className="px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-slate-800 text-slate-300 border border-slate-700 hover:text-white flex items-center gap-1.5"
              title="左右換邊 (快捷鍵 S)"
            >
              <ArrowLeftRight size={14} />
              <span className="hidden md:inline">換邊</span>
            </button>

            <button
              type="button"
              onClick={() => setShowSetup((s) => !s)}
              className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold border flex items-center gap-1 ${
                showSetup ? 'bg-white text-slate-900 border-white' : 'bg-slate-800 text-slate-300 border-slate-700 hover:text-white'
              }`}
            >
              <Plus size={14} /> 新開一場
            </button>

            <button onClick={onClose} className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors">
              <X size={20} />
            </button>
          </div>
        </div>

        {/* 多球場 LIVE 切換列（若同時有 2 場以上開打） */}
        {activeLiveList.length > 1 && (
          <div className="bg-slate-900/60 px-4 py-2 border-b border-slate-800 flex items-center gap-2 overflow-x-auto shrink-0">
            <span className="text-[11px] font-semibold text-slate-500 shrink-0">進行中球場：</span>
            {activeLiveList.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  setSelectedLiveId(m.id);
                  setShowSetup(false);
                }}
                className={`px-3 py-1 rounded-lg text-xs font-semibold whitespace-nowrap border transition-colors ${
                  activeMatch?.id === m.id
                    ? 'bg-rose-600/20 text-rose-300 border-rose-500/40'
                    : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-white'
                }`}
              >
                {m.player1} vs {m.player2} ({m.games1}-{m.games2})
              </button>
            ))}
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5">
          {/* ===== 開賽設定面板（可折疊） ===== */}
          {showSetup && (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 sm:p-6 max-w-3xl mx-auto space-y-5">
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <h4 className="text-base font-bold text-white flex items-center gap-2">
                  <Play size={16} className="text-rose-500 fill-rose-500" /> 建立新轉播場次 (Match Setup)
                </h4>
                {activeMatch && (
                  <button type="button" onClick={() => setShowSetup(false)} className="text-xs text-slate-400 hover:text-white">
                    返回計分台
                  </button>
                )}
              </div>

              {activeLeagueMatch && (
                <div className="bg-blue-500/10 border border-blue-500/30 rounded-xl px-4 py-3 flex items-center justify-between text-xs">
                  <span className="font-semibold text-blue-300">已連動聯賽賽程</span>
                  <span className="font-bold text-white">
                    {activeLeagueMatch.player1Name} vs {activeLeagueMatch.player2Name}
                  </span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="text-[11px] font-semibold text-slate-400 block mb-1.5">分數制 (PAR)</label>
                  <select value={matchFormat} onChange={(e) => setMatchFormat(e.target.value)} className="w-full p-2.5 bg-slate-950 border border-slate-700 rounded-xl text-sm font-semibold text-white outline-none focus:border-blue-500">
                    <option value="11">PAR 11 (國際標準)</option>
                    <option value="15">PAR 15 (俱樂部制)</option>
                    <option value="9">9 分制 (經典)</option>
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-slate-400 block mb-1.5">局數制 (Best of)</label>
                  <select value={bestOf} onChange={(e) => setBestOf(e.target.value)} className="w-full p-2.5 bg-slate-950 border border-slate-700 rounded-xl text-sm font-semibold text-white outline-none focus:border-blue-500">
                    <option value="3">三局兩勝 (BO3)</option>
                    <option value="5">五局三勝 (BO5)</option>
                    <option value="1">一局決勝 (BO1)</option>
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-slate-400 block mb-1.5">先發球員</label>
                  <div className="grid grid-cols-2 gap-1.5 bg-slate-950 p-1 rounded-xl border border-slate-700">
                    <button type="button" onClick={() => setStartingServer(1)} className={`py-1.5 rounded-lg text-xs font-bold ${startingServer === 1 ? 'bg-blue-600 text-white' : 'text-slate-400'}`}>P1 先發</button>
                    <button type="button" onClick={() => setStartingServer(2)} className={`py-1.5 rounded-lg text-xs font-bold ${startingServer === 2 ? 'bg-rose-600 text-white' : 'text-slate-400'}`}>P2 先發</button>
                  </div>
                </div>
              </div>

              {!activeLeagueMatch && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-semibold text-blue-400 block">選手 1 (P1)</label>
                    <input value={p1Name} onChange={(e) => setP1Name(e.target.value)} placeholder="輸入姓名或從下方選取" className="w-full p-2.5 bg-slate-950 border border-slate-700 rounded-xl text-sm font-semibold text-white outline-none focus:border-blue-500" />
                    {sortedStudents.length > 0 && (
                      <select value="" onChange={(e) => e.target.value && setP1Name(e.target.value)} className="w-full p-2 bg-slate-950/70 border border-slate-800 rounded-lg text-xs text-slate-400 outline-none">
                        <option value="">-- 從隊員名單快速選取 P1 --</option>
                        {sortedStudents.map((s) => <option key={s.id} value={s.name}>{s.class} {s.name}</option>)}
                      </select>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-semibold text-rose-400 block">選手 2 (P2)</label>
                    <input value={p2Name} onChange={(e) => setP2Name(e.target.value)} placeholder="輸入姓名或從下方選取" className="w-full p-2.5 bg-slate-950 border border-slate-700 rounded-xl text-sm font-semibold text-white outline-none focus:border-rose-500" />
                    {sortedStudents.length > 0 && (
                      <select value="" onChange={(e) => e.target.value && setP2Name(e.target.value)} className="w-full p-2 bg-slate-950/70 border border-slate-800 rounded-lg text-xs text-slate-400 outline-none">
                        <option value="">-- 從隊員名單快速選取 P2 --</option>
                        {sortedStudents.map((s) => <option key={s.id} value={s.name}>{s.class} {s.name}</option>)}
                      </select>
                    )}
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={startLiveMatch}
                className="w-full py-3.5 bg-rose-600 hover:bg-rose-500 text-white rounded-xl font-bold text-sm transition-colors flex items-center justify-center gap-2"
              >
                <Activity size={16} /> 啟動裁判轉播台 (Launch Console)
              </button>
            </div>
          )}

          {/* ===== 主裁判執法計分台 ===== */}
          {activeMatch && !showSetup && (
            <div className="flex flex-col xl:flex-row gap-5 relative">
              {/* 完賽慶祝遮罩 */}
              {activeMatch.matchWinner && (
                <div className="absolute inset-0 z-50 bg-slate-950/90 backdrop-blur-sm rounded-2xl flex flex-col items-center justify-center border border-amber-400/50 p-6 text-center space-y-4">
                  <div className="w-16 h-16 rounded-2xl bg-amber-400/20 text-amber-400 flex items-center justify-center">
                    <Trophy size={34} />
                  </div>
                  <div>
                    <p className="text-xs font-mono uppercase tracking-widest text-amber-300">MATCH COMPLETED</p>
                    <h4 className="text-3xl font-bold text-white mt-1">
                      {activeMatch.matchWinner === 1 ? activeMatch.player1 : activeMatch.player2} 獲勝！
                    </h4>
                    <p className="text-sm text-slate-400 font-mono mt-1">
                      大局 {activeMatch.games1} - {activeMatch.games2}
                      {activeMatch.gameScores?.length > 0 && ` ｜ ${activeMatch.gameScores.map((g) => `${g.p1}-${g.p2}`).join(', ')}`}
                    </p>
                  </div>
                  <div className="flex gap-3">
                    <button
                      type="button"
                      onClick={() => exportScoresheetCsv(activeMatch)}
                      className="px-5 py-2.5 bg-slate-800 hover:bg-slate-700 text-white rounded-xl text-sm font-semibold flex items-center gap-2"
                    >
                      <Download size={15} /> 下載官方計分紙
                    </button>
                    <button
                      type="button"
                      onClick={() => endMatch(activeMatch.id)}
                      className="px-6 py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-xl text-sm font-bold"
                    >
                      結束並關閉轉播台
                    </button>
                  </div>
                </div>
              )}

              {/* 左側：主計分執法區 */}
              <div className="flex-1 flex flex-col gap-4">
                {/* 🎙️ WSF 官方標準報分詞橫幅 */}
                {callScript && (
                  <div className="bg-slate-900 border border-slate-800 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded ${
                          callScript.badge === 'MATCH BALL'
                            ? 'bg-rose-600 text-white'
                            : callScript.badge === 'GAME BALL'
                            ? 'bg-amber-400 text-slate-950'
                            : 'bg-blue-500/20 text-blue-300'
                        }`}>
                          {callScript.badge}
                        </span>
                        <span className="text-sm sm:text-base font-bold text-white tracking-tight truncate">
                          “{callScript.en}”
                        </span>
                      </div>
                      <p className="text-xs text-slate-400 mt-1">{callScript.zh}</p>
                    </div>

                    {/* 局數與已完局分 */}
                    <div className="flex items-center gap-3 shrink-0">
                      {activeMatch.gameScores?.length > 0 && (
                        <div className="hidden md:flex items-center gap-1.5 text-xs font-mono text-slate-400">
                          {activeMatch.gameScores.map((g, i) => (
                            <span key={i} className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-200">
                              {g.p1}-{g.p2}
                            </span>
                          ))}
                        </div>
                      )}
                      <div className="flex items-center gap-2 bg-slate-950 border border-slate-800 px-3 py-1.5 rounded-lg font-mono">
                        <span className="text-xs text-slate-500">BO{activeMatch.bestOf}</span>
                        <span className="text-base font-bold text-blue-400">{activeMatch.games1}</span>
                        <span className="text-slate-600">-</span>
                        <span className="text-base font-bold text-rose-400">{activeMatch.games2}</span>
                      </div>
                    </div>
                  </div>
                )}

                {/* 雙邊大計分卡片 */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {playerSlots.map((pNum) => {
                    const isP1 = pNum === 1;
                    const name = isP1 ? activeMatch.player1 : activeMatch.player2;
                    const score = isP1 ? activeMatch.score1 : activeMatch.score2;
                    const oppScore = isP1 ? activeMatch.score2 : activeMatch.score1;
                    const games = isP1 ? activeMatch.games1 : activeMatch.games2;
                    const isServing = activeMatch.server === pNum;
                    const ballStatus = getBallPointStatus(score, oppScore, activeMatch.format, games, activeMatch.bestOf);
                    const pStats = isP1 ? liveStats.p1 : liveStats.p2;
                    const accentRing = isP1
                      ? isServing ? 'border-blue-500 bg-blue-950/20' : 'border-slate-800 bg-slate-900/80'
                      : isServing ? 'border-rose-500 bg-rose-950/20' : 'border-slate-800 bg-slate-900/80';
                    const accentBtn = isP1 ? 'bg-blue-600 text-white' : 'bg-rose-600 text-white';

                    return (
                      <div key={pNum} className={`rounded-2xl border-2 p-5 flex flex-col justify-between gap-4 relative transition-colors ${accentRing}`}>
                        {/* 球員標頭與發球狀態 */}
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className={`w-2.5 h-2.5 rounded-full ${isP1 ? 'bg-blue-500' : 'bg-rose-500'}`} />
                              <h3 className="text-xl font-bold text-white truncate">{name}</h3>
                            </div>
                            <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                              {isServing && (
                                <span className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded ${accentBtn}`}>
                                  SERVING · {activeMatch.serveSide === 'L' ? 'LEFT' : 'RIGHT'}
                                </span>
                              )}
                              {ballStatus && (
                                <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-amber-400 text-slate-950 flex items-center gap-1">
                                  <Flag size={10} /> {ballStatus}
                                </span>
                              )}
                              {pStats.warnings > 0 && (
                                <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-yellow-400/20 text-yellow-300 border border-yellow-400/40 flex items-center gap-1">
                                  <AlertTriangle size={10} /> 警告 ×{pStats.warnings}
                                </span>
                              )}
                            </div>
                          </div>

                          {/* 左右發球區快速切換 */}
                          <div className="flex bg-slate-950 p-0.5 rounded-lg border border-slate-800 shrink-0">
                            {['L', 'R'].map((side) => (
                              <button
                                key={side}
                                type="button"
                                disabled={!isServing}
                                onClick={() => updateServeSide(activeMatch.id, side)}
                                className={`px-3 py-1 text-xs font-mono font-bold rounded-md transition-colors ${
                                  isServing && activeMatch.serveSide === side
                                    ? accentBtn
                                    : 'text-slate-500 hover:text-slate-300 disabled:opacity-30'
                                }`}
                              >
                                {side}
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* 超大高對比等寬比分 */}
                        <div className="text-center py-2">
                          <div className="text-7xl sm:text-8xl font-mono font-extrabold text-white tracking-tight leading-none">
                            {score}
                          </div>
                        </div>

                        {/* 主操作區：致勝球 / 對手失誤 */}
                        <div className="grid grid-cols-2 gap-2.5">
                          <button
                            type="button"
                            onClick={() => handleAction(activeMatch, pNum, 'normal_win', 'winner')}
                            className="py-3.5 px-3 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl font-bold text-sm transition-colors active:scale-[0.98] flex items-center justify-center gap-2"
                          >
                            <Crosshair size={16} /> 致勝球 (W)
                          </button>
                          <button
                            type="button"
                            onClick={() => handleAction(activeMatch, pNum, 'normal_win', 'error')}
                            className="py-3.5 px-3 bg-amber-600 hover:bg-amber-500 text-white rounded-xl font-bold text-sm transition-colors active:scale-[0.98] flex items-center justify-center gap-2"
                          >
                            <TrendingDown size={16} /> 對手失誤 (E)
                          </button>
                        </div>

                        {/* WSF 裁判判決列 */}
                        <div className="grid grid-cols-3 gap-2">
                          <button
                            type="button"
                            onClick={() => handleAction(activeMatch, pNum, 'stroke', 'stroke')}
                            className="py-2 bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 rounded-lg text-xs font-bold transition-colors"
                          >
                            Stroke (S)
                          </button>
                          <button
                            type="button"
                            onClick={() => handleAction(activeMatch, pNum, 'let', 'let')}
                            className="py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-lg text-xs font-bold transition-colors"
                          >
                            Yes Let
                          </button>
                          <button
                            type="button"
                            onClick={() => handleAction(activeMatch, pNum, 'no_let', 'no_let')}
                            className="py-2 bg-slate-950 hover:bg-slate-800 text-slate-300 border border-slate-700 rounded-lg text-xs font-bold transition-colors"
                          >
                            No Let
                          </button>
                        </div>

                        {/* WSF 行為判罰列（黃牌警告 / 紅牌罰分） */}
                        <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-800/80">
                          <button
                            type="button"
                            onClick={() => handleAction(activeMatch, pNum, 'conduct_warning', 'conduct_warning')}
                            className="py-1.5 bg-yellow-400/10 hover:bg-yellow-400/20 text-yellow-300 border border-yellow-400/25 rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1"
                          >
                            <AlertTriangle size={12} /> 行為警告 (黃牌)
                          </button>
                          <button
                            type="button"
                            onClick={() => handleAction(activeMatch, pNum, 'conduct_stroke', 'conduct_stroke')}
                            className="py-1.5 bg-red-600/15 hover:bg-red-600/25 text-red-300 border border-red-500/30 rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1"
                          >
                            <ShieldAlert size={12} /> 行為罰分 (紅牌)
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* 底部控制列：一鍵撤銷 + 快捷鍵提示 + 下架 */}
                <div className="bg-slate-900 border border-slate-800 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => handleUndoAction(activeMatch)}
                      disabled={!activeMatch.pointLog || activeMatch.pointLog.length === 0}
                      className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 rounded-lg text-xs font-bold flex items-center gap-1.5 disabled:opacity-30 transition-colors"
                    >
                      <RotateCcw size={14} /> 即時撤銷上一球 (Z)
                    </button>
                    <span className="hidden lg:inline text-[11px] text-slate-500 font-mono">
                      快捷鍵：1 (左方得分) · 2 (右方得分) · Z (撤銷) · S (換邊)
                    </span>
                  </div>

                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => exportScoresheetCsv(activeMatch)}
                      className="text-xs text-slate-300 hover:text-white flex items-center gap-1 font-semibold"
                    >
                      <Download size={13} /> 匯出計分紙
                    </button>
                    <button
                      type="button"
                      onClick={() => endMatch(activeMatch.id)}
                      className="text-xs text-rose-400 hover:text-rose-300 font-semibold"
                    >
                      下架此賽事
                    </button>
                  </div>
                </div>
              </div>

              {/* 右側：官方計分紙 & 即時技術統計雙分頁 */}
              <div className="w-full xl:w-80 bg-slate-900 rounded-2xl border border-slate-800 flex flex-col overflow-hidden max-h-[540px] xl:max-h-none">
                <div className="p-2.5 border-b border-slate-800 flex items-center gap-1.5 bg-slate-950/60">
                  <button
                    type="button"
                    onClick={() => setRightTab('sheet')}
                    className={`flex-1 py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
                      rightTab === 'sheet' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <ListChecks size={14} /> 官方計分紙
                  </button>
                  <button
                    type="button"
                    onClick={() => setRightTab('stats')}
                    className={`flex-1 py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
                      rightTab === 'stats' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <BarChart3 size={14} /> 即時統計
                  </button>
                </div>

                {rightTab === 'sheet' ? (
                  <div className="flex-1 overflow-y-auto p-3 space-y-1.5 font-mono text-xs">
                    {[...(activeMatch.pointLog || [])].reverse().map((log, idx) => (
                      <div
                        key={log.id || idx}
                        className={`grid grid-cols-[36px_1fr_auto_1fr] items-center px-2.5 py-2 rounded-lg border ${
                          idx === 0
                            ? 'bg-slate-800/90 border-slate-600'
                            : 'bg-slate-950/40 border-slate-800/70'
                        }`}
                      >
                        <span className="text-[10px] text-slate-500">G{log.game || 1}</span>
                        <span className={`text-center font-bold text-sm ${log.actionBy === 1 ? 'text-blue-400' : 'text-slate-400'}`}>
                          {log.p1Score}
                        </span>
                        <div className="flex items-center gap-1">
                          {renderCauseBadge(log.cause)}
                          {log.handOut && (
                            <span className="text-[9px] px-1 rounded bg-slate-700 text-slate-300">HO</span>
                          )}
                        </div>
                        <span className={`text-center font-bold text-sm ${log.actionBy === 2 ? 'text-rose-400' : 'text-slate-400'}`}>
                          {log.p2Score}
                        </span>
                      </div>
                    ))}
                    {(!activeMatch.pointLog || activeMatch.pointLog.length === 0) && (
                      <div className="py-16 text-center text-slate-600 text-xs font-sans">
                        尚無回合紀錄，開始計分後將即時記錄每一球。
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="flex-1 overflow-y-auto p-4 space-y-4">
                    <div className="flex justify-between text-xs font-bold pb-2 border-b border-slate-800">
                      <span className="text-blue-400 truncate max-w-[44%]">{activeMatch.player1}</span>
                      <span className="text-slate-500 text-[10px] font-mono">VS</span>
                      <span className="text-rose-400 truncate max-w-[44%] text-right">{activeMatch.player2}</span>
                    </div>

                    {[
                      { label: '致勝球 (Winners)', v1: liveStats.p1.winners, v2: liveStats.p2.winners },
                      { label: '失誤 (Errors)', v1: liveStats.p1.errors, v2: liveStats.p2.errors },
                      { label: 'Stroke 判得分', v1: liveStats.p1.strokes, v2: liveStats.p2.strokes },
                      { label: 'Yes Let', v1: liveStats.p1.lets, v2: liveStats.p2.lets },
                      { label: 'No Let', v1: liveStats.p1.noLets, v2: liveStats.p2.noLets },
                      { label: '最高連得 (Max Streak)', v1: liveStats.p1.maxStreak, v2: liveStats.p2.maxStreak },
                      { label: '總得分 (Points Won)', v1: liveStats.p1.pointsWon, v2: liveStats.p2.pointsWon },
                    ].map((row) => {
                      const sum = row.v1 + row.v2 || 1;
                      const p1Pct = Math.round((row.v1 / sum) * 100);
                      const p2Pct = 100 - p1Pct;
                      return (
                        <div key={row.label} className="space-y-1">
                          <div className="flex justify-between text-xs font-mono">
                            <span className="font-bold text-blue-300">{row.v1}</span>
                            <span className="text-[11px] font-sans text-slate-400">{row.label}</span>
                            <span className="font-bold text-rose-300">{row.v2}</span>
                          </div>
                          <div className="h-1.5 bg-slate-800 rounded-full overflow-hidden flex gap-0.5">
                            <div className="bg-blue-500 h-full transition-all" style={{ width: `${row.v1 === 0 && row.v2 === 0 ? 50 : p1Pct}%` }} />
                            <div className="bg-rose-500 h-full transition-all" style={{ width: `${row.v1 === 0 && row.v2 === 0 ? 50 : p2Pct}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default UmpirePanelModal;
