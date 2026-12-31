// src/features/league/components/MatchupCard.jsx — ClubLocker / PSA 風格純白對戰卡（支援手機／平板直接點擊操作）
import React from 'react';
import { Clock, Users, Zap, PlayCircle, Swords, Pencil, Trash2, ClipboardList, MapPin } from 'lucide-react';

export const MatchupCard = ({
  match,
  role,
  currentUserInfo,
  handleCheerMatch,
  setActiveLeagueMatch,
  setShowUmpirePanel,
  handleUpdateLeagueMatchScore,
  handleEditLeagueMatch,
  deleteItem,
  students,
  onOpenTeamLineup,
}) => {
  const cheersCount = match.cheers?.length || 0;
  const hasCheered = match.cheers?.includes(currentUserInfo?.id || 'admin');
  const isTeamMatch = match.isTeamMatch;

  const p1Internal = students?.find((s) => s.id === match.player1Id);
  const p2Internal = students?.find((s) => s.id === match.player2Id);

  const p1Elo = p1Internal ? p1Internal.points || 1000 : match.extElo || 1000;
  const p2Elo = p2Internal ? p2Internal.points || 1000 : match.extElo || 1000;
  const p1WinProb = 1 / (1 + Math.pow(10, (p2Elo - p1Elo) / 400));
  const p2WinProb = 1 - p1WinProb;

  return (
    <div className="bg-white rounded-xl p-4 sm:p-5 border border-slate-200/90 hover:border-[#0B1B3A]/35 shadow-2xs transition-colors flex flex-col justify-between gap-4">
      {/* 頂部時間與場地標籤 */}
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500">
          <Clock size={12} className="text-slate-400 shrink-0" />
          {match.date === 'TBD' ? '日期待定' : `${match.date} ${match.time && match.time !== 'TBD' ? match.time : ''}`.trim()}
        </span>
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200/80">
          {isTeamMatch ? (
            `團體賽 (${match.teamSize}場制)`
          ) : (
            <>
              <MapPin size={10} className="text-slate-400" />
              {match.venue === 'TBD' ? '場地待定' : match.venue || match.matchOrder || '待開賽'}
            </>
          )}
        </span>
      </div>

      {/* 對戰雙方選手列 */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-50/80 border border-slate-100">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-7 h-7 rounded-full bg-[#0B1B3A] text-[#F3D98B] flex items-center justify-center font-bold text-xs shrink-0">
              {isTeamMatch ? <Users size={13} /> : match.player1Name?.[0] || '?'}
            </div>
            <span className="font-semibold text-slate-800 text-sm truncate">{match.player1Name}</span>
          </div>
          {!isTeamMatch && (
            <span className="text-[11px] font-mono font-medium text-slate-400 tabular-nums shrink-0">
              Elo {p1Elo}
            </span>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-50/80 border border-slate-100">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-7 h-7 rounded-full bg-slate-200 text-slate-700 flex items-center justify-center font-bold text-xs shrink-0">
              {isTeamMatch ? <Users size={13} /> : match.player2Name?.[0] || '?'}
            </div>
            <span className="font-semibold text-slate-800 text-sm truncate">
              {match.player2Name}
              {!p2Internal && match.player2Id !== 'BYE' && !isTeamMatch && (
                <span className="text-[10px] bg-slate-200 text-slate-600 px-1.5 py-0.5 rounded ml-1.5 font-medium">
                  外校
                </span>
              )}
            </span>
          </div>
          {!isTeamMatch && (
            <span className="text-[11px] font-mono font-medium text-slate-400 tabular-nums shrink-0">
              Elo {p2Elo}
            </span>
          )}
        </div>
      </div>

      {/* 克制勝率預測條 */}
      {!isTeamMatch && match.status !== 'completed' && (
        <div className="space-y-1">
          <div className="flex justify-between text-[10px] font-medium text-slate-400 tabular-nums">
            <span className="text-[#0B1B3A] font-semibold">{(p1WinProb * 100).toFixed(0)}%</span>
            <span>Elo 勝率預測</span>
            <span className="text-slate-600 font-semibold">{(p2WinProb * 100).toFixed(0)}%</span>
          </div>
          <div className="flex h-1.5 w-full rounded-full overflow-hidden bg-slate-100">
            <div className="bg-[#0B1B3A] h-full" style={{ width: `${p1WinProb * 100}%` }} />
            <div className="bg-[#C9A227]/75 h-full" style={{ width: `${p2WinProb * 100}%` }} />
          </div>
        </div>
      )}

      {/* 底部打氣與教練操作列（無隱藏 hover，手機與平板直接可按） */}
      <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-100">
        <button
          type="button"
          onClick={(e) => handleCheerMatch(match.id, e)}
          className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors active:scale-95 border ${
            hasCheered
              ? 'bg-amber-50 border-amber-300 text-amber-800'
              : 'bg-white border-slate-200 text-slate-500 hover:bg-slate-50 hover:text-slate-800'
          }`}
        >
          <Zap size={13} className={hasCheered ? 'fill-amber-500 text-amber-500' : ''} />
          <span className="tabular-nums">{cheersCount > 0 ? cheersCount : '打氣'}</span>
        </button>

        {role === 'admin' && (
          <div className="flex items-center gap-1">
            {isTeamMatch ? (
              <button
                type="button"
                onClick={() => onOpenTeamLineup && onOpenTeamLineup(match)}
                className="px-3 py-1.5 rounded-lg bg-[#0B1B3A] text-white hover:bg-[#132954] transition-colors text-xs font-semibold inline-flex items-center gap-1"
              >
                <ClipboardList size={13} /> 排陣/賽果
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => handleUpdateLeagueMatchScore(match)}
                  className="px-2.5 py-1.5 rounded-lg bg-[#0B1B3A] text-white hover:bg-[#132954] transition-colors text-xs font-semibold inline-flex items-center gap-1"
                  title="登錄比數"
                >
                  <Swords size={12} className="text-[#F3D98B]" /> 登錄
                </button>
                {!match.player2Id?.startsWith('ext_') && match.player2Id !== 'BYE' && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveLeagueMatch(match);
                      setShowUmpirePanel(true);
                    }}
                    className="p-1.5 rounded-lg bg-white border border-slate-200 text-rose-600 hover:bg-rose-50 hover:border-rose-200 transition-colors"
                    title="開啟裁判直播室"
                    aria-label="開啟裁判直播室"
                  >
                    <PlayCircle size={14} />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleEditLeagueMatch(match)}
                  className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-500 hover:bg-slate-50 hover:text-[#0B1B3A] transition-colors"
                  title="修改比賽日期與時間"
                  aria-label="修改比賽日期與時間"
                >
                  <Pencil size={13} />
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => deleteItem('league_matches', match.id)}
              className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-400 hover:bg-rose-50 hover:text-rose-600 hover:border-rose-200 transition-colors"
              title="刪除此場對戰"
              aria-label="刪除此場對戰"
            >
              <Trash2 size={13} />
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

