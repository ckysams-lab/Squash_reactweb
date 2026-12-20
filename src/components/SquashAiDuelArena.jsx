// src/components/SquashAiDuelArena.jsx — 擬真壁球高壓實戰對弈場（3.5 秒反應壓力條 + 體力消耗 + 重心失衡誤差圈 + 3 大真實對手球風）

import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  Bot, Crosshair, RotateCcw, Trophy, Sparkles, Flame, AlertTriangle, CheckCircle2, Swords, Timer, HeartPulse
} from 'lucide-react';
import {
  COURT_W,
  COURT_H,
  SHORT_LINE_Y,
  T_POINT,
  SHOT_STYLE_META,
  samplePolyline,
  computeTDominance,
  buildAutoBallWaypoints,
} from '../features/tactics/patterns';
import {
  AI_ARCHETYPES,
  DUEL_SHOT_CHOICES,
  evaluatePlayerShot,
  chooseAiReply,
  gradeDuelPerformance,
} from '../features/tactics/aiEngine';
import {
  VIEW3D_W,
  VIEW3D_H,
  WALL_OUT_Z,
  WALL_SERVICE_Z,
  WALL_TIN_Z,
  BACK_WALL_Z,
  projectCourt3D,
  unprojectFloor3D,
  computeBallZ,
} from '../features/tactics/projection3d';

const TARGET_WIN_SCORE = 5;
const SHOT_CLOCK_MAX_MS = 3500;

function lerp(a, b, t) {
  return a + (b - a) * t;
}

const BALANCE_STYLE = {
  stable: { label: '重心穩健', cls: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30', scatterR: 3.5 },
  stretched: { label: '飛身勉強', cls: 'bg-amber-500/20 text-amber-300 border-amber-500/30', scatterR: 8.5 },
  off_balance: { label: '重心失衡', cls: 'bg-rose-500/25 text-rose-300 border-rose-500/40', scatterR: 15 },
};

export default function SquashAiDuelArena() {
  const [archetypeId, setArchetypeId] = useState('hunter'); // 'retriever' | 'hunter' | 'trickster'
  const [courtSkin, setCourtSkin] = useState('psa');
  const [selectedShot, setSelectedShot] = useState('drive');

  // 比分、拍數、體力與重心狀態
  const [playerScore, setPlayerScore] = useState(0);
  const [aiScore, setAiScore] = useState(0);
  const [rallyCount, setRallyCount] = useState(0);
  const [playerStamina, setPlayerStamina] = useState(100);
  const [aiStamina, setAiStamina] = useState(100);
  const [playerBalance, setPlayerBalance] = useState('stable');
  const [aiBalance, setAiBalance] = useState('stable');
  const [recentPlayerZones, setRecentPlayerZones] = useState([]);
  const [matchStats, setMatchStats] = useState({ winners: 0, looseBalls: 0, errors: 0, totalShots: 0 });

  // 狀態機：'ready' | 'player_turn' | 'anim_player' | 'anim_ai' | 'point_over' | 'match_over'
  const [phase, setPhase] = useState('ready');
  const [shotClockMs, setShotClockMs] = useState(SHOT_CLOCK_MAX_MS);
  const [p1Pos, setP1Pos] = useState({ x: 24, y: 112 });
  const [p2Pos, setP2Pos] = useState({ x: 52, y: 84 });
  const [hoverPt, setHoverPt] = useState(null);

  const [animSpec, setAnimSpec] = useState(null);
  const [animT, setAnimT] = useState(0);

  const [coachBanner, setCoachBanner] = useState({
    tone: 'info',
    title: '選擇對手球風，點擊「開始實戰」',
    text: '開球後每拍只有 3.5 秒反應時間！狂奔會掉體力，失衡時瞄準圈會放大且容易打偏或下網，用真實壁球思維把對手磨垮！',
    quality: null,
  });
  const [rallyLog, setRallyLog] = useState([]);

  const svgRef = useRef(null);
  const rafRef = useRef(null);
  const lastTsRef = useRef(null);
  const arch = AI_ARCHETYPES[archetypeId] || AI_ARCHETYPES.hunter;

  const startNextPoint = useCallback((resetScores = false) => {
    if (resetScores) {
      setPlayerScore(0);
      setAiScore(0);
      setPlayerStamina(100);
      setAiStamina(100);
      setMatchStats({ winners: 0, looseBalls: 0, errors: 0, totalShots: 0 });
      setRallyLog([]);
    } else {
      // 局間喘氣恢復部分體力（不會全滿，模擬真實比賽體力累積消耗！）
      setPlayerStamina((s) => Math.min(100, s + 22));
      setAiStamina((s) => Math.min(100, s + 22));
    }
    setRallyCount(0);
    setPlayerBalance('stable');
    setAiBalance('stable');
    setRecentPlayerZones([]);
    setP1Pos({ x: 24, y: 112 });
    setP2Pos({ x: 52, y: 84 });
    setAnimSpec(null);
    setAnimT(0);
    setShotClockMs(SHOT_CLOCK_MAX_MS);
    setPhase('player_turn');
    setCoachBanner({
      tone: 'info',
      title: `開球！你有 3.5 秒擊出第一拍（對戰：${arch.label}）`,
      text: arch.scoutTip,
      quality: null,
    });
  }, [arch.label, arch.scoutTip]);

  // 鍵盤 1–5 快速切換球路（真實高壓反應手感）
  useEffect(() => {
    const onKey = (e) => {
      const idx = ['1', '2', '3', '4', '5'].indexOf(e.key);
      if (idx !== -1 && DUEL_SHOT_CHOICES[idx]) {
        setSelectedShot(DUEL_SHOT_CHOICES[idx].id);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // 玩家擊球執行器（可由點擊球場或超時強制撈球觸發）
  const firePlayerShot = useCallback(
    (target, shotOverride = null, forcedReactionRatio = null) => {
      const usedShot = shotOverride || selectedShot;
      const reactionRatio =
        forcedReactionRatio !== null
          ? forcedReactionRatio
          : Math.max(0, Math.min(1, 1 - shotClockMs / SHOT_CLOCK_MAX_MS));

      const evalRes = evaluatePlayerShot({
        from: p1Pos,
        target,
        oppPos: p2Pos,
        shotType: usedShot,
        archetypeId,
        playerStamina,
        aiStamina,
        playerBalance,
        reactionRatio,
        recentPlayerZones,
      });

      const shotMeta = DUEL_SHOT_CHOICES.find((c) => c.id === usedShot);
      setRallyCount((c) => c + 1);
      setPlayerStamina(evalRes.playerStaminaNext);
      setAiStamina(evalRes.aiStaminaNext);
      if (evalRes.aiBalanceNext) setAiBalance(evalRes.aiBalanceNext);
      setRecentPlayerZones((prev) => [...prev.slice(-4), evalRes.actualTarget.x < 50 ? 'L' : 'R']);
      setMatchStats((st) => ({
        ...st,
        totalShots: st.totalShots + 1,
        looseBalls: st.looseBalls + (evalRes.isLooseMiddle ? 1 : 0),
      }));

      setHoverPt(null);
      setAnimT(0);
      setAnimSpec({
        hitter: 1,
        shotType: usedShot,
        animMs: shotMeta?.animMs || 720,
        ballPath: evalRes.ballPath,
        p1Start: p1Pos,
        p1End: evalRes.p1End,
        p2Start: p2Pos,
        p2End: evalRes.p2End,
        evalRes,
      });
      setPhase('anim_player');
    },
    [selectedShot, shotClockMs, p1Pos, p2Pos, archetypeId, playerStamina, aiStamina, playerBalance, recentPlayerZones]
  );

  // 3.5 秒即時反應倒數計時器（僅於 player_turn 啟動，超時強制勉強撈出中路鬆球！）
  useEffect(() => {
    if (phase !== 'player_turn') return undefined;
    const interval = setInterval(() => {
      setShotClockMs((prev) => {
        if (prev <= 50) {
          clearInterval(interval);
          // 反應超時：被迫倉促撈出偏中路鬆球！
          setTimeout(() => {
            firePlayerShot({ x: 50, y: 78 }, 'boast', 1.0);
          }, 0);
          return 0;
        }
        return prev - 50;
      });
    }, 50);
    return () => clearInterval(interval);
  }, [phase, firePlayerShot]);

  // 觸發 AI 回擊
  const triggerAiReply = useCallback(
    (curAiPos, curPlayerPos, incomingQuality, isLooseIncoming, isIntercepted, curAiStam, curAiBal, curPStam) => {
      const reply = chooseAiReply({
        aiPos: curAiPos,
        playerPos: curPlayerPos,
        incomingQuality,
        isLooseIncoming,
        isIntercepted,
        archetypeId,
        aiStamina: curAiStam,
        aiBalance: curAiBal,
        playerStamina: curPStam,
      });

      setRallyCount((c) => c + 1);
      setAnimT(0);
      setAnimSpec({
        hitter: 2,
        shotType: reply.shotType,
        animMs: reply.animMs || 720,
        ballPath: reply.ballPath,
        p1Start: curPlayerPos,
        p1End: reply.p1End,
        p2Start: curAiPos,
        p2End: reply.p2End,
        reply,
      });
      setPhase('anim_ai');
    },
    [archetypeId]
  );

  // 60fps 動畫迴圈
  useEffect(() => {
    if ((phase !== 'anim_player' && phase !== 'anim_ai') || !animSpec) {
      lastTsRef.current = null;
      return undefined;
    }

    const duration = animSpec.animMs || 750;
    const tick = (ts) => {
      if (lastTsRef.current === null) lastTsRef.current = ts;
      const dt = ts - lastTsRef.current;
      lastTsRef.current = ts;

      setAnimT((prev) => {
        const next = prev + dt / duration;
        if (next >= 1) {
          setP1Pos(animSpec.p1End);
          setP2Pos(animSpec.p2End);

          if (phase === 'anim_player') {
            const evalRes = animSpec.evalRes;
            setRallyLog((logs) => [
              {
                id: Date.now(),
                who: '你',
                shot: SHOT_STYLE_META[animSpec.shotType]?.label || animSpec.shotType,
                quality: evalRes.quality,
                note:
                  evalRes.outcome === 'player_winner'
                    ? '🔥 WINNER'
                    : evalRes.outcome === 'player_error'
                    ? '💥 TIN'
                    : evalRes.isIntercepted
                    ? '⚡ 被截擊'
                    : evalRes.isLooseMiddle
                    ? '⚠️ 鬆球'
                    : '✓ 施壓',
              },
              ...logs,
            ].slice(0, 12));

            if (evalRes.outcome === 'player_winner') {
              const nextP = playerScore + 1;
              setPlayerScore(nextP);
              setMatchStats((st) => ({ ...st, winners: st.winners + 1 }));
              setCoachBanner({ tone: 'win', title: '🔥 藍方致勝得分！', text: evalRes.feedback, quality: evalRes.quality });
              setPhase(nextP >= TARGET_WIN_SCORE ? 'match_over' : 'point_over');
            } else if (evalRes.outcome === 'player_error') {
              const nextA = aiScore + 1;
              setAiScore(nextA);
              setMatchStats((st) => ({ ...st, errors: st.errors + 1 }));
              setCoachBanner({ tone: 'lose', title: '💥 失誤下網 (TIN)', text: evalRes.feedback, quality: evalRes.quality });
              setPhase(nextA >= TARGET_WIN_SCORE ? 'match_over' : 'point_over');
            } else {
              setCoachBanner({
                tone: evalRes.isLooseMiddle || evalRes.isIntercepted ? 'warn' : 'info',
                title: evalRes.isIntercepted ? '⚡ 對手預判空中截擊！' : `${arch.label} 快速反擊中...`,
                text: evalRes.feedback,
                quality: evalRes.quality,
              });
              setTimeout(() => {
                triggerAiReply(
                  animSpec.p2End,
                  animSpec.p1End,
                  evalRes.quality,
                  evalRes.isLooseMiddle,
                  evalRes.isIntercepted,
                  evalRes.aiStaminaNext,
                  evalRes.aiBalanceNext || 'stable',
                  evalRes.playerStaminaNext
                );
              }, 80);
            }
          } else if (phase === 'anim_ai') {
            const reply = animSpec.reply;
            setRallyLog((logs) => [
              {
                id: Date.now(),
                who: 'AI',
                shot: reply.shotName,
                quality: null,
                note: reply.outcome === 'ai_winner' ? '💀 絕殺' : reply.outcome === 'ai_error' ? '🎯 失誤' : '↩ 反擊',
              },
              ...logs,
            ].slice(0, 12));

            if (reply.outcome === 'ai_winner') {
              const nextA = aiScore + 1;
              setAiScore(nextA);
              setCoachBanner({ tone: 'lose', title: '💀 遭到對手一拍反殺！', text: reply.feedback, quality: null });
              setPhase(nextA >= TARGET_WIN_SCORE ? 'match_over' : 'point_over');
            } else if (reply.outcome === 'ai_error') {
              const nextP = playerScore + 1;
              setPlayerScore(nextP);
              setCoachBanner({ tone: 'win', title: '🎯 高壓逼出對手失誤得分！', text: reply.feedback, quality: null });
              setPhase(nextP >= TARGET_WIN_SCORE ? 'match_over' : 'point_over');
            } else {
              setPlayerBalance(reply.playerBalanceNext || 'stable');
              setShotClockMs(SHOT_CLOCK_MAX_MS);
              setCoachBanner({ tone: reply.playerBalanceNext === 'off_balance' ? 'warn' : 'info', title: reply.shotName, text: reply.feedback, quality: null });
              setPhase('player_turn');
            }
          }

          return 1;
        }
        return next;
      });

      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [phase, animSpec, playerScore, aiScore, arch.label, triggerAiReply]);

  const eased = animT < 0.5 ? 2 * animT * animT : 1 - Math.pow(-2 * animT + 2, 2) / 2;
  const curP1 = animSpec && (phase === 'anim_player' || phase === 'anim_ai')
    ? { x: lerp(animSpec.p1Start.x, animSpec.p1End.x, eased), y: lerp(animSpec.p1Start.y, animSpec.p1End.y, eased) }
    : p1Pos;
  const curP2 = animSpec && (phase === 'anim_player' || phase === 'anim_ai')
    ? { x: lerp(animSpec.p2Start.x, animSpec.p2End.x, eased), y: lerp(animSpec.p2Start.y, animSpec.p2End.y, eased) }
    : p2Pos;
  const ballSample = animSpec ? samplePolyline(animSpec.ballPath, animT) : { x: p1Pos.x, y: p1Pos.y, trail: [] };
  const tDom = useMemo(() => computeTDominance(curP1, curP2), [curP1, curP2]);

  const aimPreview3D = useMemo(() => {
    if (phase !== 'player_turn' || !hoverPt) return '';
    const wps = buildAutoBallWaypoints(p1Pos, hoverPt, selectedShot);
    return wps
      .map((p, i, arr) => {
        const frac = i / Math.max(1, arr.length - 1);
        const proj = projectCourt3D(p.x, p.y, computeBallZ(selectedShot, frac));
        return `${proj.x},${proj.y}`;
      })
      .join(' ');
  }, [phase, hoverPt, p1Pos, selectedShot]);

  const toCourtPt = (e) => {
    if (!svgRef.current) return null;
    const rect = svgRef.current.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * VIEW3D_W;
    const py = ((e.clientY - rect.top) / rect.height) * VIEW3D_H;
    return unprojectFloor3D(px, py);
  };

  const isPsa = courtSkin === 'psa';
  const courtBg = isPsa ? '#0b1930' : '#f3d7a4';
  const lineColor = isPsa ? 'rgba(244, 63, 94, 0.78)' : 'rgba(220, 38, 38, 0.8)';
  const trailColor = animSpec?.hitter === 2 ? '#fb7185' : (SHOT_STYLE_META[animSpec?.shotType]?.color || '#38bdf8');
  const pBalMeta = BALANCE_STYLE[playerBalance] || BALANCE_STYLE.stable;
  const aiBalMeta = BALANCE_STYLE[aiBalance] || BALANCE_STYLE.stable;
  const clockPct = Math.round((shotClockMs / SHOT_CLOCK_MAX_MS) * 100);
  const finalGrade = gradeDuelPerformance({ playerScore, aiScore, ...matchStats });

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* 左側：高壓擬真對弈球場 */}
      <div className="lg:col-span-7 bg-white rounded-3xl border border-slate-200/80 p-5 shadow-xs space-y-3.5">
        {/* 比分板 ＋ 3 大真實對手球風切換 */}
        <div className="bg-slate-950 text-white rounded-2xl p-4 space-y-3 border border-slate-800">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-3">
              <div className="text-center">
                <div className="text-[10px] font-bold text-blue-400">藍方（你）</div>
                <div className="text-2xl font-black font-mono tabular-nums">{playerScore}</div>
              </div>
              <div className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 text-[10px] font-mono text-slate-400">
                搶 {TARGET_WIN_SCORE} 分 · 第 {rallyCount} 拍
              </div>
              <div className="text-center">
                <div className="text-[10px] font-bold text-rose-400">{arch.label}</div>
                <div className="text-2xl font-black font-mono tabular-nums">{aiScore}</div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              {Object.values(AI_ARCHETYPES).map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => {
                    setArchetypeId(a.id);
                    setPhase('ready');
                    setPlayerScore(0);
                    setAiScore(0);
                    setPlayerStamina(100);
                    setAiStamina(100);
                    setCoachBanner({ tone: 'info', title: `已切換對手：${a.label}`, text: a.scoutTip, quality: null });
                  }}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-black transition-all ${
                    archetypeId === a.id ? 'bg-amber-400 text-slate-950' : 'bg-slate-800 text-slate-400 hover:text-white'
                  }`}
                >
                  {a.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setCourtSkin((s) => (s === 'psa' ? 'wood' : 'psa'))}
                className="px-2 py-1 rounded-lg text-[11px] font-bold bg-slate-800 text-slate-300"
              >
                {isPsa ? '藍場' : '木場'}
              </button>
            </div>
          </div>

          {/* 雙方即時體力條與重心狀態 */}
          <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-800/80">
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10px] font-bold">
                <span className="text-blue-300 flex items-center gap-1"><HeartPulse size={11} /> 你的體力 {playerStamina}%</span>
                <span className={`px-1.5 py-0.5 rounded border text-[9px] font-black ${pBalMeta.cls}`}>{pBalMeta.label}</span>
              </div>
              <div className="h-1.5 bg-slate-800 rounded-full overflow-hidden">
                <div className={`h-full transition-all duration-300 ${playerStamina < 35 ? 'bg-rose-500' : 'bg-blue-500'}`} style={{ width: `${playerStamina}%` }} />
              </div>
            </div>
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10px] font-bold">
                <span className="text-rose-300 flex items-center gap-1"><HeartPulse size={11} /> 對手體力 {aiStamina}%</span>
                <span className={`px-1.5 py-0.5 rounded border text-[9px] font-black ${aiBalMeta.cls}`}>{aiBalMeta.label}</span>
              </div>
              <div className="h-1.5 bg-slate-800 rounded-full overflow-hidden">
                <div className={`h-full transition-all duration-300 ${aiStamina < 35 ? 'bg-amber-400' : 'bg-rose-500'}`} style={{ width: `${aiStamina}%` }} />
              </div>
            </div>
          </div>

          {/* 3.5 秒實戰擊球反應倒數條 */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[10px] font-mono">
              <span className="text-slate-400 flex items-center gap-1">
                <Timer size={11} className={phase === 'player_turn' && clockPct < 35 ? 'text-rose-400 animate-pulse' : 'text-amber-400'} />
                擊球反應時間（超時將被迫倉促撈球）
              </span>
              <span className={`font-black tabular-nums ${clockPct < 35 ? 'text-rose-400' : 'text-amber-300'}`}>
                {(shotClockMs / 1000).toFixed(1)}s
              </span>
            </div>
            <div className="h-2 bg-slate-800 rounded-full overflow-hidden">
              <div
                className={`h-full transition-all duration-75 ${clockPct < 35 ? 'bg-rose-500' : clockPct < 65 ? 'bg-amber-400' : 'bg-emerald-400'}`}
                style={{ width: `${phase === 'player_turn' ? clockPct : 100}%` }}
              />
            </div>
          </div>
        </div>

        {/* 3D 立體透視玻璃對弈球場 */}
        <div className="mx-auto max-w-[480px] w-full">
          <div className="relative rounded-2xl overflow-hidden shadow-xl border-4 border-slate-800 bg-slate-950">
            {(() => {
              const p3 = (x, y, z = 0) => projectCourt3D(x, y, z);
              const poly = (pts) => pts.map((p) => `${p.x},${p.y}`).join(' ');

              const flTop = p3(0, 0, WALL_OUT_Z);
              const frTop = p3(100, 0, WALL_OUT_Z);
              const flBot = p3(0, 0, 0);
              const frBot = p3(100, 0, 0);
              const blBot = p3(0, COURT_H, 0);
              const brBot = p3(100, COURT_H, 0);
              const blTop = p3(0, COURT_H, BACK_WALL_Z);
              const brTop = p3(100, COURT_H, BACK_WALL_Z);
              const tinL = p3(0, 0, WALL_TIN_Z);
              const tinR = p3(100, 0, WALL_TIN_Z);
              const srvL = p3(0, 0, WALL_SERVICE_Z);
              const srvR = p3(100, 0, WALL_SERVICE_Z);
              const shortL = p3(0, SHORT_LINE_Y, 0);
              const shortR = p3(100, SHORT_LINE_Y, 0);
              const halfTop = p3(50, SHORT_LINE_Y, 0);
              const halfBot = p3(50, COURT_H, 0);
              const tPt = p3(T_POINT.x, T_POINT.y, 0);

              const p1Proj = p3(curP1.x, curP1.y, 0);
              const p2Proj = p3(curP2.x, curP2.y, 0);
              const activeShotType = animSpec?.shotType || selectedShot;
              const ballZ = animSpec ? computeBallZ(activeShotType, animT) : 8;
              const ballShadow = p3(ballSample.x, ballSample.y, 0);
              const ball3D = p3(ballSample.x, ballSample.y, ballZ);

              const trail3D = (ballSample.trail || [])
                .map((pt, i, arr) => {
                  const frac = (i / Math.max(1, arr.length - 1)) * animT;
                  const proj = p3(pt.x, pt.y, computeBallZ(activeShotType, frac));
                  return `${proj.x},${proj.y}`;
                })
                .join(' ');

              return (
                <svg
                  ref={svgRef}
                  viewBox={`0 0 ${VIEW3D_W} ${VIEW3D_H}`}
                  onClick={(e) => {
                    if (phase !== 'player_turn') return;
                    const pt = toCourtPt(e);
                    if (pt) firePlayerShot(pt);
                  }}
                  onMouseMove={(e) => {
                    if (phase === 'player_turn') setHoverPt(toCourtPt(e));
                  }}
                  onMouseLeave={() => setHoverPt(null)}
                  className={`w-full h-auto block select-none ${phase === 'player_turn' ? 'cursor-crosshair' : ''}`}
                >
                  <defs>
                    <linearGradient id="aiFrontWall3D" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={isPsa ? '#0d1f3c' : '#f1f5f9'} />
                      <stop offset="100%" stopColor={isPsa ? '#162f58' : '#cbd5e1'} />
                    </linearGradient>
                    <radialGradient id="aiTZone3D" cx="50%" cy="50%" r="50%">
                      <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.4" />
                      <stop offset="100%" stopColor="#38bdf8" stopOpacity="0" />
                    </radialGradient>
                    <filter id="aiGlow3D" x="-50%" y="-50%" width="200%" height="200%">
                      <feGaussianBlur stdDeviation="1.8" result="blur" />
                      <feMerge>
                        <feMergeNode in="blur" />
                        <feMergeNode in="SourceGraphic" />
                      </feMerge>
                    </filter>
                  </defs>

                  <rect x="0" y="0" width={VIEW3D_W} height={VIEW3D_H} fill="#020617" />

                  {/* 3D 前牆 + Out Line + 發球線 + 紅色 Tin */}
                  <polygon points={poly([flTop, frTop, frBot, flBot])} fill="url(#aiFrontWall3D)" stroke="#334155" strokeWidth="1" />
                  <line x1={flTop.x} y1={flTop.y} x2={frTop.x} y2={frTop.y} stroke={lineColor} strokeWidth="1.6" />
                  <line x1={srvL.x} y1={srvL.y} x2={srvR.x} y2={srvR.y} stroke={lineColor} strokeWidth="1.2" />
                  <polygon points={poly([tinL, tinR, frBot, flBot])} fill="#be123c" opacity="0.88" />
                  <text x={VIEW3D_W / 2} y={tinL.y + 4.5} textAnchor="middle" fontSize="4.2" fontWeight="900" fill="#ffe4e6" letterSpacing="1.2">
                    WSF TIN
                  </text>

                  {/* 3D 玻璃側牆 */}
                  <polygon points={poly([flTop, blTop, blBot, flBot])} fill={isPsa ? 'rgba(30,58,138,0.25)' : 'rgba(226,232,240,0.35)'} stroke="#475569" strokeWidth="0.9" />
                  <polygon points={poly([frTop, brTop, brBot, frBot])} fill={isPsa ? 'rgba(30,58,138,0.25)' : 'rgba(226,232,240,0.35)'} stroke="#475569" strokeWidth="0.9" />
                  <line x1={flTop.x} y1={flTop.y} x2={blTop.x} y2={blTop.y} stroke={lineColor} strokeWidth="1.2" opacity="0.8" />
                  <line x1={frTop.x} y1={frTop.y} x2={brTop.x} y2={brTop.y} stroke={lineColor} strokeWidth="1.2" opacity="0.8" />

                  {/* 3D 地板與紅線 */}
                  <polygon points={poly([flBot, frBot, brBot, blBot])} fill={courtBg} stroke="#475569" strokeWidth="1.1" />
                  <line x1={shortL.x} y1={shortL.y} x2={shortR.x} y2={shortR.y} stroke={lineColor} strokeWidth="1.3" />
                  <line x1={halfTop.x} y1={halfTop.y} x2={halfBot.x} y2={halfBot.y} stroke={lineColor} strokeWidth="1.3" />
                  <polygon points={poly([p3(0, SHORT_LINE_Y, 0), p3(25, SHORT_LINE_Y, 0), p3(25, SHORT_LINE_Y + 25, 0), p3(0, SHORT_LINE_Y + 25, 0)])} fill="none" stroke={lineColor} strokeWidth="1.1" />
                  <polygon points={poly([p3(75, SHORT_LINE_Y, 0), p3(100, SHORT_LINE_Y, 0), p3(100, SHORT_LINE_Y + 25, 0), p3(75, SHORT_LINE_Y + 25, 0)])} fill="none" stroke={lineColor} strokeWidth="1.1" />

                  <ellipse cx={tPt.x} cy={tPt.y} rx="18" ry="8" fill="url(#aiTZone3D)" />
                  <circle cx={tPt.x} cy={tPt.y} r="1.8" fill="#38bdf8" />

                  {/* 3D AI 暴露空檔 */}
                  {phase === 'player_turn' && tDom.openZone && tDom.openZone.targetOf === 1 && (() => {
                    const op = p3(tDom.openZone.x, tDom.openZone.y, 0);
                    return (
                      <g>
                        <ellipse cx={op.x} cy={op.y} rx={15 * op.scale} ry={8 * op.scale} fill="rgba(16,185,129,0.28)" stroke="#10b981" strokeWidth="1.1" strokeDasharray="3 2" />
                        <text x={op.x} y={op.y + 1.6} textAnchor="middle" fontSize="5" fontWeight="900" fill="#d1fae5">空檔</text>
                      </g>
                    );
                  })()}

                  {/* 3D 瞄準預覽弧線 ＋ 失衡散射橢圓 */}
                  {aimPreview3D && hoverPt && (() => {
                    const hp = p3(hoverPt.x, hoverPt.y, 0);
                    return (
                      <g opacity="0.85">
                        <polyline points={aimPreview3D} fill="none" stroke={SHOT_STYLE_META[selectedShot]?.color || '#38bdf8'} strokeWidth="1.6" strokeDasharray="3 3" />
                        <ellipse
                          cx={hp.x}
                          cy={hp.y}
                          rx={pBalMeta.scatterR * 1.45 * hp.scale}
                          ry={pBalMeta.scatterR * 0.72 * hp.scale}
                          fill={playerBalance === 'off_balance' ? 'rgba(244,63,94,0.2)' : 'rgba(56,189,248,0.16)'}
                          stroke={playerBalance === 'off_balance' ? '#f43f5e' : (SHOT_STYLE_META[selectedShot]?.color || '#38bdf8')}
                          strokeWidth="1.2"
                          strokeDasharray="2.5 2"
                        />
                        <circle cx={hp.x} cy={hp.y} r="1.8" fill="#ffffff" />
                      </g>
                    );
                  })()}

                  {/* 3D 動畫發光球路 */}
                  {animSpec && trail3D && (
                    <polyline points={trail3D} fill="none" stroke={trailColor} strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" filter="url(#aiGlow3D)" />
                  )}

                  {/* 3D 立體球員（依前後深度排序） */}
                  {[
                    { key: 'p1', pos: p1Proj, color: '#2563eb', label: '你', y: curP1.y },
                    { key: 'p2', pos: p2Proj, color: '#e11d48', label: 'AI', y: curP2.y },
                  ]
                    .sort((a, b) => a.y - b.y)
                    .map((pl) => (
                      <g key={pl.key} transform={`translate(${pl.pos.x}, ${pl.pos.y})`}>
                        <ellipse cx="0" cy="0" rx={7 * pl.pos.scale} ry={3.2 * pl.pos.scale} fill="rgba(0,0,0,0.45)" />
                        <rect x={-3.4 * pl.pos.scale} y={-15 * pl.pos.scale} width={6.8 * pl.pos.scale} height={14 * pl.pos.scale} rx={3 * pl.pos.scale} fill={pl.color} stroke="#ffffff" strokeWidth="1" />
                        <circle cx="0" cy={-18.5 * pl.pos.scale} r={4.4 * pl.pos.scale} fill={pl.color} stroke="#ffffff" strokeWidth="1.1" />
                        <text y={-16.8 * pl.pos.scale} textAnchor="middle" fontSize={4.5 * pl.pos.scale} fontWeight="900" fill="#ffffff">
                          {pl.label}
                        </text>
                      </g>
                    ))}

                  {/* 3D 球體＋地板陰影＋高度虛線 */}
                  <g>
                    <ellipse cx={ballShadow.x} cy={ballShadow.y} rx="3.2" ry="1.5" fill="rgba(0,0,0,0.55)" />
                    <line x1={ballShadow.x} y1={ballShadow.y} x2={ball3D.x} y2={ball3D.y} stroke="#fde047" strokeWidth="0.6" strokeDasharray="1.5 1.5" opacity="0.45" />
                    <circle cx={ball3D.x} cy={ball3D.y} r={3.2 * ball3D.scale} fill="#fde047" stroke="#0f172a" strokeWidth="0.7" filter="url(#aiGlow3D)" />
                  </g>
                </svg>
              );
            })()}

            {phase === 'ready' && (
              <div className="absolute inset-0 bg-slate-950/75 backdrop-blur-[2px] flex flex-col items-center justify-center p-6 text-center space-y-3">
                <div className="text-xs font-mono uppercase tracking-widest text-amber-400">REAL-TIME SQUASH DUEL</div>
                <div className="text-xl font-black text-white">對戰：{arch.label}</div>
                <p className="text-xs text-slate-300 max-w-xs leading-relaxed">{arch.scoutTip}</p>
                <button
                  type="button"
                  onClick={() => startNextPoint(true)}
                  className="px-6 py-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-black shadow-lg flex items-center gap-2 active:scale-95"
                >
                  <Swords size={16} /> 立即開球對弈（3.5 秒限時）
                </button>
              </div>
            )}

            {phase === 'player_turn' && (
              <div className="absolute bottom-2 inset-x-2 bg-slate-950/85 backdrop-blur-sm text-amber-300 text-[11px] font-bold px-3 py-1.5 rounded-xl border border-amber-400/30 flex items-center justify-center gap-1.5 pointer-events-none">
                <Crosshair size={13} /> 點擊落點擊出「{SHOT_STYLE_META[selectedShot]?.label}」（鍵盤 1–5 快切球路）
              </div>
            )}

            {(phase === 'point_over' || phase === 'match_over') && (
              <div className="absolute inset-x-3 bottom-3 bg-slate-950/95 border border-slate-700 rounded-2xl p-4 text-white text-center space-y-3 shadow-2xl animate-in zoom-in-95">
                {phase === 'match_over' ? (
                  <>
                    <div className="flex items-center justify-center gap-2 text-amber-400 font-black text-xs uppercase tracking-widest">
                      <Trophy size={15} /> {playerScore > aiScore ? `成功擊敗${arch.label}！` : `${arch.label}拿下本局！`}
                    </div>
                    <div className={`text-3xl font-black ${finalGrade.color}`}>戰術評級：{finalGrade.grade}</div>
                    <div className="text-xs font-bold text-slate-300">{finalGrade.title}</div>
                    <div className="text-[11px] text-slate-400 font-mono">
                      致勝球 {matchStats.winners} · 鬆球 {matchStats.looseBalls} · 下網 {matchStats.errors}
                    </div>
                    <button
                      type="button"
                      onClick={() => startNextPoint(true)}
                      className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-black flex items-center justify-center gap-1.5"
                    >
                      <RotateCcw size={14} /> 再戰一局
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => startNextPoint(false)}
                    className="w-full py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black flex items-center justify-center gap-1.5"
                  >
                    <Swords size={14} /> 繼續下一分（目前 {playerScore} - {aiScore}）
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 右側：教練即時實戰講評 ＋ 5 大快捷球路 ＋ 對弈紀錄 */}
      <div className="lg:col-span-5 space-y-4">
        <div
          className={`rounded-2xl p-4 border-2 space-y-1.5 ${
            coachBanner.tone === 'win'
              ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
              : coachBanner.tone === 'lose'
              ? 'bg-rose-50 border-rose-300 text-rose-950'
              : coachBanner.tone === 'warn'
              ? 'bg-amber-50 border-amber-300 text-amber-950'
              : 'bg-blue-50 border-blue-200 text-blue-950'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-black flex items-center gap-1.5">
              {coachBanner.tone === 'win' ? (
                <CheckCircle2 size={16} className="text-emerald-600" />
              ) : coachBanner.tone === 'lose' || coachBanner.tone === 'warn' ? (
                <AlertTriangle size={16} className="text-amber-600" />
              ) : (
                <Bot size={16} className="text-blue-600" />
              )}
              {coachBanner.title}
            </span>
            {coachBanner.quality !== null && (
              <span className="px-2 py-0.5 rounded-full bg-white/80 text-[11px] font-mono font-black border border-slate-200">
                球質 {coachBanner.quality}
              </span>
            )}
          </div>
          <p className="text-xs font-medium leading-relaxed opacity-90">{coachBanner.text}</p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-black text-slate-800 flex items-center gap-1.5">
              <Sparkles size={14} className="text-blue-600" /> 選擇球路（支援鍵盤 1–5 秒切）
            </span>
            <button
              type="button"
              onClick={() => startNextPoint(true)}
              className="text-[11px] font-bold text-slate-400 hover:text-slate-700 flex items-center gap-1"
            >
              <RotateCcw size={12} /> 重開
            </button>
          </div>
          <div className="grid grid-cols-1 gap-2">
            {DUEL_SHOT_CHOICES.map((ch) => {
              const active = selectedShot === ch.id;
              return (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => setSelectedShot(ch.id)}
                  className={`p-3 rounded-xl border text-left transition-all flex items-center justify-between gap-2 ${
                    active
                      ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                      : 'bg-slate-50/70 text-slate-800 border-slate-200 hover:border-blue-400'
                  }`}
                >
                  <div>
                    <div className="text-xs font-black flex items-center gap-2">
                      <span className="w-5 h-5 rounded-md bg-slate-200 text-slate-800 text-[10px] font-mono flex items-center justify-center shrink-0">
                        {ch.keyHint}
                      </span>
                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: SHOT_STYLE_META[ch.id]?.color }} />
                      {ch.label}
                    </div>
                    <div className={`text-[11px] mt-0.5 ${active ? 'text-slate-300' : 'text-slate-500'}`}>{ch.hint}</div>
                  </div>
                  {active && <span className="text-[10px] font-black px-2 py-0.5 rounded bg-blue-600 text-white shrink-0">使用中</span>}
                </button>
              );
            })}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs space-y-2.5">
          <div className="text-xs font-black text-slate-700 flex items-center gap-1.5">
            <Flame size={14} className="text-orange-500" /> 即時回合對弈紀錄
          </div>
          {rallyLog.length === 0 ? (
            <p className="text-xs text-slate-400 text-center py-4">開球後將即時記錄每一拍的球質、截擊與失誤。</p>
          ) : (
            <div className="space-y-1.5 max-h-44 overflow-y-auto">
              {rallyLog.map((item) => (
                <div key={item.id} className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className={`px-1.5 py-0.5 rounded text-[10px] font-black ${item.who === '你' ? 'bg-blue-100 text-blue-700' : 'bg-rose-100 text-rose-700'}`}>
                      {item.who}
                    </span>
                    <span className="font-bold text-slate-800 truncate">{item.shot}</span>
                  </div>
                  <span className="text-[11px] font-black text-slate-600 shrink-0">
                    {item.quality !== null ? `${item.quality}分 · ` : ''}{item.note}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
