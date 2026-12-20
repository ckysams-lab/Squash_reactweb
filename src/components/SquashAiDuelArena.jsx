// src/components/SquashAiDuelArena.jsx — 互動式「人機戰術對弈模式（Play vs AI Squash Brain）」

import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  Bot, Crosshair, RotateCcw, Trophy, Sparkles, Flame, AlertTriangle, CheckCircle2, Swords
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
  AI_DIFFICULTIES,
  DUEL_SHOT_CHOICES,
  evaluatePlayerShot,
  chooseAiReply,
  gradeDuelPerformance,
} from '../features/tactics/aiEngine';

const TARGET_WIN_SCORE = 5;
const SHOT_ANIM_MS = 1050;

function lerp(a, b, t) {
  return a + (b - a) * t;
}

export default function SquashAiDuelArena() {
  const [difficulty, setDifficulty] = useState('club'); // 'beginner' | 'club' | 'psa'
  const [courtSkin, setCourtSkin] = useState('psa');
  const [selectedShot, setSelectedShot] = useState('drive');

  // 局分與統計
  const [playerScore, setPlayerScore] = useState(0);
  const [aiScore, setAiScore] = useState(0);
  const [rallyCount, setRallyCount] = useState(0);
  const [matchStats, setMatchStats] = useState({ winners: 0, looseBalls: 0, errors: 0, totalShots: 0 });

  // 回合狀態機：'player_turn' | 'anim_player' | 'anim_ai' | 'point_over' | 'match_over'
  const [phase, setPhase] = useState('player_turn');
  const [p1Pos, setP1Pos] = useState({ x: 24, y: 112 });
  const [p2Pos, setP2Pos] = useState({ x: 52, y: 84 });
  const [hoverPt, setHoverPt] = useState(null);

  // 動畫中的當前球路
  const [animSpec, setAnimSpec] = useState(null); // { ballPath, p1Start, p1End, p2Start, p2End, shotType, hitter, onCompleteData }
  const [animT, setAnimT] = useState(0);

  // 戰術回饋與回合紀錄
  const [coachBanner, setCoachBanner] = useState({
    tone: 'info',
    title: '輪到你發球／進攻！',
    text: '先選好下方球路，再直接點擊球場目標落點，與 AI 展開 5 分制戰術對弈！',
    quality: null,
  });
  const [rallyLog, setRallyLog] = useState([]);

  const svgRef = useRef(null);
  const rafRef = useRef(null);
  const lastTsRef = useRef(null);

  const startNextPoint = useCallback((resetScores = false) => {
    if (resetScores) {
      setPlayerScore(0);
      setAiScore(0);
      setMatchStats({ winners: 0, looseBalls: 0, errors: 0, totalShots: 0 });
      setRallyLog([]);
    }
    setRallyCount(0);
    setP1Pos({ x: 24, y: 112 });
    setP2Pos({ x: 52, y: 84 });
    setAnimSpec(null);
    setAnimT(0);
    setPhase('player_turn');
    setCoachBanner({
      tone: 'info',
      title: resetScores ? '新對弈開局！輪到藍方（你）先攻' : '新一分開始！輪到你進攻',
      text: '善用「貼牆深球」把 AI 逼離 T 點，再抓準大空檔放短致勝！',
      quality: null,
    });
  }, []);

  // 執行 AI 回擊動畫
  const triggerAiReply = useCallback(
    (curAiPos, curPlayerPos, incomingQuality, isLooseIncoming) => {
      const reply = chooseAiReply({
        aiPos: curAiPos,
        playerPos: curPlayerPos,
        incomingQuality,
        isLooseIncoming,
        difficulty,
      });

      setRallyCount((c) => c + 1);
      setAnimT(0);
      setAnimSpec({
        hitter: 2,
        shotType: reply.shotType,
        ballPath: reply.ballPath,
        p1Start: curPlayerPos,
        p1End: reply.p1End,
        p2Start: curAiPos,
        p2End: reply.p2End,
        reply,
      });
      setPhase('anim_ai');
    },
    [difficulty]
  );

  // 60fps 動畫主迴圈（負責播放玩家擊球與 AI 反擊）
  useEffect(() => {
    if ((phase !== 'anim_player' && phase !== 'anim_ai') || !animSpec) {
      lastTsRef.current = null;
      return undefined;
    }

    const tick = (ts) => {
      if (lastTsRef.current === null) lastTsRef.current = ts;
      const dt = ts - lastTsRef.current;
      lastTsRef.current = ts;

      setAnimT((prev) => {
        const next = prev + dt / SHOT_ANIM_MS;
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
                note: evalRes.outcome === 'player_winner' ? '🔥 WINNER' : evalRes.outcome === 'player_error' ? '💥 TIN' : evalRes.isLooseMiddle ? '⚠️ 鬆球' : '✓ 穩健',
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
              setCoachBanner({ tone: 'lose', title: '💥 失誤丟分 (TIN)', text: evalRes.feedback, quality: evalRes.quality });
              setPhase(nextA >= TARGET_WIN_SCORE ? 'match_over' : 'point_over');
            } else {
              setCoachBanner({
                tone: evalRes.isLooseMiddle ? 'warn' : 'info',
                title: evalRes.isLooseMiddle ? '⚠️ 偏中路鬆球 — AI 準備反擊！' : 'AI 正在移動反擊...',
                text: evalRes.feedback,
                quality: evalRes.quality,
              });
              // 接著觸發 AI 反擊
              setTimeout(() => {
                triggerAiReply(animSpec.p2End, animSpec.p1End, evalRes.quality, evalRes.isLooseMiddle);
              }, 140);
            }
          } else if (phase === 'anim_ai') {
            const reply = animSpec.reply;
            setRallyLog((logs) => [
              {
                id: Date.now(),
                who: 'AI',
                shot: reply.shotName,
                quality: null,
                note: reply.outcome === 'ai_winner' ? '💀 AI 絕殺' : reply.outcome === 'ai_error' ? '🎯 AI 失誤' : '↩ 反擊',
              },
              ...logs,
            ].slice(0, 12));

            if (reply.outcome === 'ai_winner') {
              const nextA = aiScore + 1;
              setAiScore(nextA);
              setCoachBanner({ tone: 'lose', title: '💀 AI 抓準破綻得分！', text: reply.feedback, quality: null });
              setPhase(nextA >= TARGET_WIN_SCORE ? 'match_over' : 'point_over');
            } else if (reply.outcome === 'ai_error') {
              const nextP = playerScore + 1;
              setPlayerScore(nextP);
              setCoachBanner({ tone: 'win', title: '🎯 高壓逼出 AI 失誤！藍方得分', text: reply.feedback, quality: null });
              setPhase(nextP >= TARGET_WIN_SCORE ? 'match_over' : 'point_over');
            } else {
              setCoachBanner({ tone: 'info', title: `輪到你反擊！（${reply.shotName}）`, text: reply.feedback, quality: null });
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
  }, [phase, animSpec, playerScore, aiScore, triggerAiReply]);

  // 即時插值畫面座標
  const eased = animT < 0.5 ? 2 * animT * animT : 1 - Math.pow(-2 * animT + 2, 2) / 2;
  const curP1 = animSpec && (phase === 'anim_player' || phase === 'anim_ai')
    ? { x: lerp(animSpec.p1Start.x, animSpec.p1End.x, eased), y: lerp(animSpec.p1Start.y, animSpec.p1End.y, eased) }
    : p1Pos;
  const curP2 = animSpec && (phase === 'anim_player' || phase === 'anim_ai')
    ? { x: lerp(animSpec.p2Start.x, animSpec.p2End.x, eased), y: lerp(animSpec.p2Start.y, animSpec.p2End.y, eased) }
    : p2Pos;
  const ballSample = animSpec ? samplePolyline(animSpec.ballPath, animT) : { x: p1Pos.x, y: p1Pos.y, trail: [] };

  const tDom = useMemo(() => computeTDominance(curP1, curP2), [curP1, curP2]);

  // 滑鼠懸停時的即時瞄準預覽線
  const aimPreviewPath = useMemo(() => {
    if (phase !== 'player_turn' || !hoverPt) return '';
    return buildAutoBallWaypoints(p1Pos, hoverPt, selectedShot)
      .map((p) => `${p.x},${p.y}`)
      .join(' ');
  }, [phase, hoverPt, p1Pos, selectedShot]);

  const toCourtPt = (e) => {
    if (!svgRef.current) return null;
    const rect = svgRef.current.getBoundingClientRect();
    return {
      x: Math.max(6, Math.min(94, Math.round(((e.clientX - rect.left) / rect.width) * COURT_W))),
      y: Math.max(12, Math.min(146, Math.round(((e.clientY - rect.top) / rect.height) * COURT_H))),
    };
  };

  const handleCourtClick = (e) => {
    if (phase !== 'player_turn') return;
    const target = toCourtPt(e);
    if (!target) return;

    const evalRes = evaluatePlayerShot({
      from: p1Pos,
      target,
      oppPos: p2Pos,
      shotType: selectedShot,
      difficulty,
    });

    setRallyCount((c) => c + 1);
    setMatchStats((st) => ({
      ...st,
      totalShots: st.totalShots + 1,
      looseBalls: st.looseBalls + (evalRes.isLooseMiddle ? 1 : 0),
    }));

    setHoverPt(null);
    setAnimT(0);
    setAnimSpec({
      hitter: 1,
      shotType: selectedShot,
      ballPath: evalRes.ballPath,
      p1Start: p1Pos,
      p1End: evalRes.p1End,
      p2Start: p2Pos,
      p2End: evalRes.p2End,
      evalRes,
    });
    setPhase('anim_player');
  };

  const isPsa = courtSkin === 'psa';
  const courtBg = isPsa ? '#0b1930' : '#f3d7a4';
  const lineColor = isPsa ? 'rgba(244, 63, 94, 0.78)' : 'rgba(220, 38, 38, 0.8)';
  const trailColor = animSpec?.hitter === 2 ? '#fb7185' : (SHOT_STYLE_META[animSpec?.shotType]?.color || '#38bdf8');
  const finalGrade = gradeDuelPerformance({ playerScore, aiScore, ...matchStats });

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* 左側：互動對弈球場 */}
      <div className="lg:col-span-7 bg-white rounded-3xl border border-slate-200/80 p-5 shadow-xs space-y-4">
        {/* 比分板與難度選擇 */}
        <div className="bg-slate-950 text-white rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 border border-slate-800">
          <div className="flex items-center gap-3">
            <div className="text-center">
              <div className="text-[10px] font-bold text-blue-400">藍方（你）</div>
              <div className="text-2xl font-black font-mono tabular-nums text-white">{playerScore}</div>
            </div>
            <div className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 text-[10px] font-mono text-slate-400">
              搶 {TARGET_WIN_SCORE} 分 · 第 {rallyCount} 拍
            </div>
            <div className="text-center">
              <div className="text-[10px] font-bold text-rose-400">紅方（AI）</div>
              <div className="text-2xl font-black font-mono tabular-nums text-white">{aiScore}</div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            {Object.values(AI_DIFFICULTIES).map((d) => (
              <button
                key={d.id}
                type="button"
                onClick={() => {
                  setDifficulty(d.id);
                  startNextPoint(true);
                }}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-black transition-all ${
                  difficulty === d.id ? 'bg-amber-400 text-slate-950' : 'bg-slate-800 text-slate-400 hover:text-white'
                }`}
                title={d.desc}
              >
                {d.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setCourtSkin((s) => (s === 'psa' ? 'wood' : 'psa'))}
              className="px-2 py-1 rounded-lg text-[11px] font-bold bg-slate-800 text-slate-300 hover:text-white"
            >
              {isPsa ? '藍場' : '木場'}
            </button>
          </div>
        </div>

        {/* 即時 T 點控制率 */}
        <div className="rounded-xl px-3.5 py-2 border bg-slate-900 text-white border-slate-800">
          <div className="flex items-center justify-between text-[11px] font-bold mb-1">
            <span className="text-blue-400 tabular-nums">你 · T 點控制 {tDom.p1Pct}%</span>
            <span className="text-[10px] font-mono text-slate-400">
              {tDom.openZone ? `⚡ 最佳空檔：${tDom.openZone.label}` : 'T 點均勢'}
            </span>
            <span className="text-rose-400 tabular-nums">{tDom.p2Pct}% · AI</span>
          </div>
          <div className="h-1.5 bg-slate-800 rounded-full overflow-hidden flex gap-0.5">
            <div className="bg-blue-500 h-full transition-all duration-150" style={{ width: `${tDom.p1Pct}%` }} />
            <div className="bg-rose-500 h-full transition-all duration-150" style={{ width: `${tDom.p2Pct}%` }} />
          </div>
        </div>

        {/* 互動式 SVG 對弈球場 */}
        <div className="mx-auto max-w-[360px] w-full">
          <div className="relative rounded-2xl overflow-hidden shadow-xl border-4 border-slate-800 bg-slate-950">
            <svg
              ref={svgRef}
              viewBox={`0 0 ${COURT_W} ${COURT_H}`}
              onClick={handleCourtClick}
              onMouseMove={(e) => {
                if (phase === 'player_turn') setHoverPt(toCourtPt(e));
              }}
              onMouseLeave={() => setHoverPt(null)}
              className={`w-full h-auto block select-none ${phase === 'player_turn' ? 'cursor-crosshair' : ''}`}
            >
              <defs>
                <radialGradient id="aiTZone" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.3" />
                  <stop offset="100%" stopColor="#38bdf8" stopOpacity="0" />
                </radialGradient>
                <filter id="aiGlow" x="-50%" y="-50%" width="200%" height="200%">
                  <feGaussianBlur stdDeviation="1.6" result="blur" />
                  <feMerge>
                    <feMergeNode in="blur" />
                    <feMergeNode in="SourceGraphic" />
                  </feMerge>
                </filter>
              </defs>

              <rect x="0" y="0" width={COURT_W} height={COURT_H} fill={courtBg} />
              <rect x="0" y="0" width={COURT_W} height="3.2" fill={isPsa ? '#1e3a8a' : '#b45309'} />
              <line x1="0" y1="3.2" x2={COURT_W} y2="3.2" stroke={lineColor} strokeWidth="1.2" />
              <line x1="0" y1={SHORT_LINE_Y} x2={COURT_W} y2={SHORT_LINE_Y} stroke={lineColor} strokeWidth="1" />
              <line x1="50" y1={SHORT_LINE_Y} x2="50" y2={COURT_H} stroke={lineColor} strokeWidth="1" />
              <rect x="0" y={SHORT_LINE_Y} width="25" height="25" fill="none" stroke={lineColor} strokeWidth="1" />
              <rect x="75" y={SHORT_LINE_Y} width="25" height="25" fill="none" stroke={lineColor} strokeWidth="1" />

              {/* T-Zone */}
              <circle cx={T_POINT.x} cy={T_POINT.y} r="13" fill="url(#aiTZone)" />
              <circle cx={T_POINT.x} cy={T_POINT.y} r="1.4" fill="#38bdf8" />

              {/* AI 暴露空檔提示 */}
              {phase === 'player_turn' && tDom.openZone && tDom.openZone.targetOf === 1 && (
                <g>
                  <circle cx={tDom.openZone.x} cy={tDom.openZone.y} r="11" fill="rgba(16,185,129,0.22)" stroke="#10b981" strokeWidth="0.9" strokeDasharray="2 2" />
                  <text x={tDom.openZone.x} y={tDom.openZone.y + 1.4} textAnchor="middle" fontSize="3.4" fontWeight="900" fill="#a7f3d0">空檔</text>
                </g>
              )}

              {/* 滑鼠瞄準預覽球路 */}
              {aimPreviewPath && (
                <g opacity="0.7">
                  <polyline
                    points={aimPreviewPath}
                    fill="none"
                    stroke={SHOT_STYLE_META[selectedShot]?.color || '#38bdf8'}
                    strokeWidth="1.2"
                    strokeDasharray="2.5 2.5"
                  />
                  {hoverPt && (
                    <circle
                      cx={hoverPt.x}
                      cy={hoverPt.y}
                      r="3.6"
                      fill="none"
                      stroke={SHOT_STYLE_META[selectedShot]?.color || '#38bdf8'}
                      strokeWidth="1.1"
                    />
                  )}
                </g>
              )}

              {/* 動畫中的球路發光尾跡 */}
              {animSpec && ballSample.trail.length > 1 && (
                <polyline
                  points={ballSample.trail.map((p) => `${p.x},${p.y}`).join(' ')}
                  fill="none"
                  stroke={trailColor}
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  filter="url(#aiGlow)"
                />
              )}

              {/* 藍方（你） */}
              <g transform={`translate(${curP1.x}, ${curP1.y})`}>
                <circle r="6.4" fill="#2563eb" opacity="0.22" />
                <circle r="4.8" fill="#2563eb" stroke="#ffffff" strokeWidth="1.2" />
                <text y="1.6" textAnchor="middle" fontSize="4.4" fontWeight="900" fill="#ffffff">你</text>
              </g>

              {/* 紅方（AI） */}
              <g transform={`translate(${curP2.x}, ${curP2.y})`}>
                <circle r="6.4" fill="#e11d48" opacity="0.22" />
                <circle r="4.8" fill="#e11d48" stroke="#ffffff" strokeWidth="1.2" />
                <text y="1.6" textAnchor="middle" fontSize="4.2" fontWeight="900" fill="#ffffff">AI</text>
              </g>

              {/* 壁球 */}
              <g transform={`translate(${ballSample.x}, ${ballSample.y})`}>
                <circle r="2.2" fill="#fde047" stroke="#0f172a" strokeWidth="0.6" filter="url(#aiGlow)" />
              </g>
            </svg>

            {phase === 'player_turn' && (
              <div className="absolute bottom-2 inset-x-2 bg-slate-950/85 backdrop-blur-sm text-amber-300 text-[11px] font-bold px-3 py-1.5 rounded-xl border border-amber-400/30 flex items-center justify-center gap-1.5 pointer-events-none">
                <Crosshair size={13} /> 點擊球場任意落點擊出「{SHOT_STYLE_META[selectedShot]?.label}」
              </div>
            )}

            {/* 單分結束或整場完賽覆蓋操作條 */}
            {(phase === 'point_over' || phase === 'match_over') && (
              <div className="absolute inset-x-3 bottom-3 bg-slate-950/95 border border-slate-700 rounded-2xl p-4 text-white text-center space-y-3 shadow-2xl animate-in zoom-in-95">
                {phase === 'match_over' ? (
                  <>
                    <div className="flex items-center justify-center gap-2 text-amber-400 font-black text-xs uppercase tracking-widest">
                      <Trophy size={15} /> {playerScore > aiScore ? '恭喜擊敗 AI！' : 'AI 拿下本局！'}
                    </div>
                    <div className={`text-3xl font-black ${finalGrade.color}`}>
                      戰術評級：{finalGrade.grade}
                    </div>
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
                    <Swords size={14} /> 開始下一分（目前 {playerScore} - {aiScore}）
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 右側：球路選擇器 + 教練即時回饋 + 回合戰報 */}
      <div className="lg:col-span-5 space-y-4">
        {/* 教練即時球質與戰術回饋卡 */}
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
                球質 {coachBanner.quality}/100
              </span>
            )}
          </div>
          <p className="text-xs font-medium leading-relaxed opacity-90">{coachBanner.text}</p>
        </div>

        {/* 5 大壁球球路選擇器 */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-black text-slate-800 flex items-center gap-1.5">
              <Sparkles size={14} className="text-blue-600" /> 選擇你的下一拍球路
            </span>
            <button
              type="button"
              onClick={() => startNextPoint(true)}
              className="text-[11px] font-bold text-slate-400 hover:text-slate-700 flex items-center gap-1"
            >
              <RotateCcw size={12} /> 重開新局
            </button>
          </div>
          <div className="grid grid-cols-1 gap-2">
            {DUEL_SHOT_CHOICES.map((ch) => {
              const active = selectedShot === ch.id;
              return (
                <button
                  key={ch.id}
                  type="button"
                  disabled={phase !== 'player_turn'}
                  onClick={() => setSelectedShot(ch.id)}
                  className={`p-3 rounded-xl border text-left transition-all flex items-center justify-between gap-2 disabled:opacity-50 ${
                    active
                      ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                      : 'bg-slate-50/70 text-slate-800 border-slate-200 hover:border-blue-400'
                  }`}
                >
                  <div>
                    <div className="text-xs font-black flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: SHOT_STYLE_META[ch.id]?.color }}
                      />
                      {ch.label}
                    </div>
                    <div className={`text-[11px] mt-0.5 ${active ? 'text-slate-300' : 'text-slate-500'}`}>
                      {ch.hint}
                    </div>
                  </div>
                  {active && <span className="text-[10px] font-black px-2 py-0.5 rounded bg-blue-600 text-white shrink-0">已選</span>}
                </button>
              );
            })}
          </div>
        </div>

        {/* 即時回合對弈紀錄 */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs space-y-2.5">
          <div className="text-xs font-black text-slate-700 flex items-center gap-1.5">
            <Flame size={14} className="text-orange-500" /> 即時對弈紀錄
          </div>
          {rallyLog.length === 0 ? (
            <p className="text-xs text-slate-400 text-center py-4">點擊左側球場開始你的第一拍！</p>
          ) : (
            <div className="space-y-1.5 max-h-48 overflow-y-auto">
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
