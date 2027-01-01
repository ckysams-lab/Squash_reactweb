// src/features/league/components/ProMatchScoreModal.jsx — PSA 級逐局比數登錄與棄權結算彈窗
import React, { useState, useMemo } from 'react';
import { X, Trophy, Zap, Flag, CheckCircle2, Loader2 } from 'lucide-react';
import { parseGameScoresSummary, parseGameScoresString } from '../model';

export function ProMatchScoreModal({
  match,
  isSaving = false,
  onClose,
  onSubmit,
}) {
  const [format, setFormat] = useState('BO5'); // 'BO5' | 'BO3'
  const [games, setGames] = useState(() => parseGameScoresString(match?.gameScoresStr || '', 5));
  const [walkoverWinner, setWalkoverWinner] = useState(null); // null | 'player1' | 'player2'

  const visibleSlots = format === 'BO3' ? 3 : 5;
  const activeGames = games.slice(0, visibleSlots);

  const summary = useMemo(() => {
    if (walkoverWinner) {
      const winGames = format === 'BO3' ? 2 : 3;
      return {
        score1: walkoverWinner === 'player1' ? winGames : 0,
        score2: walkoverWinner === 'player2' ? winGames : 0,
        totalPoints1: walkoverWinner === 'player1' ? winGames * 11 : 0,
        totalPoints2: walkoverWinner === 'player2' ? winGames * 11 : 0,
        gameScoresStr: 'W/O (棄權)',
        winnerSlot: walkoverWinner,
        walkover: true,
      };
    }
    return { ...parseGameScoresSummary(activeGames), walkover: false };
  }, [activeGames, walkoverWinner, format]);

  if (!match) return null;

  const updateGame = (idx, field, val) => {
    setWalkoverWinner(null);
    setGames((prev) => {
      const next = [...prev];
      next[idx] = { ...next[idx], [field]: val };
      return next;
    });
  };

  const quickWinGame = (idx, winner) => {
    setWalkoverWinner(null);
    setGames((prev) => {
      const next = [...prev];
      const cur = next[idx] || { p1: '', p2: '' };
      if (winner === 'p1') {
        next[idx] = { p1: '11', p2: cur.p2 === '' ? '7' : cur.p2 };
      } else {
        next[idx] = { p1: cur.p1 === '' ? '7' : cur.p1, p2: '11' };
      }
      return next;
    });
  };

  const handleSave = () => {
    if (!summary.winnerSlot) return;
    const isP1Win = summary.winnerSlot === 'player1';
    onSubmit({
      match,
      score1: summary.score1,
      score2: summary.score2,
      totalPoints1: summary.totalPoints1,
      totalPoints2: summary.totalPoints2,
      gameScoresStr: summary.gameScoresStr,
      winnerId: isP1Win ? match.player1Id : match.player2Id,
      winnerName: isP1Win ? match.player1Name : match.player2Name,
      winnerSeed: isP1Win ? match.player1Seed : match.player2Seed,
      loserId: isP1Win ? match.player2Id : match.player1Id,
      loserName: isP1Win ? match.player2Name : match.player1Name,
      loserSeed: isP1Win ? match.player2Seed : match.player1Seed,
      walkover: Boolean(summary.walkover),
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[500] bg-slate-950/55 backdrop-blur-[2px] flex items-center justify-center p-4 animate-in fade-in"
      onClick={() => !isSaving && onClose()}
    >
      <div
        className="bg-white rounded-2xl border border-slate-200/90 max-w-xl w-full shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 頂部比賽資訊 */}
        <div className="px-6 py-4.5 bg-[#0B1B3A] text-white flex items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-widest text-[#F3D98B]">
              <Trophy size={13} /> 專業賽果登錄 • {match.groupName || '聯賽'}
            </div>
            <h3 className="text-lg sm:text-xl font-bold mt-0.5 tracking-tight">
              {match.player1Name || '待定'} <span className="text-slate-400 mx-1 font-normal">vs</span> {match.player2Name || '待定'}
            </h3>
            <p className="text-xs text-slate-300 mt-0.5">
              {match.date || 'TBD'} {match.time || ''} {match.venue && match.venue !== 'TBD' ? `• ${match.venue}` : ''}
            </p>
          </div>
          <button
            type="button"
            disabled={isSaving}
            onClick={onClose}
            aria-label="關閉視窗"
            className="p-2 rounded-lg text-white/70 hover:bg-white/10 hover:text-white transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* 即時大局比數看板 */}
        <div className="px-6 py-4 bg-slate-50/80 border-b border-slate-200/80 flex items-center justify-between gap-4">
          <div className={`flex-1 text-center p-3 rounded-xl border transition-colors ${summary.winnerSlot === 'player1' ? 'bg-emerald-50/70 border-emerald-300 shadow-2xs' : 'bg-white border-slate-200/80'}`}>
            <p className="text-xs font-semibold text-slate-600 truncate">{match.player1Name}</p>
            <p className="text-4xl font-bold text-[#0B1B3A] font-mono tabular-nums mt-0.5">{summary.score1}</p>
            <p className="text-[10px] font-medium text-slate-400 tabular-nums">總得分 {summary.totalPoints1}</p>
          </div>
          <div className="text-slate-300 font-bold text-xl">:</div>
          <div className={`flex-1 text-center p-3 rounded-xl border transition-colors ${summary.winnerSlot === 'player2' ? 'bg-emerald-50/70 border-emerald-300 shadow-2xs' : 'bg-white border-slate-200/80'}`}>
            <p className="text-xs font-semibold text-slate-600 truncate">{match.player2Name}</p>
            <p className="text-4xl font-bold text-[#0B1B3A] font-mono tabular-nums mt-0.5">{summary.score2}</p>
            <p className="text-[10px] font-medium text-slate-400 tabular-nums">總得分 {summary.totalPoints2}</p>
          </div>
        </div>

        {/* 賽制切換與逐局輸入 */}
        <div className="p-6 overflow-y-auto space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex bg-slate-100 p-1 rounded-xl border border-slate-200/70">
              {['BO5', 'BO3'].map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFormat(f)}
                  className={`px-3.5 py-1.5 rounded-lg text-xs transition-colors ${
                    format === f ? 'bg-white text-[#0B1B3A] font-semibold shadow-2xs' : 'text-slate-500 font-medium hover:text-slate-800'
                  }`}
                >
                  {f === 'BO5' ? '五局三勝 (BO5)' : '三局兩勝 (BO3)'}
                </button>
              ))}
            </div>

            {/* 棄權快捷 */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setWalkoverWinner(walkoverWinner === 'player1' ? null : 'player1')}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border flex items-center gap-1 transition-colors ${
                  walkoverWinner === 'player1'
                    ? 'bg-amber-600 text-white border-amber-600'
                    : 'bg-white text-slate-600 border-slate-200 hover:border-amber-400'
                }`}
              >
                <Flag size={11} /> {match.player1Name?.slice(0, 4)} 不戰而勝
              </button>
              <button
                type="button"
                onClick={() => setWalkoverWinner(walkoverWinner === 'player2' ? null : 'player2')}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border flex items-center gap-1 transition-colors ${
                  walkoverWinner === 'player2'
                    ? 'bg-amber-600 text-white border-amber-600'
                    : 'bg-white text-slate-600 border-slate-200 hover:border-amber-400'
                }`}
              >
                <Flag size={11} /> {match.player2Name?.slice(0, 4)} 不戰而勝
              </button>
            </div>
          </div>

          {/* 逐局細分格 */}
          {!walkoverWinner && (
            <div className="space-y-2">
              <div className="grid grid-cols-12 gap-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400 px-1">
                <div className="col-span-2">局數</div>
                <div className="col-span-5 text-center truncate">{match.player1Name}</div>
                <div className="col-span-5 text-center truncate">{match.player2Name}</div>
              </div>
              {activeGames.map((g, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center bg-slate-50/80 p-2 rounded-xl border border-slate-200/70">
                  <div className="col-span-2 text-xs font-bold text-slate-500 pl-2">G{idx + 1}</div>
                  <div className="col-span-5 flex items-center gap-1">
                    <input
                      type="number"
                      min="0"
                      max="99"
                      placeholder="0"
                      value={g.p1}
                      onChange={(e) => updateGame(idx, 'p1', e.target.value)}
                      className="w-full p-2 bg-white border border-slate-300/90 rounded-lg text-center font-mono font-bold text-base tabular-nums outline-none focus:border-[#0B1B3A]"
                    />
                    <button
                      type="button"
                      onClick={() => quickWinGame(idx, 'p1')}
                      className="px-2.5 py-2 bg-white border border-slate-200 text-[#0B1B3A] hover:bg-slate-100 rounded-lg text-[11px] font-bold shrink-0 tabular-nums transition-colors"
                      title="快速填入 11 分"
                    >
                      11
                    </button>
                  </div>
                  <div className="col-span-5 flex items-center gap-1">
                    <input
                      type="number"
                      min="0"
                      max="99"
                      placeholder="0"
                      value={g.p2}
                      onChange={(e) => updateGame(idx, 'p2', e.target.value)}
                      className="w-full p-2 bg-white border border-slate-300/90 rounded-lg text-center font-mono font-bold text-base tabular-nums outline-none focus:border-[#0B1B3A]"
                    />
                    <button
                      type="button"
                      onClick={() => quickWinGame(idx, 'p2')}
                      className="px-2.5 py-2 bg-white border border-slate-200 text-[#0B1B3A] hover:bg-slate-100 rounded-lg text-[11px] font-bold shrink-0 tabular-nums transition-colors"
                      title="快速填入 11 分"
                    >
                      11
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {summary.gameScoresStr && (
            <div className="text-xs font-bold text-slate-500 bg-slate-50 px-4 py-2.5 rounded-xl flex items-center justify-between">
              <span>各局細分記錄</span>
              <span className="font-mono font-black text-slate-700">{summary.gameScoresStr}</span>
            </div>
          )}
        </div>

        {/* 底部確認按鈕 */}
        <div className="px-6 py-4 border-t border-slate-200/80 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs font-semibold text-slate-600 flex items-center gap-1.5">
            {summary.winnerSlot ? (
              <>
                <CheckCircle2 size={15} className="text-emerald-600" />
                勝方：<span className="text-[#0B1B3A] font-bold">{summary.winnerSlot === 'player1' ? match.player1Name : match.player2Name}</span>
              </>
            ) : (
              <span className="text-amber-700 flex items-center gap-1"><Zap size={13} /> 請輸入逐局比分以分出勝負</span>
            )}
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={isSaving}
              onClick={onClose}
              className="px-4 py-2 bg-white border border-slate-200 text-slate-700 rounded-xl text-sm font-medium hover:bg-slate-100 transition-colors"
            >
              取消
            </button>
            <button
              type="button"
              disabled={isSaving || !summary.winnerSlot}
              onClick={handleSave}
              className="px-5 py-2 bg-[#0B1B3A] text-white rounded-xl text-sm font-semibold hover:bg-[#132954] shadow-xs flex items-center gap-2 disabled:opacity-40 transition-colors"
            >
              {isSaving ? <Loader2 size={15} className="animate-spin text-[#F3D98B]" /> : <Trophy size={15} className="text-[#F3D98B]" />}
              儲存並結算賽果
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
