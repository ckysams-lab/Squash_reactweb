// src/features/league/components/HeadToHeadMatrix.jsx — 專業小組對戰交叉矩陣表 (Cross-Table)
import React from 'react';
import { buildHeadToHeadMatrix } from '../model';

export function HeadToHeadMatrix({ matches = [], role, onSelectMatch }) {
  const { players, cells } = buildHeadToHeadMatrix(matches);

  if (players.length === 0) {
    return <p className="text-xs text-slate-400 text-center py-6 font-bold">尚無選手對戰矩陣資料</p>;
  }

  return (
    <div className="overflow-x-auto rounded-2xl border border-slate-100">
      <table className="w-full text-center border-collapse text-xs font-bold">
        <thead>
          <tr className="bg-slate-50 border-b border-slate-200">
            <th className="p-3 text-left font-black text-slate-500 sticky left-0 bg-slate-50 z-10 min-w-[110px]">
              選手 \ 對手
            </th>
            {players.map((p, idx) => (
              <th key={p.id} className="p-2.5 font-black text-slate-600 min-w-[68px]" title={p.name}>
                <div className="text-[10px] text-slate-400">#{idx + 1}</div>
                <div className="truncate max-w-[72px] mx-auto">{p.name}</div>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {players.map((rowPlayer, rowIdx) => (
            <tr key={rowPlayer.id} className="border-b border-slate-100 last:border-b-0 hover:bg-slate-50/40">
              <td className="p-3 text-left font-black text-slate-800 sticky left-0 bg-white z-10 border-r border-slate-100">
                <span className="text-[10px] text-slate-400 mr-1.5">#{rowIdx + 1}</span>
                {rowPlayer.name}
              </td>
              {players.map((colPlayer) => {
                if (rowPlayer.id === colPlayer.id) {
                  return (
                    <td key={colPlayer.id} className="p-2 bg-slate-100/80 text-slate-300 select-none">
                      —
                    </td>
                  );
                }
                const cell = cells[rowPlayer.id]?.[colPlayer.id];
                if (!cell) {
                  return (
                    <td key={colPlayer.id} className="p-2 text-slate-300">
                      ·
                    </td>
                  );
                }

                const clickable = role === 'admin' && onSelectMatch;
                const cellStyle =
                  cell.result === 'W'
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : cell.result === 'L'
                    ? 'bg-rose-50 text-rose-600 border-rose-200'
                    : 'bg-blue-50/50 text-blue-500 border-blue-100 hover:bg-blue-100';

                return (
                  <td key={colPlayer.id} className="p-1.5">
                    <button
                      type="button"
                      disabled={!clickable}
                      onClick={() => clickable && onSelectMatch(cell.match)}
                      title={
                        cell.match.gameScoresStr
                          ? `${cell.match.player1Name} vs ${cell.match.player2Name} (${cell.match.gameScoresStr})`
                          : `${cell.match.player1Name} vs ${cell.match.player2Name}`
                      }
                      className={`w-full py-2 px-1.5 rounded-xl border font-mono font-black transition-all ${cellStyle} ${
                        clickable ? 'cursor-pointer active:scale-95' : 'cursor-default'
                      }`}
                    >
                      {cell.result === 'PENDING' ? 'VS' : `${cell.myScore}-${cell.oppScore}`}
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
