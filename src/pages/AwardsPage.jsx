// src/pages/AwardsPage.jsx (Version 4.1 - Memoized AwardCard, O(1) Map Lookup, Lazy Images, Non-Nested Buttons & Zero Duplicate 學年)

import React, { useMemo, useState, useEffect } from 'react';
import {
  Award, Columns, History, PlusCircle, Trophy,
  Calendar as CalendarIcon, Users, Filter,
  ArrowUpRight, Crown, Trash2, Search, Download, Pencil, X, ZoomIn, RotateCcw, CreditCard, Loader2
} from 'lucide-react';
import {
  getAwardAcademicYear,
  isTeamAwardRecord,
  classifyAwardMedal,
  computeAwardLeaderboard,
  buildAwardsExportCsv,
} from '../features/awards/model';
import { getHkTodayStr } from '../utils/helpers';
import { useFeedback } from '../context/FeedbackContext';
import RealisticTrophy from '../components/RealisticTrophy';

const MEDAL_TO_TIER = {
  GOLD: 'gold',
  SILVER: 'silver',
  BRONZE: 'bronze',
  MERIT: 'merit',
};

const RANK_STYLE_MAP = {
  GOLD: {
    topBar: 'bg-gradient-to-r from-[#C9A227] via-[#F3D98B] to-[#C9A227]',
    ribbon: 'bg-gradient-to-r from-[#C9A227] to-[#E2BE4D] text-[#0B1B3A] border-[#F3D98B]/60',
    avatarBorder: 'border-[#D4AF37]',
    spotlight: 'radial-gradient(ellipse 70% 80% at 50% 0%, rgba(243, 217, 139, 0.26) 0%, transparent 72%)',
  },
  SILVER: {
    topBar: 'bg-gradient-to-r from-slate-400 via-slate-200 to-slate-400',
    ribbon: 'bg-slate-700 text-white border-slate-400/50',
    avatarBorder: 'border-slate-300',
    spotlight: 'radial-gradient(ellipse 70% 80% at 50% 0%, rgba(226, 232, 240, 0.22) 0%, transparent 72%)',
  },
  BRONZE: {
    topBar: 'bg-gradient-to-r from-amber-700 via-orange-400 to-amber-700',
    ribbon: 'bg-gradient-to-r from-amber-700 to-orange-600 text-white border-orange-300/40',
    avatarBorder: 'border-orange-400',
    spotlight: 'radial-gradient(ellipse 70% 80% at 50% 0%, rgba(251, 146, 60, 0.22) 0%, transparent 72%)',
  },
  MERIT: {
    topBar: 'bg-gradient-to-r from-[#0B1B3A] via-blue-500 to-[#0B1B3A]',
    ribbon: 'bg-[#0B1B3A] text-[#F3D98B] border-[#D4AF37]/40',
    avatarBorder: 'border-blue-400',
    spotlight: 'radial-gradient(ellipse 70% 80% at 50% 0%, rgba(96, 165, 250, 0.22) 0%, transparent 72%)',
  },
};

// 抽離至外部並以 React.memo 包裝：搜尋／篩選時不再強制重建所有卡片與圖片
const AwardCard = React.memo(function AwardCard({
  award,
  student,
  role,
  onEditAward,
  onDeleteAward,
  onOpenLightbox,
  onOpenPlayerCard,
}) {
  const medal = classifyAwardMedal(award.rank);
  const isTeam = isTeamAwardRecord(award);
  const trophyTier = MEDAL_TO_TIER[medal] || 'merit';
  const rankStyles = RANK_STYLE_MAP[medal] || RANK_STYLE_MAP.MERIT;
  const acaYear = getAwardAcademicYear(award.date);

  return (
    <div className="group relative flex flex-col bg-white rounded-3xl border border-slate-200/90 shadow-[0_6px_24px_-8px_rgba(11,27,58,0.08)] hover:shadow-[0_14px_34px_-10px_rgba(11,27,58,0.16)] transition-all duration-300 hover:-translate-y-1 overflow-hidden">
      {/* 頂部金屬色條 */}
      <div className={`h-1.5 w-full ${rankStyles.topBar}`} />

      {isTeam && (
        <div className="absolute top-4 left-4 px-3 py-1 bg-[#0B1B3A]/90 text-[#F3D98B] text-[10px] font-black uppercase tracking-widest rounded-full shadow-md flex items-center gap-1 z-30 border border-[#D4AF37]/45 backdrop-blur-sm">
          <Users size={11} /> 團隊榮譽
        </div>
      )}

      <div className="p-4 sm:p-5 h-full flex flex-col">
        {/* 照片區 或 皇家深藍寫實 3D 獎盃展示櫃 */}
        <div
          className={`w-full aspect-[4/3] rounded-2xl overflow-hidden relative shadow-inner ${
            award.photoUrl
              ? 'bg-slate-100 cursor-zoom-in'
              : 'bg-gradient-to-b from-[#071329] via-[#0B1B3A] to-[#132B5B]'
          }`}
          onClick={() => award.photoUrl && onOpenLightbox(award)}
        >
          {award.photoUrl ? (
            <>
              <img
                src={award.photoUrl}
                alt={award.title}
                loading="lazy"
                decoding="async"
                className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
              />
              <div className="absolute top-2.5 left-2.5 p-1.5 rounded-full bg-black/45 text-white opacity-0 group-hover:opacity-100 transition-opacity">
                <ZoomIn size={14} />
              </div>
            </>
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center relative">
              <div
                className="absolute inset-0 pointer-events-none"
                style={{ background: rankStyles.spotlight }}
              />
              <RealisticTrophy
                tier={trophyTier}
                size={112}
                className="relative z-10 transition-transform duration-500 group-hover:-translate-y-1.5 group-hover:scale-105"
              />
            </div>
          )}

          <div
            className={`absolute bottom-3 right-3 px-3.5 py-1 rounded-full text-xs sm:text-sm font-black shadow-lg border backdrop-blur-sm ${rankStyles.ribbon}`}
          >
            {award.rank}
          </div>
        </div>

        <div className="flex-1 flex flex-col pt-4 px-1">
          <p className="text-xs font-bold text-[#B8901E]">
            {award.date} · {acaYear}
          </p>
          <h4 className="text-lg sm:text-xl font-black leading-snug mt-1 mb-2 text-[#0B1B3A]">
            {award.title}
          </h4>
          {award.description && (
            <p className="text-xs font-medium text-slate-500 line-clamp-2 mb-3 leading-relaxed">
              {award.description}
            </p>
          )}

          {isTeam && Array.isArray(award.roster) && award.roster.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mb-3">
              {award.roster.map((member, idx) => (
                <span
                  key={idx}
                  className="px-2 py-0.5 bg-slate-100 text-[#0B1B3A] rounded-md text-[10px] font-bold border border-slate-200/80"
                >
                  {member}
                </span>
              ))}
            </div>
          )}

          <div
            className={`mt-auto pt-3 border-t border-slate-100 flex items-center gap-3 ${
              student && typeof onOpenPlayerCard === 'function'
                ? 'cursor-pointer hover:bg-slate-50 px-2 py-1.5 -mx-2 rounded-xl transition-all group/profile'
                : ''
            }`}
            onClick={(e) => {
              if (student && typeof onOpenPlayerCard === 'function') {
                e.stopPropagation();
                onOpenPlayerCard(student);
              }
            }}
            title={student ? '點擊查看球員卡' : ''}
          >
            <div
              className={`w-9 h-9 rounded-full flex shrink-0 items-center justify-center text-sm font-black bg-[#0B1B3A] text-[#F3D98B] shadow-xs border-2 ${rankStyles.avatarBorder}`}
            >
              {isTeam ? <Users size={16} /> : student ? student.name?.[0] : award.studentName?.[0]}
            </div>
            <div className="min-w-0 flex-1">
              <p className="font-black text-sm text-[#0B1B3A] truncate">{award.studentName}</p>
              {student && (
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                  Class {student.class}
                  <span className="opacity-0 group-hover/profile:opacity-100 transition-all text-[#B8901E]">
                    <ArrowUpRight size={12} />
                  </span>
                </p>
              )}
            </div>
          </div>
        </div>
      </div>

      {role === 'admin' && (
        <div className="absolute top-3.5 right-3.5 flex items-center gap-1.5 opacity-100 lg:opacity-0 lg:group-hover:opacity-100 transition-all z-30">
          {onEditAward && (
            <button
              type="button"
              onClick={() => onEditAward(award)}
              className="min-w-[38px] min-h-[38px] flex items-center justify-center bg-[#0B1B3A]/80 backdrop-blur text-white hover:text-[#F3D98B] hover:bg-[#0B1B3A] rounded-full shadow-lg"
              title="編輯獎項"
              aria-label={`編輯獎項：${award.title}`}
            >
              <Pencil size={14} />
            </button>
          )}
          <button
            type="button"
            onClick={() => onDeleteAward(award.id)}
            className="min-w-[38px] min-h-[38px] flex items-center justify-center bg-[#0B1B3A]/80 backdrop-blur text-white hover:text-rose-400 hover:bg-[#0B1B3A] rounded-full shadow-lg"
            title="刪除獎項"
            aria-label={`刪除獎項：${award.title}`}
          >
            <Trash2 size={14} />
          </button>
        </div>
      )}
    </div>
  );
});

export default function AwardsPage({
  role,
  awards = [],
  students = [],
  setShowAddAwardModal,
  onEditAward,
  setShowPlayerCard,
  deleteItem,
}) {
  const { toast } = useFeedback();

  // --- 智能篩選與搜尋 ---
  const [awardsViewMode, setAwardsViewMode] = useState('grid');
  const [searchQuery, setSearchQuery] = useState('');
  const [filterYear, setFilterYear] = useState('ALL');
  const [filterMedal, setFilterMedal] = useState('ALL');
  const [filterType, setFilterType] = useState('ALL');
  const [lightboxAward, setLightboxAward] = useState(null);

  // 短暫水合防閃爍：Firestore 剛切換到此頁仍在下載獎項圖片時，先顯示優雅載入中，避免誤閃「暫無紀錄」
  const [hydratingEmpty, setHydratingEmpty] = useState(awards.length === 0);
  useEffect(() => {
    if (awards.length > 0) {
      setHydratingEmpty(false);
      return undefined;
    }
    const timer = window.setTimeout(() => setHydratingEmpty(false), 1200);
    return () => window.clearTimeout(timer);
  }, [awards.length]);

  const hasActiveFilters =
    searchQuery.trim() !== '' || filterYear !== 'ALL' || filterMedal !== 'ALL' || filterType !== 'ALL';

  const resetAllFilters = () => {
    setSearchQuery('');
    setFilterYear('ALL');
    setFilterMedal('ALL');
    setFilterType('ALL');
  };

  // O(1) 學生姓名索引 Map，避免每次渲染重複 students.find()
  const studentsByName = useMemo(() => {
    const map = new Map();
    (students || []).forEach((s) => {
      if (s?.name) map.set(s.name, s);
    });
    return map;
  }, [students]);

  // --- 數據統計（使用香港時區計算目前學年）---
  const dashboardStats = useMemo(() => {
    let totalGold = 0;
    const totalMedals = awards.length;
    let thisYearMedals = 0;
    const currentAcaYear = getAwardAcademicYear(getHkTodayStr());

    awards.forEach((a) => {
      if (classifyAwardMedal(a.rank) === 'GOLD') totalGold += 1;
      if (getAwardAcademicYear(a.date) === currentAcaYear) thisYearMedals += 1;
    });

    return { totalGold, totalMedals, thisYearMedals, currentAcaYear };
  }, [awards]);

  // --- 隊史個人獎牌王 Top 5 ---
  const topMedalists = useMemo(() => computeAwardLeaderboard(awards).slice(0, 5), [awards]);

  // --- 篩選選項列表 ---
  const uniqueYears = useMemo(() => {
    const years = awards.map((a) => getAwardAcademicYear(a.date)).filter((y) => y !== '未知');
    return [...new Set(years)].sort().reverse();
  }, [awards]);

  // --- 過濾後的獎項列表 ---
  const filteredAwards = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return awards
      .filter((a) => {
        const matchYear = filterYear === 'ALL' || getAwardAcademicYear(a.date) === filterYear;

        const medal = classifyAwardMedal(a.rank);
        const matchMedal = filterMedal === 'ALL' || medal === filterMedal;

        const isTeam = isTeamAwardRecord(a);
        const matchType =
          filterType === 'ALL' ||
          (filterType === 'TEAM' && isTeam) ||
          (filterType === 'INDIVIDUAL' && !isTeam);

        const matchSearch =
          !q ||
          (a.title || '').toLowerCase().includes(q) ||
          (a.studentName || '').toLowerCase().includes(q) ||
          (a.rank || '').toLowerCase().includes(q) ||
          (a.description || '').toLowerCase().includes(q) ||
          (Array.isArray(a.roster) && a.roster.some((n) => String(n).toLowerCase().includes(q)));

        return matchYear && matchMedal && matchType && matchSearch;
      })
      .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  }, [awards, searchQuery, filterYear, filterMedal, filterType]);

  // --- 時間軸：按學年分組並計算每學年冠亞季統計 ---
  const timelineGroupsByAcademicYear = useMemo(() => {
    const map = new Map();
    filteredAwards.forEach((award) => {
      const acaYear = getAwardAcademicYear(award.date);
      if (!map.has(acaYear)) {
        map.set(acaYear, {
          acaYear,
          items: [],
          gold: 0,
          silver: 0,
          bronze: 0,
        });
      }
      const bucket = map.get(acaYear);
      bucket.items.push(award);
      const m = classifyAwardMedal(award.rank);
      if (m === 'GOLD') bucket.gold += 1;
      else if (m === 'SILVER') bucket.silver += 1;
      else if (m === 'BRONZE') bucket.bronze += 1;
    });
    return Array.from(map.values()).sort((a, b) => {
      if (a.acaYear === '未知') return 1;
      if (b.acaYear === '未知') return -1;
      return b.acaYear.localeCompare(a.acaYear);
    });
  }, [filteredAwards]);

  const handleExportCsv = () => {
    if (filteredAwards.length === 0) {
      toast.info('目前篩選條件下沒有可匯出的獎項紀錄。');
      return;
    }
    const csv = buildAwardsExportCsv(filteredAwards);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const label = filterYear === 'ALL' ? '歷年' : filterYear.replace('/', '-');
    link.download = `BCKLAS壁球校隊獲獎紀錄_${label}_${getHkTodayStr()}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast.success(`已匯出 ${filteredAwards.length} 筆校隊獲獎紀錄 CSV！`);
  };

  const handleDeleteAward = (awardId) => deleteItem('awards', awardId);

  return (
    <div className="space-y-7 animate-in fade-in duration-500 font-bold relative">
      {/* 皇家深藍＋冠軍金頂部英雄橫幅（含核心統計數據列） */}
      <div className="royal-hero rounded-3xl p-5 sm:p-8 text-white relative overflow-hidden">
        <div className="absolute -right-8 -top-8 text-[#D4AF37]/10 rotate-12 pointer-events-none">
          <Award size={150} />
        </div>

        <div className="flex flex-col lg:flex-row gap-5 lg:items-center justify-between relative z-10">
          <div className="flex items-start gap-3.5 sm:gap-4">
            <div className="w-12 h-12 rounded-2xl bg-[#D4AF37]/20 ring-1 ring-[#F3D98B]/50 text-[#F3D98B] flex items-center justify-center shrink-0 shadow-md">
              <Award size={26} />
            </div>
            <div className="min-w-0">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#D4AF37]/15 border border-[#D4AF37]/40 text-[#F3D98B] text-[10px] font-black tracking-[0.18em] uppercase mb-1.5">
                HALL OF HONOURS · 校隊獲獎紀錄
              </div>
              <h3 className="text-2xl sm:text-3xl font-black tracking-tight text-white">
                獎項成就 <span className="text-[#F3D98B]/50 font-normal">|</span> Achievements
              </h3>
              <p className="text-xs sm:text-sm text-slate-300 font-medium mt-1">
                紀錄個人與校隊每一次獲獎榮耀，支援歷年學年統計與校務報表匯出
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center p-1 bg-white/10 rounded-xl border border-white/15 backdrop-blur-sm">
              <button
                type="button"
                onClick={() => setAwardsViewMode('grid')}
                className={`min-h-[40px] flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-black transition-all ${
                  awardsViewMode === 'grid'
                    ? 'bg-white text-[#0B1B3A] shadow-sm'
                    : 'text-slate-200 hover:text-white'
                }`}
              >
                <Columns size={14} /> 榮譽牆
              </button>
              <button
                type="button"
                onClick={() => setAwardsViewMode('timeline')}
                className={`min-h-[40px] flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-black transition-all ${
                  awardsViewMode === 'timeline'
                    ? 'bg-white text-[#0B1B3A] shadow-sm'
                    : 'text-slate-200 hover:text-white'
                }`}
              >
                <History size={14} /> 時間軸
              </button>
            </div>

            {awards.length > 0 && (
              <button
                type="button"
                onClick={handleExportCsv}
                className="min-h-[42px] px-4 py-2.5 bg-white/10 hover:bg-white/20 text-white border border-white/20 rounded-xl text-xs font-black flex items-center gap-1.5 backdrop-blur-sm transition-all"
                title="匯出目前篩選結果作為校務報告或 Portfolio"
              >
                <Download size={15} className="text-[#F3D98B]" />
                <span>匯出報表</span>
              </button>
            )}

            {role === 'admin' && (
              <button
                type="button"
                onClick={() => setShowAddAwardModal(true)}
                className="min-h-[42px] bg-gradient-to-r from-[#C9A227] to-[#E2BE4D] text-[#0B1B3A] px-4 py-2.5 rounded-xl flex items-center gap-1.5 cursor-pointer hover:brightness-105 shadow-md transition-all font-black text-xs active:scale-95"
              >
                <PlusCircle size={16} /> 新增獎項
              </button>
            )}
          </div>
        </div>

        {/* 內嵌三格金藍數據條（修正手機端字數溢位與學年重複字） */}
        {awards.length > 0 && (
          <div className="grid grid-cols-3 gap-2.5 sm:gap-4 mt-6 pt-5 border-t border-white/10 relative z-10">
            <div className="rounded-2xl bg-white/[0.07] border border-[#D4AF37]/35 px-3 sm:px-4 py-3 flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-[#D4AF37]/20 text-[#F3D98B] flex items-center justify-center shrink-0 hidden sm:flex">
                <Crown size={20} />
              </div>
              <div className="min-w-0">
                <p className="text-[10px] sm:text-xs font-bold text-[#F3D98B]/90 truncate">隊史總冠軍</p>
                <h4 className="text-2xl sm:text-3xl font-black font-mono text-white tabular-nums mt-0.5">
                  {dashboardStats.totalGold}
                </h4>
              </div>
            </div>
            <div className="rounded-2xl bg-white/[0.07] border border-white/15 px-3 sm:px-4 py-3 flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-white/10 text-slate-200 flex items-center justify-center shrink-0 hidden sm:flex">
                <Trophy size={20} />
              </div>
              <div className="min-w-0">
                <p className="text-[10px] sm:text-xs font-bold text-slate-300 truncate">歷年總獎牌</p>
                <h4 className="text-2xl sm:text-3xl font-black font-mono text-white tabular-nums mt-0.5">
                  {dashboardStats.totalMedals}
                </h4>
              </div>
            </div>
            <div className="rounded-2xl bg-white/[0.07] border border-white/15 px-3 sm:px-4 py-3 flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-blue-400/20 text-blue-200 flex items-center justify-center shrink-0 hidden sm:flex">
                <CalendarIcon size={20} />
              </div>
              <div className="min-w-0">
                <p className="text-[10px] sm:text-xs font-bold text-slate-300 truncate" title={dashboardStats.currentAcaYear}>
                  本學年獲獎
                </p>
                <h4 className="text-2xl sm:text-3xl font-black font-mono text-[#F3D98B] tabular-nums mt-0.5">
                  {dashboardStats.thisYearMedals}
                </h4>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 隊史個人獎牌王 Top 5（非巢狀合規按鈕結構：點擊篩選歷年獲獎 ＋ 獨立球員卡按鈕） */}
      {topMedalists.length > 0 && (
        <div className="bg-white rounded-3xl p-5 sm:p-6 border border-slate-200/80 shadow-[0_4px_20px_-6px_rgba(11,27,58,0.06)] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-base font-black text-[#0B1B3A] flex items-center gap-2">
              <Crown size={18} className="text-[#C9A227]" /> 隊史個人獎牌榜 (Top Medalists)
            </h4>
            <span className="text-[11px] text-slate-400 font-bold">
              點擊隊員姓名即可篩選其歷年所有獲獎紀錄
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {topMedalists.map((m, idx) => {
              const matchedStudent = studentsByName.get(m.name);
              const isSelectedMedalist = searchQuery.trim().toLowerCase() === m.name.toLowerCase();

              return (
                <div
                  key={m.name}
                  className={`p-3.5 rounded-2xl border transition-all flex flex-col gap-2 ${
                    isSelectedMedalist
                      ? 'bg-[#0B1B3A] text-white border-[#C9A227] ring-2 ring-[#D4AF37]/40 shadow-md'
                      : idx === 0
                      ? 'bg-gradient-to-br from-amber-50/90 to-yellow-50/70 border-amber-200 hover:border-[#C9A227]'
                      : 'bg-slate-50/80 border-slate-200/70 hover:border-[#0B1B3A]/30'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setSearchQuery(isSelectedMedalist ? '' : m.name)}
                    className="text-left flex flex-col gap-1.5 w-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C9A227] rounded-xl"
                  >
                    <div className="flex items-center justify-between w-full">
                      <span
                        className={`text-xs font-black px-2 py-0.5 rounded-full ${
                          isSelectedMedalist
                            ? 'bg-[#C9A227] text-[#0B1B3A]'
                            : idx === 0
                            ? 'bg-[#0B1B3A] text-[#F3D98B]'
                            : 'bg-white text-slate-600 border border-slate-200'
                        }`}
                      >
                        #{idx + 1}
                      </span>
                      <span className={`text-[11px] font-black ${isSelectedMedalist ? 'text-[#F3D98B]' : 'text-slate-400'}`}>
                        共 {m.total} 獎
                      </span>
                    </div>
                    <p className={`text-base font-black truncate ${isSelectedMedalist ? 'text-white' : 'text-[#0B1B3A]'}`}>
                      {m.name}
                    </p>
                  </button>

                  <div className="flex items-center justify-between gap-2 mt-auto pt-1">
                    <div className="flex items-center gap-2 text-xs font-mono font-black">
                      <span className={isSelectedMedalist ? 'text-[#F3D98B]' : 'text-amber-600'}>🥇{m.gold}</span>
                      <span className={isSelectedMedalist ? 'text-slate-200' : 'text-slate-500'}>🥈{m.silver}</span>
                      <span className={isSelectedMedalist ? 'text-orange-300' : 'text-orange-600'}>🥉{m.bronze}</span>
                    </div>
                    {matchedStudent && setShowPlayerCard && (
                      <button
                        type="button"
                        onClick={() => setShowPlayerCard(matchedStudent)}
                        className={`min-w-[36px] min-h-[36px] flex items-center justify-center rounded-xl transition-colors ${
                          isSelectedMedalist
                            ? 'bg-white/15 text-[#F3D98B] hover:bg-white/25'
                            : 'bg-white text-[#0B1B3A] border border-slate-200 hover:border-[#C9A227]'
                        }`}
                        title={`查看 ${m.name} 球員卡`}
                        aria-label={`查看 ${m.name} 球員卡`}
                      >
                        <CreditCard size={15} />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 搜尋與篩選列 */}
      {awards.length > 0 && (
        <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-xs flex flex-col lg:flex-row gap-3 items-stretch lg:items-center">
          <div className="relative flex-1">
            <Search size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="搜尋賽事名稱、獲獎學生或備註..."
              className="w-full min-h-[44px] pl-11 pr-9 py-2.5 bg-slate-50 border border-slate-200/80 rounded-xl text-sm font-bold text-[#0B1B3A] outline-none focus:bg-white focus:border-[#0B1B3A]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] flex items-center justify-center text-slate-400 hover:text-slate-700"
                aria-label="清除搜尋"
              >
                <X size={15} />
              </button>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 lg:w-[520px]">
            <select
              className="min-h-[44px] bg-slate-50 border border-slate-200/80 rounded-xl px-3 py-2.5 text-xs sm:text-sm font-bold text-[#0B1B3A] outline-none focus:border-[#0B1B3A]"
              value={filterYear}
              onChange={(e) => setFilterYear(e.target.value)}
            >
              <option value="ALL">所有學年</option>
              {uniqueYears.map((y) => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>
            <select
              className="min-h-[44px] bg-slate-50 border border-slate-200/80 rounded-xl px-3 py-2.5 text-xs sm:text-sm font-bold text-[#0B1B3A] outline-none focus:border-[#0B1B3A]"
              value={filterMedal}
              onChange={(e) => setFilterMedal(e.target.value)}
            >
              <option value="ALL">所有名次</option>
              <option value="GOLD">🥇 冠軍 / 金牌</option>
              <option value="SILVER">🥈 亞軍 / 銀牌</option>
              <option value="BRONZE">🥉 季殿軍 / 銅牌</option>
              <option value="MERIT">🎖️ 優異 / 其他</option>
            </select>
            <select
              className="min-h-[44px] bg-slate-50 border border-slate-200/80 rounded-xl px-3 py-2.5 text-xs sm:text-sm font-bold text-[#0B1B3A] outline-none focus:border-[#0B1B3A]"
              value={filterType}
              onChange={(e) => setFilterType(e.target.value)}
            >
              <option value="ALL">個人與團體</option>
              <option value="INDIVIDUAL">👤 個人單打</option>
              <option value="TEAM">👥 校隊團體</option>
            </select>
          </div>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetAllFilters}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-black flex items-center justify-center gap-1.5 shrink-0 transition-colors"
            >
              <RotateCcw size={14} /> 重設
            </button>
          )}
        </div>
      )}

      {/* 獎項內容區 */}
      {awards.length === 0 && hydratingEmpty ? (
        <div className="bg-white rounded-3xl p-16 border border-slate-200/80 flex flex-col items-center justify-center gap-3 text-slate-400">
          <div className="w-12 h-12 rounded-2xl bg-[#0B1B3A] text-[#F3D98B] flex items-center justify-center shadow-md">
            <Loader2 size={22} className="animate-spin" />
          </div>
          <p className="text-sm font-black text-[#0B1B3A]">正在載入校隊獲獎紀錄...</p>
        </div>
      ) : awards.length === 0 ? (
        <div className="bg-white rounded-3xl p-16 sm:p-20 border border-dashed border-slate-300 flex flex-col items-center justify-center text-center shadow-xs">
          <div className="mb-5">
            <RealisticTrophy tier="gold" size={88} />
          </div>
          <p className="text-xl sm:text-2xl font-black text-[#0B1B3A]">目前暫無獎項紀錄</p>
          <p className="text-slate-500 text-sm font-medium mt-2">
            點擊上方「新增獎項」開始記錄校隊輝煌戰績
          </p>
        </div>
      ) : filteredAwards.length === 0 ? (
        <div className="py-16 px-6 text-center text-slate-500 font-bold animate-in fade-in bg-white rounded-3xl border border-dashed border-slate-300 space-y-4">
          <Filter size={30} className="mx-auto text-slate-300" />
          <p className="text-base font-black text-[#0B1B3A]">找不到符合篩選條件的獎項紀錄</p>
          <button
            type="button"
            onClick={resetAllFilters}
            className="min-h-[44px] inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#0B1B3A] hover:bg-[#153166] text-[#F3D98B] text-xs font-black shadow-sm transition-all"
          >
            <RotateCcw size={14} /> 清除所有篩選條件
          </button>
        </div>
      ) : (
        <>
          {awardsViewMode === 'grid' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {filteredAwards.map((award) => (
                <AwardCard
                  key={award.id}
                  award={award}
                  student={studentsByName.get(award.studentName)}
                  role={role}
                  onEditAward={onEditAward}
                  onDeleteAward={handleDeleteAward}
                  onOpenLightbox={setLightboxAward}
                  onOpenPlayerCard={setShowPlayerCard}
                />
              ))}
            </div>
          )}

          {/* 時間軸模式：按學年分組統計（手機＆電腦皆舒適閱讀） */}
          {awardsViewMode === 'timeline' && (
            <div className="space-y-8">
              {timelineGroupsByAcademicYear.map((group) => (
                <section key={group.acaYear} className="space-y-4">
                  {/* 學年分組標題橫條 */}
                  <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <span className="px-3.5 py-1.5 rounded-xl bg-[#0B1B3A] text-[#F3D98B] text-sm font-black tracking-wide shadow-xs">
                        {group.acaYear === '未知' ? '其他年份' : group.acaYear}
                      </span>
                      <span className="text-sm font-black text-[#0B1B3A]">
                        共獲得 {group.items.length} 項榮譽
                      </span>
                    </div>
                    <div className="flex items-center gap-2.5 text-xs font-mono font-black">
                      <span className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-700 border border-amber-200">
                        🥇 {group.gold} 冠
                      </span>
                      <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-600 border border-slate-200">
                        🥈 {group.silver} 亞
                      </span>
                      <span className="px-2.5 py-1 rounded-lg bg-orange-50 text-orange-700 border border-orange-200">
                        🥉 {group.bronze} 季
                      </span>
                    </div>
                  </div>

                  {/* 學年內時間軸列表 */}
                  <div className="relative pl-5 sm:pl-7 border-l-2 border-[#D4AF37]/45 ml-3 sm:ml-4 space-y-5">
                    {group.items.map((award) => (
                      <div key={award.id} className="relative">
                        <span className="absolute -left-[27px] sm:-left-[35px] top-6 w-3.5 h-3.5 rounded-full bg-[#C9A227] ring-4 ring-[#F5F6FA] shadow-xs" />
                        <div className="max-w-lg">
                          <AwardCard
                            award={award}
                            student={studentsByName.get(award.studentName)}
                            role={role}
                            onEditAward={onEditAward}
                            onDeleteAward={handleDeleteAward}
                            onOpenLightbox={setLightboxAward}
                            onOpenPlayerCard={setShowPlayerCard}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              ))}
            </div>
          )}
        </>
      )}

      {/* 領獎照片放大檢視燈箱 */}
      {lightboxAward && (
        <div
          className="fixed inset-0 z-[500] bg-[#040A18]/90 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in"
          onClick={() => setLightboxAward(null)}
        >
          <button
            type="button"
            onClick={() => setLightboxAward(null)}
            aria-label="關閉放大照片"
            className="absolute top-6 right-6 min-w-[44px] min-h-[44px] flex items-center justify-center bg-white/10 hover:bg-white/20 text-white rounded-full transition-colors"
          >
            <X size={24} />
          </button>
          <div className="max-w-4xl w-full flex flex-col items-center gap-4" onClick={(e) => e.stopPropagation()}>
            <img
              src={lightboxAward.photoUrl}
              alt={lightboxAward.title}
              className="max-h-[78vh] max-w-full object-contain rounded-2xl shadow-2xl border border-white/10"
            />
            <div className="text-center text-white">
              <p className="text-xs text-[#F3D98B] font-black">
                {lightboxAward.date} • {lightboxAward.rank}
              </p>
              <h4 className="text-xl font-black mt-1">{lightboxAward.title}</h4>
              <p className="text-sm text-white/80 mt-0.5">{lightboxAward.studentName}</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
