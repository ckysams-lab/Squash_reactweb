// src/components/PlayerCardModal.jsx (Version 5.4 - Final Data Sync Fix)

import React, { useRef, useState, useMemo } from 'react';
import { ChevronRight, Download, Loader2, X, Star } from 'lucide-react';
import { useFeedback } from '../context/FeedbackContext';
import { DEFAULT_SCHOOL_LOGO_URL } from '../config';
import CountUpNumber from './CountUpNumber';

const getAcademicYear = (dateString) => {
    const date = new Date(dateString);
    const year = date.getFullYear();
    const month = date.getMonth(); 
    if (month >= 8) return `${year}-${(year + 1).toString().slice(-2)}`;
    return `${year - 1}-${year.toString().slice(-2)}`;
};

const PlayerCardModal = ({ 
    student, onClose, rankedStudents, setShowPlayerCard, 
    leagueMatches, achievements, systemConfig, BADGE_DATA, ACHIEVEMENT_DATA,
    assessments, attendanceLogs, role = 'student', currentUserInfo = null
}) => {
    const { toast } = useFeedback();
    const cardRef = useRef(null);
    const [isDownloading, setIsDownloading] = useState(false);

    const safeRanked = Array.isArray(rankedStudents) ? rankedStudents : [];
    const safeLeagueMatches = Array.isArray(leagueMatches) ? leagueMatches : [];
    const currentIndex = student ? safeRanked.findIndex(s => s.id === student.id) : -1;
    const rank = currentIndex >= 0 ? currentIndex + 1 : '-';

    const handlePrev = (e) => { e.stopPropagation(); if (currentIndex > 0) setShowPlayerCard(safeRanked[currentIndex - 1]); };
    const handleNext = (e) => { e.stopPropagation(); if (currentIndex >= 0 && currentIndex < safeRanked.length - 1) setShowPlayerCard(safeRanked[currentIndex + 1]); };
    
    // -------------------------------------------------------------
    // 1. 真實數據計算與底分調整（所有 Hook 必須置於條件 return 之前，避免 React Error #310）
    // -------------------------------------------------------------
    const { stats, matchSummary, internalStats, externalStatsByYear } = useMemo(() => {
        if (!student) {
            return {
                stats: { PAC: 50, FH: 50, BH: 50, EDR: 50, FLE: 50, PER: 50, OVR: 50 },
                matchSummary: { internalWins: 0, externalWins: 0 },
                internalStats: { winRate: 0, wins: 0, losses: 0, giantKills: 0 },
                externalStatsByYear: [],
            };
        }
        
        // --- 比賽數據 (勝率與戰績) ---
        const studentMatches = safeLeagueMatches.filter(m => m.status === 'completed' && (m.player1Id === student.id || m.player2Id === student.id));
        const internalMatches = studentMatches.filter(m => m.matchType !== 'external');
        const externalMatches = studentMatches.filter(m => m.matchType === 'external' && m.player1Id === student.id);

        const internalWins = internalMatches.filter(m => m.winnerId === student.id).length;
        const externalWins = externalMatches.filter(m => m.winnerId === student.id).length;
        const internalWinRate = internalMatches.length > 0 ? Math.round((internalWins / internalMatches.length) * 100) : 0;
        
        let giantKillsCount = 0;
        internalMatches.filter(m => m.winnerId === student.id).forEach(match => {
            const opponentId = match.player1Id === student.id ? match.player2Id : match.player1Id;
            const opponentIndex = rankedStudents.findIndex(s => s.id === opponentId);
            if (opponentIndex >= 0 && (currentIndex - opponentIndex) >= 5) giantKillsCount++;
        });

        const statsByYear = externalMatches.reduce((acc, match) => {
            const year = getAcademicYear(match.date);
            if (!acc[year]) acc[year] = { played: 0, wins: 0, losses: 0 };
            acc[year].played += 1;
            if (match.winnerId === student.id) acc[year].wins += 1;
            else acc[year].losses += 1;
            return acc;
        }, {});


        // 👇 --- 核心修復：精準抓取最新體測紀錄 --- 👇
        const studentAssessments = (assessments || []).filter(a => a.studentId === student.id);
        
        let latestAssessment = null;
        if (studentAssessments.length > 0) {
            // 使用 reduce 來找出時間戳記 (timestamp) 最大的一筆，保證是最新
            latestAssessment = studentAssessments.reduce((latest, current) => {
                const timeLatest = latest.timestamp?.seconds || new Date(latest.date).getTime() / 1000;
                const timeCurrent = current.timestamp?.seconds || new Date(current.date).getTime() / 1000;
                return (timeCurrent > timeLatest) ? current : latest;
            });
        }
        // 👆 --------------------------------------- 👆


        let PAC = 50, FH = 50, BH = 50, EDR = 50, FLE = 50;

        if (latestAssessment) {
            // 1. PAC (速度): 14趟=50分, 22趟=99分
            if (latestAssessment.shuttleRun) {
                const val = Number(latestAssessment.shuttleRun);
                if (val <= 14) PAC = Math.max(0, Math.floor(val * (50/14))); 
                else PAC = Math.min(99, Math.floor((6.125 * val) - 35.75));
            }

            if (latestAssessment.fhDrive !== undefined && latestAssessment.fhVolley !== undefined) {
                // 限制長球最多只能輸入 10 球，截擊最多 7 球
                let driveHits = Math.min(10, Number(latestAssessment.fhDrive) || 0);
                let volleyHits = Math.min(7, Number(latestAssessment.fhVolley) || 0);

                // 計算得分：長球每球 4 分，截擊每球 (60/7) 分
                let dScore = driveHits * 4;
                let vScore = volleyHits * (60 / 7);
                
                // 相加並四捨五入，最後確保在 50~99 之間
                FH = Math.min(99, Math.max(50, Math.floor(dScore + vScore))); 
            }

            // 3. BH (反手): 邏輯同上
            if (latestAssessment.bhDrive !== undefined && latestAssessment.bhVolley !== undefined) {
                let driveHits = Math.min(10, Number(latestAssessment.bhDrive) || 0);
                let volleyHits = Math.min(7, Number(latestAssessment.bhVolley) || 0);

                let dScore = driveHits * 4;
                let vScore = volleyHits * (60 / 7);
                
                BH = Math.min(99, Math.max(50, Math.floor(dScore + vScore)));
            }

            // 4. EDR (耐力): 滿分 1800 米 (假設 900米=50分)
            if (latestAssessment.enduranceRun) {
                const val = Number(latestAssessment.enduranceRun);
                if (val <= 900) EDR = Math.max(0, Math.floor(val * (50/900)));
                else EDR = Math.min(99, Math.floor(50 + ((val - 900) / 900) * 49));
            }

            // 5. FLE (柔軟度): 滿分 30 cm (假設 15cm=50分)
            if (latestAssessment.flexibility) {
                const val = Number(latestAssessment.flexibility);
                if (val <= 15) FLE = Math.max(0, Math.floor(val * (50/15)));
                else FLE = Math.min(99, Math.floor(50 + ((val - 15) / 15) * 49));
            }
        }

        // 6. PER (Performance 表現): 總積分轉換 (100分=50, 500分=99)
        let PER = 50; 
        const pts = student.totalPoints || student.points || 0;
        if (pts <= 100) {
            PER = Math.max(0, Math.floor(pts * (50/100)));
        } else {
            PER = Math.min(99, Math.floor(50 + ((pts - 100) / 400) * 49));
        }

        // OVR (Overall Rating) 總評 = 六項平均
        const OVR = Math.floor((PAC + FH + BH + EDR + FLE + PER) / 6);

        return { 
            stats: { PAC, FH, BH, EDR, FLE, PER, OVR },
            matchSummary: { internalWins, externalWins },
            internalStats: { winRate: internalWinRate, wins: internalWins, losses: internalMatches.length - internalWins, giantKills: giantKillsCount },
            externalStatsByYear: Object.entries(statsByYear).sort((a,b) => b[0].localeCompare(a[0]))
        };
    }, [
        student?.id, 
        student?.totalPoints, 
        safeLeagueMatches.length, 
        // 👇 --- 這裡也改為監聽長度，確保只要有新增就會觸發更新 --- 👇
        assessments?.filter(a => a.studentId === student?.id).length, 
        attendanceLogs?.length
    ]);

    // -------------------------------------------------------------
    // 2. 視覺設定（Figma FIFA 球員卡 2.0：皇家深藍＋冠軍金限定版）
    // -------------------------------------------------------------
    const cardTheme = useMemo(() => {
        if (stats.OVR >= 85) {
            return {
                type: 'ELITE GOLD',
                border: 'from-[#F3D98B] via-[#C9A227] to-[#9A7414]',
                bg: 'from-[#071329] via-[#0B1B3A] to-[#16346C]',
                text: 'text-[#F3D98B]',
                pillBg: 'bg-[#D4AF37]/20 border-[#F3D98B]/50',
                btnClass: 'bg-gradient-to-r from-[#C9A227] via-[#F3D98B] to-[#C9A227] text-[#0B1B3A]',
                glow: 'shadow-[0_20px_50px_-10px_rgba(201,162,39,0.45)]',
            };
        }
        if (stats.OVR >= 70) {
            return {
                type: 'ROYAL SILVER',
                border: 'from-slate-200 via-slate-400 to-slate-600',
                bg: 'from-[#08152E] via-[#0F244D] to-[#1A3870]',
                text: 'text-slate-200',
                pillBg: 'bg-white/10 border-slate-300/40',
                btnClass: 'bg-gradient-to-r from-slate-200 via-white to-slate-300 text-[#0B1B3A]',
                glow: 'shadow-[0_20px_50px_-10px_rgba(148,163,184,0.35)]',
            };
        }
        return {
            type: 'RISING STAR',
            border: 'from-amber-300 via-amber-600 to-amber-800',
            bg: 'from-[#0B1830] via-[#132548] to-[#1D3561]',
            text: 'text-amber-300',
            pillBg: 'bg-amber-500/15 border-amber-300/40',
            btnClass: 'bg-gradient-to-r from-amber-500 to-amber-300 text-[#0B1B3A]',
            glow: 'shadow-[0_20px_50px_-10px_rgba(217,119,6,0.35)]',
        };
    }, [stats.OVR]);

    if (!student) return null;

    const uniqueAchievements = [...new Set((achievements || []).filter(ach => ach.studentId === student.id).map(ach => ach.badgeId))].slice(0, 3);
    const logoUrl = systemConfig?.schoolLogo || DEFAULT_SCHOOL_LOGO_URL;

    const handleDownload = async (e) => {
      e.stopPropagation();
      if (!cardRef.current || isDownloading) return;
      setIsDownloading(true);
      try {
        const { toPng } = await import('html-to-image');
        const dataUrl = await toPng(cardRef.current, { cacheBust: true, pixelRatio: 3, backgroundColor: '#071329' });
        const link = document.createElement('a');
        link.download = `PlayerCard_${student.name}.png`;
        link.href = dataUrl;
        link.click();
      } catch (err) {
        toast.error("下載卡片失敗，請重試。");
      } finally {
        setIsDownloading(false);
      }
    };

    const statItems = [
      { code: 'PAC', label: '步法', val: stats.PAC },
      { code: 'FH', label: '正手', val: stats.FH },
      { code: 'BH', label: '反手', val: stats.BH },
      { code: 'EDR', label: '耐力', val: stats.EDR },
      { code: 'PER', label: '表現', val: stats.PER },
      { code: 'FLE', label: '柔軟', val: stats.FLE },
    ];

    return (
      <div className="fixed inset-0 z-[300] bg-[#040A18]/90 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-300" onClick={onClose}>
        <button
          onClick={onClose}
          aria-label="關閉球員卡"
          className="absolute top-5 right-5 min-w-[44px] min-h-[44px] flex items-center justify-center text-white/75 hover:text-white bg-white/10 rounded-full hover:bg-white/20 transition-all z-50"
        >
          <X size={22}/>
        </button>

        <div className="relative w-full max-w-[360px] flex flex-col items-center" onClick={(e) => e.stopPropagation()}>
          {/* Figma FIFA 球員卡 2.0 外框（附克制金屬掃光） */}
          <div ref={cardRef} className={`w-full rounded-[1.85rem] p-[2.5px] bg-gradient-to-br ${cardTheme.border} ${cardTheme.glow} card-metallic-sheen relative isolate overflow-hidden`}>
            <div className={`w-full rounded-[1.72rem] bg-gradient-to-br ${cardTheme.bg} p-5 flex flex-col gap-3.5 relative overflow-hidden isolate`}>
              {/* 頂部冠軍金皇冠細線 */}
              <div className="h-1 w-full rounded-full bg-gradient-to-r from-[#C9A227] via-[#F3D98B] to-[#C9A227]" />

              {/* 頂部列：OVR 評分 ＋ 校隊排名與校徽 */}
              <div className="flex items-center justify-between gap-3">
                <div className="flex flex-col leading-none">
                  <span className={`text-5xl font-black tracking-tighter tabular-nums ${cardTheme.text}`} style={{ textShadow: '0 4px 16px rgba(0,0,0,0.45)' }}>
                    <CountUpNumber key={`${student.id}-ovr`} value={stats.OVR} duration={650} />
                  </span>
                  <span className="text-[10px] font-black uppercase tracking-[0.2em] text-[#C9A227] mt-1">
                    OVR · {(role === 'admin' || currentUserInfo?.id === student.id) && student.squashClass ? student.squashClass.substring(0, 4) : 'SQUASH'}
                  </span>
                </div>

                <div className={`px-3 py-2 rounded-2xl border ${cardTheme.pillBg} flex items-center gap-2.5 backdrop-blur-sm`}>
                  <div className="text-right">
                    <div className="text-[9px] font-black uppercase tracking-widest text-[#F3D98B]/90">BCKLAS RANK</div>
                    <div className="text-sm font-black text-white leading-tight tabular-nums">
                      #{rank} · {student.points ?? student.totalPoints ?? 1000}
                    </div>
                  </div>
                  <div className="w-8 h-8 rounded-xl bg-white p-1 flex items-center justify-center shrink-0 shadow-xs">
                    <img src={logoUrl} alt="School Crest" className="w-full h-full object-contain" crossOrigin="anonymous"/>
                  </div>
                </div>
              </div>

              {/* 中央球手頭像／金環徽章 ＋ 姓名 */}
              <div className="flex flex-col items-center text-center py-1">
                <div className="w-24 h-24 rounded-full p-1 bg-gradient-to-br from-[#F3D98B] via-[#C9A227] to-[#8C6812] shadow-lg mb-2.5">
                  <div className="w-full h-full rounded-full overflow-hidden bg-[#0B1B3A] flex items-center justify-center">
                    {student.photo_url ? (
                      <img src={student.photo_url} alt={student.name} className="w-full h-full object-cover object-top" crossOrigin="anonymous"/>
                    ) : (
                      <span className="text-4xl font-black text-[#F3D98B]">{student.name?.[0] || 'S'}</span>
                    )}
                  </div>
                </div>
                <h2 className="text-2xl font-black text-white tracking-tight leading-tight">
                  {student.name}
                </h2>
                <p className={`text-[10px] font-black uppercase tracking-[0.22em] ${cardTheme.text} mt-1`}>
                  {student.eng_name || `${student.class || ''} ${student.classNo ? `#${student.classNo}` : 'BCKLAS SQUASH'}`}
                </p>
                <div className="mt-2 flex items-center gap-3 text-[10px] font-bold text-slate-300">
                  <span>校內勝場 <strong className="text-[#F3D98B] tabular-nums">{matchSummary.internalWins}</strong></span>
                  <span className="text-white/25">|</span>
                  <span>公開賽勝場 <strong className="text-[#F3D98B] tabular-nums">{matchSummary.externalWins}</strong></span>
                </div>
              </div>

              {/* 金色分隔線 */}
              <div className="h-[1px] w-full bg-gradient-to-r from-transparent via-[#D4AF37]/45 to-transparent" />

              {/* Figma 3×2 六維戰力方格 */}
              <div className="grid grid-cols-3 gap-2">
                {statItems.map((s) => (
                  <div key={s.code} className="rounded-xl bg-white/[0.07] border border-[#D4AF37]/25 py-2 px-2 text-center">
                    <div className={`text-lg font-black leading-tight tabular-nums ${cardTheme.text}`}>
                      <CountUpNumber key={`${student.id}-${s.code}`} value={s.val} duration={550} />
                    </div>
                    <div className="text-[10px] font-bold text-slate-300 mt-0.5">{s.label} {s.code}</div>
                  </div>
                ))}
              </div>

              {/* 底部冠軍金榮譽列 */}
              <div className="mt-1 rounded-xl bg-gradient-to-r from-[#C9A227] via-[#F3D98B] to-[#C9A227] px-3.5 py-2 flex items-center justify-between gap-2 text-[#0B1B3A]">
                <div className="flex items-center gap-1.5">
                  {uniqueAchievements.length > 0 ? uniqueAchievements.map(badgeId => {
                    const badge = ACHIEVEMENT_DATA[badgeId];
                    return badge ? <div key={badgeId} className="scale-75 origin-left">{badge.icon}</div> : null;
                  }) : <Star size={13} className="fill-[#0B1B3A]" />}
                </div>
                <span className="text-[10px] font-black uppercase tracking-[0.18em]">
                  {cardTheme.type} · BCKLAS
                </span>
              </div>
            </div>
          </div>

          {/* 左右切換球手按鈕（手機安全邊距） */}
          <div className="flex items-center justify-between w-full mt-5 gap-3">
            <button
              type="button"
              onClick={(e) => { handlePrev(e); setIsDownloading(false); }}
              disabled={currentIndex <= 0}
              aria-label="上一位隊員"
              className="min-w-[46px] min-h-[46px] flex items-center justify-center bg-white/10 backdrop-blur-md rounded-2xl text-white hover:bg-white/20 disabled:opacity-30 transition-all border border-white/15"
            >
              <ChevronRight className="rotate-180" size={22}/>
            </button>

            <button
              type="button"
              onClick={handleDownload}
              disabled={isDownloading}
              className={`flex-1 min-h-[48px] flex items-center justify-center gap-2 px-6 py-3 rounded-2xl font-black text-sm shadow-lg transition-all disabled:opacity-50 hover:brightness-105 active:scale-95 ${cardTheme.btnClass}`}
            >
              {isDownloading ? <Loader2 className="animate-spin" size={18}/> : <Download size={18}/>}
              {isDownloading ? '匯出高清卡片中...' : '下載高清球員卡'}
            </button>

            <button
              type="button"
              onClick={(e) => { handleNext(e); setIsDownloading(false); }}
              disabled={currentIndex >= safeRanked.length - 1}
              aria-label="下一位隊員"
              className="min-w-[46px] min-h-[46px] flex items-center justify-center bg-white/10 backdrop-blur-md rounded-2xl text-white hover:bg-white/20 disabled:opacity-30 transition-all border border-white/15"
            >
              <ChevronRight size={22}/>
            </button>
          </div>
        </div>
      </div>
    );
};

export default PlayerCardModal;
