// src/features/league/components/CompletedMatchRow.jsx
import React from 'react';
import { Pencil } from 'lucide-react';
import { StatusPill } from './StandingsTable';

export const CompletedMatchRow = ({ match, tournamentStandings, groupName, students, role, openScoreOverrideModal }) => {
  const scoreStr = match.matchType === 'external' ? match.externalMatchScore : `${match.score1} : ${match.score2}`;
  const p2Internal = students?.find(s => s.id === match.player2Id);
  const isTeamMatch = match.isTeamMatch;

  return (
    <tr className="hover:bg-slate-50/80 transition-colors">
      <td className="px-4 py-3.5 whitespace-nowrap align-middle">
        <p className="font-semibold text-slate-700 text-xs sm:text-sm tabular-nums">{match.date === 'TBD' ? '時間待定' : match.date}</p>
        <p className="font-mono text-[11px] text-slate-400 mt-0.5 tabular-nums">{match.time === 'TBD' ? '' : match.time}</p>
      </td>
      <td className="px-4 py-3.5 min-w-[200px] align-middle">
        <div className="flex items-center gap-2 flex-wrap">
          <span className={`text-sm ${match.winnerId === match.player1Id ? 'font-bold text-[#0B1B3A]' : 'font-medium text-slate-500'}`}>
            {match.player1Name}
          </span>
          <span className="text-[10px] font-medium text-slate-300 px-0.5">vs</span>
          <span className={`text-sm flex items-center gap-1 ${match.winnerId === match.player2Id ? 'font-bold text-[#0B1B3A]' : 'font-medium text-slate-500'}`}>
            {match.player2Name}{' '}
            {!p2Internal && match.player2Id && match.player2Id !== 'BYE' && !isTeamMatch && (
              <span className="text-[10px] bg-slate-100 text-slate-600 border border-slate-200 px-1.5 py-0.5 rounded font-medium">外校</span>
            )}
          </span>
        </div>
        {match.gameScoresStr && !isTeamMatch && <p className="text-[11px] font-mono text-slate-400 mt-1 tabular-nums">{match.gameScoresStr}</p>}
      </td>
      <td className="px-4 py-3.5 text-center whitespace-nowrap align-middle">
        <span className="font-mono font-bold text-base sm:text-lg text-[#0B1B3A] tracking-wider bg-white px-3 py-1 rounded-lg border border-slate-200/90 tabular-nums shadow-2xs">
          {scoreStr}
        </span>
      </td>
      <td className="px-4 py-3.5 text-center whitespace-nowrap align-middle">
        <div className="inline-flex items-center justify-center gap-1.5">
          <StatusPill status={match.status} />
          {role === 'admin' && match.matchType !== 'external' && !match.matchType?.includes('tournament_bracket') && !isTeamMatch && (
            <button
              type="button"
              onClick={() => openScoreOverrideModal(match)}
              className="p-1.5 text-slate-400 hover:text-[#0B1B3A] hover:bg-slate-100 rounded-lg border border-transparent hover:border-slate-200 transition-colors"
              title="修改最終比分"
              aria-label="修改最終比分"
            >
              <Pencil size={13} />
            </button>
          )}
        </div>
      </td>
    </tr>
  );
};
