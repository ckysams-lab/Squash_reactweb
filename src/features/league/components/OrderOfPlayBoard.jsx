// src/features/league/components/OrderOfPlayBoard.jsx — 專業球場時間表 (Order of Play)
import React from 'react';
import { Clock, MapPin, PlayCircle, Edit3, Trophy, Radio } from 'lucide-react';
import { buildOrderOfPlay } from '../model';

export function OrderOfPlayBoard({
  matches = [],
  liveMatches = [],
  role,
  onScoreMatch,
  onStartLive,
  onEditSchedule,
}) {
  const courtColumns = buildOrderOfPlay(matches);
  const liveByMatchId = new Map((liveMatches || []).map((lm) => [lm.leagueMatchId, lm]));

  if (courtColumns.length === 0) {
    return (
      <div className="bg-white rounded-[2rem] border border-slate-100 p-12 text-center text-slate-400 font-bold">
        目前沒有符合篩選條件的賽程。
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-6">
      {courtColumns.map(({ court, matches: courtMatches }) => {
        const doneCount = courtMatches.filter((m) => m.status === 'completed').length;
        return (
          <div key={court} className="bg-white rounded-[2rem] border border-slate-100 shadow-sm overflow-hidden flex flex-col">
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <MapPin size={18} className="text-amber-400" />
                <h4 className="font-black text-base tracking-tight">{court}</h4>
              </div>
              <span className="text-[11px] font-black bg-white/15 px-3 py-1 rounded-full">
                {doneCount} / {courtMatches.length} 完賽
              </span>
            </div>

            <div className="p-4 space-y-3 flex-1 max-h-[560px] overflow-y-auto">
              {courtMatches.map((m) => {
                const live = liveByMatchId.get(m.id);
                const isDone = m.status === 'completed';
                const p1Win = isDone && m.winnerId === m.player1Id;
                const p2Win = isDone && m.winnerId === m.player2Id;

                return (
                  <div
                    key={m.id}
                    className={`p-4 rounded-2xl border transition-all ${
                      live
                        ? 'border-red-400 bg-red-50/40 ring-2 ring-red-100'
                        : isDone
                        ? 'border-slate-100 bg-slate-50/70'
                        : 'border-slate-200 bg-white hover:border-blue-300 hover:shadow-sm'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-2.5">
                      <div className="flex items-center gap-2 text-[11px] font-black text-slate-400">
                        <Clock size={12} />
                        <span>{m.date || 'TBD'} {m.time || ''}</span>
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600">{m.groupName || '聯賽'}</span>
                      </div>
                      {live ? (
                        <span className="flex items-center gap-1 text-[10px] font-black bg-red-500 text-white px-2.5 py-0.5 rounded-full animate-pulse">
                          <Radio size={10} /> LIVE
                        </span>
                      ) : isDone ? (
                        <span className="text-[10px] font-black bg-emerald-100 text-emerald-700 px-2.5 py-0.5 rounded-full">
                          已完賽
                        </span>
                      ) : (
                        <span className="text-[10px] font-black bg-blue-50 text-blue-600 px-2.5 py-0.5 rounded-full">
                          待賽
                        </span>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <div className={`flex items-center justify-between px-3 py-2 rounded-xl ${p1Win ? 'bg-emerald-50 font-black text-emerald-900' : 'bg-slate-50/80 text-slate-700 font-bold'}`}>
                        <span className="text-sm truncate flex items-center gap-1.5">
                          {m.player1Seed && <span className="text-[10px] bg-amber-100 text-amber-700 px-1.5 py-0.5 rounded font-black">#{m.player1Seed}</span>}
                          {m.player1Name || '待定'}
                        </span>
                        <span className="font-mono font-black text-base">
                          {live ? live.score1 ?? 0 : isDone ? m.score1 : '-'}
                        </span>
                      </div>
                      <div className={`flex items-center justify-between px-3 py-2 rounded-xl ${p2Win ? 'bg-emerald-50 font-black text-emerald-900' : 'bg-slate-50/80 text-slate-700 font-bold'}`}>
                        <span className="text-sm truncate flex items-center gap-1.5">
                          {m.player2Seed && <span className="text-[10px] bg-amber-100 text-amber-700 px-1.5 py-0.5 rounded font-black">#{m.player2Seed}</span>}
                          {m.player2Name || '待定'}
                        </span>
                        <span className="font-mono font-black text-base">
                          {live ? live.score2 ?? 0 : isDone ? m.score2 : '-'}
                        </span>
                      </div>
                    </div>

                    {m.gameScoresStr && (
                      <p className="text-[11px] font-mono text-slate-400 mt-2 text-right">{m.gameScoresStr}</p>
                    )}

                    {role === 'admin' && m.player1Id && m.player2Id && (
                      <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-end gap-2">
                        {onEditSchedule && (
                          <button
                            type="button"
                            onClick={() => onEditSchedule(m)}
                            className="px-2.5 py-1.5 rounded-lg text-[11px] font-black text-slate-500 hover:bg-slate-100 flex items-center gap-1"
                          >
                            <Edit3 size={12} /> 改時間
                          </button>
                        )}
                        {!isDone && !m.isTeamMatch && onStartLive && (
                          <button
                            type="button"
                            onClick={() => onStartLive(m)}
                            className="px-2.5 py-1.5 rounded-lg text-[11px] font-black bg-red-50 text-red-600 hover:bg-red-100 flex items-center gap-1"
                          >
                            <PlayCircle size={12} /> 裁判計分
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onScoreMatch(m)}
                          className="px-3 py-1.5 rounded-lg text-[11px] font-black bg-blue-600 text-white hover:bg-blue-700 flex items-center gap-1 shadow-sm"
                        >
                          <Trophy size={12} /> {isDone ? '修改比數' : '登錄比數'}
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
