// src/features/league/components/GroupSection.jsx
import React, { useMemo, useState } from 'react';
import { Trash2, Zap, Activity, MoreHorizontal, Table2, Grid, ArrowUp, ArrowDown } from 'lucide-react';
import { StandingsTable } from './StandingsTable';
import { MatchupCard } from './MatchupCard';
import { CompletedMatchRow } from './CompletedMatchRow';
import { HeadToHeadMatrix } from './HeadToHeadMatrix';
import { parseBoxIndex } from '../boxLeague';

export const GroupSection = ({ groupName, matches, totalBoxes = 0, enrichedStandings, tournamentStandings, role, currentUserInfo, handleCheerMatch, setActiveLeagueMatch, setShowUmpirePanel, handleUpdateLeagueMatchScore, handleEditLeagueMatch, deleteItem, students, openScoreOverrideModal, onDeleteGroup, onOpenTeamLineup }) => {
  const players = useMemo(() => {
    const computed = enrichedStandings?.[groupName] || [];
    if (computed.length > 0) return computed;
    // 若此組別剛建立尚未完賽，仍立即列出所有參賽選手的初始 0 分積分表
    const map = new Map();
    (matches || []).forEach((m) => {
      if (m.player1Id && m.player1Id !== 'BYE' && !map.has(m.player1Id)) {
        map.set(m.player1Id, { id: m.player1Id, name: m.player1Name || '未知', played: 0, wins: 0, losses: 0, pointsFor: 0, pointsAgainst: 0, pointsDiff: 0, leaguePoints: 0 });
      }
      if (m.player2Id && m.player2Id !== 'BYE' && !map.has(m.player2Id)) {
        map.set(m.player2Id, { id: m.player2Id, name: m.player2Name || '未知', played: 0, wins: 0, losses: 0, pointsFor: 0, pointsAgainst: 0, pointsDiff: 0, leaguePoints: 0 });
      }
    });
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [enrichedStandings, groupName, matches]);
  const sortedMatches = useMemo(() => {
    return [...matches].sort((a, b) => {
      if (a.date === 'TBD' && b.date !== 'TBD') return 1;
      if (a.date !== 'TBD' && b.date === 'TBD') return -1;
      return a.date.localeCompare(b.date) || (a.time || '').localeCompare(b.time || '');
    });
  }, [matches]);

  const completedMatches = sortedMatches.filter(m => m.status === 'completed');
  const scheduledMatches = sortedMatches.filter(m => m.status === 'scheduled');

  const [scheduledLimit, setScheduledLimit] = useState(6);
  const [completedLimit, setCompletedLimit] = useState(10);
  const [tableTab, setTableTab] = useState('standings'); // 'standings' | 'matrix'

  const completedCount = completedMatches.length;
  const totalCount = matches.length;

  const boxIndex = parseBoxIndex(groupName);
  const sampleMatch = matches?.[0] || {};
  const effectiveTotalBoxes = Math.max(totalBoxes, Number(sampleMatch.totalBoxes) || 0);
  const promoteCount = Number(sampleMatch.promoteCount) || 1;
  const relegateCount = Number(sampleMatch.relegateCount) || 1;
  const boxZoneConfig =
    boxIndex >= 0 && effectiveTotalBoxes >= 2
      ? { boxIndex, totalBoxes: effectiveTotalBoxes, promoteCount, relegateCount }
      : null;

  return (
    <div className="mb-10 animate-in fade-in">
      <div className="flex items-center gap-2.5 flex-wrap mb-3.5 px-1">
        <h4 className="text-lg font-bold text-[#0B1B3A]">{groupName}</h4>
        <span className="text-[11px] font-semibold text-slate-500 bg-slate-100 px-2.5 py-0.5 rounded-full border border-slate-200/80 tabular-nums">{players.length} 位選手</span>
        <span className="text-[11px] font-semibold text-slate-500 bg-slate-100 px-2.5 py-0.5 rounded-full border border-slate-200/80 tabular-nums">{completedCount}/{totalCount} 完賽</span>
        {boxZoneConfig && boxIndex > 0 && (
          <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200/80">
            <ArrowUp size={11} /> 前 {promoteCount} 名升班
          </span>
        )}
        {boxZoneConfig && boxIndex < effectiveTotalBoxes - 1 && (
          <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-amber-700 bg-amber-50 px-2.5 py-0.5 rounded-full border border-amber-200/80">
            <ArrowDown size={11} /> 尾 {relegateCount} 名降班
          </span>
        )}

        {role === 'admin' && onDeleteGroup && (
          <button onClick={() => onDeleteGroup(groupName)} className="ml-auto p-1.5 text-slate-300 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors" title="刪除此組別的所有賽事">
            <Trash2 size={16} />
          </button>
        )}
      </div>

      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_3px_rgba(11,27,58,0.04)] overflow-hidden p-5 sm:p-6">
        {(players.length > 0 || matches.length > 0) && (
          <>
            <div className="flex items-center justify-between gap-3 mb-4">
              <div className="flex bg-slate-100 p-1 rounded-xl border border-slate-200/70">
                <button
                  type="button"
                  onClick={() => setTableTab('standings')}
                  className={`px-3 py-1.5 rounded-lg text-xs flex items-center gap-1.5 transition-colors ${
                    tableTab === 'standings' ? 'bg-white text-[#0B1B3A] font-semibold shadow-2xs' : 'text-slate-500 font-medium hover:text-slate-800'
                  }`}
                >
                  <Table2 size={14} /> 積分榜
                </button>
                <button
                  type="button"
                  onClick={() => setTableTab('matrix')}
                  className={`px-3 py-1.5 rounded-lg text-xs flex items-center gap-1.5 transition-colors ${
                    tableTab === 'matrix' ? 'bg-white text-[#0B1B3A] font-semibold shadow-2xs' : 'text-slate-500 font-medium hover:text-slate-800'
                  }`}
                >
                  <Grid size={14} /> 對戰交叉矩陣
                </button>
              </div>
              {tableTab === 'matrix' && role === 'admin' && (
                <span className="text-[11px] text-slate-400 font-medium hidden sm:inline">點擊任一格即可快速登錄或修改比數</span>
              )}
            </div>

            {tableTab === 'standings' ? (
              players.length > 0 ? <StandingsTable players={players} boxZoneConfig={boxZoneConfig} /> : <p className="text-xs text-slate-400 text-center py-4 font-medium">尚無完賽積分紀錄</p>
            ) : (
              <HeadToHeadMatrix matches={matches} role={role} onSelectMatch={handleUpdateLeagueMatchScore} />
            )}
            <div className="border-t border-slate-100 mt-5 pt-5 mb-5"></div>
          </>
        )}

        {scheduledMatches.length > 0 && (
          <div className="mb-8">
            <p className="text-xs font-semibold text-slate-500 flex items-center gap-1.5 mb-3.5">
              <Zap size={13} className="text-[#C9A227]" /> 待賽對戰 ({scheduledMatches.length})
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
              {scheduledMatches.slice(0, scheduledLimit).map(match => (
                <MatchupCard key={match.id} match={match} role={role} currentUserInfo={currentUserInfo} handleCheerMatch={handleCheerMatch} setActiveLeagueMatch={setActiveLeagueMatch} setShowUmpirePanel={setShowUmpirePanel} handleUpdateLeagueMatchScore={handleUpdateLeagueMatchScore} handleEditLeagueMatch={handleEditLeagueMatch} deleteItem={deleteItem} students={students} onOpenTeamLineup={onOpenTeamLineup} />
              ))}
            </div>
            {scheduledMatches.length > scheduledLimit && (
              <div className="flex justify-center mt-6">
                <button onClick={() => setScheduledLimit(l => l + 6)} className="flex items-center gap-2 px-6 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-full text-sm font-bold transition-colors">
                  <MoreHorizontal size={16} /> 載入更多即將上演賽事
                </button>
              </div>
            )}
          </div>
        )}

        {completedMatches.length > 0 && (
          <div>
            <p className="text-xs font-semibold text-slate-500 flex items-center gap-1.5 mb-3.5">
              <Activity size={13} className="text-[#0B1B3A]" /> 完賽紀錄 ({completedMatches.length})
            </p>
            <div className="overflow-x-auto bg-slate-50/40 rounded-xl border border-slate-200/70">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] border-b border-slate-100 bg-slate-50">
                    <th className="px-4 py-3 text-left whitespace-nowrap">日期 / 場次</th>
                    <th className="px-4 py-3 text-left whitespace-nowrap">對戰組合</th>
                    <th className="px-4 py-3 text-center whitespace-nowrap">最終比分</th>
                    <th className="px-4 py-3 text-center whitespace-nowrap">狀態</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {completedMatches.slice(0, completedLimit).map(match => (
                    <CompletedMatchRow key={match.id} match={match} tournamentStandings={tournamentStandings} groupName={groupName} students={students} role={role} openScoreOverrideModal={openScoreOverrideModal} />
                  ))}
                </tbody>
              </table>
            </div>
            {completedMatches.length > completedLimit && (
              <div className="flex justify-center mt-4">
                <button onClick={() => setCompletedLimit(l => l + 10)} className="flex items-center gap-2 px-6 py-2.5 bg-slate-50 hover:bg-slate-100 text-slate-500 rounded-full text-sm font-bold border border-slate-200 transition-colors">
                  <MoreHorizontal size={16} /> 載入更多完賽紀錄
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
