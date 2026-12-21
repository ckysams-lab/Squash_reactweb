// src/features/league/components/VenueTvBoardModal.jsx — 全螢幕「PSA 賽場電視牆計分看板 (Venue Live TV Mode)」
import React, { useEffect } from 'react';
import { X, Radio, Clock, MapPin, CheckCircle2, Trophy } from 'lucide-react';

export function VenueTvBoardModal({
  open,
  onClose,
  tournamentName = '壁球聯賽',
  matches = [],
  liveMatches = [],
}) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const liveByMatchId = new Map((liveMatches || []).map((lm) => [lm.leagueMatchId, lm]));
  const validMatches = (matches || []).filter((m) => m && m.player1Id !== 'BYE' && m.player2Id !== 'BYE');

  const activeLiveCards = validMatches
    .filter((m) => liveByMatchId.has(m.id))
    .map((m) => ({ match: m, live: liveByMatchId.get(m.id) }));

  // 若有獨立於賽程表的即時裁判台場次也一併顯示
  (liveMatches || []).forEach((lm) => {
    if (!lm.leagueMatchId || !activeLiveCards.some((c) => c.match.id === lm.leagueMatchId)) {
      activeLiveCards.push({
        match: {
          id: lm.id,
          venue: lm.venue || lm.court || 'Show Court',
          groupName: lm.groupName || 'LIVE',
          player1Name: lm.player1Name || '選手 A',
          player2Name: lm.player2Name || '選手 B',
        },
        live: lm,
      });
    }
  });

  const upcomingOnDeck = validMatches
    .filter((m) => m.status !== 'completed' && !liveByMatchId.has(m.id) && m.player1Id && m.player2Id)
    .sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999') || (a.time || '99:99').localeCompare(b.time || '99:99'))
    .slice(0, 6);

  const recentCompleted = validMatches
    .filter((m) => m.status === 'completed')
    .slice(-4)
    .reverse();

  return (
    <div className="fixed inset-0 z-[600] bg-slate-950 text-white flex flex-col overflow-y-auto p-6 sm:p-8 animate-in fade-in">
      {/* 頂部廣播標題列 */}
      <div className="flex items-center justify-between gap-4 border-b border-slate-800 pb-4 mb-6">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-blue-600 flex items-center justify-center shadow-lg shadow-blue-600/30">
            <Trophy size={22} />
          </div>
          <div>
            <div className="text-[11px] font-mono uppercase tracking-[0.25em] text-blue-400">
              LIVE VENUE SCOREBOARD · PSA BROADCAST MODE
            </div>
            <h2 className="text-2xl sm:text-3xl font-black tracking-tight">{tournamentName}</h2>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-rose-600 text-slate-200 hover:text-white text-xs font-black flex items-center gap-1.5 transition-colors"
        >
          <X size={16} /> 退出電視牆 (Esc)
        </button>
      </div>

      {/* 主體：進行中球場 LIVE 大比分 */}
      <div className="space-y-6 flex-1">
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-rose-400">
            <Radio size={14} className={activeLiveCards.length > 0 ? 'animate-pulse' : ''} />
            進行中場次 LIVE COURTS ({activeLiveCards.length})
          </div>
          {activeLiveCards.length === 0 ? (
            <div className="p-8 rounded-3xl bg-slate-900/70 border border-slate-800 text-center text-slate-400 text-sm font-bold">
              目前暫無進行中的裁判台直播場次；當教練於任一場次開啟「裁判計分」時，比分將自動即時顯示於此！
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {activeLiveCards.map(({ match, live }) => (
                <div
                  key={match.id}
                  className="p-6 rounded-3xl bg-gradient-to-br from-slate-900 to-slate-900/80 border-2 border-rose-500/50 shadow-2xl space-y-4"
                >
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-xs font-black text-amber-400">
                      <MapPin size={14} /> {match.venue || 'Show Court'} · {match.groupName || '聯賽'}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-black animate-pulse">
                      LIVE
                    </span>
                  </div>
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between bg-slate-950/70 px-4 py-3 rounded-2xl border border-slate-800">
                      <span className="text-xl sm:text-2xl font-black truncate">{match.player1Name}</span>
                      <div className="flex items-center gap-4 shrink-0 font-mono">
                        <span className="text-2xl font-black text-amber-400">{live.games1 ?? live.score1 ?? 0}</span>
                        <span className="text-3xl sm:text-4xl font-black text-white w-12 text-right">{live.points1 ?? 0}</span>
                      </div>
                    </div>
                    <div className="flex items-center justify-between bg-slate-950/70 px-4 py-3 rounded-2xl border border-slate-800">
                      <span className="text-xl sm:text-2xl font-black truncate">{match.player2Name}</span>
                      <div className="flex items-center gap-4 shrink-0 font-mono">
                        <span className="text-2xl font-black text-amber-400">{live.games2 ?? live.score2 ?? 0}</span>
                        <span className="text-3xl sm:text-4xl font-black text-white w-12 text-right">{live.points2 ?? 0}</span>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 下半部：即將上場 (On Deck) ＋ 最新完賽 */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 space-y-3">
            <div className="text-xs font-black uppercase tracking-widest text-sky-400 flex items-center gap-2">
              <Clock size={14} /> 即將上場 ON DECK ({upcomingOnDeck.length})
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {upcomingOnDeck.map((m) => (
                <div key={m.id} className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-2">
                  <div className="flex items-center justify-between text-[11px] font-mono text-slate-400">
                    <span className="text-amber-400 font-black">{m.venue || 'TBD'} · {m.time || 'TBD'}</span>
                    {m.p1CheckedIn && m.p2CheckedIn && (
                      <span className="text-emerald-400 font-black flex items-center gap-1">
                        <CheckCircle2 size={12} /> 雙方已報到
                      </span>
                    )}
                  </div>
                  <div className="text-base font-black text-white">
                    {m.player1Name} <span className="text-slate-500 text-xs mx-1">vs</span> {m.player2Name}
                  </div>
                  <div className="text-[11px] text-slate-400">{m.groupName || '聯賽'}</div>
                </div>
              ))}
              {upcomingOnDeck.length === 0 && (
                <div className="p-6 rounded-2xl bg-slate-900/50 border border-slate-800 text-slate-500 text-xs font-bold">
                  目前無待賽場次。
                </div>
              )}
            </div>
          </div>

          <div className="lg:col-span-4 space-y-3">
            <div className="text-xs font-black uppercase tracking-widest text-emerald-400">
              最新完賽 RESULTS
            </div>
            <div className="space-y-2.5">
              {recentCompleted.map((m) => (
                <div key={m.id} className="p-3.5 rounded-2xl bg-slate-900 border border-slate-800 text-xs space-y-1">
                  <div className="flex items-center justify-between font-black text-white">
                    <span className="truncate">{m.player1Name} vs {m.player2Name}</span>
                    <span className="font-mono text-emerald-400 shrink-0 ml-2">{m.score1} - {m.score2}</span>
                  </div>
                  {m.gameScoresStr && <div className="text-[10px] font-mono text-slate-400">{m.gameScoresStr}</div>}
                </div>
              ))}
              {recentCompleted.length === 0 && (
                <div className="p-6 rounded-2xl bg-slate-900/50 border border-slate-800 text-slate-500 text-xs font-bold">
                  尚無完賽場次。
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
