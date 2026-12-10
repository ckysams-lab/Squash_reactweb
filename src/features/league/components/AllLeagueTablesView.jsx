// src/features/league/components/AllLeagueTablesView.jsx — 全聯賽積分總覽與跨聯賽並排對照視圖
import React, { useState, useMemo } from 'react';
import { Trophy, Search, ArrowRight, Columns2, Rows3, Check, Medal } from 'lucide-react';
import { computeAllLeagueTables } from '../model';

export function AllLeagueTablesView({
  leagueMatches = [],
  onOpenLeague,
}) {
  const allTables = useMemo(() => computeAllLeagueTables(leagueMatches), [leagueMatches]);
  const [selectedNames, setSelectedNames] = useState([]); // empty = show all
  const [highlightPlayer, setHighlightPlayer] = useState('');
  const [layoutMode, setLayoutMode] = useState('grid'); // 'grid' (2 cols) | 'wide' (1 col)

  const toggleLeagueFilter = (name) => {
    setSelectedNames((prev) =>
      prev.includes(name) ? prev.filter((n) => n !== name) : [...prev, name]
    );
  };

  const visibleTables = useMemo(() => {
    if (selectedNames.length === 0) return allTables;
    return allTables.filter((t) => selectedNames.includes(t.tournamentName));
  }, [allTables, selectedNames]);

  const query = highlightPlayer.trim().toLowerCase();

  if (allTables.length === 0) {
    return (
      <div className="bg-white rounded-[2.5rem] border border-slate-100 shadow-sm py-20 text-center text-slate-400 font-bold">
        <Trophy size={44} className="mx-auto text-slate-300 mb-3" />
        <p className="text-lg font-black text-slate-500">尚未建立任何聯賽</p>
        <p className="text-xs mt-1">建立聯賽後，這裡會自動為每一個聯賽生成專屬積分榜供並排比較。</p>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-in fade-in">
      {/* 頂部篩選與比較控制列 */}
      <div className="bg-white rounded-[2rem] border border-slate-100 shadow-sm p-5 sm:p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h4 className="text-lg font-black text-slate-800 flex items-center gap-2">
              <Trophy size={18} className="text-amber-500" />
              全部聯賽積分對照表（共 {allTables.length} 個聯賽）
            </h4>
            <p className="text-xs text-slate-400 font-bold mt-0.5">
              可勾選特定聯賽並排比較，或輸入選手姓名快速跨聯賽高亮對比戰績
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 sm:w-64">
              <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={highlightPlayer}
                onChange={(e) => setHighlightPlayer(e.target.value)}
                placeholder="輸入選手姓名跨聯賽對比..."
                className="w-full pl-9 pr-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold outline-none focus:border-blue-500 focus:bg-white"
              />
            </div>

            <div className="flex bg-slate-100 p-1 rounded-xl shrink-0">
              <button
                type="button"
                onClick={() => setLayoutMode('grid')}
                className={`px-3 py-1.5 rounded-lg text-xs font-black flex items-center gap-1 transition-all ${
                  layoutMode === 'grid' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-500'
                }`}
                title="並排兩欄比較"
              >
                <Columns2 size={14} /> 並排
              </button>
              <button
                type="button"
                onClick={() => setLayoutMode('wide')}
                className={`px-3 py-1.5 rounded-lg text-xs font-black flex items-center gap-1 transition-all ${
                  layoutMode === 'wide' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-500'
                }`}
                title="單欄寬版檢視"
              >
                <Rows3 size={14} /> 寬版
              </button>
            </div>
          </div>
        </div>

        {/* 聯賽多選比較標籤 */}
        <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-100">
          <button
            type="button"
            onClick={() => setSelectedNames([])}
            className={`px-3.5 py-1.5 rounded-full text-xs font-black border transition-all ${
              selectedNames.length === 0
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-slate-50 text-slate-500 border-slate-200 hover:border-slate-400'
            }`}
          >
            全部聯賽 ({allTables.length})
          </button>
          {allTables.map((t) => {
            const active = selectedNames.includes(t.tournamentName);
            return (
              <button
                key={t.tournamentName}
                type="button"
                onClick={() => toggleLeagueFilter(t.tournamentName)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-black border transition-all flex items-center gap-1.5 ${
                  active
                    ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                    : 'bg-white text-slate-600 border-slate-200 hover:border-blue-400'
                }`}
              >
                {active && <Check size={12} />}
                {t.tournamentName}
              </button>
            );
          })}
        </div>
      </div>

      {/* 各聯賽專屬積分榜卡片 */}
      <div className={`grid gap-6 ${layoutMode === 'grid' ? 'grid-cols-1 xl:grid-cols-2' : 'grid-cols-1'}`}>
        {visibleTables.map((league) => (
          <div
            key={league.tournamentName}
            className="bg-white rounded-[2rem] border border-slate-100 shadow-sm overflow-hidden flex flex-col"
          >
            {/* 聯賽卡片標題與進度 */}
            <div className="px-6 py-5 bg-gradient-to-r from-slate-900 to-slate-800 text-white flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className={`text-[10px] font-black px-2.5 py-0.5 rounded-full ${league.isTournamentGroupStage ? 'bg-amber-400/20 text-amber-300 border border-amber-400/30' : 'bg-blue-400/20 text-blue-200 border border-blue-400/30'}`}>
                    {league.isTournamentGroupStage ? '大賽小組賽' : '日常聯賽'}
                  </span>
                  <span className="text-[11px] font-bold text-slate-300">
                    進度 {league.completedMatches}/{league.totalMatches} 場 ({league.progressPercent}%)
                  </span>
                </div>
                <h3 className="text-xl font-black mt-1 tracking-tight">{league.tournamentName}</h3>
              </div>

              {onOpenLeague && (
                <button
                  type="button"
                  onClick={() => onOpenLeague(league)}
                  className="px-4 py-2 bg-white/10 hover:bg-white/20 text-white rounded-xl text-xs font-black flex items-center gap-1.5 transition-all"
                >
                  管理賽程 <ArrowRight size={14} />
                </button>
              )}
            </div>

            {/* 進度細條 */}
            <div className="w-full h-1.5 bg-slate-100">
              <div
                className="h-full bg-gradient-to-r from-blue-500 to-emerald-500 transition-all duration-500"
                style={{ width: `${league.progressPercent}%` }}
              />
            </div>

            {/* 該聯賽的每一個組別積分榜 */}
            <div className="p-5 space-y-6 flex-1">
              {league.groups.map((group) => (
                <div key={group.groupName} className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black text-blue-700 bg-blue-50 border border-blue-100 px-3 py-1 rounded-lg">
                      {group.groupName}
                    </span>
                    <span className="text-[11px] font-bold text-slate-400">
                      {group.rows.length} 位選手 • {group.completedMatches}/{group.totalMatches} 完賽
                    </span>
                  </div>

                  <div className="overflow-x-auto rounded-2xl border border-slate-100">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-black uppercase tracking-wider text-slate-400">
                          <th className="py-2.5 px-3 text-center w-10">#</th>
                          <th className="py-2.5 px-3">選手</th>
                          <th className="py-2.5 px-2 text-center" title="已賽場次">賽</th>
                          <th className="py-2.5 px-2 text-center" title="勝場">勝</th>
                          <th className="py-2.5 px-2 text-center" title="負場">負</th>
                          <th className="py-2.5 px-2 text-center" title="勝局-負局">局數</th>
                          <th className="py-2.5 px-2 text-center" title="得失局差">局差</th>
                          <th className="py-2.5 px-2 text-center">勝率</th>
                          <th className="py-2.5 px-2 text-center hidden sm:table-cell">近況</th>
                          <th className="py-2.5 px-3 text-right text-blue-600">積分</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {group.rows.map((p, idx) => {
                          const isHighlighted = query && p.name.toLowerCase().includes(query);
                          const rankBadge =
                            idx === 0
                              ? 'bg-amber-100 text-amber-700 border-amber-200'
                              : idx === 1
                              ? 'bg-slate-200 text-slate-700 border-slate-300'
                              : idx === 2
                              ? 'bg-orange-100 text-orange-700 border-orange-200'
                              : 'bg-slate-50 text-slate-400 border-slate-100';

                          return (
                            <tr
                              key={p.id}
                              className={`transition-colors ${
                                isHighlighted
                                  ? 'bg-amber-50 ring-1 ring-inset ring-amber-300'
                                  : 'hover:bg-slate-50/70'
                              }`}
                            >
                              <td className="py-2.5 px-3 text-center">
                                <span className={`inline-flex items-center justify-center w-6 h-6 rounded-full text-[11px] font-black border ${rankBadge}`}>
                                  {idx === 0 ? <Medal size={12} /> : idx + 1}
                                </span>
                              </td>
                              <td className="py-2.5 px-3 font-black text-slate-800 whitespace-nowrap">
                                {p.name}
                              </td>
                              <td className="py-2.5 px-2 text-center font-mono font-bold text-slate-500">{p.played}</td>
                              <td className="py-2.5 px-2 text-center font-mono font-black text-emerald-600">{p.wins}</td>
                              <td className="py-2.5 px-2 text-center font-mono font-bold text-rose-500">{p.losses}</td>
                              <td className="py-2.5 px-2 text-center font-mono text-slate-500">
                                {p.pointsFor}-{p.pointsAgainst}
                              </td>
                              <td className={`py-2.5 px-2 text-center font-mono font-black ${p.pointsDiff > 0 ? 'text-emerald-600' : p.pointsDiff < 0 ? 'text-rose-500' : 'text-slate-400'}`}>
                                {p.pointsDiff > 0 ? `+${p.pointsDiff}` : p.pointsDiff}
                              </td>
                              <td className="py-2.5 px-2 text-center font-mono font-bold text-slate-600">
                                {p.winRate}%
                              </td>
                              <td className="py-2.5 px-2 text-center hidden sm:table-cell">
                                <div className="inline-flex items-center gap-0.5">
                                  {p.form.length === 0 ? (
                                    <span className="text-slate-300">-</span>
                                  ) : (
                                    p.form.map((res, fIdx) => (
                                      <span
                                        key={fIdx}
                                        className={`w-4 h-4 rounded text-[9px] font-black inline-flex items-center justify-center ${
                                          res === 'W'
                                            ? 'bg-emerald-500 text-white'
                                            : res === 'L'
                                            ? 'bg-rose-400 text-white'
                                            : 'bg-slate-300 text-white'
                                        }`}
                                      >
                                        {res}
                                      </span>
                                    ))
                                  )}
                                </div>
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono font-black text-base text-blue-600">
                                {p.leaguePoints}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
