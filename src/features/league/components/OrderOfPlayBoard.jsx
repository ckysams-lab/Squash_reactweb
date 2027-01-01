// src/features/league/components/OrderOfPlayBoard.jsx — 專業球場時間表 (Order of Play + 撞場偵測 + 一鍵無衝突自動排場)
import React, { useState } from 'react';
import { Clock, MapPin, PlayCircle, Edit3, Trophy, Radio, AlertTriangle, Wand2, Loader2, CheckCircle2, Swords } from 'lucide-react';
import { buildOrderOfPlay, detectScheduleConflicts, computePairwiseH2H } from '../model';

export function OrderOfPlayBoard({
  matches = [],
  allLeagueMatches = [],
  liveMatches = [],
  role,
  onScoreMatch,
  onStartLive,
  onEditSchedule,
  onAutoSchedule,
  onToggleCheckIn,
  isScheduling = false,
}) {
  const courtColumns = buildOrderOfPlay(matches);
  const liveByMatchId = new Map((liveMatches || []).map((lm) => [lm.leagueMatchId, lm]));
  const { conflictCount, conflictsByMatchId } = detectScheduleConflicts(matches);

  const [showAutoPanel, setShowAutoPanel] = useState(false);
  const [schedDate, setSchedDate] = useState(new Date().toISOString().split('T')[0]);
  const [schedTime, setSchedTime] = useState('09:00');
  const [schedCourts, setSchedCourts] = useState(2);
  const [schedDuration, setSchedDuration] = useState(25);

  if (courtColumns.length === 0) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200/80 p-12 text-center text-slate-400 font-medium text-sm">
        目前沒有符合篩選條件的賽程。
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* 賽事總監排場工具條：撞場警示 ＋ 一鍵智能無衝突自動排場 */}
      {(role === 'admin' || conflictCount > 0) && (
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-[0_1px_3px_rgba(11,27,58,0.04)] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold">
              {conflictCount > 0 ? (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-50 text-amber-900 border border-amber-200">
                  <AlertTriangle size={14} className="text-amber-600" />
                  偵測到 {conflictCount} 場選手撞場或休息不足（建議使用自動排場修正）
                </span>
              ) : (
                <span className="text-emerald-700">✓ 所有待賽場次無選手撞場衝突</span>
              )}
            </div>
            {role === 'admin' && onAutoSchedule && (
              <button
                type="button"
                onClick={() => setShowAutoPanel((v) => !v)}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                  showAutoPanel ? 'bg-slate-100 text-[#0B1B3A] border border-slate-300' : 'bg-[#0B1B3A] hover:bg-[#132954] text-white'
                }`}
              >
                <Wand2 size={13} className={showAutoPanel ? 'text-[#0B1B3A]' : 'text-[#F3D98B]'} /> 智能無衝突自動排場
              </button>
            )}
          </div>

          {role === 'admin' && showAutoPanel && onAutoSchedule && (
            <div className="pt-3 border-t border-slate-100 grid grid-cols-2 sm:grid-cols-5 gap-2.5 items-end animate-in fade-in">
              <div>
                <label className="text-[11px] font-semibold text-slate-600 block mb-1">比賽日期</label>
                <input
                  type="date"
                  value={schedDate}
                  onChange={(e) => setSchedDate(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-300/90 rounded-xl text-xs font-medium outline-none focus:border-[#0B1B3A]"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-slate-600 block mb-1">開賽時間</label>
                <input
                  type="time"
                  value={schedTime}
                  onChange={(e) => setSchedTime(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-300/90 rounded-xl text-xs font-medium outline-none focus:border-[#0B1B3A]"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-slate-600 block mb-1">可用球場數</label>
                <input
                  type="number"
                  min={1}
                  max={12}
                  value={schedCourts}
                  onChange={(e) => setSchedCourts(Number(e.target.value) || 2)}
                  className="w-full px-3 py-2 bg-white border border-slate-300/90 rounded-xl text-xs font-medium outline-none focus:border-[#0B1B3A]"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-slate-600 block mb-1">每場間隔（分）</label>
                <input
                  type="number"
                  min={10}
                  max={90}
                  step={5}
                  value={schedDuration}
                  onChange={(e) => setSchedDuration(Number(e.target.value) || 25)}
                  className="w-full px-3 py-2 bg-white border border-slate-300/90 rounded-xl text-xs font-medium outline-none focus:border-[#0B1B3A]"
                />
              </div>
              <button
                type="button"
                disabled={isScheduling}
                onClick={async () => {
                  await onAutoSchedule({
                    startDate: schedDate,
                    startTime: schedTime,
                    numCourts: schedCourts,
                    durationMins: schedDuration,
                  });
                  setShowAutoPanel(false);
                }}
                className="col-span-2 sm:col-span-1 py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50 transition-colors"
              >
                {isScheduling ? <Loader2 size={13} className="animate-spin" /> : <Wand2 size={13} />}
                立即排場
              </button>
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-5">
      {courtColumns.map(({ court, matches: courtMatches }) => {
        const doneCount = courtMatches.filter((m) => m.status === 'completed').length;
        const donePct = courtMatches.length > 0 ? Math.round((doneCount / courtMatches.length) * 100) : 0;
        return (
          <div key={court} className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_3px_rgba(11,27,58,0.04)] overflow-hidden flex flex-col">
            <div className="px-5 py-3.5 bg-[#0B1B3A] text-white space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <MapPin size={16} className="text-[#F3D98B]" />
                  <h4 className="font-bold text-sm sm:text-base tracking-tight">{court}</h4>
                </div>
                <span className="text-[11px] font-semibold bg-white/10 text-slate-200 px-2.5 py-0.5 rounded-full tabular-nums">
                  {doneCount} / {courtMatches.length} 完賽 ({donePct}%)
                </span>
              </div>
              {/* Tremor 風格球場完賽進度條 */}
              <div className="w-full h-1.5 bg-white/15 rounded-full overflow-hidden">
                <div className="h-full bg-[#F3D98B] rounded-full transition-all duration-500" style={{ width: `${donePct}%` }} />
              </div>
            </div>

            <div className="p-3.5 space-y-3 flex-1 max-h-[560px] overflow-y-auto">
              {courtMatches.map((m) => {
                const live = liveByMatchId.get(m.id);
                const isDone = m.status === 'completed';
                const p1Win = isDone && m.winnerId === m.player1Id;
                const p2Win = isDone && m.winnerId === m.player2Id;

                return (
                  <div
                    key={m.id}
                    className={`p-3.5 rounded-xl border transition-colors ${
                      live
                        ? 'border-rose-400 bg-rose-50/30 ring-2 ring-rose-100'
                        : isDone
                        ? 'border-slate-100 bg-slate-50/60'
                        : 'border-slate-200/90 bg-white hover:border-[#0B1B3A]/40'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-2.5">
                      <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500 tabular-nums">
                        <Clock size={12} className="text-slate-400" />
                        <span>{m.date || 'TBD'} {m.time || ''}</span>
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 font-semibold">{m.groupName || '聯賽'}</span>
                      </div>
                      {live ? (
                        <span className="flex items-center gap-1 text-[10px] font-semibold bg-rose-600 text-white px-2 py-0.5 rounded-full animate-pulse">
                          <Radio size={10} /> LIVE
                        </span>
                      ) : isDone ? (
                        <span className="text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200/80 px-2 py-0.5 rounded-full">
                          已完賽
                        </span>
                      ) : (
                        <span className="text-[10px] font-semibold bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full">
                          待賽
                        </span>
                      )}
                    </div>

                    {conflictsByMatchId[m.id] && (
                      <div className="mb-2 px-2.5 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-[11px] font-bold text-amber-800 flex items-start gap-1.5">
                        <AlertTriangle size={13} className="text-amber-600 shrink-0 mt-0.5" />
                        <span>{conflictsByMatchId[m.id][0]}</span>
                      </div>
                    )}

                    <div className="space-y-1.5">
                      {!isDone && m.player1Id && m.player2Id && (() => {
                        const h2h = computePairwiseH2H(allLeagueMatches.length > 0 ? allLeagueMatches : matches, m.player1Id, m.player2Id);
                        if (h2h.total === 0) return null;
                        return (
                          <div className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 text-[10px] font-black flex items-center gap-1">
                            <Swords size={11} /> 歷史交手 H2H：{m.player1Name} {h2h.p1Wins} 勝 - {h2h.p2Wins} 勝 {m.player2Name}
                          </div>
                        );
                      })()}
                      {!isDone && m.p1CheckedIn && m.p2CheckedIn && (
                        <div className="px-2.5 py-1 rounded-lg bg-emerald-100 text-emerald-800 text-[10px] font-black flex items-center gap-1">
                          <CheckCircle2 size={12} /> 雙方已報到・可立即開打
                        </div>
                      )}
                      <div className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl ${p1Win ? 'bg-emerald-50 font-black text-emerald-900' : 'bg-slate-50/80 text-slate-700 font-bold'}`}>
                        <span className="text-sm truncate flex items-center gap-1.5">
                          {m.player1Seed && <span className="text-[10px] bg-amber-100 text-amber-700 px-1.5 py-0.5 rounded font-black">#{m.player1Seed}</span>}
                          {m.player1Name || '待定'}
                        </span>
                        <div className="flex items-center gap-2 shrink-0">
                          {role === 'admin' && !isDone && m.player1Id && onToggleCheckIn && (
                            <button
                              type="button"
                              onClick={() => onToggleCheckIn(m, 'player1')}
                              className={`px-2 py-0.5 rounded-md text-[10px] font-black border transition-all ${
                                m.p1CheckedIn
                                  ? 'bg-emerald-600 text-white border-emerald-600'
                                  : 'bg-white text-slate-500 border-slate-200 hover:border-emerald-400'
                              }`}
                            >
                              {m.p1CheckedIn ? '已報到 ✓' : '報到'}
                            </button>
                          )}
                          <span className="font-mono font-black text-base">
                            {live ? live.score1 ?? 0 : isDone ? m.score1 : '-'}
                          </span>
                        </div>
                      </div>
                      <div className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl ${p2Win ? 'bg-emerald-50 font-black text-emerald-900' : 'bg-slate-50/80 text-slate-700 font-bold'}`}>
                        <span className="text-sm truncate flex items-center gap-1.5">
                          {m.player2Seed && <span className="text-[10px] bg-amber-100 text-amber-700 px-1.5 py-0.5 rounded font-black">#{m.player2Seed}</span>}
                          {m.player2Name || '待定'}
                        </span>
                        <div className="flex items-center gap-2 shrink-0">
                          {role === 'admin' && !isDone && m.player2Id && onToggleCheckIn && (
                            <button
                              type="button"
                              onClick={() => onToggleCheckIn(m, 'player2')}
                              className={`px-2 py-0.5 rounded-md text-[10px] font-black border transition-all ${
                                m.p2CheckedIn
                                  ? 'bg-emerald-600 text-white border-emerald-600'
                                  : 'bg-white text-slate-500 border-slate-200 hover:border-emerald-400'
                              }`}
                            >
                              {m.p2CheckedIn ? '已報到 ✓' : '報到'}
                            </button>
                          )}
                          <span className="font-mono font-black text-base">
                            {live ? live.score2 ?? 0 : isDone ? m.score2 : '-'}
                          </span>
                        </div>
                      </div>
                    </div>

                    {m.gameScoresStr && (
                      <p className="text-[11px] font-mono text-slate-400 mt-2 text-right">{m.gameScoresStr}</p>
                    )}

                    {role === 'admin' && m.player1Id && m.player2Id && (
                      <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-end gap-1.5">
                        {onEditSchedule && (
                          <button
                            type="button"
                            onClick={() => onEditSchedule(m)}
                            className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-white border border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-[#0B1B3A] flex items-center gap-1 transition-colors"
                          >
                            <Edit3 size={12} /> 改時間
                          </button>
                        )}
                        {!isDone && !m.isTeamMatch && onStartLive && (
                          <button
                            type="button"
                            onClick={() => onStartLive(m)}
                            className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-white border border-rose-200 text-rose-600 hover:bg-rose-50 flex items-center gap-1 transition-colors"
                          >
                            <PlayCircle size={12} /> 裁判計分
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onScoreMatch(m)}
                          className="px-3 py-1.5 rounded-lg text-[11px] font-semibold bg-[#0B1B3A] text-white hover:bg-[#132954] flex items-center gap-1 transition-colors"
                        >
                          <Trophy size={12} className="text-[#F3D98B]" /> {isDone ? '修改比數' : '登錄比數'}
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
    </div>
  );
}
