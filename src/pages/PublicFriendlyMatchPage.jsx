// src/pages/PublicFriendlyMatchPage.jsx — 免登入「校際壁球友誼賽」公開即時比分直播與官方戰報海報頁
import React, { useEffect, useRef, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { doc, onSnapshot } from 'firebase/firestore';
import { toPng } from 'html-to-image';
import {
  Trophy, Calendar, MapPin, Radio, Download, Copy, Loader2, Star, ArrowLeft, ShieldCheck
} from 'lucide-react';
import { db } from '../firebase';
import { APP_ID } from '../config';
import {
  computeFriendlyTieSummary,
  buildFriendlyPublicUrl,
  buildFriendlyWhatsAppMessage,
} from '../features/friendly/model';
import { useFeedback } from '../context/FeedbackContext';

const DEFAULT_LOGO_URL =
  'https://cdn.jsdelivr.net/gh/ckysams-lab/Squash_reactweb@56552b6e92b3e5d025c5971640eeb4e5b1973e13/image%20(1).png';

export default function PublicFriendlyMatchPage() {
  const { matchId } = useParams();
  const { toast } = useFeedback();
  const posterRef = useRef(null);

  const [match, setMatch] = useState(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  useEffect(() => {
    if (!db || !matchId) {
      setLoading(false);
      setNotFound(true);
      return undefined;
    }

    const ref = doc(db, 'artifacts', APP_ID, 'public', 'data', 'inter_school_friendlies', matchId);
    const unsub = onSnapshot(
      ref,
      (snap) => {
        if (!snap.exists()) {
          setMatch(null);
          setNotFound(true);
        } else {
          setMatch({ id: snap.id, ...snap.data() });
          setNotFound(false);
        }
        setLoading(false);
      },
      (err) => {
        console.error('PublicFriendlyMatchPage listener error:', err);
        setLoading(false);
        setNotFound(true);
      }
    );
    return () => unsub();
  }, [matchId]);

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex flex-col items-center justify-center gap-3 p-6">
        <Loader2 size={36} className="animate-spin text-blue-400" />
        <p className="text-xs font-black tracking-widest uppercase text-slate-400">載入校際友誼賽即時賽況...</p>
      </div>
    );
  }

  if (notFound || !match) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex flex-col items-center justify-center gap-4 p-6 text-center">
        <Trophy size={48} className="text-slate-600" />
        <h1 className="text-xl font-black">找不到此校際友誼賽頁面</h1>
        <p className="text-xs text-slate-400 max-w-sm">
          連結可能已失效，或尚未於 Firebase Console 發佈最新安全規則。
        </p>
        <Link
          to="/"
          className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-black flex items-center gap-1.5"
        >
          <ArrowLeft size={14} /> 返回系統首頁
        </Link>
      </div>
    );
  }

  const summary = computeFriendlyTieSummary(match.rubbers || []);
  const homeName = match.homeSchool || '正覺壁球';
  const awayName = match.awaySchool || '友校壁球隊';
  const publicUrl = buildFriendlyPublicUrl(match.id);

  const handleDownloadPoster = async () => {
    if (!posterRef.current || isExporting) return;
    setIsExporting(true);
    try {
      const dataUrl = await toPng(posterRef.current, {
        cacheBust: true,
        pixelRatio: 2.5,
        backgroundColor: '#020617',
      });
      const link = document.createElement('a');
      const safeTitle = `${homeName}_vs_${awayName}_${match.date || ''}`.replace(/[^\w\u4e00-\u9fff-]+/g, '_');
      link.download = `校際友誼賽戰報_${safeTitle}.png`;
      link.href = dataUrl;
      link.click();
      toast.success('官方雙校戰報海報已下載！可直接發到 IG / WhatsApp 群組。');
    } catch (err) {
      console.error('Poster export failed:', err);
      toast.error('海報產生失敗，請稍後再試。');
    } finally {
      setIsExporting(false);
    }
  };

  const handleCopyWhatsApp = async () => {
    try {
      await navigator.clipboard.writeText(buildFriendlyWhatsAppMessage(match, publicUrl));
      toast.success('已複製校際賽即時戰報與直播連結！');
    } catch {
      toast.error('複製失敗，請檢查瀏覽器權限。');
    }
  };

  return (
    <div className="min-h-screen bg-[#020617] text-white py-6 px-3 sm:px-6">
      <div className="max-w-3xl mx-auto space-y-5">
        {/* 頂部操作列 */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link
            to="/"
            className="px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-800 text-slate-300 hover:text-white text-xs font-bold flex items-center gap-1.5"
          >
            <ArrowLeft size={13} /> 進入校隊系統
          </Link>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopyWhatsApp}
              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black flex items-center gap-1.5"
            >
              <Copy size={13} /> 複製 WhatsApp 戰報
            </button>
            <button
              type="button"
              disabled={isExporting}
              onClick={handleDownloadPoster}
              className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-black flex items-center gap-1.5 disabled:opacity-50"
            >
              {isExporting ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />}
              下載官方海報 PNG
            </button>
          </div>
        </div>

        {/* 可直接截圖匯出的「官方雙校對抗賽海報與即時直播板」 */}
        <div
          ref={posterRef}
          className="rounded-[2rem] overflow-hidden border border-slate-800 bg-gradient-to-b from-slate-900 via-[#0a1326] to-slate-950 shadow-2xl"
        >
          {/* Broadcast Header */}
          <div className="p-6 sm:p-8 border-b border-slate-800/80 text-center space-y-4">
            <div className="flex items-center justify-center gap-2">
              {summary.overallStatus === 'live' ? (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-500/20 border border-rose-500/40 text-rose-300 text-[11px] font-black animate-pulse">
                  <Radio size={12} /> LIVE 即時比分直播中
                </span>
              ) : summary.overallStatus === 'completed' ? (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-400/20 border border-amber-400/40 text-amber-300 text-[11px] font-black">
                  <Trophy size={12} /> OFFICIAL FINAL RESULT
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-500/20 border border-blue-500/40 text-blue-300 text-[11px] font-black">
                  <Calendar size={12} /> INTER-SCHOOL FRIENDLY MATCH
                </span>
              )}
            </div>

            {match.title && (
              <div className="text-xs font-bold tracking-widest uppercase text-slate-400">{match.title}</div>
            )}

            {/* 雙校對決大比分 */}
            <div className="grid grid-cols-11 items-center gap-2 pt-2">
              <div className="col-span-4 flex flex-col items-center gap-2">
                <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-white/10 border border-blue-400/30 p-2 flex items-center justify-center">
                  <img
                    src={match.homeLogo || DEFAULT_LOGO_URL}
                    alt={homeName}
                    crossOrigin="anonymous"
                    className="w-full h-full object-contain"
                  />
                </div>
                <div className="text-sm sm:text-lg font-black text-blue-300 leading-tight break-words">
                  {homeName}
                </div>
                {summary.winnerSide === 'home' && (
                  <span className="px-2 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[10px] font-black">
                    🏆 勝方
                  </span>
                )}
              </div>

              <div className="col-span-3 flex flex-col items-center">
                <div className="text-4xl sm:text-6xl font-mono font-black tracking-tighter text-white tabular-nums">
                  <span>{summary.homeWins}</span>
                  <span className="text-slate-600 mx-1.5">:</span>
                  <span>{summary.awayWins}</span>
                </div>
                <div className="text-[10px] font-mono text-slate-400 mt-1">
                  總局數 {summary.homeTotalGames} - {summary.awayTotalGames}
                </div>
              </div>

              <div className="col-span-4 flex flex-col items-center gap-2">
                <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-rose-500/15 border border-rose-400/30 flex items-center justify-center text-rose-300 font-black text-xl">
                  {awayName.slice(0, 2)}
                </div>
                <div className="text-sm sm:text-lg font-black text-rose-300 leading-tight break-words">
                  {awayName}
                </div>
                {summary.winnerSide === 'away' && (
                  <span className="px-2 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[10px] font-black">
                    🏆 勝方
                  </span>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-4 text-xs font-bold text-slate-400 pt-2">
              <span className="flex items-center gap-1">
                <Calendar size={13} className="text-blue-400" /> {match.date || 'TBD'} {match.time || ''}
              </span>
              <span className="flex items-center gap-1">
                <MapPin size={13} className="text-amber-400" /> {match.venue || '學校壁球場'}
              </span>
            </div>
          </div>

          {/* 逐場單打對陣表 */}
          <div className="p-5 sm:p-7 space-y-3">
            {(match.rubbers || []).map((r, idx) => {
              const homeWon = r.status === 'completed' && Number(r.homeGames) > Number(r.awayGames);
              const awayWon = r.status === 'completed' && Number(r.awayGames) > Number(r.homeGames);
              return (
                <div
                  key={idx}
                  className={`p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                    r.status === 'live'
                      ? 'bg-rose-950/30 border-rose-500/50'
                      : 'bg-slate-900/70 border-slate-800'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-1 rounded-lg bg-slate-800 text-slate-300 text-[11px] font-black shrink-0">
                      {r.label || `第 ${idx + 1} 號單打`}
                    </span>
                    {r.status === 'live' && (
                      <span className="px-2 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-black animate-pulse">
                        LIVE
                      </span>
                    )}
                  </div>

                  <div className="flex-1 grid grid-cols-11 items-center gap-2 text-sm">
                    <div className={`col-span-4 text-right truncate ${homeWon ? 'font-black text-emerald-300' : 'font-bold text-slate-200'}`}>
                      {r.homePlayerName || '待定'}
                    </div>
                    <div className="col-span-3 text-center font-mono font-black text-lg text-white tabular-nums">
                      {r.status === 'scheduled' ? (
                        <span className="text-xs text-slate-500">VS</span>
                      ) : (
                        `${r.homeGames ?? 0} - ${r.awayGames ?? 0}`
                      )}
                    </div>
                    <div className={`col-span-4 text-left truncate ${awayWon ? 'font-black text-emerald-300' : 'font-bold text-slate-200'}`}>
                      {r.awayPlayerName || '待定'}
                    </div>
                  </div>

                  {r.gameScoresStr && (
                    <div className="text-[11px] font-mono text-slate-400 sm:text-right shrink-0">
                      ({r.gameScoresStr})
                    </div>
                  )}
                </div>
              );
            })}

            {summary.mvp && (
              <div className="mt-4 p-4 rounded-2xl bg-gradient-to-r from-amber-500/15 via-yellow-500/10 to-amber-500/15 border border-amber-400/30 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <Star size={20} className="text-amber-400 fill-amber-400 shrink-0" />
                  <div>
                    <div className="text-[10px] font-mono uppercase tracking-widest text-amber-300">MATCH MVP</div>
                    <div className="text-sm font-black text-white">
                      {summary.mvp.name} · {summary.mvp.label}（{summary.mvp.score}）
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* 底部品牌浮水印 */}
          <div className="px-6 py-4 bg-slate-950/90 border-t border-slate-800/80 flex items-center justify-between text-[11px] text-slate-500">
            <span className="flex items-center gap-1.5 font-bold">
              <ShieldCheck size={13} className="text-blue-400" /> {homeName} · Inter-School Squash Live Center
            </span>
            <span className="font-mono">REAL-TIME SCOREBOARD</span>
          </div>
        </div>
      </div>
    </div>
  );
}
