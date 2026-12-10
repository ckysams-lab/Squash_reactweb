// src/pages/TrainingClassesPage.jsx — 全校學生總名冊匯入與訓練班編班管理中心
import React, { useState, useMemo } from 'react';
import {
  Layers, Users, Plus, Upload, Search, CheckCircle2, Trash2, Pencil,
  Download, UserPlus, Clock, MapPin, User, X, Save, Loader2, School, CheckSquare, CalendarPlus
} from 'lucide-react';
import { collection, doc, addDoc, updateDoc, deleteDoc, writeBatch, serverTimestamp } from 'firebase/firestore';
import { PageHeader, Card } from '../components/ui';
import TemplateDownloader from '../components/TemplateDownloader';
import { useFeedback } from '../context/FeedbackContext';
import { readCSVFile } from '../utils/helpers';
import {
  parseMasterStudentCsv,
  mergeMasterStudents,
  getStudentIdentityKey,
  parseSquashClasses,
  formatSquashClasses,
  computeClassRosterSync,
  buildClassRosterCsv,
  generateRecurringScheduleDates,
} from '../features/classes/model';

const LEVEL_STYLES = {
  校隊: 'bg-blue-50 text-blue-700 border-blue-200',
  預備組: 'bg-amber-50 text-amber-700 border-amber-200',
  興趣班: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  加操班: 'bg-purple-50 text-purple-700 border-purple-200',
};

const EMPTY_CLASS_FORM = {
  name: '',
  level: '校隊',
  dayOfWeek: '星期二',
  time: '15:30 - 17:00',
  location: '學校壁球場',
  coach: '',
  maxCapacity: 16,
  notes: '',
};

/** 將大批量 Firestore 寫入依每批 400 筆切分執行（避免超過 500 筆上限） */
async function commitInChunks(db, operations) {
  const CHUNK_SIZE = 400;
  for (let i = 0; i < operations.length; i += CHUNK_SIZE) {
    const batch = writeBatch(db);
    operations.slice(i, i + CHUNK_SIZE).forEach((op) => op(batch));
    await batch.commit();
  }
}

export default function TrainingClassesPage({
  students = [],
  schoolStudents = [],
  trainingClasses = [],
  schedules = [],
  importEncoding = 'AUTO',
  db,
  appId,
}) {
  const { toast, confirmDialog } = useFeedback();

  const [activeTab, setActiveTab] = useState('classes'); // 'classes' | 'directory'
  const [isWorking, setIsWorking] = useState(false);

  // 訓練班建立/編輯 Modal
  const [classModalOpen, setClassModalOpen] = useState(false);
  const [editingClassId, setEditingClassId] = useState(null);
  const [classForm, setClassForm] = useState(EMPTY_CLASS_FORM);

  // 編班挑人 Modal
  const [assigningClass, setAssigningClass] = useState(null);
  const [pickerSearch, setPickerSearch] = useState('');
  const [pickerGrade, setPickerGrade] = useState('ALL');
  const [pickerSource, setPickerSource] = useState('ALL'); // 'ALL' | 'TEAM' | 'SCHOOL_ONLY'
  // 儲存已勾選的 unified identity keys
  const [selectedKeys, setSelectedKeys] = useState(new Set());

  // 全校名冊篩選
  const [dirSearch, setDirSearch] = useState('');
  const [dirGrade, setDirGrade] = useState('ALL');
  const [dirSelectedKeys, setDirSelectedKeys] = useState(new Set());
  const [bulkTargetClassId, setBulkTargetClassId] = useState('');

  // 一鍵批次產生整學期日程 Modal
  const [scheduleGenClass, setScheduleGenClass] = useState(null);
  const [genStartDate, setGenStartDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [genEndDate, setGenEndDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 90);
    return d.toISOString().split('T')[0];
  });
  const [genExcludedText, setGenExcludedText] = useState('');

  // 建立統一的全校 + 校隊學生池（同一人以 identityKey 合併，保留 students 記錄優先）
  const unifiedPool = useMemo(() => {
    const map = new Map();

    schoolStudents.forEach((ss) => {
      const key = getStudentIdentityKey(ss);
      map.set(key, {
        key,
        name: ss.name,
        class: ss.class || '',
        classNo: ss.classNo || '',
        gender: ss.gender || '',
        dob: ss.dob || '',
        phone: ss.phone || '',
        parentName: ss.parentName || '',
        schoolStudentId: ss.id,
        teamStudent: null,
      });
    });

    students.forEach((st) => {
      const key = getStudentIdentityKey(st);
      const existing = map.get(key);
      if (existing) {
        map.set(key, {
          ...existing,
          teamStudent: st,
          phone: st.phone || existing.phone,
          dob: st.dob || existing.dob,
          parentName: st.parentName || existing.parentName,
        });
      } else {
        map.set(key, {
          key,
          name: st.name,
          class: st.class || '',
          classNo: st.classNo || '',
          gender: st.gender || '',
          dob: st.dob || '',
          phone: st.phone || '',
          parentName: st.parentName || '',
          schoolStudentId: null,
          teamStudent: st,
        });
      }
    });

    return Array.from(map.values()).sort(
      (a, b) =>
        (a.class || '').localeCompare(b.class || '') ||
        Number(a.classNo || 0) - Number(b.classNo || 0) ||
        (a.name || '').localeCompare(b.name || '')
    );
  }, [schoolStudents, students]);

  // 計算每個訓練班目前的學員列表（依 student.squashClass 對應）
  const membersByClassName = useMemo(() => {
    const map = {};
    trainingClasses.forEach((tc) => {
      map[tc.name] = [];
    });
    students.forEach((st) => {
      parseSquashClasses(st.squashClass).forEach((clsName) => {
        if (!map[clsName]) map[clsName] = [];
        map[clsName].push(st);
      });
    });
    Object.keys(map).forEach((k) => {
      map[k].sort(
        (a, b) =>
          (a.class || '').localeCompare(b.class || '') ||
          Number(a.classNo || 0) - Number(b.classNo || 0)
      );
    });
    return map;
  }, [trainingClasses, students]);

  // ---- 1. 匯入全校學生總名冊 CSV ----
  const handleImportMasterList = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsWorking(true);
    try {
      const text = await readCSVFile(file, importEncoding);
      const parsed = parseMasterStudentCsv(text);
      if (parsed.length === 0) {
        toast.warning('未能從 CSV 解析出任何學生資料，請下載範本確認格式。');
        return;
      }

      const { toCreate, toUpdate, skipped } = mergeMasterStudents(schoolStudents, parsed);
      if (toCreate.length === 0 && toUpdate.length === 0) {
        toast.info(`全校學生名冊已是最新狀態（共略過 ${skipped} 筆重複資料）。`);
        return;
      }

      const colRef = collection(db, 'artifacts', appId, 'public', 'data', 'school_students');
      const ops = [];

      toCreate.forEach((row) => {
        ops.push((batch) => {
          batch.set(doc(colRef), {
            ...row,
            createdAt: serverTimestamp(),
          });
        });
      });

      toUpdate.forEach(({ id, patch }) => {
        ops.push((batch) => {
          batch.update(doc(colRef, id), {
            ...patch,
            updatedAt: serverTimestamp(),
          });
        });
      });

      await commitInChunks(db, ops);
      toast.success(`全校學生名冊匯入完成！新增 ${toCreate.length} 名、更新 ${toUpdate.length} 名（略過重複 ${skipped} 名）。`);
    } catch (err) {
      console.error('Master student CSV import failed:', err);
      toast.error('匯入全校名單失敗，請確認檔案格式與編碼。');
    } finally {
      setIsWorking(false);
      e.target.value = '';
    }
  };

  // ---- 2. 建立或編輯訓練班 ----
  const openCreateClassModal = () => {
    setEditingClassId(null);
    setClassForm(EMPTY_CLASS_FORM);
    setClassModalOpen(true);
  };

  const openEditClassModal = (tc) => {
    setEditingClassId(tc.id);
    setClassForm({
      name: tc.name || '',
      level: tc.level || '校隊',
      dayOfWeek: tc.dayOfWeek || '星期二',
      time: tc.time || '15:30 - 17:00',
      location: tc.location || '學校壁球場',
      coach: tc.coach || '',
      maxCapacity: Number(tc.maxCapacity) || 16,
      notes: tc.notes || '',
    });
    setClassModalOpen(true);
  };

  const handleSaveClass = async (e) => {
    e.preventDefault();
    const cleanName = classForm.name.trim();
    if (!cleanName) {
      toast.warning('請輸入訓練班名稱。');
      return;
    }
    const duplicate = trainingClasses.find(
      (c) => c.name.trim() === cleanName && c.id !== editingClassId
    );
    if (duplicate) {
      toast.warning(`訓練班「${cleanName}」已存在，請使用其他名稱。`);
      return;
    }

    setIsWorking(true);
    try {
      const colRef = collection(db, 'artifacts', appId, 'public', 'data', 'training_classes');
      const payload = {
        name: cleanName,
        level: classForm.level,
        dayOfWeek: classForm.dayOfWeek.trim(),
        time: classForm.time.trim(),
        location: classForm.location.trim() || '學校壁球場',
        coach: classForm.coach.trim(),
        maxCapacity: Math.max(1, Number(classForm.maxCapacity) || 16),
        notes: classForm.notes.trim(),
        updatedAt: serverTimestamp(),
      };

      if (editingClassId) {
        const oldClass = trainingClasses.find((c) => c.id === editingClassId);
        await updateDoc(doc(colRef, editingClassId), payload);

        // 若訓練班改名，一併更新該班學員的 squashClass
        if (oldClass && oldClass.name !== cleanName) {
          const ops = [];
          students.forEach((st) => {
            const clsList = parseSquashClasses(st.squashClass);
            if (clsList.includes(oldClass.name)) {
              const renamed = clsList.map((c) => (c === oldClass.name ? cleanName : c));
              ops.push((batch) => {
                batch.update(doc(db, 'artifacts', appId, 'public', 'data', 'students', st.id), {
                  squashClass: formatSquashClasses(renamed),
                  lastUpdated: serverTimestamp(),
                });
              });
            }
          });
          if (ops.length > 0) await commitInChunks(db, ops);
        }
        toast.success(`已更新訓練班「${cleanName}」！`);
      } else {
        await addDoc(colRef, { ...payload, memberIds: [], createdAt: serverTimestamp() });
        toast.success(`已建立訓練班「${cleanName}」！現在可為該班挑選學員。`);
      }
      setClassModalOpen(false);
    } catch (err) {
      console.error('Save training class failed:', err);
      toast.error('儲存訓練班失敗，請檢查網路連線。');
    } finally {
      setIsWorking(false);
    }
  };

  const handleDeleteClass = async (tc) => {
    const ok = await confirmDialog({
      title: `刪除訓練班「${tc.name}」`,
      message: '確定要刪除此訓練班嗎？班內學員會自動移除此班別標籤，但不會刪除學員檔案。',
      confirmText: '刪除訓練班',
      danger: true,
    });
    if (!ok) return;

    setIsWorking(true);
    try {
      const ops = [];
      students.forEach((st) => {
        const clsList = parseSquashClasses(st.squashClass);
        if (clsList.includes(tc.name)) {
          ops.push((batch) => {
            batch.update(doc(db, 'artifacts', appId, 'public', 'data', 'students', st.id), {
              squashClass: formatSquashClasses(clsList.filter((c) => c !== tc.name)),
              lastUpdated: serverTimestamp(),
            });
          });
        }
      });
      if (ops.length > 0) await commitInChunks(db, ops);
      await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'training_classes', tc.id));
      toast.success(`已刪除訓練班「${tc.name}」。`);
    } catch (err) {
      console.error('Delete training class failed:', err);
      toast.error('刪除失敗，請稍後再試。');
    } finally {
      setIsWorking(false);
    }
  };

  // ---- 3. 開啟編班挑人視窗 & 儲存編班 ----
  const openStudentPicker = (tc) => {
    setAssigningClass(tc);
    setPickerSearch('');
    setPickerGrade('ALL');
    setPickerSource('ALL');

    const currentMembers = membersByClassName[tc.name] || [];
    const initialSet = new Set(currentMembers.map((st) => getStudentIdentityKey(st)));
    setSelectedKeys(initialSet);
  };

  const togglePickerKey = (key) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleSaveClassMembers = async () => {
    if (!assigningClass) return;
    setIsWorking(true);
    try {
      const studentsCol = collection(db, 'artifacts', appId, 'public', 'data', 'students');
      const ops = [];
      const finalMemberIds = [];
      const selectedExistingIds = [];
      let newlyEnrolledCount = 0;

      unifiedPool.forEach((entry) => {
        const isChecked = selectedKeys.has(entry.key);
        if (entry.teamStudent) {
          if (isChecked) {
            selectedExistingIds.push(entry.teamStudent.id);
            finalMemberIds.push(entry.teamStudent.id);
          }
        } else if (isChecked) {
          // 該學生只存在於全校總名冊，自動建立為壁球隊員並加入此訓練班
          const newDocRef = doc(studentsCol);
          finalMemberIds.push(newDocRef.id);
          newlyEnrolledCount += 1;
          ops.push((batch) => {
            batch.set(newDocRef, {
              name: entry.name,
              class: entry.class || '1A',
              classNo: entry.classNo || '0',
              gender: entry.gender || '',
              dob: entry.dob || '',
              phone: entry.phone || '',
              parentName: entry.parentName || '',
              badge: '無',
              points: 100,
              squashClass: assigningClass.name,
              createdAt: serverTimestamp(),
              lastUpdated: serverTimestamp(),
            });
          });
        }
      });

      const syncUpdates = computeClassRosterSync({
        className: assigningClass.name,
        selectedStudentIds: selectedExistingIds,
        allStudents: students,
      });

      syncUpdates.forEach(({ studentId, nextSquashClass }) => {
        ops.push((batch) => {
          batch.update(doc(studentsCol, studentId), {
            squashClass: nextSquashClass,
            lastUpdated: serverTimestamp(),
          });
        });
      });

      ops.push((batch) => {
        batch.update(doc(db, 'artifacts', appId, 'public', 'data', 'training_classes', assigningClass.id), {
          memberIds: finalMemberIds,
          updatedAt: serverTimestamp(),
        });
      });

      await commitInChunks(db, ops);
      toast.success(
        `已儲存「${assigningClass.name}」名單（共 ${finalMemberIds.length} 人` +
          (newlyEnrolledCount > 0 ? `，含 ${newlyEnrolledCount} 位由全校名冊新加入的隊員` : '') +
          '）！'
      );
      setAssigningClass(null);
    } catch (err) {
      console.error('Save class roster failed:', err);
      toast.error('儲存編班失敗，請檢查網路連線。');
    } finally {
      setIsWorking(false);
    }
  };

  // ---- 4. 全校名冊批量加入指定訓練班 ----
  const handleBulkAssignFromDirectory = async () => {
    if (!bulkTargetClassId || dirSelectedKeys.size === 0) {
      toast.warning('請先勾選學生並選擇目標訓練班。');
      return;
    }
    const targetClass = trainingClasses.find((c) => c.id === bulkTargetClassId);
    if (!targetClass) return;

    setIsWorking(true);
    try {
      const studentsCol = collection(db, 'artifacts', appId, 'public', 'data', 'students');
      const ops = [];
      let addedCount = 0;

      unifiedPool.forEach((entry) => {
        if (!dirSelectedKeys.has(entry.key)) return;
        if (entry.teamStudent) {
          const current = parseSquashClasses(entry.teamStudent.squashClass);
          if (!current.includes(targetClass.name)) {
            ops.push((batch) => {
              batch.update(doc(studentsCol, entry.teamStudent.id), {
                squashClass: formatSquashClasses([...current, targetClass.name]),
                lastUpdated: serverTimestamp(),
              });
            });
            addedCount += 1;
          }
        } else {
          ops.push((batch) => {
            batch.set(doc(studentsCol), {
              name: entry.name,
              class: entry.class || '1A',
              classNo: entry.classNo || '0',
              gender: entry.gender || '',
              dob: entry.dob || '',
              phone: entry.phone || '',
              parentName: entry.parentName || '',
              badge: '無',
              points: 100,
              squashClass: targetClass.name,
              createdAt: serverTimestamp(),
              lastUpdated: serverTimestamp(),
            });
          });
          addedCount += 1;
        }
      });

      if (ops.length > 0) {
        await commitInChunks(db, ops);
        toast.success(`已將 ${addedCount} 位學生加入「${targetClass.name}」！`);
      } else {
        toast.info('所選學生已全部在該訓練班名單內。');
      }
      setDirSelectedKeys(new Set());
    } catch (err) {
      console.error('Bulk assign failed:', err);
      toast.error('批量編班失敗，請稍後再試。');
    } finally {
      setIsWorking(false);
    }
  };

  const schedulePreview = useMemo(() => {
    if (!scheduleGenClass) return { newDates: [], skippedExisting: [] };
    const allDates = generateRecurringScheduleDates({
      dayOfWeek: scheduleGenClass.dayOfWeek,
      startDate: genStartDate,
      endDate: genEndDate,
      excludedDates: genExcludedText,
    });
    const existingSet = new Set(
      schedules
        .filter((s) => s.trainingClass === scheduleGenClass.name)
        .map((s) => s.date)
    );
    const newDates = [];
    const skippedExisting = [];
    allDates.forEach((d) => {
      if (existingSet.has(d)) skippedExisting.push(d);
      else newDates.push(d);
    });
    return { newDates, skippedExisting };
  }, [scheduleGenClass, genStartDate, genEndDate, genExcludedText, schedules]);

  const handleGenerateSchedules = async () => {
    if (!scheduleGenClass || schedulePreview.newDates.length === 0) {
      toast.warning('所選日期範圍內沒有可新增的訓練日期。');
      return;
    }
    setIsWorking(true);
    try {
      const colRef = collection(db, 'artifacts', appId, 'public', 'data', 'schedules');
      const startTimeOnly = String(scheduleGenClass.time || '16:00').split('-')[0].trim() || '16:00';
      const ops = schedulePreview.newDates.map((date) => (batch) => {
        batch.set(doc(colRef), {
          trainingClass: scheduleGenClass.name,
          date,
          time: startTimeOnly,
          location: scheduleGenClass.location || '學校壁球場',
          coach: scheduleGenClass.coach || '待定',
          notes: scheduleGenClass.notes || '',
          createdAt: serverTimestamp(),
        });
      });
      await commitInChunks(db, ops);
      toast.success(
        `已為「${scheduleGenClass.name}」自動建立 ${schedulePreview.newDates.length} 筆訓練日程！` +
          (schedulePreview.skippedExisting.length > 0 ? `（略過 ${schedulePreview.skippedExisting.length} 筆已存在日期）` : '')
      );
      setScheduleGenClass(null);
    } catch (err) {
      console.error('Batch schedule generation failed:', err);
      toast.error('批次建立日程失敗，請檢查網絡連線。');
    } finally {
      setIsWorking(false);
    }
  };

  const handleExportClassCsv = (tc) => {
    const members = membersByClassName[tc.name] || [];
    if (members.length === 0) {
      toast.info(`「${tc.name}」目前沒有學員可匯出。`);
      return;
    }
    const csv = buildClassRosterCsv(tc, members);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${tc.name}_班級名單_${new Date().toISOString().split('T')[0]}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    toast.success(`已匯出「${tc.name}」名單 CSV！`);
  };

  // 篩選後的挑人清單
  const filteredPickerPool = useMemo(() => {
    const q = pickerSearch.trim().toLowerCase();
    return unifiedPool.filter((entry) => {
      if (pickerGrade !== 'ALL' && !entry.class.startsWith(pickerGrade)) return false;
      if (pickerSource === 'TEAM' && !entry.teamStudent) return false;
      if (pickerSource === 'SCHOOL_ONLY' && entry.teamStudent) return false;
      if (!q) return true;
      return (
        entry.name.toLowerCase().includes(q) ||
        entry.class.toLowerCase().includes(q) ||
        entry.classNo.toLowerCase().includes(q)
      );
    });
  }, [unifiedPool, pickerSearch, pickerGrade, pickerSource]);

  // 篩選後的全校學生總名冊
  const filteredDirectory = useMemo(() => {
    const q = dirSearch.trim().toLowerCase();
    return unifiedPool.filter((entry) => {
      if (dirGrade !== 'ALL' && !entry.class.startsWith(dirGrade)) return false;
      if (!q) return true;
      return (
        entry.name.toLowerCase().includes(q) ||
        entry.class.toLowerCase().includes(q) ||
        entry.classNo.toLowerCase().includes(q) ||
        (entry.parentName || '').toLowerCase().includes(q)
      );
    });
  }, [unifiedPool, dirSearch, dirGrade]);

  return (
    <div className="space-y-6 sm:space-y-8 animate-in fade-in duration-500 font-bold">
      <PageHeader
        title="訓練班與全校名冊"
        subtitle="先匯入全校學生名冊，再建立訓練班並從名冊中勾選編班，系統會自動連動點名與日程"
        icon={Layers}
      />

      {/* 頂部統計與分頁切換 */}
      <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4">
        <div className="flex bg-slate-100 p-1.5 rounded-2xl border border-slate-200/70 w-full md:w-auto">
          <button
            onClick={() => setActiveTab('classes')}
            className={`flex-1 md:flex-none px-5 py-3 rounded-xl text-sm font-black flex items-center justify-center gap-2 transition-all ${
              activeTab === 'classes' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            <Layers size={18} /> 訓練班設定 ({trainingClasses.length})
          </button>
          <button
            onClick={() => setActiveTab('directory')}
            className={`flex-1 md:flex-none px-5 py-3 rounded-xl text-sm font-black flex items-center justify-center gap-2 transition-all ${
              activeTab === 'directory' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            <School size={18} /> 全校學生總名冊 ({unifiedPool.length})
          </button>
        </div>

        <div className="flex flex-wrap gap-3">
          {activeTab === 'classes' ? (
            <button
              onClick={openCreateClassModal}
              className="w-full md:w-auto px-6 py-3.5 bg-blue-600 text-white rounded-2xl font-black text-sm shadow-lg shadow-blue-200 hover:bg-blue-700 transition-all flex items-center justify-center gap-2 active:scale-95"
            >
              <Plus size={18} /> 新增訓練班
            </button>
          ) : (
            <>
              <TemplateDownloader type="school_students" />
              <label className="w-full sm:w-auto px-6 py-3.5 bg-slate-900 text-white rounded-2xl font-black text-sm shadow-lg hover:bg-slate-800 transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-95">
                {isWorking ? <Loader2 size={18} className="animate-spin" /> : <Upload size={18} />}
                匯入全校學生 CSV
                <input type="file" className="hidden" accept=".csv" onChange={handleImportMasterList} disabled={isWorking} />
              </label>
            </>
          )}
        </div>
      </div>

      {/* ===== TAB 1: 訓練班列表與編班 ===== */}
      {activeTab === 'classes' && (
        <div className="space-y-6">
          {trainingClasses.length === 0 ? (
            <Card className="text-center py-16">
              <Layers size={48} className="mx-auto text-slate-300 mb-4" />
              <h3 className="text-xl font-black text-slate-700 mb-2">尚未建立任何訓練班</h3>
              <p className="text-sm text-slate-400 mb-6 max-w-md mx-auto">
                建議先切換到「全校學生總名冊」匯入全校 CSV，再回到這裡建立如「校隊 A 班」、「預備組」、「初階興趣班」，並勾選學生編班。
              </p>
              <div className="flex flex-wrap justify-center gap-3">
                <button
                  onClick={() => setActiveTab('directory')}
                  className="px-6 py-3 bg-slate-100 text-slate-700 rounded-2xl font-black text-sm hover:bg-slate-200 transition-all"
                >
                  前往匯入全校名冊
                </button>
                <button
                  onClick={openCreateClassModal}
                  className="px-6 py-3 bg-blue-600 text-white rounded-2xl font-black text-sm hover:bg-blue-700 transition-all shadow-md"
                >
                  立即建立第一個訓練班
                </button>
              </div>
            </Card>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {trainingClasses.map((tc) => {
                const members = membersByClassName[tc.name] || [];
                const capacity = Number(tc.maxCapacity) || 16;
                const fillPercent = Math.min(100, Math.round((members.length / capacity) * 100));
                const levelStyle = LEVEL_STYLES[tc.level] || LEVEL_STYLES['校隊'];

                return (
                  <Card key={tc.id} className="flex flex-col justify-between gap-5 hover:shadow-lg transition-all">
                    <div>
                      <div className="flex items-start justify-between gap-3 mb-4">
                        <div>
                          <div className="flex items-center gap-2 mb-1">
                            <span className={`text-[11px] font-black px-2.5 py-0.5 rounded-full border ${levelStyle}`}>
                              {tc.level || '校隊'}
                            </span>
                            <span className="text-xs text-slate-400 font-bold">
                              {members.length} / {capacity} 人
                            </span>
                          </div>
                          <h3 className="text-2xl font-black text-slate-800">{tc.name}</h3>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            onClick={() => openEditClassModal(tc)}
                            className="p-2 rounded-xl text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition-colors"
                            title="編輯訓練班資料"
                          >
                            <Pencil size={17} />
                          </button>
                          <button
                            onClick={() => handleDeleteClass(tc)}
                            className="p-2 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                            title="刪除訓練班"
                          >
                            <Trash2 size={17} />
                          </button>
                        </div>
                      </div>

                      {/* 進度條 */}
                      <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden mb-4">
                        <div
                          className={`h-full rounded-full transition-all ${
                            members.length > capacity ? 'bg-rose-500' : 'bg-blue-600'
                          }`}
                          style={{ width: `${fillPercent}%` }}
                        />
                      </div>

                      {/* 時間/地點/教練 */}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs text-slate-600 bg-slate-50 p-3.5 rounded-2xl mb-4">
                        <div className="flex items-center gap-1.5">
                          <Clock size={14} className="text-blue-500 shrink-0" />
                          <span className="truncate">{tc.dayOfWeek} {tc.time}</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <MapPin size={14} className="text-emerald-500 shrink-0" />
                          <span className="truncate">{tc.location || '學校壁球場'}</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <User size={14} className="text-amber-500 shrink-0" />
                          <span className="truncate">{tc.coach || '未指定教練'}</span>
                        </div>
                      </div>

                      {/* 班內學生名單預覽 */}
                      <div>
                        <p className="text-[11px] uppercase tracking-widest text-slate-400 mb-2">
                          已編入學員 ({members.length})
                        </p>
                        {members.length === 0 ? (
                          <p className="text-xs text-slate-400 italic py-2">尚未挑選學員加入此訓練班</p>
                        ) : (
                          <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto pr-1">
                            {members.map((m) => (
                              <span
                                key={m.id}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold"
                              >
                                <span className="text-[10px] text-blue-600 font-black">{m.class}</span>
                                {m.name}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="pt-4 border-t border-slate-100 flex flex-wrap gap-2.5">
                      <button
                        onClick={() => openStudentPicker(tc)}
                        className="flex-1 py-3 px-4 bg-blue-600 text-white rounded-2xl text-xs font-black hover:bg-blue-700 transition-all flex items-center justify-center gap-2 shadow-sm"
                      >
                        <UserPlus size={16} /> 從總名冊勾選學員
                      </button>
                      <button
                        onClick={() => setScheduleGenClass(tc)}
                        className="py-3 px-4 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 rounded-2xl text-xs font-black transition-all flex items-center justify-center gap-1.5"
                        title="依星期幾自動批次產生整學期訓練日程"
                      >
                        <CalendarPlus size={15} /> 產生日程
                      </button>
                      <button
                        onClick={() => handleExportClassCsv(tc)}
                        className="py-3 px-4 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 rounded-2xl text-xs font-black transition-all flex items-center justify-center gap-1.5"
                      >
                        <Download size={15} /> 匯出名單
                      </button>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ===== TAB 2: 全校學生總名冊 ===== */}
      {activeTab === 'directory' && (
        <Card className="space-y-5">
          <div className="flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between">
            <div className="relative flex-1">
              <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={dirSearch}
                onChange={(e) => setDirSearch(e.target.value)}
                placeholder="搜尋姓名、班別（如 3A）、班號或家長姓名..."
                className="w-full pl-11 pr-4 py-3 bg-slate-50 border border-slate-200 rounded-2xl text-sm font-bold outline-none focus:border-blue-500"
              />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {['ALL', '1', '2', '3', '4', '5', '6'].map((g) => (
                <button
                  key={g}
                  onClick={() => setDirGrade(g)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-black transition-all ${
                    dirGrade === g ? 'bg-blue-600 text-white shadow-sm' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
                  }`}
                >
                  {g === 'ALL' ? '全校' : `P${g}`}
                </button>
              ))}
            </div>
          </div>

          {/* 批量編班工具列 */}
          {dirSelectedKeys.size > 0 && (
            <div className="p-4 bg-blue-50 border border-blue-200 rounded-2xl flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-blue-800 text-sm font-black">
                <CheckSquare size={18} /> 已勾選 {dirSelectedKeys.size} 位學生
              </div>
              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                <select
                  value={bulkTargetClassId}
                  onChange={(e) => setBulkTargetClassId(e.target.value)}
                  className="flex-1 sm:w-48 px-3 py-2.5 bg-white border border-blue-200 rounded-xl text-xs font-black outline-none"
                >
                  <option value="">選擇目標訓練班...</option>
                  {trainingClasses.map((tc) => (
                    <option key={tc.id} value={tc.id}>{tc.name}</option>
                  ))}
                </select>
                <button
                  onClick={handleBulkAssignFromDirectory}
                  disabled={isWorking || !bulkTargetClassId}
                  className="px-4 py-2.5 bg-blue-600 text-white rounded-xl text-xs font-black hover:bg-blue-700 disabled:opacity-50"
                >
                  加入訓練班
                </button>
                <button
                  onClick={() => setDirSelectedKeys(new Set())}
                  className="px-3 py-2.5 bg-white text-slate-500 rounded-xl text-xs font-bold hover:bg-slate-100"
                >
                  取消勾選
                </button>
              </div>
            </div>
          )}

          {/* 名冊表格 */}
          <div className="overflow-x-auto rounded-2xl border border-slate-100">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="p-3.5 w-10">
                    <input
                      type="checkbox"
                      checked={
                        filteredDirectory.length > 0 &&
                        filteredDirectory.every((e) => dirSelectedKeys.has(e.key))
                      }
                      onChange={(e) => {
                        if (e.target.checked) {
                          setDirSelectedKeys(new Set(filteredDirectory.map((x) => x.key)));
                        } else {
                          setDirSelectedKeys(new Set());
                        }
                      }}
                      className="rounded"
                    />
                  </th>
                  <th className="p-3.5">班別 / 班號</th>
                  <th className="p-3.5">姓名</th>
                  <th className="p-3.5">身份狀態</th>
                  <th className="p-3.5">所屬訓練班</th>
                  <th className="p-3.5">聯絡電話</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredDirectory.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-10 text-center text-slate-400 text-sm">
                      暫無學生資料。請點擊右上角「匯入全校學生 CSV」批量匯入全校名單。
                    </td>
                  </tr>
                ) : (
                  filteredDirectory.map((entry) => {
                    const checked = dirSelectedKeys.has(entry.key);
                    const enrolledClasses = parseSquashClasses(entry.teamStudent?.squashClass);
                    return (
                      <tr
                        key={entry.key}
                        onClick={() => {
                          setDirSelectedKeys((prev) => {
                            const next = new Set(prev);
                            if (next.has(entry.key)) next.delete(entry.key);
                            else next.add(entry.key);
                            return next;
                          });
                        }}
                        className={`cursor-pointer transition-colors ${
                          checked ? 'bg-blue-50/60' : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="p-3.5">
                          <input type="checkbox" checked={checked} readOnly className="rounded" />
                        </td>
                        <td className="p-3.5 font-mono font-black text-slate-700">
                          {entry.class} ({entry.classNo})
                        </td>
                        <td className="p-3.5 font-black text-slate-800">{entry.name}</td>
                        <td className="p-3.5">
                          {entry.teamStudent ? (
                            <span className="px-2.5 py-1 rounded-full text-[11px] font-black bg-emerald-50 text-emerald-700 border border-emerald-200">
                              壁球隊員
                            </span>
                          ) : (
                            <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-slate-100 text-slate-500">
                              全校名冊
                            </span>
                          )}
                        </td>
                        <td className="p-3.5">
                          <div className="flex flex-wrap gap-1">
                            {enrolledClasses.length > 0 ? (
                              enrolledClasses.map((cn) => (
                                <span key={cn} className="px-2 py-0.5 rounded-lg bg-blue-50 text-blue-700 text-[11px] font-black">
                                  {cn}
                                </span>
                              ))
                            ) : (
                              <span className="text-xs text-slate-300">未編班</span>
                            )}
                          </div>
                        </td>
                        <td className="p-3.5 text-xs text-slate-500 font-mono">{entry.phone || '-'}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* ===== Modal 1: 新增 / 編輯訓練班 ===== */}
      {classModalOpen && (
        <div
          className="fixed inset-0 z-[260] bg-slate-900/70 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setClassModalOpen(false)}
        >
          <form
            onSubmit={handleSaveClass}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-3xl w-full max-w-lg p-6 sm:p-8 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="text-xl font-black text-slate-800">
                {editingClassId ? '編輯訓練班設定' : '建立新訓練班'}
              </h3>
              <button type="button" onClick={() => setClassModalOpen(false)} className="p-2 text-slate-400 hover:text-slate-700">
                <X size={20} />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label className="text-xs text-slate-400 uppercase block mb-1">訓練班名稱 *</label>
                <input
                  type="text"
                  required
                  value={classForm.name}
                  onChange={(e) => setClassForm({ ...classForm, name: e.target.value })}
                  placeholder="例如：校隊精英A班、低年級興趣班"
                  className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label className="text-xs text-slate-400 uppercase block mb-1">班別級別</label>
                <select
                  value={classForm.level}
                  onChange={(e) => setClassForm({ ...classForm, level: e.target.value })}
                  className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold outline-none"
                >
                  <option value="校隊">校隊</option>
                  <option value="預備組">預備組</option>
                  <option value="興趣班">興趣班</option>
                  <option value="加操班">加操班</option>
                </select>
              </div>

              <div>
                <label className="text-xs text-slate-400 uppercase block mb-1">人數上限</label>
                <input
                  type="number"
                  min="1"
                  max="100"
                  value={classForm.maxCapacity}
                  onChange={(e) => setClassForm({ ...classForm, maxCapacity: e.target.value })}
                  className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold outline-none"
                />
              </div>

              <div>
                <label className="text-xs text-slate-400 uppercase block mb-1">常規訓練日</label>
                <input
                  type="text"
                  value={classForm.dayOfWeek}
                  onChange={(e) => setClassForm({ ...classForm, dayOfWeek: e.target.value })}
                  placeholder="例如：星期二、星期四"
                  className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold outline-none"
                />
              </div>

              <div>
                <label className="text-xs text-slate-400 uppercase block mb-1">訓練時間</label>
                <input
                  type="text"
                  value={classForm.time}
                  onChange={(e) => setClassForm({ ...classForm, time: e.target.value })}
                  placeholder="例如：15:30 - 17:00"
                  className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold outline-none"
                />
              </div>

              <div>
                <label className="text-xs text-slate-400 uppercase block mb-1">訓練場地</label>
                <input
                  type="text"
                  value={classForm.location}
                  onChange={(e) => setClassForm({ ...classForm, location: e.target.value })}
                  className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold outline-none"
                />
              </div>

              <div>
                <label className="text-xs text-slate-400 uppercase block mb-1">負責教練</label>
                <input
                  type="text"
                  value={classForm.coach}
                  onChange={(e) => setClassForm({ ...classForm, coach: e.target.value })}
                  placeholder="例如：徐教練"
                  className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold outline-none"
                />
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-4 border-t">
              <button
                type="button"
                onClick={() => setClassModalOpen(false)}
                className="px-5 py-3 rounded-xl bg-slate-100 text-slate-600 text-sm font-black hover:bg-slate-200"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={isWorking}
                className="px-6 py-3 rounded-xl bg-blue-600 text-white text-sm font-black hover:bg-blue-700 flex items-center gap-2 disabled:opacity-50"
              >
                {isWorking ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
                儲存訓練班
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ===== Modal 2: 從全校總名冊勾選學員進入訓練班 ===== */}
      {assigningClass && (
        <div
          className="fixed inset-0 z-[260] bg-slate-900/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5"
          onClick={() => setAssigningClass(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-3xl w-full max-w-4xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden"
          >
            <div className="p-5 sm:p-6 border-b bg-slate-50 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-xl font-black text-slate-800">編班挑選學員 — {assigningClass.name}</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  已勾選 <span className="text-blue-600 font-black">{selectedKeys.size}</span> / {assigningClass.maxCapacity || 16} 人
                  （勾選全校名冊中的非隊員時，系統將自動為其建立壁球隊檔案）
                </p>
              </div>
              <button onClick={() => setAssigningClass(null)} className="p-2 bg-white rounded-full text-slate-400 hover:text-slate-700 shadow-sm">
                <X size={20} />
              </button>
            </div>

            {/* 篩選列 */}
            <div className="p-4 border-b flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
              <div className="relative flex-1">
                <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={pickerSearch}
                  onChange={(e) => setPickerSearch(e.target.value)}
                  placeholder="搜尋姓名、班別或班號..."
                  className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold outline-none focus:border-blue-500"
                />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {['ALL', '1', '2', '3', '4', '5', '6'].map((g) => (
                  <button
                    key={g}
                    onClick={() => setPickerGrade(g)}
                    className={`px-3 py-2 rounded-xl text-xs font-black ${
                      pickerGrade === g ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    {g === 'ALL' ? '全校' : `P${g}`}
                  </button>
                ))}
              </div>
              <select
                value={pickerSource}
                onChange={(e) => setPickerSource(e.target.value)}
                className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-black outline-none"
              >
                <option value="ALL">全部學生</option>
                <option value="TEAM">僅現有隊員</option>
                <option value="SCHOOL_ONLY">僅全校未入隊學生</option>
              </select>
            </div>

            {/* 學生勾選網格 */}
            <div className="p-4 sm:p-5 overflow-y-auto flex-1 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 content-start">
              {filteredPickerPool.length === 0 ? (
                <div className="col-span-full py-12 text-center text-slate-400 text-sm">
                  找不到符合條件的學生，請先於「全校學生總名冊」匯入名單。
                </div>
              ) : (
                filteredPickerPool.map((entry) => {
                  const isChecked = selectedKeys.has(entry.key);
                  return (
                    <button
                      type="button"
                      key={entry.key}
                      onClick={() => togglePickerKey(entry.key)}
                      className={`p-3.5 rounded-2xl border-2 text-left transition-all flex items-center justify-between gap-2 ${
                        isChecked
                          ? 'border-blue-500 bg-blue-50/70 shadow-sm'
                          : 'border-slate-100 bg-white hover:border-slate-300'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-black text-blue-600 font-mono">{entry.class}</span>
                          <span className="text-sm font-black text-slate-800 truncate">{entry.name}</span>
                        </div>
                        <p className="text-[11px] text-slate-400 truncate mt-0.5">
                          {entry.teamStudent
                            ? entry.teamStudent.squashClass || '現有隊員（未編班）'
                            : '全校名冊（將自動加入校隊）'}
                        </p>
                      </div>
                      <div
                        className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 ${
                          isChecked ? 'bg-blue-600 text-white' : 'bg-slate-100 text-transparent'
                        }`}
                      >
                        <CheckCircle2 size={16} />
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            <div className="p-4 sm:p-5 border-t bg-slate-50 flex items-center justify-between gap-3">
              <span className="text-xs text-slate-500">
                儲存後將即時同步至「快速點名」與「隊員檔案庫」
              </span>
              <div className="flex gap-2.5">
                <button
                  type="button"
                  onClick={() => setAssigningClass(null)}
                  className="px-5 py-3 rounded-xl bg-white border border-slate-200 text-slate-600 text-sm font-black hover:bg-slate-100"
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={handleSaveClassMembers}
                  disabled={isWorking}
                  className="px-6 py-3 rounded-xl bg-blue-600 text-white text-sm font-black hover:bg-blue-700 flex items-center gap-2 shadow-md disabled:opacity-50"
                >
                  {isWorking ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
                  儲存編班 ({selectedKeys.size}人)
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===== 一鍵批次產生整學期訓練日程 Modal ===== */}
      {scheduleGenClass && (
        <div
          className="fixed inset-0 z-[400] bg-slate-900/80 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in"
          onClick={() => !isWorking && setScheduleGenClass(null)}
        >
          <div
            className="bg-white rounded-[2rem] max-w-lg w-full shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-6 border-b border-slate-100 flex items-center justify-between bg-indigo-50/70">
              <div>
                <h3 className="text-xl font-black text-slate-800 flex items-center gap-2">
                  <CalendarPlus className="text-indigo-600" size={22} /> 批次產生訓練日程
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  {scheduleGenClass.name} • 每逢 {scheduleGenClass.dayOfWeek} ({scheduleGenClass.time || '16:00'})
                </p>
              </div>
              <button
                type="button"
                disabled={isWorking}
                onClick={() => setScheduleGenClass(null)}
                className="p-2 text-slate-400 hover:text-slate-700 rounded-full hover:bg-white"
              >
                <X size={20} />
              </button>
            </div>

            <div className="p-6 space-y-4 overflow-y-auto">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-slate-500 block mb-1">開始日期</label>
                  <input
                    type="date"
                    value={genStartDate}
                    onChange={(e) => setGenStartDate(e.target.value)}
                    className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold outline-none focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="text-xs text-slate-500 block mb-1">結束日期</label>
                  <input
                    type="date"
                    value={genEndDate}
                    onChange={(e) => setGenEndDate(e.target.value)}
                    className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold outline-none focus:border-indigo-500"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs text-slate-500 block mb-1">跳過公眾假期或停課日期（選填，以逗號或換行分隔 YYYY-MM-DD）</label>
                <textarea
                  rows={2}
                  value={genExcludedText}
                  onChange={(e) => setGenExcludedText(e.target.value)}
                  placeholder="例如：2026-10-01, 2026-12-25"
                  className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold outline-none focus:border-indigo-500"
                />
              </div>

              <div className="bg-slate-50 rounded-2xl p-4 border border-slate-100">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-black text-slate-700">
                    預計新增：{schedulePreview.newDates.length} 堂
                  </span>
                  {schedulePreview.skippedExisting.length > 0 && (
                    <span className="text-[11px] text-amber-600 font-bold">
                      已存在自動略過：{schedulePreview.skippedExisting.length} 堂
                    </span>
                  )}
                </div>
                {schedulePreview.newDates.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto">
                    {schedulePreview.newDates.map((d) => (
                      <span key={d} className="px-2.5 py-1 bg-white border border-indigo-100 text-indigo-700 rounded-lg text-[11px] font-black">
                        {d}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-400">所選範圍內沒有新的「{scheduleGenClass.dayOfWeek}」場次。</p>
                )}
              </div>
            </div>

            <div className="p-5 border-t bg-slate-50 flex justify-end gap-3">
              <button
                type="button"
                disabled={isWorking}
                onClick={() => setScheduleGenClass(null)}
                className="px-5 py-3 rounded-xl bg-white border border-slate-200 text-slate-600 text-sm font-black hover:bg-slate-100"
              >
                取消
              </button>
              <button
                type="button"
                disabled={isWorking || schedulePreview.newDates.length === 0}
                onClick={handleGenerateSchedules}
                className="px-6 py-3 rounded-xl bg-indigo-600 text-white text-sm font-black hover:bg-indigo-700 flex items-center gap-2 shadow-md disabled:opacity-50"
              >
                {isWorking ? <Loader2 size={16} className="animate-spin" /> : <CalendarPlus size={16} />}
                建立 {schedulePreview.newDates.length} 堂日程
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
