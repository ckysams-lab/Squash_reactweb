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
      className="fixed inset-0 z-[500] bg-slate-900/80 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in"
      onClick={() => !isSaving && onClose()}
    >
      <div
        className="bg-white rounded-[2rem] max-w-xl w-full shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 頂部比賽資訊 */}
        <div className="p-6 bg-slate-900 text-white flex items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-[11px] font-black uppercase tracking-widest text-amber-400">
              <Trophy size={14} /> 專業賽果登錄 • {match.groupName || '聯賽'}
            </div>
            <h3 className="text-xl font-black mt-1">
              {match.player1Name || '待定'} <span className="text-slate-400 mx-1">vs</span> {match.player2Name || '待定'}
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              {match.date || 'TBD'} {match.time || ''} {match.venue && match.venue !== 'TBD' ? `• ${match.venue}` : ''}
            </p>
          </div>
          <button
            type="button"
            disabled={isSaving}
            onClick={onClose}
            className="p-2 rounded-full bg-white/10 text-slate-300 hover:bg-white/20 hover:text-white"
          >
            <X size={20} />
          </button>
        </div>

        {/* 即時大局比數看板 */}
        <div className="px-6 py-4 bg-gradient-to-r from-blue-50 via-white to-indigo-50 border-b border-slate-100 flex items-center justify-between gap-4">
          <div className={`flex-1 text-center p-3 rounded-2xl border transition-all ${summary.winnerSlot === 'player1' ? 'bg-emerald-50 border-emerald-300 shadow-sm' : 'bg-white border-slate-100'}`}>
            <p className="text-xs font-black text-slate-600 truncate">{match.player1Name}</p>
            <p className="text-4xl font-black text-slate-900 font-mono mt-1">{summary.score1}</p>
            <p className="text-[10px] font-bold text-slate-400">總得分 {summary.totalPoints1}</p>
          </div>
          <div className="text-slate-300 font-black text-xl">:</div>
          <div className={`flex-1 text-center p-3 rounded-2xl border transition-all ${summary.winnerSlot === 'player2' ? 'bg-emerald-50 border-emerald-300 shadow-sm' : 'bg-white border-slate-100'}`}>
            <p className="text-xs font-black text-slate-600 truncate">{match.player2Name}</p>
            <p className="text-4xl font-black text-slate-900 font-mono mt-1">{summary.score2}</p>
            <p className="text-[10px] font-bold text-slate-400">總得分 {summary.totalPoints2}</p>
          </div>
        </div>

        {/* 賽制切換與逐局輸入 */}
        <div className="p-6 overflow-y-auto space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex bg-slate-100 p-1 rounded-xl">
              {['BO5', 'BO3'].map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFormat(f)}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-black transition-all ${
                    format === f ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-500'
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
                className={`px-2.5 py-1.5 rounded-xl text-[11px] font-black border flex items-center gap-1 transition-all ${
                  walkoverWinner === 'player1'
                    ? 'bg-amber-500 text-white border-amber-500'
                    : 'bg-white text-slate-500 border-slate-200 hover:border-amber-400'
                }`}
              >
                <Flag size={12} /> {match.player1Name?.slice(0, 4)} 不戰而勝
              </button>
              <button
                type="button"
                onClick={() => setWalkoverWinner(walkoverWinner === 'player2' ? null : 'player2')}
                className={`px-2.5 py-1.5 rounded-xl text-[11px] font-black border flex items-center gap-1 transition-all ${
                  walkoverWinner === 'player2'
                    ? 'bg-amber-500 text-white border-amber-500'
                    : 'bg-white text-slate-500 border-slate-200 hover:border-amber-400'
                }`}
              >
                <Flag size={12} /> {match.player2Name?.slice(0, 4)} 不戰而勝
              </button>
            </div>
          </div>

          {/* 逐局細分格 */}
          {!walkoverWinner && (
            <div className="space-y-2.5">
              <div className="grid grid-cols-12 gap-2 text-[10px] font-black uppercase tracking-widest text-slate-400 px-1">
                <div className="col-span-2">局數</div>
                <div className="col-span-5 text-center truncate">{match.player1Name}</div>
                <div className="col-span-5 text-center truncate">{match.player2Name}</div>
              </div>
              {activeGames.map((g, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center bg-slate-50 p-2 rounded-2xl border border-slate-100">
                  <div className="col-span-2 text-xs font-black text-slate-500 pl-2">G{idx + 1}</div>
                  <div className="col-span-5 flex items-center gap-1">
                    <input
                      type="number"
                      min="0"
                      max="99"
                      placeholder="0"
                      value={g.p1}
                      onChange={(e) => updateGame(idx, 'p1', e.target.value)}
                      className="w-full p-2.5 bg-white border border-slate-200 rounded-xl text-center font-mono font-black text-base outline-none focus:border-blue-500"
                    />
                    <button
                      type="button"
                      onClick={() => quickWinGame(idx, 'p1')}
                      className="px-2 py-2 bg-blue-50 text-blue-600 hover:bg-blue-100 rounded-lg text-[10px] font-black shrink-0"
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
                      className="w-full p-2.5 bg-white border border-slate-200 rounded-xl text-center font-mono font-black text-base outline-none focus:border-blue-500"
                    />
                    <button
                      type="button"
                      onClick={() => quickWinGame(idx, 'p2')}
                      className="px-2 py-2 bg-indigo-50 text-indigo-600 hover:bg-indigo-100 rounded-lg text-[10px] font-black shrink-0"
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
        <div className="p-5 border-t border-slate-100 bg-slate-50 flex items-center justify-between gap-3">
          <div className="text-xs font-black text-slate-500 flex items-center gap-1.5">
            {summary.winnerSlot ? (
              <>
                <CheckCircle2 size={15} className="text-emerald-500" />
                勝方：<span className="text-emerald-700">{summary.winnerSlot === 'player1' ? match.player1Name : match.player2Name}</span>
              </>
            ) : (
              <span className="text-amber-600 flex items-center gap-1"><Zap size={14} /> 請輸入逐局比分以分出勝負</span>
            )}
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={isSaving}
              onClick={onClose}
              className="px-4 py-2.5 bg-white border border-slate-200 text-slate-600 rounded-xl text-sm font-black hover:bg-slate-100"
            >
              取消
            </button>
            <button
              type="button"
              disabled={isSaving || !summary.winnerSlot}
              onClick={handleSave}
              className="px-6 py-2.5 bg-blue-600 text-white rounded-xl text-sm font-black hover:bg-blue-700 shadow-lg flex items-center gap-2 disabled:opacity-40"
            >
              {isSaving ? <Loader2 size={16} className="animate-spin" /> : <Trophy size={16} />}
              儲存並結算賽果
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
