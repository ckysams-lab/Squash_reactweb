// src/pages/AwardsPage.jsx (Version 3.0 - Leaderboard, Search, Edit, Photo Lightbox & School CSV Report)

import React, { useMemo, useState } from 'react';
import {
  Award, Columns, History, PlusCircle, Trophy,
  Medal, Calendar as CalendarIcon, Users, Filter,
  ArrowUpRight, Crown, Trash2, Search, Download, Pencil, X, ZoomIn
} from 'lucide-react';
import {
  getAwardAcademicYear,
  isTeamAwardRecord,
  classifyAwardMedal,
  computeAwardLeaderboard,
  buildAwardsExportCsv,
} from '../features/awards/model';
import { useFeedback } from '../context/FeedbackContext';

export default function AwardsPage({
  role,
  awards = [],
  students = [],
  awardsViewMode,
  setAwardsViewMode,
  setShowAddAwardModal,
  onEditAward,
  setShowPlayerCard,
  deleteItem,
}) {
  const { toast } = useFeedback();

  // --- 智能篩選與搜尋 ---
  const [searchQuery, setSearchQuery] = useState('');
  const [filterYear, setFilterYear] = useState('ALL');
  const [filterMedal, setFilterMedal] = useState('ALL');
  const [filterType, setFilterType] = useState('ALL');
  const [lightboxAward, setLightboxAward] = useState(null);

  // --- 數據統計 ---
  const dashboardStats = useMemo(() => {
    let totalGold = 0;
    const totalMedals = awards.length;
    let thisYearMedals = 0;
    const currentAcaYear = getAwardAcademicYear(new Date().toISOString());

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
    link.download = `BCKLAS壁球校隊獲獎紀錄_${label}_${new Date().toISOString().split('T')[0]}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast.success(`已匯出 ${filteredAwards.length} 筆校隊獲獎紀錄 CSV！`);
  };

  // --- 單個獎項卡片元件 ---
  const AwardCard = ({ award, student, style }) => {
    const medal = classifyAwardMedal(award.rank);
    const isTeam = isTeamAwardRecord(award);

    const rankStyles = useMemo(() => {
      if (medal === 'GOLD') {
        return {
          bg: 'bg-gradient-to-br from-amber-300 via-yellow-400 to-amber-400',
          text: 'text-yellow-900',
          shadow: 'shadow-yellow-400/30 hover:shadow-yellow-300/50',
          border: 'border-yellow-500/50',
          ribbon: 'bg-yellow-500',
          rankText: 'text-yellow-950',
        };
      }
      if (medal === 'SILVER') {
        return {
          bg: 'bg-gradient-to-br from-slate-200 via-gray-300 to-slate-300',
          text: 'text-slate-800',
          shadow: 'shadow-slate-400/30 hover:shadow-slate-300/50',
          border: 'border-gray-400/50',
          ribbon: 'bg-slate-600',
          rankText: 'text-white',
        };
      }
      if (medal === 'BRONZE') {
        return {
          bg: 'bg-gradient-to-br from-orange-300 via-amber-500 to-orange-400',
          text: 'text-orange-950',
          shadow: 'shadow-amber-600/30 hover:shadow-amber-500/50',
          border: 'border-orange-500/50',
          ribbon: 'bg-orange-600',
          rankText: 'text-white',
        };
      }
      return {
        bg: 'bg-gradient-to-br from-blue-300 via-sky-400 to-blue-400',
        text: 'text-sky-950',
        shadow: 'shadow-sky-400/30 hover:shadow-sky-300/50',
        border: 'border-sky-500/50',
        ribbon: 'bg-sky-600',
        rankText: 'text-white',
      };
    }, [medal]);

    return (
      <div
        style={style}
        className={`group relative flex flex-col ${rankStyles.bg} rounded-[2rem] p-1.5 shadow-lg ${rankStyles.shadow} transition-all duration-300 ease-in-out hover:-translate-y-1`}
      >
        {isTeam && (
          <div className="absolute top-4 left-4 px-3 py-1.5 bg-indigo-600 text-white text-[10px] font-black uppercase tracking-widest rounded-full shadow-lg flex items-center gap-1 z-30 border border-indigo-400/50">
            <Users size={12} /> 團隊榮譽
          </div>
        )}

        <div className="bg-white/70 backdrop-blur-md rounded-[1.65rem] h-full flex flex-col p-6 border border-white/50">
          <div
            className={`w-full aspect-[4/3] rounded-2xl bg-white/60 overflow-hidden relative shadow-inner ${award.photoUrl ? 'cursor-zoom-in' : ''}`}
            onClick={() => award.photoUrl && setLightboxAward(award)}
          >
            {award.photoUrl ? (
              <>
                <img
                  src={award.photoUrl}
                  alt={award.title}
                  className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
                />
                <div className="absolute top-2.5 left-2.5 p-1.5 rounded-full bg-black/40 text-white opacity-0 group-hover:opacity-100 transition-opacity">
                  <ZoomIn size={14} />
                </div>
              </>
            ) : (
              <div className={`w-full h-full flex items-center justify-center opacity-20 ${rankStyles.text}`}>
                <Trophy size={64} />
              </div>
            )}
            <div
              className={`absolute bottom-3 right-3 px-4 py-1.5 rounded-full text-sm font-black shadow-lg ${rankStyles.ribbon} ${rankStyles.rankText} backdrop-blur-sm border border-white/20`}
            >
              {award.rank}
            </div>
          </div>

          <div className="flex-1 flex flex-col pt-5 px-1">
            <p className={`text-xs font-bold ${rankStyles.text} opacity-75`}>
              {award.date} ({getAwardAcademicYear(award.date)})
            </p>
            <h4 className={`text-xl font-black leading-tight mt-1 mb-2 ${rankStyles.text}`}>{award.title}</h4>
            {award.description && (
              <p className={`text-xs font-bold ${rankStyles.text} opacity-75 line-clamp-2 mb-3`}>{award.description}</p>
            )}

            {isTeam && Array.isArray(award.roster) && award.roster.length > 0 && (
              <div className="flex flex-wrap gap-1 mb-3">
                {award.roster.map((member, idx) => (
                  <span key={idx} className="px-2 py-0.5 bg-white/80 text-slate-700 rounded-md text-[10px] font-black border border-white">
                    {member}
                  </span>
                ))}
              </div>
            )}

            <div
              className={`mt-auto flex items-center gap-3 ${student && typeof setShowPlayerCard === 'function' ? 'cursor-pointer hover:bg-white/50 p-2 -ml-2 rounded-xl transition-all group/profile' : ''}`}
              onClick={(e) => {
                if (student && typeof setShowPlayerCard === 'function') {
                  e.stopPropagation();
                  setShowPlayerCard(student);
                }
              }}
              title={student ? '點擊查看球員檔案' : ''}
            >
              <div
                className={`w-10 h-10 rounded-full flex shrink-0 items-center justify-center text-lg font-bold bg-white/90 ${rankStyles.text} shadow-sm border-2 ${rankStyles.border}`}
              >
                {isTeam ? <Users size={18} /> : student ? student.name?.[0] : award.studentName?.[0]}
              </div>
              <div className="min-w-0">
                <p className={`font-black ${rankStyles.text} truncate`}>{award.studentName}</p>
                {student && (
                  <p className={`text-[10px] font-bold uppercase tracking-wider ${rankStyles.text} opacity-75 flex items-center gap-1`}>
                    Class {student.class}{' '}
                    <span className="opacity-0 group-hover/profile:opacity-100 transition-all text-blue-700">
                      <ArrowUpRight size={12} />
                    </span>
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>

        {role === 'admin' && (
          <div className="absolute top-4 right-4 flex items-center gap-1.5 opacity-100 lg:opacity-0 lg:group-hover:opacity-100 transition-all z-30">
            {onEditAward && (
              <button
                type="button"
                onClick={() => onEditAward(award)}
                className="p-2 bg-black/30 backdrop-blur text-white hover:text-amber-300 hover:bg-black/50 rounded-full shadow-lg"
                title="編輯獎項"
              >
                <Pencil size={15} />
              </button>
            )}
            <button
              type="button"
              onClick={() => deleteItem('awards', award.id)}
              className="p-2 bg-black/30 backdrop-blur text-white hover:text-red-400 hover:bg-black/50 rounded-full shadow-lg"
              title="刪除獎項"
            >
              <Trash2 size={15} />
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-8 animate-in fade-in duration-500 font-bold relative">
      {/* 頁首 */}
      <div className="flex flex-col md:flex-row gap-4 items-center justify-between bg-white p-6 sm:p-8 rounded-[2.5rem] sm:rounded-[3rem] border border-slate-100 shadow-sm">
        <div className="flex items-center gap-5">
          <div className="p-4 bg-yellow-100 text-yellow-600 rounded-2xl shadow-inner shrink-0">
            <Award size={28} />
          </div>
          <div>
            <h3 className="text-2xl font-black text-slate-800">
              獎項成就 <span className="text-slate-300 font-normal">|</span> Achievements
            </h3>
            <p className="text-sm text-slate-500 font-bold mt-1">紀錄個人與校隊每一次獲獎榮耀，支援校務報表匯出</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center p-1.5 bg-slate-100/80 rounded-2xl shadow-inner">
            <button
              onClick={() => setAwardsViewMode('grid')}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-black transition-all ${
                awardsViewMode === 'grid' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-400 hover:text-slate-600'
              }`}
            >
              <Columns size={15} /> 榮譽牆
            </button>
            <button
              onClick={() => setAwardsViewMode('timeline')}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-black transition-all ${
                awardsViewMode === 'timeline' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-400 hover:text-slate-600'
              }`}
            >
              <History size={15} /> 時間軸
            </button>
          </div>
          {awards.length > 0 && (
            <button
              type="button"
              onClick={handleExportCsv}
              className="px-4 py-3 bg-slate-900 text-white rounded-2xl text-xs sm:text-sm font-black hover:bg-slate-800 flex items-center gap-2 shadow-sm transition-all"
              title="匯出目前篩選結果作為校務報告或 Portfolio"
            >
              <Download size={16} /> <span className="hidden sm:inline">匯出報表</span>
            </button>
          )}
          {role === 'admin' && (
            <button
              onClick={() => setShowAddAwardModal(true)}
              className="bg-amber-500 text-white px-5 py-3 rounded-2xl flex items-center gap-2 cursor-pointer hover:bg-amber-600 shadow-lg shadow-amber-200 transition-all font-black text-xs sm:text-sm hover:-translate-y-0.5"
            >
              <PlusCircle size={18} /> 新增獎項
            </button>
          )}
        </div>
      </div>

      {/* 核心統計卡片 */}
      {awards.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 animate-in slide-in-from-bottom-4">
          <div className="bg-gradient-to-br from-amber-400 to-yellow-500 rounded-[2rem] p-6 text-white shadow-xl shadow-yellow-200/50 flex items-center gap-6 relative overflow-hidden">
            <div className="absolute -right-6 -bottom-6 opacity-20">
              <Medal size={120} />
            </div>
            <div className="p-4 bg-white/20 rounded-2xl backdrop-blur-sm">
              <Crown size={32} className="text-yellow-100" />
            </div>
            <div>
              <p className="text-yellow-100 font-bold text-sm uppercase tracking-widest">隊史總冠軍數</p>
              <h4 className="text-5xl font-black font-mono mt-1">{dashboardStats.totalGold}</h4>
            </div>
          </div>
          <div className="bg-white rounded-[2rem] p-6 border border-slate-100 shadow-sm flex items-center gap-6">
            <div className="p-4 bg-slate-50 text-slate-400 rounded-2xl">
              <Trophy size={32} />
            </div>
            <div>
              <p className="text-slate-400 font-bold text-sm uppercase tracking-widest">歷年總獎牌數</p>
              <h4 className="text-4xl font-black text-slate-700 font-mono mt-1">{dashboardStats.totalMedals}</h4>
            </div>
          </div>
          <div className="bg-white rounded-[2rem] p-6 border border-slate-100 shadow-sm flex items-center gap-6">
            <div className="p-4 bg-blue-50 text-blue-500 rounded-2xl">
              <CalendarIcon size={32} />
            </div>
            <div>
              <p className="text-slate-400 font-bold text-sm uppercase tracking-widest">本學年獲獎 ({dashboardStats.currentAcaYear})</p>
              <h4 className="text-4xl font-black text-blue-600 font-mono mt-1">{dashboardStats.thisYearMedals}</h4>
            </div>
          </div>
        </div>
      )}

      {/* 隊史個人獎牌王 Top 5 */}
      {topMedalists.length > 0 && (
        <div className="bg-white rounded-[2rem] p-6 border border-slate-100 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <h4 className="text-base font-black text-slate-800 flex items-center gap-2">
              <Crown size={18} className="text-amber-500" /> 隊史個人獎牌榜 (Top Medalists)
            </h4>
            <span className="text-[11px] text-slate-400 font-bold">依金牌 → 銀牌 → 銅牌總數排序</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {topMedalists.map((m, idx) => {
              const matchedStudent = students.find((s) => s.name === m.name);
              return (
                <button
                  key={m.name}
                  type="button"
                  onClick={() => matchedStudent && setShowPlayerCard && setShowPlayerCard(matchedStudent)}
                  className={`p-4 rounded-2xl border text-left transition-all flex flex-col gap-2 ${
                    idx === 0
                      ? 'bg-gradient-to-br from-amber-50 to-yellow-50 border-amber-200'
                      : 'bg-slate-50/70 border-slate-100 hover:border-blue-200'
                  } ${matchedStudent ? 'cursor-pointer hover:-translate-y-0.5' : 'cursor-default'}`}
                >
                  <div className="flex items-center justify-between">
                    <span className={`text-xs font-black px-2 py-0.5 rounded-full ${idx === 0 ? 'bg-amber-400 text-amber-950' : 'bg-white text-slate-500 border border-slate-200'}`}>
                      #{idx + 1}
                    </span>
                    <span className="text-[11px] font-black text-slate-400">共 {m.total} 獎</span>
                  </div>
                  <p className="text-base font-black text-slate-800 truncate">{m.name}</p>
                  <div className="flex items-center gap-2 text-xs font-mono font-black">
                    <span className="text-amber-600">🥇{m.gold}</span>
                    <span className="text-slate-500">🥈{m.silver}</span>
                    <span className="text-orange-600">🥉{m.bronze}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* 搜尋與篩選列 */}
      {awards.length > 0 && (
        <div className="bg-white rounded-[2rem] p-4 border border-slate-100 shadow-sm flex flex-col lg:flex-row gap-3 items-stretch lg:items-center">
          <div className="relative flex-1">
            <Search size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="搜尋賽事名稱、獲獎學生或備註..."
              className="w-full pl-11 pr-4 py-3 bg-slate-50 rounded-xl text-sm font-bold text-slate-700 outline-none focus:ring-2 focus:ring-blue-100"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 lg:w-[540px]">
            <select
              className="bg-slate-50 border-none rounded-xl p-3 text-xs sm:text-sm font-bold text-slate-700 outline-none focus:ring-2 focus:ring-blue-100"
              value={filterYear}
              onChange={(e) => setFilterYear(e.target.value)}
            >
              <option value="ALL">所有學年</option>
              {uniqueYears.map((y) => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>
            <select
              className="bg-slate-50 border-none rounded-xl p-3 text-xs sm:text-sm font-bold text-slate-700 outline-none focus:ring-2 focus:ring-blue-100"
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
              className="bg-slate-50 border-none rounded-xl p-3 text-xs sm:text-sm font-bold text-slate-700 outline-none focus:ring-2 focus:ring-blue-100"
              value={filterType}
              onChange={(e) => setFilterType(e.target.value)}
            >
              <option value="ALL">個人與團體</option>
              <option value="INDIVIDUAL">👤 個人單打</option>
              <option value="TEAM">👥 校隊團體</option>
            </select>
          </div>
        </div>
      )}

      {/* 獎項內容區 */}
      {awards.length === 0 ? (
        <div className="bg-white rounded-[3rem] p-20 border border-dashed flex flex-col items-center justify-center text-center shadow-sm">
          <div className="w-24 h-24 bg-slate-50 rounded-full flex items-center justify-center text-slate-300 mb-6">
            <Trophy size={48} />
          </div>
          <p className="text-2xl font-black text-slate-400">目前暫無獎項紀錄</p>
          <p className="text-slate-400 font-bold mt-2">點擊上方「新增獎項」開始記錄校隊輝煌戰績</p>
        </div>
      ) : filteredAwards.length === 0 ? (
        <div className="py-20 text-center text-slate-400 font-bold animate-in fade-in bg-white rounded-[2rem] border border-dashed">
          <Filter size={28} className="mx-auto mb-2 opacity-40" />
          找不到符合篩選條件的獎項紀錄。
        </div>
      ) : (
        <>
          {awardsViewMode === 'grid' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8">
              {filteredAwards.map((award) => {
                const student = students.find((s) => s.name === award.studentName);
                return <AwardCard key={award.id} award={award} student={student} />;
              })}
            </div>
          )}

          {awardsViewMode === 'timeline' && (
            <div className="relative pl-8 pr-4 py-8">
              <div className="absolute left-[3.25rem] top-0 h-full w-1.5 bg-slate-100 rounded-full" />
              {filteredAwards.map((award, index) => {
                const student = students.find((s) => s.name === award.studentName);
                const year = String(award.date || '').split('-')[0] || '未知';
                const prevYear = index > 0 ? String(filteredAwards[index - 1].date || '').split('-')[0] : null;
                const showYear = year !== prevYear;

                return (
                  <div key={award.id} className="relative mb-16 animate-in fade-in slide-in-from-left-8 duration-500">
                    {showYear && (
                      <div className="absolute -left-2 top-0 flex items-center justify-center w-24 h-24 bg-blue-600 text-white font-black text-2xl rounded-full border-[6px] border-[#F8FAFC] z-10 shadow-lg">
                        {year}
                      </div>
                    )}
                    <div className={`ml-20 md:ml-40 pl-6 md:pl-10 pt-2 ${showYear ? 'mt-8' : ''}`}>
                      <div className="max-w-md">
                        <AwardCard award={award} student={student} />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* 領獎照片放大檢視燈箱 */}
      {lightboxAward && (
        <div
          className="fixed inset-0 z-[500] bg-black/90 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in"
          onClick={() => setLightboxAward(null)}
        >
          <button
            type="button"
            onClick={() => setLightboxAward(null)}
            className="absolute top-6 right-6 p-2.5 bg-white/10 hover:bg-white/20 text-white rounded-full transition-colors"
          >
            <X size={28} />
          </button>
          <div className="max-w-4xl w-full flex flex-col items-center gap-4" onClick={(e) => e.stopPropagation()}>
            <img
              src={lightboxAward.photoUrl}
              alt={lightboxAward.title}
              className="max-h-[78vh] max-w-full object-contain rounded-2xl shadow-2xl"
            />
            <div className="text-center text-white">
              <p className="text-xs text-amber-300 font-black">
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
