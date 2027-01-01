// src/pages/RosterPage.jsx (Version 4.0 - Search, Class Filter & Safe Duplicate Merge)

import React, { useState, useMemo, lazy, Suspense } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Users, Filter, ChevronDown, ArrowRight, Search, AlertTriangle, GitMerge,
  Cake, Award, Layers, UserCog, Trash2, Plus, X, Loader2, CheckCircle2, KeyRound,
  LayoutGrid, List
} from 'lucide-react';
import { collection, doc, getDocs, writeBatch, serverTimestamp } from 'firebase/firestore';
import { BADGE_DATA, ACHIEVEMENT_DATA } from '../constants/data';
import {
  parseSquashClasses,
  isStudentInTrainingClass,
  findDuplicateStudentGroups,
  extractBirthYear,
} from '../features/classes/model';
import { useFeedback } from '../context/FeedbackContext';
import { PageHeader, Card } from '../components/ui.jsx';

const BulkAccountModal = lazy(() => import('../components/BulkAccountModal'));

async function commitInChunks(db, ops) {
  const CHUNK_SIZE = 380;
  for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
    const batch = writeBatch(db);
    ops.slice(i, i + CHUNK_SIZE).forEach((op) => op(batch));
    await batch.commit();
  }
}

export default function RosterPage({
  students = [],
  rankedStudents = [],
  birthYearStats = {},
  uniqueTrainingClasses = [],
  setViewingStudent,
  handleManualAward,
  handleUpdateSquashClass,
  setEditingStudent,
  deleteItem,
  setShowAddPlayerModal,
  db,
  appId,
  permissions = {},
  systemConfig = {},
}) {
  const navigate = useNavigate();
  const { toast } = useFeedback();

  const [rosterSearch, setRosterSearch] = useState('');
  const [selectedYearFilter, setSelectedYearFilter] = useState('ALL');
  const [selectedClassFilter, setSelectedClassFilter] = useState('ALL');
  const [viewMode, setViewMode] = useState('table'); // 'table' | 'grid'
  const [showMergeModal, setShowMergeModal] = useState(false);
  const [showBulkAccountModal, setShowBulkAccountModal] = useState(false);
  const [isMerging, setIsMerging] = useState(false);

  const unprovisionedCount = useMemo(
    () => students.filter((s) => !s.authEmail).length,
    [students]
  );

  const duplicateGroups = useMemo(() => findDuplicateStudentGroups(students), [students]);
  const totalExtraDuplicates = useMemo(
    () => duplicateGroups.reduce((sum, g) => sum + g.duplicates.length, 0),
    [duplicateGroups]
  );

  const availableClasses = useMemo(() => {
    const fromProp = (uniqueTrainingClasses || []).filter((c) => c && c !== 'ALL');
    const fromStudents = students.flatMap((s) => parseSquashClasses(s.squashClass));
    return [...new Set([...fromProp, ...fromStudents])].sort((a, b) => a.localeCompare(b));
  }, [uniqueTrainingClasses, students]);

  const displayedStudents = useMemo(() => {
    const q = rosterSearch.trim().toLowerCase();
    const sourceList = rankedStudents.length > 0 ? rankedStudents : students;
    return [...sourceList]
      .filter((s) => {
        if (selectedYearFilter !== 'ALL') {
          const birthYear = extractBirthYear(s.dob);
          const matchYear = selectedYearFilter === '未知' ? !birthYear : birthYear === selectedYearFilter;
          if (!matchYear) return false;
        }
        if (selectedClassFilter === 'UNASSIGNED') {
          if (parseSquashClasses(s.squashClass).length > 0) return false;
        } else if (selectedClassFilter !== 'ALL') {
          if (!isStudentInTrainingClass(s, selectedClassFilter)) return false;
        }
        if (!q) return true;
        return (
          (s.name || '').toLowerCase().includes(q) ||
          (s.class || '').toLowerCase().includes(q) ||
          String(s.classNo || '').toLowerCase().includes(q) ||
          (s.squashClass || '').toLowerCase().includes(q)
        );
      })
      .sort(
        (a, b) =>
          (a.class || '').localeCompare(b.class || '') ||
          Number(a.classNo || 0) - Number(b.classNo || 0) ||
          (a.name || '').localeCompare(b.name || '')
      );
  }, [rankedStudents, students, rosterSearch, selectedYearFilter, selectedClassFilter]);

  const handleMergeDuplicates = async () => {
    if (!db || !appId || duplicateGroups.length === 0) return;
    setIsMerging(true);
    try {
      const colOf = (name) => collection(db, 'artifacts', appId, 'public', 'data', name);
      const dupToPrimary = new Map();
      duplicateGroups.forEach((g) => {
        g.duplicates.forEach((d) => dupToPrimary.set(d.id, g.primary));
      });

      const [
        attSnap,
        matchSnap,
        achSnap,
        asmSnap,
        journalSnap,
        starSnap,
      ] = await Promise.all([
        getDocs(colOf('attendance_logs')),
        getDocs(colOf('league_matches')),
        getDocs(colOf('achievements')),
        getDocs(colOf('assessments')),
        getDocs(colOf('player_journals')),
        getDocs(colOf('monthly_stars')),
      ]);

      const ops = [];

      // 1. 更新保留主檔（合併多班別、最高積分、最高章別、帳號等）
      duplicateGroups.forEach((g) => {
        ops.push((batch) => {
          batch.update(doc(colOf('students'), g.primary.id), {
            ...g.mergedPatch,
            lastUpdated: serverTimestamp(),
          });
        });
      });

      // 2. 重新關聯出席紀錄（避免同一天同一班出現重複點名）
      const primaryAttendanceKeys = new Set();
      attSnap.docs.forEach((d) => {
        const data = d.data();
        if (!dupToPrimary.has(data.studentId)) {
          primaryAttendanceKeys.add(`${data.studentId}|${data.date}|${data.trainingClass}`);
        }
      });
      attSnap.docs.forEach((d) => {
        const data = d.data();
        const target = dupToPrimary.get(data.studentId);
        if (!target) return;
        const key = `${target.id}|${data.date}|${data.trainingClass}`;
        if (primaryAttendanceKeys.has(key)) {
          ops.push((batch) => batch.delete(d.ref));
        } else {
          primaryAttendanceKeys.add(key);
          ops.push((batch) => batch.update(d.ref, { studentId: target.id }));
        }
      });

      // 3. 重新關聯聯賽對戰紀錄
      matchSnap.docs.forEach((d) => {
        const data = d.data();
        const patch = {};
        if (dupToPrimary.has(data.player1Id)) patch.player1Id = dupToPrimary.get(data.player1Id).id;
        if (dupToPrimary.has(data.player2Id)) patch.player2Id = dupToPrimary.get(data.player2Id).id;
        if (dupToPrimary.has(data.winnerId)) patch.winnerId = dupToPrimary.get(data.winnerId).id;
        if (Array.isArray(data.cheers) && data.cheers.some((id) => dupToPrimary.has(id))) {
          patch.cheers = [...new Set(data.cheers.map((id) => (dupToPrimary.has(id) ? dupToPrimary.get(id).id : id)))];
        }
        if (Object.keys(patch).length > 0) {
          ops.push((batch) => batch.update(d.ref, patch));
        }
      });

      // 4. 重新關聯成就徽章（同徽章取最高等級去重）
      const primaryAchByKey = new Map();
      achSnap.docs.forEach((d) => {
        const data = d.data();
        if (!dupToPrimary.has(data.studentId)) {
          primaryAchByKey.set(`${data.studentId}|${data.badgeId}`, { ref: d.ref, level: Number(data.level) || 1 });
        }
      });
      achSnap.docs.forEach((d) => {
        const data = d.data();
        const target = dupToPrimary.get(data.studentId);
        if (!target) return;
        const key = `${target.id}|${data.badgeId}`;
        const existing = primaryAchByKey.get(key);
        const dupLevel = Number(data.level) || 1;
        if (existing) {
          if (dupLevel > existing.level) {
            existing.level = dupLevel;
            ops.push((batch) => batch.update(existing.ref, { level: dupLevel }));
          }
          ops.push((batch) => batch.delete(d.ref));
        } else {
          primaryAchByKey.set(key, { ref: d.ref, level: dupLevel });
          ops.push((batch) => batch.update(d.ref, { studentId: target.id }));
        }
      });

      // 5. 重新關聯體能評估與成長日誌
      asmSnap.docs.forEach((d) => {
        const target = dupToPrimary.get(d.data().studentId);
        if (target) ops.push((batch) => batch.update(d.ref, { studentId: target.id }));
      });
      journalSnap.docs.forEach((d) => {
        const target = dupToPrimary.get(d.data().studentId);
        if (target) ops.push((batch) => batch.update(d.ref, { studentId: target.id }));
      });

      // 6. 重新關聯每月之星
      starSnap.docs.forEach((d) => {
        const data = d.data();
        const patch = {};
        if (data.maleWinner?.studentId && dupToPrimary.has(data.maleWinner.studentId)) {
          patch.maleWinner = { ...data.maleWinner, studentId: dupToPrimary.get(data.maleWinner.studentId).id };
        }
        if (data.femaleWinner?.studentId && dupToPrimary.has(data.femaleWinner.studentId)) {
          patch.femaleWinner = { ...data.femaleWinner, studentId: dupToPrimary.get(data.femaleWinner.studentId).id };
        }
        if (Object.keys(patch).length > 0) {
          ops.push((batch) => batch.update(d.ref, patch));
        }
      });

      // 7. 刪除多餘的重複學員主檔
      duplicateGroups.forEach((g) => {
        g.duplicates.forEach((dup) => {
          ops.push((batch) => batch.delete(doc(colOf('students'), dup.id)));
        });
      });

      await commitInChunks(db, ops);
      toast.success(`合併完成！已安全合併 ${duplicateGroups.length} 位隊員（移除 ${totalExtraDuplicates} 筆重複檔案並保留所有歷史紀錄）。`);
      setShowMergeModal(false);
    } catch (err) {
      console.error('Duplicate merge failed:', err);
      toast.error('合併過程發生錯誤，請檢查權限或網路連線後重試。');
    } finally {
      setIsMerging(false);
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-300 max-w-7xl mx-auto">
      <PageHeader
        title="隊員檔案庫"
        subtitle="管理所有學員資料、章別與多班別編組"
        icon={Users}
        actions={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowAddPlayerModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200/90 hover:bg-slate-50 text-[#0B1B3A] text-xs sm:text-sm font-semibold transition-colors"
            >
              <Plus size={15} /> 新增隊員
            </button>
            {permissions.canManageAccounts !== false && (
              <button
                type="button"
                onClick={() => setShowBulkAccountModal(true)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#0B1B3A] hover:bg-[#132954] text-white text-xs sm:text-sm font-semibold shadow-xs transition-colors"
              >
                <KeyRound size={15} className="text-[#F3D98B]" />
                <span>批量開通帳號</span>
                {unprovisionedCount > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-white/15 text-[#F3D98B] text-[11px] font-semibold tabular-nums">
                    {unprovisionedCount}
                  </span>
                )}
              </button>
            )}
          </div>
        }
      />

      {/* 重複隊員偵測警示橫幅 */}
      {duplicateGroups.length > 0 && (
        <div className="bg-amber-50/80 border border-amber-200 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="p-2 bg-amber-100 text-amber-800 rounded-xl shrink-0">
              <AlertTriangle size={18} />
            </div>
            <div>
              <h4 className="text-sm font-bold text-amber-950">
                系統偵測到 {duplicateGroups.length} 位隊員有重複檔案（共 {totalExtraDuplicates} 筆多餘紀錄）
              </h4>
              <p className="text-xs text-amber-800 mt-0.5 font-normal">
                點擊右側按鈕可安全合併：自動保留最高積分、帳號與多班別，並將所有出席、聯賽與成就紀錄重新關聯。
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowMergeModal(true)}
            className="w-full sm:w-auto px-4 py-2.5 bg-amber-600 text-white rounded-xl font-semibold text-xs hover:bg-amber-700 transition-colors flex items-center justify-center gap-1.5 shrink-0"
          >
            <GitMerge size={15} /> 檢視並一鍵合併
          </button>
        </div>
      )}

      {/* 頂部總人數與年份統計 */}
      <div className="flex overflow-x-auto gap-3 pb-1">
        <div className="bg-[#0B1B3A] text-white px-5 py-3.5 rounded-2xl whitespace-nowrap shadow-xs flex-shrink-0 flex flex-col justify-center min-w-[110px]">
          <span className="text-[11px] font-medium text-slate-300 block">在籍總人數</span>
          <span className="text-2xl font-bold tabular-nums mt-0.5">{students.length}</span>
        </div>
        {Object.entries(birthYearStats).sort().map(([year, count]) => (
          <div key={year} className="bg-white px-4 py-3.5 rounded-2xl whitespace-nowrap border border-slate-200/80 min-w-[96px] flex-shrink-0 flex flex-col justify-center">
            <span className="text-[11px] font-medium text-slate-400 block">{year} 年</span>
            <span className="text-lg font-bold text-[#0B1B3A] tabular-nums mt-0.5">{count} <span className="text-xs font-normal text-slate-400">人</span></span>
          </div>
        ))}
      </div>

      {/* 控制面板：搜尋、訓練班篩選、年份篩選、檢視切換與快捷編班入口 */}
      <Card className="p-4 sm:p-5 flex flex-col xl:flex-row items-stretch xl:items-center justify-between gap-3 overflow-visible">
        <div className="flex-1 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {/* 即時搜尋框 */}
          <div className="relative">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
            <input
              type="text"
              value={rosterSearch}
              onChange={(e) => setRosterSearch(e.target.value)}
              placeholder="搜尋姓名、班別或班號..."
              className="w-full pl-9 pr-3.5 py-2.5 bg-white border border-slate-200/90 rounded-xl text-xs sm:text-sm font-medium outline-none focus:border-[#0B1B3A] focus:ring-2 focus:ring-[#0B1B3A]/15 transition-colors"
            />
          </div>

          {/* 訓練班篩選 */}
          <div className="relative">
            <Layers className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
            <select
              value={selectedClassFilter}
              onChange={(e) => setSelectedClassFilter(e.target.value)}
              className="w-full pl-9 pr-8 py-2.5 bg-white border border-slate-200/90 rounded-xl text-xs sm:text-sm font-semibold text-slate-700 appearance-none cursor-pointer focus:border-[#0B1B3A] outline-none transition-colors"
            >
              <option value="ALL">全部訓練班 ({students.length}人)</option>
              {availableClasses.map((cls) => (
                <option key={cls} value={cls}>{cls}</option>
              ))}
              <option value="UNASSIGNED">尚未編班</option>
            </select>
            <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" size={15} />
          </div>

          {/* 年份過濾器 */}
          <div className="relative">
            <Filter className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
            <select
              value={selectedYearFilter}
              onChange={(e) => setSelectedYearFilter(e.target.value)}
              className="w-full pl-9 pr-8 py-2.5 bg-white border border-slate-200/90 rounded-xl text-xs sm:text-sm font-semibold text-slate-700 appearance-none cursor-pointer focus:border-[#0B1B3A] outline-none transition-colors"
            >
              <option value="ALL">全部出生年份</option>
              {Object.keys(birthYearStats).sort().map((year) => (
                <option key={year} value={year}>{year} 年出生 ({birthYearStats[year]}人)</option>
              ))}
            </select>
            <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" size={15} />
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="flex bg-slate-100 p-1 rounded-xl border border-slate-200/70">
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`p-1.5 rounded-lg transition-colors ${viewMode === 'table' ? 'bg-white text-[#0B1B3A] shadow-2xs' : 'text-slate-400 hover:text-slate-700'}`}
              title="商業表格模式"
              aria-label="商業表格模式"
            >
              <List size={16} />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              className={`p-1.5 rounded-lg transition-colors ${viewMode === 'grid' ? 'bg-white text-[#0B1B3A] shadow-2xs' : 'text-slate-400 hover:text-slate-700'}`}
              title="卡片網格模式"
              aria-label="卡片網格模式"
            >
              <LayoutGrid size={16} />
            </button>
          </div>
          <button
            type="button"
            onClick={() => navigate('/admin/training-classes')}
            className="flex-1 xl:flex-none bg-white border border-slate-200/90 text-[#0B1B3A] px-4 py-2.5 rounded-xl hover:bg-slate-50 flex items-center justify-center gap-1.5 transition-colors font-semibold text-xs sm:text-sm shrink-0"
          >
            <Layers size={15} className="text-slate-500" /> 訓練班編班 <ArrowRight size={14} />
          </button>
        </div>
      </Card>

      {/* 商業表格檢視（shadcn/ui DataTable 規格）或 卡片網格檢視 */}
      {viewMode === 'table' ? (
        <Card noPadding>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-[11px] font-semibold text-slate-500 bg-slate-50/80 border-b border-slate-200/80">
                  <th className="px-4 py-3 text-left">隊員</th>
                  <th className="px-4 py-3 text-left">班別 / 出生年</th>
                  <th className="px-4 py-3 text-left">訓練班別</th>
                  <th className="px-4 py-3 text-center">章別</th>
                  <th className="px-4 py-3 text-right">Elo 積分</th>
                  <th className="px-4 py-3 text-center">帳號狀態</th>
                  <th className="px-4 py-3 text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {displayedStudents.map((s) => (
                  <tr
                    key={s.id}
                    onClick={() => setViewingStudent(s)}
                    className="hover:bg-slate-50/80 transition-colors cursor-pointer"
                  >
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-lg bg-[#0B1B3A] text-[#F3D98B] flex items-center justify-center text-xs font-bold overflow-hidden shrink-0">
                          {s.photo_url ? (
                            <img src={s.photo_url} alt={s.name} loading="lazy" decoding="async" className="w-full h-full object-cover" />
                          ) : (
                            s.name?.[0]
                          )}
                        </div>
                        <span className="font-semibold text-[#0B1B3A]">{s.name}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-xs text-slate-600 tabular-nums">
                      <span className="font-semibold text-slate-800">{s.class}</span> ({s.classNo})
                      {extractBirthYear(s.dob) && <span className="ml-2 text-slate-400">{extractBirthYear(s.dob)}年</span>}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1">
                        {parseSquashClasses(s.squashClass).length > 0 ? (
                          parseSquashClasses(s.squashClass).map((cls) => (
                            <span key={cls} className="text-[11px] bg-slate-100 text-slate-700 px-2 py-0.5 rounded-md font-medium border border-slate-200/70">
                              {cls}
                            </span>
                          ))
                        ) : (
                          <span className="text-xs text-slate-300">未編班</span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-center whitespace-nowrap">
                      <span className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${BADGE_DATA[s.badge]?.bg || 'bg-slate-50'} ${BADGE_DATA[s.badge]?.color || 'text-slate-500'}`}>
                        {s.badge || '無'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap font-mono font-bold text-[#0B1B3A] tabular-nums">
                      {s.totalPoints ?? s.points ?? 0}
                    </td>
                    <td className="px-4 py-3 text-center whitespace-nowrap">
                      <span
                        className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                          !s.authEmail
                            ? 'bg-slate-50 text-slate-400 border-slate-200'
                            : s.mustChangePassword
                            ? 'bg-amber-50 text-amber-700 border-amber-200'
                            : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        }`}
                      >
                        {!s.authEmail ? '未開通' : s.mustChangePassword ? '待改密碼' : '已啟用'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                      <div className="inline-flex items-center gap-1">
                        <button type="button" onClick={() => handleManualAward(s)} className="p-1.5 text-slate-400 hover:text-amber-600 hover:bg-amber-50 rounded-lg transition-colors" title="授予徽章"><Award size={15} /></button>
                        <button type="button" onClick={() => handleUpdateSquashClass(s)} className="p-1.5 text-slate-400 hover:text-[#0B1B3A] hover:bg-slate-100 rounded-lg transition-colors" title="設定報名班別"><Layers size={15} /></button>
                        <button type="button" onClick={() => setEditingStudent(s)} className="p-1.5 text-slate-400 hover:text-[#0B1B3A] hover:bg-slate-100 rounded-lg transition-colors" title="編輯此隊員"><UserCog size={15} /></button>
                        {permissions.canDeleteStudents !== false && (
                          <button type="button" onClick={() => deleteItem('students', s.id)} className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors" title="刪除此隊員"><Trash2 size={15} /></button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {displayedStudents.length === 0 && (
            <div className="py-12 text-center text-sm text-slate-400">找不到符合條件的隊員</div>
          )}
        </Card>
      ) : (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
        {displayedStudents.map((s) => (
          <div
            key={s.id}
            className="p-5 bg-white border border-slate-200/80 rounded-2xl shadow-2xs hover:shadow-md hover:border-[#0B1B3A]/35 transition-all duration-150 flex flex-col items-center group relative cursor-pointer"
            onClick={() => setViewingStudent(s)}
          >
            {/* 帳號狀態標籤 */}
            <div
              className={`absolute top-4 left-4 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                !s.authEmail
                  ? 'bg-slate-50 text-slate-400 border-slate-200'
                  : s.mustChangePassword
                  ? 'bg-amber-50 text-amber-700 border-amber-200'
                  : 'bg-emerald-50 text-emerald-700 border-emerald-200'
              }`}
              title={
                !s.authEmail
                  ? '尚未開通登入帳號'
                  : s.mustChangePassword
                  ? `已開通（${s.authEmail}），尚未修改初始密碼`
                  : `已開通並啟用（${s.authEmail}）`
              }
            >
              {!s.authEmail ? '未開通' : s.mustChangePassword ? '待改密碼' : '已啟用'}
            </div>

            {/* 章別標籤 */}
            <div className={`absolute top-4 right-4 px-2.5 py-0.5 rounded-full text-[10px] font-semibold border ${BADGE_DATA[s.badge]?.bg} ${BADGE_DATA[s.badge]?.color}`}>
              {s.badge}
            </div>

            {/* 姓名頭像 */}
            <div className="w-18 h-18 bg-slate-100 rounded-2xl flex items-center justify-center text-2xl mt-4 mb-3 text-slate-400 border border-slate-200 group-hover:bg-[#0B1B3A] group-hover:text-[#F3D98B] group-hover:border-[#0B1B3A] transition-colors font-bold uppercase overflow-hidden">
              {s.photo_url ? (
                <img src={s.photo_url} alt={s.name} loading="lazy" decoding="async" className="w-full h-full object-cover" />
              ) : (
                s.name?.[0]
              )}
            </div>

            <p className="text-base font-bold text-[#0B1B3A]">{s.name}</p>
            <p className="text-xs text-slate-500 mt-0.5 font-medium tabular-nums">{s.class} ({s.classNo}) · Elo {s.totalPoints ?? s.points ?? 0}</p>

            {/* 顯示主打勳章 */}
            <div className="flex items-center justify-center gap-1.5 mt-2.5 h-5">
              {s.featuredBadges?.map((badgeId) => {
                const badge = ACHIEVEMENT_DATA[badgeId];
                if (!badge) return null;
                return (
                  <div key={badgeId} title={badge.baseName} className="w-5 h-5 flex items-center justify-center text-amber-500">
                    {React.cloneElement(badge.icon, { size: 17 })}
                  </div>
                );
              })}
            </div>

            {/* 出生年份與多班別 */}
            <div className="mt-3 flex flex-wrap justify-center gap-1.5 w-full">
              {extractBirthYear(s.dob) ? (
                <div className="text-[10px] bg-slate-50 text-slate-500 px-2.5 py-1 rounded-md font-medium flex items-center gap-1 border border-slate-200/70">
                  <Cake size={11} /> {extractBirthYear(s.dob)} 年
                </div>
              ) : (
                <div className="text-[10px] bg-slate-50 text-slate-300 px-2.5 py-1 rounded-md font-medium border border-slate-100">
                  未設定年份
                </div>
              )}
              {parseSquashClasses(s.squashClass).map((cls) => (
                <div key={cls} className="text-[10px] bg-slate-100 text-[#0B1B3A] px-2.5 py-1 rounded-md font-semibold flex items-center border border-slate-200/80">
                  <Layers size={11} className="mr-1 text-slate-400" /> {cls}
                </div>
              ))}
            </div>

            {/* 操作按鈕（常駐顯示，手機／iPad 直接可點） */}
            <div
              className="mt-4 pt-3 border-t border-slate-100 w-full flex justify-center gap-1.5"
              onClick={(e) => e.stopPropagation()}
            >
              <button type="button" onClick={() => handleManualAward(s)} className="text-slate-400 hover:text-amber-600 hover:bg-amber-50 p-2 rounded-lg transition-colors" title="授予徽章"><Award size={16} /></button>
              <button type="button" onClick={() => handleUpdateSquashClass(s)} className="text-slate-400 hover:text-[#0B1B3A] hover:bg-slate-100 p-2 rounded-lg transition-colors" title="設定報名班別"><Layers size={16} /></button>
              <button type="button" onClick={(e) => { e.stopPropagation(); setEditingStudent(s); }} className="text-slate-400 hover:text-[#0B1B3A] hover:bg-slate-100 p-2 rounded-lg transition-colors" title="編輯此隊員"><UserCog size={16} /></button>
              {permissions.canDeleteStudents !== false && (
                <button type="button" onClick={(e) => { e.stopPropagation(); deleteItem('students', s.id); }} className="text-slate-400 hover:text-rose-600 hover:bg-rose-50 p-2 rounded-lg transition-colors" title="刪除此隊員"><Trash2 size={16} /></button>
              )}
            </div>
          </div>
        ))}

        {/* 新增單一隊員卡片 */}
        <button
          type="button"
          onClick={() => setShowAddPlayerModal(true)}
          className="p-6 bg-slate-50/70 border border-dashed border-slate-300 rounded-2xl flex flex-col items-center justify-center text-slate-400 hover:text-[#0B1B3A] hover:border-[#0B1B3A]/40 hover:bg-white transition-colors group min-h-[240px]"
        >
          <div className="w-12 h-12 bg-white border border-slate-200 rounded-xl flex items-center justify-center shadow-2xs mb-3 group-hover:bg-[#0B1B3A] group-hover:text-[#F3D98B] transition-colors">
            <Plus size={22} />
          </div>
          <span className="text-sm font-semibold">新增隊員</span>
          <span className="text-xs font-normal text-slate-400 mt-1">手動建立新檔案</span>
        </button>
      </div>
      )}

      {/* 重複隊員預覽與一鍵合併 Modal */}
      {showBulkAccountModal && (
        <Suspense fallback={null}>
          <BulkAccountModal
          students={students}
          availableClasses={availableClasses}
          db={db}
          appId={appId}
          systemConfig={systemConfig}
          onClose={() => setShowBulkAccountModal(false)}
          />
        </Suspense>
      )}

      {showMergeModal && (
        <div
          className="fixed inset-0 z-[400] bg-slate-900/80 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in"
          onClick={() => !isMerging && setShowMergeModal(false)}
        >
          <div
            className="bg-white rounded-2xl max-w-2xl w-full shadow-2xl flex flex-col max-h-[88vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-6 border-b border-slate-100 flex items-center justify-between bg-amber-50/70 rounded-t-2xl">
              <div>
                <h3 className="text-xl font-bold text-slate-800 flex items-center gap-2">
                  <GitMerge className="text-amber-600" size={22} /> 重複隊員安全合併預覽
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  共 {duplicateGroups.length} 組重複隊員，合併後將自動重新關聯出席、聯賽、徽章、評估與日誌。
                </p>
              </div>
              <button
                type="button"
                disabled={isMerging}
                onClick={() => setShowMergeModal(false)}
                className="p-2 text-slate-400 hover:text-slate-700 rounded-full hover:bg-white"
              >
                <X size={20} />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-4">
              {duplicateGroups.map((g) => (
                <div key={g.key} className="p-4 rounded-2xl border border-slate-200 bg-slate-50/70 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-bold text-slate-800">
                      {g.primary.name} <span className="text-xs text-slate-400">({g.mergedPatch.class} #{g.mergedPatch.classNo})</span>
                    </div>
                    <span className="text-[11px] bg-amber-100 text-amber-700 px-2.5 py-0.5 rounded-full font-bold">
                      {g.records.length} 筆 → 1 筆
                    </span>
                  </div>
                  <div className="text-xs text-slate-600 space-y-1">
                    <p className="flex items-center gap-1.5">
                      <CheckCircle2 size={14} className="text-emerald-500 shrink-0" />
                      合併後班別：<span className="text-blue-600 font-bold">{g.mergedPatch.squashClass || '無'}</span>
                    </p>
                    <p className="text-[11px] text-slate-500">
                      保留積分：{g.mergedPatch.points} 分 ｜ 章別：{g.mergedPatch.badge}
                      {g.mergedPatch.authEmail ? ` ｜ 登入帳號：${g.mergedPatch.authEmail}` : ''}
                    </p>
                  </div>
                </div>
              ))}
            </div>

            <div className="p-6 border-t border-slate-100 flex flex-col sm:flex-row justify-end gap-3 bg-slate-50 rounded-b-2xl">
              <button
                type="button"
                disabled={isMerging}
                onClick={() => setShowMergeModal(false)}
                className="px-5 py-3 bg-white border border-slate-200 text-slate-600 rounded-2xl font-bold text-sm hover:bg-slate-100"
              >
                取消
              </button>
              <button
                type="button"
                disabled={isMerging}
                onClick={handleMergeDuplicates}
                className="px-6 py-3 bg-amber-600 text-white rounded-2xl font-bold text-sm hover:bg-amber-700 shadow-lg flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {isMerging ? <Loader2 size={16} className="animate-spin" /> : <GitMerge size={16} />}
                {isMerging ? '安全合併中...' : `確認合併 ${duplicateGroups.length} 組重複檔案`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
