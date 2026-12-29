// src/pages/WallOfFamePage.jsx (Version 3.0 - Admin CRUD for Trophies & Alumni + Dual Tab Showcase)

import React, { useState, useMemo } from 'react';
import {
  X, Users, Star, Trophy, Medal, Plus, Trash2, Pencil, Search, Save, Loader2, Crown, GraduationCap
} from 'lucide-react';
import { collection, addDoc, doc, updateDoc, deleteDoc, serverTimestamp } from 'firebase/firestore';
import { PageHeader } from '../components/ui.jsx';
import RealisticTrophy from '../components/RealisticTrophy';
import { useFeedback } from '../context/FeedbackContext';

const getTrophyStyle = (awardText = '') => {
  const text = String(awardText || '').toLowerCase();
  if (text.includes('冠軍') || text.includes('第一') || text.includes('金') || text.includes('champion')) {
    return {
      tier: 'gold',
      colorClass: 'text-yellow-400',
      bgClass: 'bg-amber-500/15 border border-amber-400/30',
      glowClass: 'group-hover:scale-105',
      Icon: Trophy,
      isGold: true,
    };
  }
  if (text.includes('亞軍') || text.includes('第二') || text.includes('銀')) {
    return {
      tier: 'silver',
      colorClass: 'text-slate-200',
      bgClass: 'bg-slate-400/15 border border-slate-300/30',
      glowClass: 'group-hover:scale-105',
      Icon: Trophy,
      isGold: false,
    };
  }
  if (text.includes('季軍') || text.includes('第三') || text.includes('銅')) {
    return {
      tier: 'bronze',
      colorClass: 'text-orange-400',
      bgClass: 'bg-orange-500/15 border border-orange-400/30',
      glowClass: 'group-hover:scale-105',
      Icon: Trophy,
      isGold: false,
    };
  }
  return {
    tier: 'merit',
    colorClass: 'text-blue-400',
    bgClass: 'bg-blue-500/15 border border-blue-400/30',
    glowClass: 'group-hover:scale-105',
    Icon: Medal,
    isGold: false,
  };
};

const TrophyInfoModal = ({ group, role, onClose, onDeleteTrophy }) => {
  if (!group) return null;

  return (
    <div className="fixed inset-0 z-[400] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in" onClick={onClose}>
      <div className="bg-white rounded-3xl w-full max-w-lg shadow-2xl flex flex-col max-h-[90vh]" onClick={(e) => e.stopPropagation()}>
        <div className="p-6 sm:p-8 border-b text-center relative bg-amber-50/70 rounded-t-3xl">
          <button onClick={onClose} className="absolute top-5 right-5 p-2 text-slate-400 hover:text-slate-800 bg-white rounded-full shadow-sm transition-colors">
            <X size={20} />
          </button>
          <p className="text-xs font-black text-amber-700 tracking-widest uppercase">{group.year}</p>
          <h2 className="text-2xl font-black text-slate-800 mt-1">{group.tournamentName}</h2>
        </div>

        <div className="p-6 sm:p-8 overflow-y-auto space-y-5">
          {group.awards.map((award) => {
            const style = getTrophyStyle(award.awardName);
            return (
              <div key={award.id} className="bg-white border-2 border-slate-100 p-5 rounded-2xl shadow-sm relative">
                {role === 'admin' && onDeleteTrophy && (
                  <button
                    type="button"
                    onClick={() => onDeleteTrophy(award.id)}
                    className="absolute top-4 right-4 p-1.5 text-slate-300 hover:text-rose-500 hover:bg-rose-50 rounded-lg transition-colors"
                    title="刪除此獎盃紀錄"
                  >
                    <Trash2 size={16} />
                  </button>
                )}
                <div className="flex items-center gap-4 mb-4 pb-3 border-b border-slate-100 pr-8">
                  <div className={`w-14 h-14 rounded-2xl flex items-center justify-center shrink-0 ${style.bgClass}`}>
                    <RealisticTrophy tier={style.tier} size={46} />
                  </div>
                  <h3 className="text-lg font-black text-slate-800">{award.awardName}</h3>
                </div>

                {Array.isArray(award.roster) && award.roster.length > 0 ? (
                  <div>
                    <h4 className="text-[10px] uppercase font-bold text-slate-400 mb-2 flex items-center gap-1">
                      <Users size={12} /> 獲獎隊員
                    </h4>
                    <div className="flex flex-wrap gap-2">
                      {award.roster.map((player, index) => (
                        <span key={index} className="px-3 py-1 bg-slate-100 text-slate-700 rounded-lg text-xs font-bold">
                          {player}
                        </span>
                      ))}
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-slate-400 font-bold">無隊員名單紀錄</p>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export default function WallOfFamePage({
  role,
  trophies = [],
  alumni = [],
  db,
  appId,
}) {
  const { toast, confirmDialog } = useFeedback();

  const [activeTab, setActiveTab] = useState('trophies'); // 'trophies' | 'alumni'
  const [selectedGroupId, setSelectedGroupId] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [yearFilter, setYearFilter] = useState('ALL');
  const [isSaving, setIsSaving] = useState(false);

  // 新增獎盃 Modal 狀態
  const [showTrophyModal, setShowTrophyModal] = useState(false);
  const [trophyForm, setTrophyForm] = useState({
    year: String(new Date().getFullYear()),
    tournamentName: '',
    award: '',
    rosterText: '',
  });

  // 新增／編輯傳奇校友 Modal 狀態
  const [showAlumniModal, setShowAlumniModal] = useState(false);
  const [editingAlumniId, setEditingAlumniId] = useState(null);
  const [alumniForm, setAlumniForm] = useState({
    name: '',
    graduationYear: String(new Date().getFullYear()),
    lastClass: '6A',
    achievement: '',
  });

  // 將同一年份、同名稱的獎盃合併為展示群組
  const groupedTrophies = useMemo(() => {
    if (!Array.isArray(trophies)) return [];
    const q = searchQuery.trim().toLowerCase();
    const groups = {};
    trophies.forEach((trophy) => {
      if (yearFilter !== 'ALL' && String(trophy.year) !== String(yearFilter)) return;
      const rosterArr = Array.isArray(trophy.roster)
        ? trophy.roster
        : String(trophy.roster || '').split(/[,，、]+/).map((s) => s.trim()).filter(Boolean);

      if (q) {
        const hit =
          String(trophy.tournamentName || '').toLowerCase().includes(q) ||
          String(trophy.award || '').toLowerCase().includes(q) ||
          rosterArr.some((n) => n.toLowerCase().includes(q));
        if (!hit) return;
      }

      const key = `${trophy.year}-${trophy.tournamentName}`;
      if (!groups[key]) {
        groups[key] = {
          id: key,
          year: trophy.year,
          tournamentName: trophy.tournamentName,
          awards: [],
        };
      }
      groups[key].awards.push({
        id: trophy.id,
        awardName: trophy.award,
        roster: rosterArr,
      });
    });

    return Object.values(groups).sort((a, b) => Number(b.year || 0) - Number(a.year || 0));
  }, [trophies, searchQuery, yearFilter]);

  const selectedGroup = useMemo(
    () => groupedTrophies.find((g) => g.id === selectedGroupId) || null,
    [groupedTrophies, selectedGroupId]
  );

  const trophyYears = useMemo(
    () => [...new Set(trophies.map((t) => String(t.year)).filter(Boolean))].sort((a, b) => b.localeCompare(a)),
    [trophies]
  );

  const alumniYears = useMemo(
    () => [...new Set(alumni.map((a) => String(a.graduationYear)).filter(Boolean))].sort((a, b) => b.localeCompare(a)),
    [alumni]
  );

  const filteredAlumni = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...alumni]
      .filter((person) => {
        if (yearFilter !== 'ALL' && String(person.graduationYear) !== String(yearFilter)) return false;
        if (!q) return true;
        return (
          (person.name || '').toLowerCase().includes(q) ||
          (person.achievement || '').toLowerCase().includes(q) ||
          String(person.graduationYear || '').includes(q)
        );
      })
      .sort((a, b) => Number(b.graduationYear || 0) - Number(a.graduationYear || 0));
  }, [alumni, searchQuery, yearFilter]);

  const goldTrophyCount = useMemo(
    () => trophies.filter((t) => getTrophyStyle(t.award).isGold).length,
    [trophies]
  );

  // --- CRUD：獎盃 ---
  const handleSaveTrophy = async () => {
    if (!trophyForm.tournamentName.trim() || !trophyForm.award.trim()) {
      toast.warning('請填寫賽事名稱與獲得獎項！');
      return;
    }
    setIsSaving(true);
    try {
      const roster = trophyForm.rosterText
        .split(/[,，、\n]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'trophies'), {
        year: parseInt(trophyForm.year, 10) || new Date().getFullYear(),
        tournamentName: trophyForm.tournamentName.trim(),
        award: trophyForm.award.trim(),
        roster,
        createdAt: serverTimestamp(),
      });
      toast.success('已將新獎盃收入榮譽殿堂獎盃櫃！');
      setShowTrophyModal(false);
      setTrophyForm({ year: String(new Date().getFullYear()), tournamentName: '', award: '', rosterText: '' });
    } catch (err) {
      console.error('Add trophy failed:', err);
      toast.error('新增獎盃失敗，請檢查網絡連線。');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteTrophy = async (trophyId) => {
    const ok = await confirmDialog({
      title: '確認移除獎盃紀錄',
      message: '確定要從獎盃櫃永久刪除此筆獎盃嗎？',
      confirmText: '確認刪除',
      danger: true,
    });
    if (!ok) return;
    try {
      await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'trophies', trophyId));
      toast.success('已刪除獎盃紀錄。');
    } catch (err) {
      console.error('Delete trophy failed:', err);
      toast.error('刪除失敗，請稍後再試。');
    }
  };

  // --- CRUD：傳奇校友 ---
  const openAddAlumniModal = () => {
    setEditingAlumniId(null);
    setAlumniForm({ name: '', graduationYear: String(new Date().getFullYear()), lastClass: '6A', achievement: '' });
    setShowAlumniModal(true);
  };

  const openEditAlumniModal = (person) => {
    setEditingAlumniId(person.id);
    setAlumniForm({
      name: person.name || '',
      graduationYear: String(person.graduationYear || new Date().getFullYear()),
      lastClass: person.lastClass || '',
      achievement: person.achievement || '',
    });
    setShowAlumniModal(true);
  };

  const handleSaveAlumni = async () => {
    if (!alumniForm.name.trim()) {
      toast.warning('請輸入校友姓名！');
      return;
    }
    setIsSaving(true);
    try {
      const payload = {
        name: alumniForm.name.trim(),
        graduationYear: parseInt(alumniForm.graduationYear, 10) || new Date().getFullYear(),
        lastClass: alumniForm.lastClass.trim().toUpperCase(),
        achievement: alumniForm.achievement.trim() || '正覺壁球校隊傑出校友',
      };
      if (editingAlumniId) {
        await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'alumni', editingAlumniId), {
          ...payload,
          updatedAt: serverTimestamp(),
        });
        toast.success('傳奇校友資料已更新！');
      } else {
        await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'alumni'), {
          ...payload,
          createdAt: serverTimestamp(),
        });
        toast.success('已將校友加入傳奇校友錄！');
      }
      setShowAlumniModal(false);
    } catch (err) {
      console.error('Save alumni failed:', err);
      toast.error('儲存失敗，請檢查網絡連線。');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteAlumni = async (person) => {
    const ok = await confirmDialog({
      title: '確認刪除校友紀錄',
      message: `確定要從傳奇校友錄移除「${person.name}」嗎？`,
      confirmText: '確認刪除',
      danger: true,
    });
    if (!ok) return;
    try {
      await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'alumni', person.id));
      toast.success(`已移除「${person.name}」。`);
    } catch (err) {
      console.error('Delete alumni failed:', err);
      toast.error('刪除失敗，請稍後再試。');
    }
  };

  const availableYears = activeTab === 'trophies' ? trophyYears : alumniYears;

  return (
    <div className="space-y-8 animate-in fade-in duration-500 font-bold">
      <PageHeader
        title="榮譽殿堂"
        subtitle="珍藏校隊歷屆經典實體獎盃與畢業傳奇校友名錄"
        icon={Trophy}
      />

      {/* 頂部統計與分頁導覽 */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-gradient-to-br from-amber-500 to-yellow-600 text-white p-5 rounded-3xl shadow-md flex items-center gap-4">
          <div className="p-3 bg-white/20 rounded-2xl"><Crown size={26} /></div>
          <div>
            <p className="text-[11px] uppercase tracking-widest text-amber-100">殿堂冠軍獎盃</p>
            <p className="text-3xl font-black font-mono">{goldTrophyCount}</p>
          </div>
        </div>
        <div className="bg-white p-5 rounded-3xl border border-slate-100 shadow-sm flex items-center gap-4">
          <div className="p-3 bg-amber-50 text-amber-600 rounded-2xl"><Trophy size={26} /></div>
          <div>
            <p className="text-[11px] uppercase tracking-widest text-slate-400">典藏獎盃總數</p>
            <p className="text-3xl font-black text-slate-800 font-mono">{trophies.length}</p>
          </div>
        </div>
        <div className="bg-white p-5 rounded-3xl border border-slate-100 shadow-sm flex items-center gap-4">
          <div className="p-3 bg-indigo-50 text-indigo-600 rounded-2xl"><GraduationCap size={26} /></div>
          <div>
            <p className="text-[11px] uppercase tracking-widest text-slate-400">傳奇校友名錄</p>
            <p className="text-3xl font-black text-slate-800 font-mono">{alumni.length}</p>
          </div>
        </div>
      </div>

      {/* 分頁、搜尋與教練新增按鈕列 */}
      <div className="bg-white p-4 sm:p-5 rounded-3xl border border-slate-100 shadow-sm flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-4">
        <div className="flex bg-slate-100 p-1.5 rounded-2xl">
          <button
            type="button"
            onClick={() => {
              setActiveTab('trophies');
              setYearFilter('ALL');
              setSearchQuery('');
            }}
            className={`flex-1 lg:flex-none px-5 py-2.5 rounded-xl text-sm font-black flex items-center justify-center gap-2 transition-all ${
              activeTab === 'trophies' ? 'bg-white text-amber-700 shadow-sm' : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            <Trophy size={16} /> 實體獎盃櫃 ({trophies.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('alumni');
              setYearFilter('ALL');
              setSearchQuery('');
            }}
            className={`flex-1 lg:flex-none px-5 py-2.5 rounded-xl text-sm font-black flex items-center justify-center gap-2 transition-all ${
              activeTab === 'alumni' ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            <Users size={16} /> 傳奇校友名錄 ({alumni.length})
          </button>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 flex-1 lg:justify-end">
          <div className="relative flex-1 sm:max-w-xs">
            <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={activeTab === 'trophies' ? '搜尋賽事、獎項或隊員...' : '搜尋校友姓名或事蹟...'}
              className="w-full min-h-[44px] pl-9 pr-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold outline-none focus:border-blue-500"
            />
          </div>

          {availableYears.length > 0 && (
            <select
              value={yearFilter}
              onChange={(e) => setYearFilter(e.target.value)}
              className="min-h-[44px] px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-black text-slate-700 outline-none focus:border-blue-500"
            >
              <option value="ALL">{activeTab === 'trophies' ? '全部年份' : '全部屆別'}</option>
              {availableYears.map((y) => (
                <option key={y} value={y}>{y} 年</option>
              ))}
            </select>
          )}

          {role === 'admin' && (
            <button
              type="button"
              onClick={() => (activeTab === 'trophies' ? setShowTrophyModal(true) : openAddAlumniModal())}
              className={`min-h-[44px] px-5 py-2.5 text-white rounded-xl text-xs font-black shadow-md flex items-center justify-center gap-1.5 transition-all active:scale-95 ${
                activeTab === 'trophies' ? 'bg-amber-600 hover:bg-amber-700' : 'bg-indigo-600 hover:bg-indigo-700'
              }`}
            >
              <Plus size={15} /> {activeTab === 'trophies' ? '新增獎盃' : '新增校友'}
            </button>
          )}
        </div>
      </div>

      {/* ===== TAB 1: 實體木質獎盃櫃 ===== */}
      {activeTab === 'trophies' && (
        <div
          className="p-6 sm:p-10 rounded-[2.5rem] sm:rounded-[3rem] border-8 border-yellow-900/80 shadow-2xl relative overflow-hidden"
          style={{ background: 'linear-gradient(to bottom, #4a2c0f, #2d1804)' }}
        >
          <div
            className="absolute inset-0 bg-white opacity-[0.02] pointer-events-none"
            style={{ backgroundImage: 'repeating-linear-gradient(45deg, transparent, transparent 10px, rgba(255,255,255,1) 10px, rgba(255,255,255,1) 20px)' }}
          />

          <div className="text-center mb-8 relative z-10">
            <span className="inline-block px-3 py-0.5 rounded-full bg-amber-300/15 border border-amber-300/35 text-amber-200 text-[10px] font-black tracking-[0.22em] uppercase mb-2">
              BCKLAS SQUASH HALL OF FAME
            </span>
            <h2 className="text-xl sm:text-3xl font-black text-yellow-100 drop-shadow-md tracking-tight">
              🏆 校隊典藏獎盃櫃
            </h2>
          </div>

          {groupedTrophies.length === 0 ? (
            <div className="py-16 text-center text-yellow-100/60 relative z-10 space-y-2">
              <Trophy size={48} className="mx-auto opacity-40" />
              <p className="text-lg font-black">目前獎盃櫃尚無符合條件的獎盃</p>
              {role === 'admin' && (
                <p className="text-xs">教練可點上方「新增獎盃」，或於「獎項成就」新增時勾選同步收藏。</p>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-8 relative z-10">
              {groupedTrophies.map((group) => {
                const awardStyles = group.awards.map((a) => getTrophyStyle(a.awardName));
                const displayStyles = awardStyles.slice(0, 3);
                const extraCount = awardStyles.length > 3 ? awardStyles.length - 3 : 0;

                return (
                  <div
                    key={group.id}
                    className="bg-black/35 rounded-3xl p-5 flex flex-col justify-between items-center cursor-pointer transition-all duration-300 hover:bg-black/50 hover:scale-[1.03] group border border-amber-200/10 shadow-xl relative overflow-hidden"
                    onClick={() => setSelectedGroupId(group.id)}
                  >
                    {/* 典藏展示櫃頂部暖色聚光燈束 */}
                    <div
                      className="absolute inset-x-0 top-0 h-32 pointer-events-none opacity-65 group-hover:opacity-95 transition-opacity"
                      style={{
                        background:
                          'radial-gradient(ellipse 68% 80% at 50% 0%, rgba(254, 240, 138, 0.28) 0%, rgba(254, 240, 138, 0.06) 55%, transparent 100%)',
                      }}
                    />

                    <div className="flex-1 w-full flex items-end justify-center gap-0.5 mb-2 h-28 relative z-10">
                      {displayStyles.map((style, i) => {
                        const isCenter =
                          displayStyles.length === 1 ||
                          (displayStyles.length === 3 && i === 1) ||
                          (displayStyles.length === 2 && i === 0);
                        const size = isCenter ? 96 : 74;
                        const margin = displayStyles.length > 1 ? (isCenter ? '-mx-3' : '') : '';

                        return (
                          <div key={i} className={`relative ${isCenter ? 'z-10' : 'z-0'} ${margin}`}>
                            <RealisticTrophy
                              tier={style.tier}
                              size={size}
                              className={`${style.glowClass} transition-all duration-500 transform-gpu group-hover:-translate-y-2`}
                            />
                          </div>
                        );
                      })}
                      {extraCount > 0 && (
                        <div className="absolute -top-1 -right-1 bg-gradient-to-br from-amber-400 to-amber-600 text-amber-950 text-[10px] font-black w-6 h-6 rounded-full flex items-center justify-center border-2 border-[#2d1804] shadow-md z-20">
                          +{extraCount}
                        </div>
                      )}
                    </div>

                    <div className="h-2.5 w-[112%] bg-gradient-to-b from-[#9c6633] via-[#6e421b] to-[#3d210a] rounded-full shadow-[0_6px_14px_rgba(0,0,0,0.65)] mb-4 -mx-4 border-t border-amber-200/20" />

                    <div className="bg-gradient-to-b from-yellow-300 to-yellow-600 text-yellow-950 px-4 py-2.5 rounded-lg text-center w-full border-b-2 border-yellow-700 shadow-inner">
                      <p className="font-black text-xs mb-0.5 opacity-80">{group.year}</p>
                      <p className="font-black text-sm truncate" title={group.tournamentName}>
                        {group.tournamentName}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ===== TAB 2: 傳奇校友名錄 ===== */}
      {activeTab === 'alumni' && (
        filteredAlumni.length === 0 ? (
          <div className="bg-white rounded-[2.5rem] border border-dashed p-16 text-center text-slate-400 space-y-2">
            <GraduationCap size={44} className="mx-auto opacity-40" />
            <p className="text-lg font-black text-slate-500">暫無符合條件的傳奇校友紀錄</p>
            <p className="text-xs">可於「系統設定 → 年度升班精靈」自動轉入小六畢業生，或由教練直接新增。</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredAlumni.map((person) => (
              <div
                key={person.id}
                className="bg-white p-6 rounded-[2rem] border border-slate-100 shadow-sm hover:shadow-lg transition-all flex flex-col justify-between gap-4 relative group"
              >
                {role === 'admin' && (
                  <div className="absolute top-4 right-4 flex items-center gap-1 opacity-100 lg:opacity-0 lg:group-hover:opacity-100 transition-opacity">
                    <button
                      type="button"
                      onClick={() => openEditAlumniModal(person)}
                      className="p-2 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-xl"
                      title="編輯校友"
                    >
                      <Pencil size={15} />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteAlumni(person)}
                      className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl"
                      title="刪除校友"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                )}

                <div className="flex items-center gap-4">
                  <div className="w-14 h-14 bg-indigo-50 text-indigo-600 rounded-2xl flex items-center justify-center shrink-0">
                    <Star size={26} />
                  </div>
                  <div className="min-w-0 pr-10">
                    <h4 className="text-xl font-black text-slate-800 truncate">{person.name}</h4>
                    <div className="flex items-center gap-2 mt-1">
                      <span className="text-[11px] font-black bg-indigo-50 text-indigo-700 px-2.5 py-0.5 rounded-full">
                        {person.graduationYear} 屆畢業
                      </span>
                      {person.lastClass && (
                        <span className="text-[11px] font-bold text-slate-400">{person.lastClass}</span>
                      )}
                    </div>
                  </div>
                </div>

                <p className="text-sm text-slate-600 bg-slate-50 p-4 rounded-2xl border border-slate-100 leading-relaxed">
                  「{person.achievement || '感謝為正覺壁球校隊貢獻力量！'}」
                </p>
              </div>
            ))}
          </div>
        )
      )}

      {/* 獎盃群組詳情 Modal */}
      {selectedGroup && (
        <TrophyInfoModal
          group={selectedGroup}
          role={role}
          onClose={() => setSelectedGroupId(null)}
          onDeleteTrophy={handleDeleteTrophy}
        />
      )}

      {/* 新增獎盃 Modal */}
      {showTrophyModal && (
        <div
          className="fixed inset-0 z-[400] bg-slate-900/75 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in"
          onClick={() => !isSaving && setShowTrophyModal(false)}
        >
          <div className="bg-white rounded-[2rem] max-w-md w-full p-6 sm:p-8 shadow-2xl space-y-5" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="text-xl font-black text-slate-800 flex items-center gap-2">
                <Trophy className="text-amber-500" size={22} /> 新增獎盃進獎盃櫃
              </h3>
              <button type="button" onClick={() => setShowTrophyModal(false)} className="p-1.5 text-slate-400 hover:text-slate-700">
                <X size={20} />
              </button>
            </div>
            <div className="space-y-3.5">
              <div>
                <label className="text-xs font-black text-slate-500 block mb-1">年份 *</label>
                <input
                  type="number"
                  value={trophyForm.year}
                  onChange={(e) => setTrophyForm({ ...trophyForm, year: e.target.value })}
                  className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold outline-none focus:border-amber-500"
                />
              </div>
              <div>
                <label className="text-xs font-black text-slate-500 block mb-1">賽事名稱 *</label>
                <input
                  type="text"
                  placeholder="例如：全港學界精英壁球比賽"
                  value={trophyForm.tournamentName}
                  onChange={(e) => setTrophyForm({ ...trophyForm, tournamentName: e.target.value })}
                  className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold outline-none focus:border-amber-500"
                />
              </div>
              <div>
                <label className="text-xs font-black text-slate-500 block mb-1">獎項名次 *</label>
                <input
                  type="text"
                  placeholder="例如：男子甲組團體 冠軍"
                  value={trophyForm.award}
                  onChange={(e) => setTrophyForm({ ...trophyForm, award: e.target.value })}
                  className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold outline-none focus:border-amber-500"
                />
              </div>
              <div>
                <label className="text-xs font-black text-slate-500 block mb-1">獲獎隊員名單（以逗號分隔）</label>
                <textarea
                  rows={2}
                  placeholder="例如：陳小明, 李大文, 張美玲"
                  value={trophyForm.rosterText}
                  onChange={(e) => setTrophyForm({ ...trophyForm, rosterText: e.target.value })}
                  className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold outline-none focus:border-amber-500"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2.5 pt-2">
              <button type="button" onClick={() => setShowTrophyModal(false)} className="px-4 py-2.5 bg-slate-100 text-slate-600 rounded-xl text-sm font-black">
                取消
              </button>
              <button
                type="button"
                disabled={isSaving}
                onClick={handleSaveTrophy}
                className="px-6 py-2.5 bg-amber-600 text-white rounded-xl text-sm font-black hover:bg-amber-700 flex items-center gap-2 disabled:opacity-50"
              >
                {isSaving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />} 收入獎盃櫃
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 新增／編輯傳奇校友 Modal */}
      {showAlumniModal && (
        <div
          className="fixed inset-0 z-[400] bg-slate-900/75 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in"
          onClick={() => !isSaving && setShowAlumniModal(false)}
        >
          <div className="bg-white rounded-[2rem] max-w-md w-full p-6 sm:p-8 shadow-2xl space-y-5" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="text-xl font-black text-slate-800 flex items-center gap-2">
                <GraduationCap className="text-indigo-600" size={22} />
                {editingAlumniId ? '編輯傳奇校友' : '新增傳奇校友'}
              </h3>
              <button type="button" onClick={() => setShowAlumniModal(false)} className="p-1.5 text-slate-400 hover:text-slate-700">
                <X size={20} />
              </button>
            </div>
            <div className="space-y-3.5">
              <div>
                <label className="text-xs font-black text-slate-500 block mb-1">校友姓名 *</label>
                <input
                  type="text"
                  placeholder="例如：高偉諾"
                  value={alumniForm.name}
                  onChange={(e) => setAlumniForm({ ...alumniForm, name: e.target.value })}
                  className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold outline-none focus:border-indigo-500"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-black text-slate-500 block mb-1">畢業年份 *</label>
                  <input
                    type="number"
                    value={alumniForm.graduationYear}
                    onChange={(e) => setAlumniForm({ ...alumniForm, graduationYear: e.target.value })}
                    className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold outline-none focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="text-xs font-black text-slate-500 block mb-1">畢業班別</label>
                  <input
                    type="text"
                    placeholder="例如：6A"
                    value={alumniForm.lastClass}
                    onChange={(e) => setAlumniForm({ ...alumniForm, lastClass: e.target.value })}
                    className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold uppercase outline-none focus:border-indigo-500"
                  />
                </div>
              </div>
              <div>
                <label className="text-xs font-black text-slate-500 block mb-1">代表成就／事蹟</label>
                <textarea
                  rows={3}
                  placeholder="例如：2024 學界男子甲組冠軍、校隊隊長"
                  value={alumniForm.achievement}
                  onChange={(e) => setAlumniForm({ ...alumniForm, achievement: e.target.value })}
                  className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold outline-none focus:border-indigo-500"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2.5 pt-2">
              <button type="button" onClick={() => setShowAlumniModal(false)} className="px-4 py-2.5 bg-slate-100 text-slate-600 rounded-xl text-sm font-black">
                取消
              </button>
              <button
                type="button"
                disabled={isSaving}
                onClick={handleSaveAlumni}
                className="px-6 py-2.5 bg-indigo-600 text-white rounded-xl text-sm font-black hover:bg-indigo-700 flex items-center gap-2 disabled:opacity-50"
              >
                {isSaving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />} 儲存
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
