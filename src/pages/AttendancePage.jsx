// src/pages/AttendancePage.jsx (Version 2.0 - Court-side Mobile UX, Backfill Dates, Present/Late/Excused & RSVP Sync)
import React, { useState, useMemo, useEffect } from 'react';
import {
  ClipboardCheck, Clock, Star, MapPin, Info, Save,
  Loader2, FileBarChart, Download, Filter, CheckCircle2,
  LayoutGrid, List, Search, CheckSquare, RotateCcw, Calendar as CalendarIcon, AlertCircle, Trash2,
  WifiOff, CloudUpload, Copy
} from 'lucide-react';
import { collection, doc, writeBatch, deleteDoc, serverTimestamp } from 'firebase/firestore';
import { sanitizeCsvCell, getHkTodayStr } from '../utils/helpers';
import { isStudentInTrainingClass } from '../features/classes/model';
import { useFeedback } from '../context/FeedbackContext';
import {
  loadOfflineQueue,
  enqueueOfflineAttendanceBatch,
  countQueuedRecords,
  buildQueuedLogLookup,
  OFFLINE_QUEUE_CHANGED_EVENT,
} from '../features/attendance/offlineQueue';
import { flushOfflineAttendanceQueue } from '../features/attendance/offlineSync';

const STATUS_META = {
  present: { label: '出席', short: 'v', bg: 'bg-emerald-500', softBg: 'bg-emerald-50 border-emerald-300 text-emerald-700', badge: 'bg-emerald-100 text-emerald-700' },
  late: { label: '遲到', short: 'L', bg: 'bg-amber-500', softBg: 'bg-amber-50 border-amber-300 text-amber-700', badge: 'bg-amber-100 text-amber-700' },
  excused: { label: '請假', short: 'E', bg: 'bg-purple-500', softBg: 'bg-purple-50 border-purple-300 text-purple-700', badge: 'bg-purple-100 text-purple-700' },
};

export default function AttendancePage({
  students = [],
  schedules = [],
  attendanceLogs = [],
  uniqueTrainingClasses = ['ALL'],
  db,
  appId,
}) {
  const { toast, confirmDialog } = useFeedback();
  const todayStr = getHkTodayStr();

  const [attendanceClassFilter, setAttendanceClassFilter] = useState('ALL');
  const [selectedDate, setSelectedDate] = useState(todayStr);
  const [selectedSessionId, setSelectedSessionId] = useState('AUTO');
  const [viewMode, setViewMode] = useState('grid');
  const [searchQuery, setSearchQuery] = useState('');
  // { [studentId]: 'present' | 'late' | 'excused' }
  const [pendingMap, setPendingMap] = useState({});
  const [isSaving, setIsSaving] = useState(false);
  const [isOffline, setIsOffline] = useState(typeof navigator !== 'undefined' ? !navigator.onLine : false);
  const [offlineQueue, setOfflineQueue] = useState(() => loadOfflineQueue());
  const [isSyncingQueue, setIsSyncingQueue] = useState(false);

  useEffect(() => {
    const refreshQueue = () => setOfflineQueue(loadOfflineQueue());
    const onOnline = () => {
      setIsOffline(false);
      refreshQueue();
    };
    const onOffline = () => setIsOffline(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener(OFFLINE_QUEUE_CHANGED_EVENT, refreshQueue);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener(OFFLINE_QUEUE_CHANGED_EVENT, refreshQueue);
    };
  }, []);

  const totalQueuedRecords = useMemo(() => countQueuedRecords(offlineQueue), [offlineQueue]);

  const handleManualSyncOffline = async () => {
    if (isOffline) {
      toast.warning('目前仍處於無訊號離線狀態，離開地下室恢復網絡後將自動同步！');
      return;
    }
    setIsSyncingQueue(true);
    try {
      const { syncedRecords, remainingBatches } = await flushOfflineAttendanceQueue({ db, fallbackAppId: appId });
      setOfflineQueue(loadOfflineQueue());
      if (syncedRecords > 0) {
        toast.success(`已將 ${syncedRecords} 筆地下室離線點名紀錄同步至雲端！`);
      } else if (remainingBatches === 0) {
        toast.info('所有離線點名紀錄皆已同步完成。');
      } else {
        toast.warning('同步暫未完成，請確認網絡穩定後再試。');
      }
    } finally {
      setIsSyncingQueue(false);
    }
  };

  // 找出所選日期的所有排定訓練
  const matchingSchedules = useMemo(
    () => schedules.filter((s) => s.date === selectedDate),
    [schedules, selectedDate]
  );

  const activeSchedule = useMemo(() => {
    if (matchingSchedules.length === 0) return null;
    if (selectedSessionId !== 'AUTO') {
      return matchingSchedules.find((s) => s.id === selectedSessionId) || matchingSchedules[0];
    }
    if (attendanceClassFilter && attendanceClassFilter !== 'ALL') {
      const byFilter = matchingSchedules.find((s) => s.trainingClass === attendanceClassFilter);
      if (byFilter) return byFilter;
    }
    return matchingSchedules[0];
  }, [matchingSchedules, selectedSessionId, attendanceClassFilter]);

  const effectiveTrainingClass = activeSchedule?.trainingClass
    || (attendanceClassFilter !== 'ALL' ? attendanceClassFilter : '一般練習');
  const effectiveLocation = activeSchedule?.location || '學校壁球場';

  // 建立學生於所選日期 + 班別的已儲存點名紀錄索引（合併雲端 + 地下室離線暫存佇列）
  const existingLogByStudent = useMemo(() => {
    const map = {};
    attendanceLogs.forEach((log) => {
      if (log.date === selectedDate && log.trainingClass === effectiveTrainingClass) {
        map[log.studentId] = log;
      }
    });
    const queuedForSession = buildQueuedLogLookup(offlineQueue, selectedDate, effectiveTrainingClass);
    Object.entries(queuedForSession).forEach(([sid, entry]) => {
      map[sid] = entry;
    });
    return map;
  }, [attendanceLogs, offlineQueue, selectedDate, effectiveTrainingClass]);

  // Tremor 風格：建立每位隊員最近 8 次已記錄訓練的出席狀態條索引（由舊至新排列）
  const recentTrackerByStudent = useMemo(() => {
    const map = {};
    (attendanceLogs || []).forEach((log) => {
      if (!log?.studentId || !log?.date) return;
      if (!map[log.studentId]) map[log.studentId] = [];
      map[log.studentId].push({
        date: log.date,
        status: log.status || 'present',
        trainingClass: log.trainingClass || '',
      });
    });
    Object.keys(map).forEach((sid) => {
      map[sid] = map[sid]
        .sort((a, b) => a.date.localeCompare(b.date))
        .slice(-8);
    });
    return map;
  }, [attendanceLogs]);

  // 取得該場次學員預先提交的 RSVP 狀態（由 studentId 對應）
  const rsvpByStudentId = useMemo(() => {
    const map = {};
    if (activeSchedule?.rsvps && typeof activeSchedule.rsvps === 'object') {
      Object.values(activeSchedule.rsvps).forEach((entry) => {
        if (entry?.studentId) map[entry.studentId] = entry;
      });
    }
    return map;
  }, [activeSchedule]);

  const visibleStudents = useMemo(() => {
    const sorted = [...students].sort(
      (a, b) => (a.class || '').localeCompare(b.class || '') || (a.classNo || '').localeCompare(b.classNo || '')
    );
    return sorted.filter((s) => {
      const matchClass = attendanceClassFilter === 'ALL' || isStudentInTrainingClass(s, attendanceClassFilter);
      const q = searchQuery.trim().toLowerCase();
      const matchSearch = !q
        || (s.name || '').toLowerCase().includes(q)
        || (s.class || '').toLowerCase().includes(q);
      return matchClass && matchSearch;
    });
  }, [students, attendanceClassFilter, searchQuery]);

  const setStudentPendingStatus = (studentId, status) => {
    setPendingMap((prev) => {
      const next = { ...prev };
      if (next[studentId] === status) {
        delete next[studentId];
      } else {
        next[studentId] = status;
      }
      return next;
    });
  };

  const handleSelectAllPresent = () => {
    const next = { ...pendingMap };
    let added = 0;
    visibleStudents.forEach((s) => {
      if (!existingLogByStudent[s.id] && !next[s.id]) {
        const rsvp = rsvpByStudentId[s.id];
        next[s.id] = rsvp?.status === 'excused' ? 'excused' : 'present';
        added++;
      }
    });
    if (added === 0) {
      toast.info('目前列表學員皆已點名或已在待存清單中。');
      return;
    }
    setPendingMap(next);
    toast.info(`已將 ${added} 名學員標記至待存清單（已預先請假者自動標為請假）`);
  };

  const handleDeleteExistingLog = async (log, studentName, e) => {
    e.stopPropagation();
    const ok = await confirmDialog({
      title: '撤銷已儲存點名',
      message: `確定要撤銷 ${studentName} 於 ${selectedDate}（${effectiveTrainingClass}）的點名紀錄嗎？`,
      confirmText: '撤銷紀錄',
      danger: true,
    });
    if (!ok) return;
    try {
      await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'attendance_logs', log.id));
      toast.success(`已撤銷 ${studentName} 的點名紀錄`);
    } catch (err) {
      console.error('Failed to delete attendance log:', err);
      toast.error('撤銷失敗，請檢查網絡連線。');
    }
  };

  const handleSaveAttendance = async () => {
    const entries = Object.entries(pendingMap);
    if (entries.length === 0) {
      toast.warning('沒有需要儲存的點名記錄。');
      return;
    }

    setIsSaving(true);
    const preparedEntries = entries
      .map(([studentId, status]) => {
        const student = students.find((s) => s.id === studentId);
        if (!student) return null;
        const existing = existingLogByStudent[studentId];
        return {
          studentId: student.id,
          name: student.name,
          class: student.class || '',
          classNo: student.classNo ?? '',
          status,
          existingLogId: existing && !existing.offlineQueued ? existing.id : null,
        };
      })
      .filter(Boolean);

    // 若處於地下室無訊號離線狀態，直接秒存至本機離線佇列，恢復訊號後自動上傳
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      const nextQueue = enqueueOfflineAttendanceBatch({
        appId,
        date: selectedDate,
        trainingClass: effectiveTrainingClass,
        location: effectiveLocation,
        entries: preparedEntries,
      });
      setOfflineQueue(nextQueue);
      setPendingMap({});
      setIsSaving(false);
      toast.info(`已離線暫存 ${preparedEntries.length} 筆點名紀錄！離開地下室恢復訊號後會自動同步至雲端。`);
      return;
    }

    try {
      const batch = writeBatch(db);
      const colRef = collection(db, 'artifacts', appId, 'public', 'data', 'attendance_logs');

      preparedEntries.forEach((entry) => {
        const targetRef = entry.existingLogId ? doc(colRef, entry.existingLogId) : doc(colRef);
        batch.set(targetRef, {
          studentId: entry.studentId,
          name: entry.name,
          class: entry.class,
          classNo: entry.classNo,
          status: entry.status, // 'present' | 'late' | 'excused'
          trainingClass: effectiveTrainingClass,
          date: selectedDate,
          location: effectiveLocation,
          timestamp: serverTimestamp(),
        });
      });

      // 5 秒逾時保護：若地下室訊號極弱導致連線卡住，自動無縫轉存至離線佇列
      await Promise.race([
        batch.commit(),
        new Promise((_, reject) => setTimeout(() => reject(new Error('OFFLINE_TIMEOUT')), 5000)),
      ]);
      toast.success(`成功儲存 ${preparedEntries.length} 筆（${selectedDate} ${effectiveTrainingClass}）點名紀錄！`);
      setPendingMap({});
    } catch (err) {
      console.warn('Batch attendance save fell back to offline queue:', err);
      const nextQueue = enqueueOfflineAttendanceBatch({
        appId,
        date: selectedDate,
        trainingClass: effectiveTrainingClass,
        location: effectiveLocation,
        entries: preparedEntries,
      });
      setOfflineQueue(nextQueue);
      setPendingMap({});
      toast.info(`網絡訊號不穩，已安全轉存 ${preparedEntries.length} 筆點名至本機離線佇列，稍後自動同步！`);
    } finally {
      setIsSaving(false);
    }
  };

  const handleExportMatrixCSV = () => {
    const targetClass = attendanceClassFilter;
    if (!targetClass || targetClass === 'ALL') {
      toast.warning('請先從下方篩選器選擇一個特定班別再匯出報表。');
      return;
    }
    const classStudents = students.filter((s) => isStudentInTrainingClass(s, targetClass));
    if (classStudents.length === 0) {
      toast.info(`「${targetClass}」沒有找到任何學員。`);
      return;
    }
    const classLogs = attendanceLogs.filter((l) => l.trainingClass === targetClass);
    const uniqueDates = [...new Set(classLogs.map((l) => l.date))].sort((a, b) => a.localeCompare(b));
    if (uniqueDates.length === 0) {
      toast.info(`「${targetClass}」沒有任何點名記錄可供匯出。`);
      return;
    }

    const scheduleInfo = schedules.find((s) => s.trainingClass === targetClass) || {};
    let csvContent = '\uFEFF';
    csvContent += `${sanitizeCsvCell(targetClass)},,${sanitizeCsvCell(scheduleInfo.day || ' ')},${sanitizeCsvCell(scheduleInfo.time || ' ')}${','.repeat(uniqueDates.length + 2)}\n`;
    csvContent += `${sanitizeCsvCell(scheduleInfo.location || ' ')},,,,${uniqueDates.map(sanitizeCsvCell).join(',')},出席次數,出席率\n`;

    [...classStudents]
      .sort((a, b) => (a.class || '').localeCompare(b.class || '') || (a.classNo || '').localeCompare(b.classNo || ''))
      .forEach((student) => {
        let attendedCount = 0;
        const dateCells = uniqueDates.map((date) => {
          const log = classLogs.find((l) => l.studentId === student.id && l.date === date);
          if (!log) return '';
          const st = log.status || 'present';
          if (st === 'present' || st === 'late') attendedCount++;
          return STATUS_META[st]?.short || 'v';
        });
        const rate = uniqueDates.length > 0 ? `${Math.round((attendedCount / uniqueDates.length) * 100)}%` : '0%';
        const row = [
          sanitizeCsvCell(student.class),
          sanitizeCsvCell(student.classNo),
          sanitizeCsvCell(student.name),
          sanitizeCsvCell(student.phone || ''),
          ...dateCells,
          String(attendedCount),
          rate,
        ];
        csvContent += row.join(',') + '\n';
      });

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${targetClass}_點名總表_${todayStr}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast.success(`已匯出「${targetClass}」點名總表（v=出席, L=遲到, E=請假）！`);
  };

  const handleCopyAttendanceWhatsApp = async () => {
    const classStudents = students
      .filter((s) => attendanceClassFilter === 'ALL' || isStudentInTrainingClass(s, attendanceClassFilter))
      .sort((a, b) => (a.class || '').localeCompare(b.class || '') || (a.classNo || '').localeCompare(b.classNo || ''));

    if (classStudents.length === 0) {
      toast.info('目前班別篩選下沒有學員可產生點名總結。');
      return;
    }

    const presentNames = [];
    const lateNames = [];
    const excusedNames = [];
    const absentNames = [];

    classStudents.forEach((s) => {
      const st = pendingMap[s.id] || existingLogByStudent[s.id]?.status || '';
      const label = s.class ? `${s.name}(${s.class})` : s.name;
      if (st === 'present') presentNames.push(label);
      else if (st === 'late') lateNames.push(label);
      else if (st === 'excused') excusedNames.push(label);
      else absentNames.push(label);
    });

    const lines = [
      `📋 壁球隊點名總結｜${effectiveTrainingClass}`,
      `🗓 日期：${selectedDate}｜📍 ${effectiveLocation}`,
      `👥 應到 ${classStudents.length} 人｜實到 ${presentNames.length + lateNames.length} 人（出席 ${presentNames.length}、遲到 ${lateNames.length}、請假 ${excusedNames.length}、未到 ${absentNames.length}）`,
      '',
    ];
    if (presentNames.length > 0) lines.push(`✅ 出席 (${presentNames.length})：${presentNames.join('、')}`);
    if (lateNames.length > 0) lines.push(`⏰ 遲到 (${lateNames.length})：${lateNames.join('、')}`);
    if (excusedNames.length > 0) lines.push(`📝 請假 (${excusedNames.length})：${excusedNames.join('、')}`);
    if (absentNames.length > 0) lines.push(`❌ 未到 (${absentNames.length})：${absentNames.join('、')}`);

    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      toast.success('已複製今日點名總結，可直接貼到 WhatsApp 群組！');
    } catch {
      toast.error('瀏覽器無法自動複製，請確認網站權限後重試。');
    }
  };

  const pendingCount = Object.keys(pendingMap).length;

  return (
    <div className="space-y-6 sm:space-y-8 animate-in fade-in slide-in-from-bottom-6 duration-500 font-bold">
      {/* 地下室離線模式 / 待同步點名狀態條 */}
      {(isOffline || totalQueuedRecords > 0) && (
        <div
          className={`p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs ${
            isOffline
              ? 'bg-amber-50 border-amber-200 text-amber-900'
              : 'bg-blue-50 border-blue-200 text-blue-900'
          }`}
        >
          <div className="flex items-start gap-3">
            <div className={`p-2 rounded-xl shrink-0 ${isOffline ? 'bg-amber-100 text-amber-700' : 'bg-blue-100 text-blue-700'}`}>
              {isOffline ? <WifiOff size={18} /> : <CloudUpload size={18} />}
            </div>
            <div>
              <h4 className="text-sm font-black">
                {isOffline
                  ? '地下室離線點名模式已啟動 — 可照常點名，資料自動安全暫存本機'
                  : `偵測到 ${totalQueuedRecords} 筆離線點名待同步至雲端`}
              </h4>
              <p className="text-xs font-medium opacity-80 mt-0.5">
                {isOffline
                  ? `目前已暫存 ${totalQueuedRecords} 筆離線點名，離開球場恢復訊號後會自動同步。`
                  : '網絡已恢復，點擊右側按鈕或稍候系統自動完成雲端同步。'}
              </p>
            </div>
          </div>
          {totalQueuedRecords > 0 && (
            <button
              type="button"
              onClick={handleManualSyncOffline}
              disabled={isSyncingQueue || isOffline}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black shrink-0 disabled:opacity-50 transition-colors"
            >
              {isSyncingQueue ? <Loader2 size={14} className="animate-spin" /> : <CloudUpload size={14} />}
              {isOffline ? '等待恢復訊號' : `立即同步 (${totalQueuedRecords})`}
            </button>
          )}
        </div>
      )}

      {/* 頂部日程與日期選擇看板 */}
      <div className={`p-6 sm:p-8 rounded-2xl text-white flex flex-col lg:flex-row justify-between items-start lg:items-center gap-6 shadow-sm border relative overflow-hidden transition-all ${activeSchedule ? 'bg-slate-900 border-slate-800' : 'bg-slate-800 border-slate-700'}`}>
        <div className="absolute -right-20 -bottom-20 opacity-10 rotate-12 pointer-events-none">
          <ClipboardCheck size={280} />
        </div>
        <div className="relative z-10 space-y-3 w-full lg:w-auto">
          <div className="flex flex-wrap items-center gap-3">
            <h3 className="text-2xl sm:text-4xl font-black flex items-center gap-3">
              球場快速點名 <Clock size={28} />
            </h3>
            <span className="text-xs bg-white/20 px-3 py-1 rounded-full border border-white/30">v2.0 支援補點與請假</span>
          </div>
          <div className="flex flex-wrap gap-2 sm:gap-3">
            {activeSchedule ? (
              <>
                <div className="bg-white/20 backdrop-blur-md px-4 py-1.5 rounded-full border border-white/10 flex items-center gap-2 text-xs sm:text-sm">
                  <Star size={14} className="text-yellow-300 fill-yellow-300" />
                  <span>班別：{activeSchedule.trainingClass}</span>
                </div>
                <div className="bg-white/20 backdrop-blur-md px-4 py-1.5 rounded-full border border-white/10 flex items-center gap-2 text-xs sm:text-sm">
                  <MapPin size={14} />
                  <span>{activeSchedule.location}</span>
                </div>
              </>
            ) : (
              <div className="bg-slate-700/60 backdrop-blur-md px-4 py-1.5 rounded-full border border-white/10 flex items-center gap-2 text-xs sm:text-sm text-slate-200">
                <Info size={14} />
                <span>該日無排定課表，將以「{effectiveTrainingClass}」記錄點名</span>
              </div>
            )}
          </div>
        </div>

        {/* 日期與場次切換器（支援補點過去日期） */}
        <div className="relative z-10 bg-white/10 p-4 sm:p-5 rounded-2xl sm:rounded-3xl backdrop-blur-md border border-white/15 w-full lg:w-auto flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <div>
            <label className="text-[10px] uppercase tracking-widest text-blue-100 block mb-1 flex items-center gap-1">
              <CalendarIcon size={12} /> 點名日期（可補點）
            </label>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => {
                setSelectedDate(e.target.value);
                setSelectedSessionId('AUTO');
                setPendingMap({});
              }}
              className="bg-white text-slate-800 rounded-xl px-3.5 py-2 text-sm font-black outline-none w-full"
            />
          </div>
          {matchingSchedules.length > 1 && (
            <div>
              <label className="text-[10px] uppercase tracking-widest text-blue-100 block mb-1">當日場次</label>
              <select
                value={activeSchedule?.id || ''}
                onChange={(e) => {
                  setSelectedSessionId(e.target.value);
                  setPendingMap({});
                }}
                className="bg-white text-slate-800 rounded-xl px-3.5 py-2 text-sm font-black outline-none w-full"
              >
                {matchingSchedules.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.trainingClass} ({s.time || '未定'})
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </div>

      {/* 懸浮儲存按鈕 */}
      {pendingCount > 0 && (
        <div className="fixed bottom-5 right-5 left-5 sm:left-auto sm:bottom-8 sm:right-8 z-50 animate-in fade-in slide-in-from-bottom-5 duration-300">
          <button
            onClick={handleSaveAttendance}
            disabled={isSaving}
            className="w-full sm:w-auto flex items-center justify-center gap-3.5 px-6 sm:px-7 py-3.5 sm:py-4 bg-[#0B1B3A] text-white rounded-2xl shadow-2xl shadow-slate-900/25 hover:bg-[#132954] transition-all active:scale-95 disabled:opacity-50"
          >
            {isSaving ? <Loader2 size={22} className="animate-spin text-[#F3D98B]" /> : <Save size={22} className="text-[#F3D98B]" />}
            <div className="text-left">
              <span className="text-base sm:text-lg font-bold block">儲存點名紀錄 ({pendingCount} 人)</span>
              <span className="block text-[11px] text-slate-300">{selectedDate} • {effectiveTrainingClass}</span>
            </div>
          </button>
        </div>
      )}

      {/* 工具與報表匯出列 */}
      <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200/80 shadow-[0_1px_3px_rgba(11,27,58,0.04)] flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-slate-100 text-[#0B1B3A] rounded-xl shrink-0"><FileBarChart size={20} /></div>
          <div>
            <h4 className="font-bold text-[#0B1B3A] text-sm sm:text-base">出席率報表與快捷操作</h4>
            <p className="text-xs text-slate-500 font-normal">支援出席 (v)、遲到 (L)、請假 (E) 統計，每張卡附近期 8 節出席狀態條</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={handleSelectAllPresent}
            className="flex-1 sm:flex-none px-3.5 py-2 bg-[#0B1B3A] text-white hover:bg-[#132954] rounded-xl text-xs font-semibold transition-colors flex items-center justify-center gap-1.5"
          >
            <CheckSquare size={14} className="text-[#F3D98B]" /> 全選未點名
          </button>
          {pendingCount > 0 && (
            <button
              onClick={() => setPendingMap({})}
              className="px-3.5 py-2 bg-white border border-slate-200 text-slate-600 hover:bg-slate-50 rounded-xl text-xs font-semibold transition-colors flex items-center justify-center gap-1.5"
            >
              <RotateCcw size={14} /> 清空待存
            </button>
          )}
          <button
            onClick={handleCopyAttendanceWhatsApp}
            className="flex-1 sm:flex-none px-3.5 py-2 bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 hover:text-[#0B1B3A] rounded-xl text-xs font-semibold transition-colors flex items-center justify-center gap-1.5"
            title="一鍵複製今日出席／遲到／請假／未到名單，直接貼到 WhatsApp"
          >
            <Copy size={14} className="text-emerald-600" /> 複製 WhatsApp 總結
          </button>
          <button
            onClick={handleExportMatrixCSV}
            className="flex-1 sm:flex-none px-4 py-2 bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 hover:text-[#0B1B3A] rounded-xl text-xs font-semibold transition-colors flex items-center justify-center gap-1.5"
          >
            <Download size={14} className="text-slate-500" /> 匯出班級總表 CSV
          </button>
        </div>
      </div>

      {/* 班別過濾、搜尋與視角切換 */}
      <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/80 shadow-[0_1px_3px_rgba(11,27,58,0.04)] space-y-4">
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-4">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            <Filter size={16} className="text-slate-400 shrink-0 mr-1" />
            {uniqueTrainingClasses.map((cls) => (
              <button
                key={cls}
                onClick={() => setAttendanceClassFilter(cls)}
                className={`px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors ${
                  attendanceClassFilter === cls
                    ? 'bg-[#0B1B3A] text-white shadow-2xs'
                    : 'bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200/80'
                }`}
              >
                {cls === 'ALL' ? '全部學員' : cls}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2.5">
            <div className="relative flex-1 lg:w-60">
              <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="搜尋姓名或班別..."
                className="w-full pl-9 pr-4 py-2 bg-white border border-slate-200 rounded-xl text-xs sm:text-sm font-medium outline-none focus:border-[#0B1B3A] focus:ring-2 focus:ring-[#0B1B3A]/15 transition-colors"
              />
            </div>
            <div className="flex bg-slate-100 p-1 rounded-xl border border-slate-200/70 shrink-0">
              <button
                onClick={() => setViewMode('grid')}
                className={`p-1.5 rounded-lg transition-colors ${viewMode === 'grid' ? 'bg-white text-[#0B1B3A] shadow-2xs' : 'text-slate-400 hover:text-slate-700'}`}
                title="網格模式"
              >
                <LayoutGrid size={17} />
              </button>
              <button
                onClick={() => setViewMode('list')}
                className={`p-1.5 rounded-lg transition-colors ${viewMode === 'list' ? 'bg-white text-[#0B1B3A] shadow-2xs' : 'text-slate-400 hover:text-slate-700'}`}
                title="列表模式"
              >
                <List size={17} />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* 學生點名區 */}
      {visibleStudents.length > 0 ? (
        viewMode === 'grid' ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-4 sm:gap-6 animate-in fade-in">
            {visibleStudents.map((s) => {
              const savedLog = existingLogByStudent[s.id];
              const savedStatus = savedLog ? (savedLog.status || 'present') : null;
              const pendingStatus = pendingMap[s.id] || null;
              const currentStatus = pendingStatus || savedStatus;
              const meta = currentStatus ? STATUS_META[currentStatus] || STATUS_META.present : null;
              const rsvp = rsvpByStudentId[s.id];

              return (
                <div
                  key={s.id}
                  onClick={() => setStudentPendingStatus(s.id, 'present')}
                  className={`group p-4 sm:p-6 rounded-3xl border transition-all flex flex-col items-center text-center relative overflow-hidden cursor-pointer select-none ${
                    pendingStatus
                      ? 'border-blue-500 shadow-xl ring-2 ring-blue-200 bg-white'
                      : savedLog
                      ? `${meta.softBg}`
                      : 'bg-white border-slate-100 hover:border-blue-400 hover:shadow-md'
                  }`}
                >
                  {savedLog && !pendingStatus && (
                    <button
                      type="button"
                      onClick={(e) => handleDeleteExistingLog(savedLog, s.name, e)}
                      className="absolute top-3 left-3 p-1.5 rounded-full bg-white/80 text-slate-400 hover:text-rose-600 hover:bg-white shadow-sm transition-colors"
                      title="撤銷此筆已存點名"
                    >
                      <Trash2 size={13} />
                    </button>
                  )}

                  {rsvp && (
                    <div
                      className={`mb-2 px-2.5 py-0.5 rounded-full text-[10px] font-black flex items-center gap-1 ${
                        rsvp.status === 'excused' ? 'bg-purple-100 text-purple-700' : 'bg-blue-50 text-blue-600'
                      }`}
                      title={rsvp.reason ? `原因：${rsvp.reason}` : undefined}
                    >
                      <AlertCircle size={11} />
                      {rsvp.status === 'excused' ? `預先請假${rsvp.reason ? ` (${rsvp.reason})` : ''}` : '已報名出席'}
                    </div>
                  )}

                  <div
                    className={`w-14 h-14 sm:w-16 sm:h-16 rounded-2xl flex items-center justify-center text-2xl mb-3 transition-all font-black uppercase ${
                      meta ? `${meta.bg} text-white` : 'bg-slate-50 text-slate-400 border border-slate-100 group-hover:bg-blue-50 group-hover:text-blue-600'
                    }`}
                  >
                    {s.name?.[0]}
                  </div>
                  <p className="font-bold text-base text-[#0B1B3A] truncate max-w-full">{s.name}</p>
                  <p className="text-[10px] text-slate-400 uppercase font-semibold tracking-wider">{s.class} ({s.classNo})</p>
                  {s.squashClass && (
                    <span className="mt-1 text-[10px] text-slate-500 font-medium truncate max-w-full px-2">{s.squashClass}</span>
                  )}

                  {/* Tremor 風格：近期 8 節出席狀態條 */}
                  {(recentTrackerByStudent[s.id]?.length || 0) > 0 && (
                    <div className="w-full mt-2.5 px-1" onClick={(e) => e.stopPropagation()} title="近期訓練出席走勢（左舊右新）">
                      <div className="flex items-center gap-1 justify-center">
                        {recentTrackerByStudent[s.id].map((rec, idx) => {
                          const barColor =
                            rec.status === 'late'
                              ? 'bg-amber-400'
                              : rec.status === 'excused'
                              ? 'bg-purple-400'
                              : 'bg-emerald-500';
                          const statusLabel = STATUS_META[rec.status]?.label || '出席';
                          return (
                            <span
                              key={`${rec.date}-${idx}`}
                              className={`h-2.5 flex-1 max-w-[14px] rounded-[3px] ${barColor}`}
                              title={`${rec.date}（${rec.trainingClass || '訓練'}）：${statusLabel}`}
                            />
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* 三態快捷按鈕 */}
                  <div className="grid grid-cols-3 gap-1 w-full mt-4 pt-3 border-t border-slate-100" onClick={(e) => e.stopPropagation()}>
                    {Object.entries(STATUS_META).map(([key, info]) => {
                      const active = currentStatus === key;
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setStudentPendingStatus(s.id, key)}
                          className={`py-1.5 rounded-lg text-[10px] font-black transition-all ${
                            active ? `${info.bg} text-white shadow-sm` : 'bg-slate-50 text-slate-500 hover:bg-slate-100'
                          }`}
                        >
                          {info.label}
                        </button>
                      );
                    })}
                  </div>

                  {pendingStatus && (
                    <div className="mt-2 text-[10px] font-black text-blue-600">● 待儲存（{STATUS_META[pendingStatus].label}）</div>
                  )}
                  {!pendingStatus && savedLog && (
                    <div className="mt-2 text-[10px] font-black opacity-80 flex items-center gap-1">
                      <CheckCircle2 size={12} /> 已記錄：{meta.label}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="flex flex-col gap-2.5 animate-in fade-in">
            {visibleStudents.map((s) => {
              const savedLog = existingLogByStudent[s.id];
              const savedStatus = savedLog ? (savedLog.status || 'present') : null;
              const pendingStatus = pendingMap[s.id] || null;
              const currentStatus = pendingStatus || savedStatus;
              const meta = currentStatus ? STATUS_META[currentStatus] || STATUS_META.present : null;
              const rsvp = rsvpByStudentId[s.id];

              return (
                <div
                  key={s.id}
                  className={`w-full p-3.5 sm:p-4 rounded-2xl border transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    pendingStatus
                      ? 'border-blue-500 ring-2 ring-blue-100 bg-white'
                      : savedLog
                      ? `${meta.softBg}`
                      : 'bg-white border-slate-100'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center text-base font-black uppercase shrink-0 ${
                        meta ? `${meta.bg} text-white` : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      {s.name?.[0]}
                    </div>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="font-black text-base text-slate-800">{s.name}</p>
                        {rsvp && (
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${rsvp.status === 'excused' ? 'bg-purple-100 text-purple-700' : 'bg-blue-50 text-blue-600'}`}>
                            {rsvp.status === 'excused' ? `預先請假${rsvp.reason ? `：${rsvp.reason}` : ''}` : '已報名出席'}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 font-medium">
                        {s.class} ({s.classNo}) {s.squashClass ? `• ${s.squashClass}` : ''}
                      </p>
                      {(recentTrackerByStudent[s.id]?.length || 0) > 0 && (
                        <div className="flex items-center gap-1 mt-1.5" title="近期訓練出席走勢（左舊右新）">
                          <span className="text-[10px] text-slate-400 mr-1">近期</span>
                          {recentTrackerByStudent[s.id].map((rec, idx) => {
                            const barColor =
                              rec.status === 'late'
                                ? 'bg-amber-400'
                                : rec.status === 'excused'
                                ? 'bg-purple-400'
                                : 'bg-emerald-500';
                            const statusLabel = STATUS_META[rec.status]?.label || '出席';
                            return (
                              <span
                                key={`${rec.date}-${idx}`}
                                className={`h-2.5 w-2 rounded-[2px] ${barColor}`}
                                title={`${rec.date}（${rec.trainingClass || '訓練'}）：${statusLabel}`}
                              />
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 self-end sm:self-center">
                    {Object.entries(STATUS_META).map(([key, info]) => {
                      const active = currentStatus === key;
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setStudentPendingStatus(s.id, key)}
                          className={`px-3.5 py-2 rounded-xl text-xs font-black transition-all ${
                            active ? `${info.bg} text-white shadow-sm` : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                          }`}
                        >
                          {info.label}
                        </button>
                      );
                    })}
                    {savedLog && !pendingStatus && (
                      <button
                        type="button"
                        onClick={(e) => handleDeleteExistingLog(savedLog, s.name, e)}
                        className="p-2 text-slate-400 hover:text-rose-600 rounded-xl hover:bg-white transition-colors"
                        title="撤銷已存紀錄"
                      >
                        <Trash2 size={16} />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : (
        <div className="py-16 text-center text-slate-400 font-bold bg-white rounded-3xl border border-dashed">
          找不到符合條件的學員資料
        </div>
      )}
    </div>
  );
}
