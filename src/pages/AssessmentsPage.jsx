// src/pages/AssessmentsPage.jsx (Version 4.3 - Form Optimization)

import React, { useState, useEffect, useMemo } from 'react';
import { Activity, Save, Zap, Dumbbell, BookOpen, Clock, History, Trophy, Plus, Trash2, Loader2, Users } from 'lucide-react';
import { collection, onSnapshot, addDoc, deleteDoc, doc, writeBatch, serverTimestamp } from 'firebase/firestore';
import { PageHeader, Card, PrimaryButton } from '../components/ui.jsx';
import { useFeedback } from '../context/FeedbackContext';
import { getHkTodayStr } from '../utils/helpers';
import { parseSquashClasses, isStudentInTrainingClass } from '../features/classes/model';
import {
    FITNESS_BENCHMARKS,
    getBenchmarkById,
    isBetterResult,
    buildBenchmarkLeaderboard,
} from '../features/fitness/benchmarks';

const createEmptyAssessment = () => ({
    studentId: '',
    date: getHkTodayStr(),
    situps: '',
    shuttleRun: '',
    enduranceRun: '',
    gripStrength: '',
    flexibility: '',
    fhDrive: '',
    bhDrive: '',
    fhVolley: '',
    bhVolley: '',
    notes: '',
    rankT1: '',
    rankT2: '',
    rankT3: '',
    hoursT1: '',
    hoursT2: '',
    hoursT3: '',
});

export default function AssessmentsPage({
    students = [],
    assessments,
    db = null,
    appId = '',
}) {
    const { toast } = useFeedback();
    const [newAssessment, setNewAssessment] = useState(createEmptyAssessment);
    const [isUpdating, setIsUpdating] = useState(false);

    const handleSaveAssessment = async () => {
        const {
            studentId, date, notes = '', situps = 0, shuttleRun = 0, enduranceRun = 0,
            gripStrength = 0, flexibility = 0, fhDrive = 0, bhDrive = 0, fhVolley = 0, bhVolley = 0,
            rankT1 = '', rankT2 = '', rankT3 = '', hoursT1 = '', hoursT2 = '', hoursT3 = ''
        } = newAssessment;
        if (!studentId || !date) {
            toast.warning('請選擇學員並填寫評估日期！');
            return;
        }
        setIsUpdating(true);
        try {
            const cleanDataToSave = {
                studentId,
                date,
                notes: notes || '',
                situps: Number(situps) || 0,
                shuttleRun: Number(shuttleRun) || 0,
                enduranceRun: Number(enduranceRun) || 0,
                gripStrength: Number(gripStrength) || 0,
                flexibility: Number(flexibility) || 0,
                fhDrive: Number(fhDrive) || 0,
                bhDrive: Number(bhDrive) || 0,
                fhVolley: Number(fhVolley) || 0,
                bhVolley: Number(bhVolley) || 0,
                rankT1: String(rankT1 || ''),
                rankT2: String(rankT2 || ''),
                rankT3: String(rankT3 || ''),
                hoursT1: String(hoursT1 || ''),
                hoursT2: String(hoursT2 || ''),
                hoursT3: String(hoursT3 || ''),
                timestamp: serverTimestamp(),
            };
            await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'assessments'), cleanDataToSave);
            toast.success('綜合能力評估儲存成功！');
            setNewAssessment(createEmptyAssessment());
        } catch (e) {
            console.error('Failed to save assessment:', e);
            toast.error(`儲存失敗：${e.message}`);
        } finally {
            setIsUpdating(false);
        }
    };
    const [activeTab, setActiveTab] = useState('comprehensive'); // 'comprehensive' | 'fitness' | 'batch'
    const [fitnessRecords, setFitnessRecords] = useState([]);
    const [selectedMetricId, setSelectedMetricId] = useState(FITNESS_BENCHMARKS[0].id);
    const [fitStudentId, setFitStudentId] = useState('');
    const [fitValue, setFitValue] = useState('');
    const [fitDate, setFitDate] = useState(getHkTodayStr());
    const [isSavingFitness, setIsSavingFitness] = useState(false);

    // 全班極速批次打分狀態
    const [batchClassFilter, setBatchClassFilter] = useState('ALL');
    const [batchMode, setBatchMode] = useState('fitness'); // 'fitness' | 'tech4'
    const [batchMetricId, setBatchMetricId] = useState(FITNESS_BENCHMARKS[0].id);
    const [batchDate, setBatchDate] = useState(getHkTodayStr());
    const [batchValues, setBatchValues] = useState({}); // fitness: { [sid]: val }, tech4: { [sid]: { fhDrive, bhDrive, fhVolley, bhVolley } }
    const [isSavingBatch, setIsSavingBatch] = useState(false);

    const availableBatchClasses = useMemo(() => {
        const set = new Set();
        (students || []).forEach((s) => parseSquashClasses(s.squashClass).forEach((c) => set.add(c)));
        return ['ALL', ...Array.from(set).sort((a, b) => a.localeCompare(b))];
    }, [students]);

    const batchStudents = useMemo(() => {
        return [...(students || [])]
            .filter((s) => batchClassFilter === 'ALL' || isStudentInTrainingClass(s, batchClassFilter))
            .sort((a, b) => (a.class || '').localeCompare(b.class || '') || Number(a.classNo || 0) - Number(b.classNo || 0) || (a.name || '').localeCompare(b.name || ''));
    }, [students, batchClassFilter]);

    const batchBenchmark = useMemo(() => getBenchmarkById(batchMetricId), [batchMetricId]);

    const handleSaveBatchScores = async () => {
        if (!db || !appId) return;
        const entries = batchStudents
            .map((s) => ({ student: s, val: batchValues[s.id] }))
            .filter(({ val }) => {
                if (batchMode === 'fitness') {
                    const n = parseFloat(val);
                    return !Number.isNaN(n) && n > 0;
                }
                if (!val || typeof val !== 'object') return false;
                return ['fhDrive', 'bhDrive', 'fhVolley', 'bhVolley'].some((k) => val[k] !== '' && val[k] !== undefined);
            });

        if (entries.length === 0) {
            toast.warning('請至少為一位學員輸入有效成績！');
            return;
        }

        setIsSavingBatch(true);
        try {
            const batch = writeBatch(db);
            let pbCount = 0;

            if (batchMode === 'fitness') {
                const colRef = collection(db, 'artifacts', appId, 'public', 'data', 'fitness_tests');
                entries.forEach(({ student, val }) => {
                    const numVal = parseFloat(val);
                    const prev = fitnessRecords.filter((r) => r.studentId === student.id && r.metricId === batchMetricId);
                    if (prev.length > 0) {
                        const prevBest = prev.reduce(
                            (best, r) => (isBetterResult(batchMetricId, r.value, best) ? Number(r.value) : best),
                            Number(prev[0].value)
                        );
                        if (isBetterResult(batchMetricId, numVal, prevBest)) pbCount += 1;
                    }
                    batch.set(doc(colRef), {
                        studentId: student.id,
                        studentName: student.name || '學員',
                        studentClass: student.class || '',
                        metricId: batchMetricId,
                        value: numVal,
                        date: batchDate,
                        createdAtMs: Date.now(),
                        createdAt: serverTimestamp(),
                    });
                });
            } else {
                const colRef = collection(db, 'artifacts', appId, 'public', 'data', 'assessments');
                entries.forEach(({ student, val }) => {
                    batch.set(doc(colRef), {
                        studentId: student.id,
                        date: batchDate,
                        fhDrive: val.fhDrive ?? '',
                        bhDrive: val.bhDrive ?? '',
                        fhVolley: val.fhVolley ?? '',
                        bhVolley: val.bhVolley ?? '',
                        notes: `全班批次技術評核 (${batchClassFilter === 'ALL' ? '全隊' : batchClassFilter})`,
                        timestamp: serverTimestamp(),
                    });
                });
            }

            await batch.commit();
            setBatchValues({});
            toast.success(
                `⚡ 已一次儲存 ${entries.length} 位學員成績！` +
                (pbCount > 0 ? ` 其中 ${pbCount} 位打破個人最佳紀錄 (New PB)！` : '')
            );
        } catch (err) {
            console.error('Batch save failed:', err);
            toast.error('批次儲存失敗，請檢查網絡連線。');
        } finally {
            setIsSavingBatch(false);
        }
    };

    useEffect(() => {
        if (!db || !appId) return undefined;
        const colRef = collection(db, 'artifacts', appId, 'public', 'data', 'fitness_tests');
        const unsub = onSnapshot(
            colRef,
            (snap) => {
                const list = snap.docs
                    .map((d) => ({ id: d.id, ...d.data() }))
                    .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
                setFitnessRecords(list);
            },
            () => {}
        );
        return () => unsub();
    }, [db, appId]);

    const activeBenchmark = useMemo(() => getBenchmarkById(selectedMetricId), [selectedMetricId]);
    const leaderboard = useMemo(
        () => buildBenchmarkLeaderboard(fitnessRecords, selectedMetricId),
        [fitnessRecords, selectedMetricId]
    );

    const handleAddFitnessRecord = async (e) => {
        e.preventDefault();
        if (!db || !appId) return;
        if (!fitStudentId) return toast.warning('請選擇受測學員！');
        const numVal = parseFloat(fitValue);
        if (Number.isNaN(numVal) || numVal <= 0) return toast.warning('請輸入大於 0 的有效測試數值！');

        const student = students.find((s) => s.id === fitStudentId);
        const prevRecords = fitnessRecords.filter((r) => r.studentId === fitStudentId && r.metricId === selectedMetricId);
        const prevBest = prevRecords.length > 0
            ? prevRecords.reduce((best, r) => (isBetterResult(selectedMetricId, r.value, best) ? Number(r.value) : best), Number(prevRecords[0].value))
            : null;
        const isNewPb = prevBest === null || isBetterResult(selectedMetricId, numVal, prevBest);

        setIsSavingFitness(true);
        try {
            await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'fitness_tests'), {
                studentId: fitStudentId,
                studentName: student?.name || '學員',
                studentClass: student?.class || '',
                metricId: selectedMetricId,
                value: numVal,
                date: fitDate,
                createdAtMs: Date.now(),
                createdAt: serverTimestamp(),
            });
            if (isNewPb && prevBest !== null) {
                toast.success(`🎉 破紀錄 New PB！${student?.name} 在「${activeBenchmark.shortLabel}」創下 ${numVal} ${activeBenchmark.unit}！`);
            } else {
                toast.success(`已登錄 ${student?.name} 的「${activeBenchmark.shortLabel}」成績：${numVal} ${activeBenchmark.unit}`);
            }
            setFitValue('');
        } catch (err) {
            console.error('Save fitness test failed:', err);
            toast.error('儲存失敗，請檢查網絡連線。');
        } finally {
            setIsSavingFitness(false);
        }
    };

    const handleDeleteFitnessRecord = async (recordId) => {
        if (!db || !appId) return;
        try {
            await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'fitness_tests', recordId));
            toast.success('已刪除該筆體能紀錄。');
        } catch {
            toast.error('刪除失敗。');
        }
    };

    // 處理欄位輸入變更
    const handleChange = (field, value) => {
        setNewAssessment(prev => ({
            ...prev,
            [field]: value
        }));
    };

    // 核心邏輯：當選擇學生時，自動載入上一次的數據
    const handleStudentChange = (e) => {
        const selectedId = e.target.value;
        const today = getHkTodayStr();

        if (!selectedId) {
            setNewAssessment({ studentId: '', date: today });
            return;
        }

        const studentHistory = (assessments || [])
            .filter(a => a.studentId === selectedId)
            .sort((a, b) => {
                const dateCompare = b.date.localeCompare(a.date);
                if (dateCompare === 0) {
                    const timeA = a.timestamp?.seconds || 0;
                    const timeB = b.timestamp?.seconds || 0;
                    return timeB - timeA;
                }
                return dateCompare;
            });

        if (studentHistory.length > 0) {
            const lastRecord = studentHistory[0];
            const { id, ...cleanRecord } = lastRecord;
            setNewAssessment({ ...cleanRecord, date: today, notes: '' });
        } else {
            setNewAssessment({
                studentId: selectedId, date: today,
                situps: '', shuttleRun: '', enduranceRun: '', gripStrength: '', flexibility: '',
                fhDrive: '', bhDrive: '', fhVolley: '', bhVolley: '',
                rankT1: '', rankT2: '', rankT3: '', hoursT1: '', hoursT2: '', hoursT3: '', notes: ''
            });
        }
    };

    return (
        <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-700 font-bold max-w-5xl mx-auto">
            
            <PageHeader 
                title="綜合能力與體能基準" 
                subtitle="定期紀錄學員綜合技術評估與壁球專項體能 PB（個人最佳紀錄）" 
                icon={Activity} 
                actions={
                    <div className="flex bg-slate-100 p-1 rounded-xl border border-slate-200">
                        <button
                            type="button"
                            onClick={() => setActiveTab('comprehensive')}
                            className={`px-3.5 py-2 rounded-lg text-xs font-black transition-all ${
                                activeTab === 'comprehensive' ? 'bg-slate-900 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
                            }`}
                        >
                            綜合能力評估
                        </button>
                        <button
                            type="button"
                            onClick={() => setActiveTab('fitness')}
                            className={`px-3.5 py-2 rounded-lg text-xs font-black flex items-center gap-1.5 transition-all ${
                                activeTab === 'fitness' ? 'bg-blue-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
                            }`}
                        >
                            <Trophy size={13} /> 專項體能與 PB 榜
                        </button>
                        <button
                            type="button"
                            onClick={() => setActiveTab('batch')}
                            className={`px-3.5 py-2 rounded-lg text-xs font-black flex items-center gap-1.5 transition-all ${
                                activeTab === 'batch' ? 'bg-emerald-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
                            }`}
                        >
                            <Zap size={13} /> 全班極速批次打分
                        </button>
                    </div>
                }
            />

            {activeTab === 'batch' ? (
                <Card className="space-y-5">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
                        <div>
                            <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                                <Users size={18} className="text-emerald-600" /> 球場邊「全班一頁過」極速批次打分表
                            </h3>
                            <p className="text-xs text-slate-500 mt-0.5">
                                揀好訓練班同項目，邊吹哨邊填寫全班分數，按一下即可全部寫入資料庫並自動計算破紀錄 (PB)！
                            </p>
                        </div>
                        <button
                            type="button"
                            disabled={isSavingBatch}
                            onClick={handleSaveBatchScores}
                            className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black flex items-center justify-center gap-1.5 shadow-sm disabled:opacity-50 shrink-0"
                        >
                            {isSavingBatch ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                            一鍵儲存全班成績
                        </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                        <div>
                            <label className="text-[11px] font-black text-slate-500 block mb-1">訓練班別</label>
                            <select
                                value={batchClassFilter}
                                onChange={(e) => setBatchClassFilter(e.target.value)}
                                className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold outline-none focus:border-emerald-500"
                            >
                                {availableBatchClasses.map((c) => (
                                    <option key={c} value={c}>{c === 'ALL' ? `全部隊員 (${students.length}人)` : c}</option>
                                ))}
                            </select>
                        </div>
                        <div>
                            <label className="text-[11px] font-black text-slate-500 block mb-1">評核類型</label>
                            <select
                                value={batchMode}
                                onChange={(e) => { setBatchMode(e.target.value); setBatchValues({}); }}
                                className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold outline-none focus:border-emerald-500"
                            >
                                <option value="fitness">專項體能基準（單項極速）</option>
                                <option value="tech4">壁球四項技術（正反手直線／截擊）</option>
                            </select>
                        </div>
                        {batchMode === 'fitness' && (
                            <div>
                                <label className="text-[11px] font-black text-slate-500 block mb-1">體能測驗項目</label>
                                <select
                                    value={batchMetricId}
                                    onChange={(e) => { setBatchMetricId(e.target.value); setBatchValues({}); }}
                                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold outline-none focus:border-emerald-500"
                                >
                                    {FITNESS_BENCHMARKS.map((b) => (
                                        <option key={b.id} value={b.id}>{b.shortLabel} ({b.unit})</option>
                                    ))}
                                </select>
                            </div>
                        )}
                        <div>
                            <label className="text-[11px] font-black text-slate-500 block mb-1">測試日期（香港時區）</label>
                            <input
                                type="date"
                                value={batchDate}
                                onChange={(e) => setBatchDate(e.target.value)}
                                className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold outline-none focus:border-emerald-500"
                            />
                        </div>
                    </div>

                    {batchStudents.length === 0 ? (
                        <div className="py-12 text-center text-xs text-slate-400 bg-slate-50 rounded-2xl border border-dashed border-slate-200">
                            此訓練班暫無在籍隊員。
                        </div>
                    ) : batchMode === 'fitness' ? (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            {batchStudents.map((s) => (
                                <div key={s.id} className="p-3 rounded-2xl bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-3">
                                    <div className="min-w-0">
                                        <div className="text-sm font-black text-slate-800 truncate">{s.name}</div>
                                        <div className="text-[10px] text-slate-400 font-bold">{s.class || '未設班別'} {s.classNo ? `#${s.classNo}` : ''}</div>
                                    </div>
                                    <div className="flex items-center gap-1.5 shrink-0">
                                        <input
                                            type="number"
                                            step="0.1"
                                            placeholder={batchBenchmark.placeholder}
                                            value={batchValues[s.id] ?? ''}
                                            onChange={(e) => setBatchValues((prev) => ({ ...prev, [s.id]: e.target.value }))}
                                            className="w-24 px-3 py-2 bg-white border border-slate-300 rounded-xl text-sm font-mono font-black text-right outline-none focus:border-emerald-500"
                                        />
                                        <span className="text-[11px] text-slate-400 font-bold w-8">{batchBenchmark.unit}</span>
                                    </div>
                                </div>
                            ))}
                        </div>
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="w-full text-left border-collapse text-xs">
                                <thead>
                                    <tr className="border-b border-slate-200 text-[11px] text-slate-500">
                                        <th className="py-2 pr-3">隊員</th>
                                        <th className="py-2 px-1.5 text-center">正手直線 (0-10)</th>
                                        <th className="py-2 px-1.5 text-center">反手直線 (0-10)</th>
                                        <th className="py-2 px-1.5 text-center">正手截擊 (0-7)</th>
                                        <th className="py-2 px-1.5 text-center">反手截擊 (0-7)</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {batchStudents.map((s) => {
                                        const row = batchValues[s.id] || {};
                                        const setCell = (k, v) =>
                                            setBatchValues((prev) => ({ ...prev, [s.id]: { ...(prev[s.id] || {}), [k]: v } }));
                                        return (
                                            <tr key={s.id} className="hover:bg-slate-50/70">
                                                <td className="py-2.5 pr-3 font-black text-slate-800 whitespace-nowrap">
                                                    {s.name} <span className="text-[10px] text-slate-400 font-bold">{s.class}</span>
                                                </td>
                                                {['fhDrive', 'bhDrive', 'fhVolley', 'bhVolley'].map((field) => (
                                                    <td key={field} className="py-2 px-1.5 text-center">
                                                        <input
                                                            type="number"
                                                            min={0}
                                                            max={field.includes('Volley') ? 7 : 10}
                                                            value={row[field] ?? ''}
                                                            onChange={(e) => setCell(field, e.target.value)}
                                                            placeholder="-"
                                                            className="w-16 px-2 py-1.5 bg-white border border-slate-200 rounded-lg text-center font-mono font-black outline-none focus:border-emerald-500"
                                                        />
                                                    </td>
                                                ))}
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    )}
                </Card>
            ) : activeTab === 'fitness' ? (
                <div className="space-y-6">
                    {/* 項目切換列 */}
                    <div className="flex flex-wrap gap-2">
                        {FITNESS_BENCHMARKS.map((b) => (
                            <button
                                key={b.id}
                                type="button"
                                onClick={() => setSelectedMetricId(b.id)}
                                className={`px-3.5 py-2 rounded-xl text-xs font-black border transition-all ${
                                    selectedMetricId === b.id
                                        ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                                }`}
                            >
                                {b.shortLabel} ({b.unit})
                            </button>
                        ))}
                    </div>

                    {/* 快速登錄體能成績 */}
                    <Card className="space-y-4">
                        <div>
                            <h3 className="text-base font-black text-slate-900">{activeBenchmark.label}</h3>
                            <p className="text-xs text-slate-500 mt-0.5">{activeBenchmark.desc}</p>
                        </div>
                        <form onSubmit={handleAddFitnessRecord} className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                            <div className="sm:col-span-4">
                                <label className="text-[11px] font-black text-slate-500 block mb-1">受測學員</label>
                                <select
                                    value={fitStudentId}
                                    onChange={(e) => setFitStudentId(e.target.value)}
                                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none focus:border-blue-500"
                                >
                                    <option value="">請選擇學員...</option>
                                    {[...students]
                                        .sort((a, b) => (a.class || '').localeCompare(b.class || '') || (a.name || '').localeCompare(b.name || ''))
                                        .map((s) => (
                                            <option key={s.id} value={s.id}>
                                                {s.name} {s.class ? `(${s.class})` : ''}
                                            </option>
                                        ))}
                                </select>
                            </div>
                            <div className="sm:col-span-3">
                                <label className="text-[11px] font-black text-slate-500 block mb-1">
                                    成績（{activeBenchmark.unit} · {activeBenchmark.direction === 'lower' ? '越低越快' : '越高越強'}）
                                </label>
                                <input
                                    type="number"
                                    step="0.1"
                                    value={fitValue}
                                    onChange={(e) => setFitValue(e.target.value)}
                                    placeholder={activeBenchmark.placeholder}
                                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-mono font-black text-slate-900 outline-none focus:border-blue-500"
                                />
                            </div>
                            <div className="sm:col-span-3">
                                <label className="text-[11px] font-black text-slate-500 block mb-1">測試日期</label>
                                <input
                                    type="date"
                                    value={fitDate}
                                    onChange={(e) => setFitDate(e.target.value)}
                                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none focus:border-blue-500"
                                />
                            </div>
                            <div className="sm:col-span-2">
                                <button
                                    type="submit"
                                    disabled={isSavingFitness}
                                    className="w-full py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black flex items-center justify-center gap-1.5 disabled:opacity-50"
                                >
                                    {isSavingFitness ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
                                    登錄
                                </button>
                            </div>
                        </form>
                    </Card>

                    {/* 全隊 PB 排行榜 */}
                    <Card className="space-y-4">
                        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                            <h4 className="text-sm font-black text-slate-900 flex items-center gap-2">
                                <Trophy size={16} className="text-amber-500" />
                                {activeBenchmark.shortLabel} 全隊個人最佳 (PB) 排行榜
                            </h4>
                            <span className="text-xs font-bold text-slate-400">共 {leaderboard.length} 位學員有紀錄</span>
                        </div>

                        {leaderboard.length === 0 ? (
                            <div className="py-12 text-center text-xs text-slate-400 font-bold bg-slate-50 rounded-2xl border border-dashed border-slate-200">
                                尚無「{activeBenchmark.shortLabel}」測試紀錄，請由上方輸入第一筆成績！
                            </div>
                        ) : (
                            <div className="divide-y divide-slate-100">
                                {leaderboard.map((row, idx) => {
                                    const improved =
                                        row.attempts > 1 &&
                                        ((activeBenchmark.direction === 'lower' && row.deltaFromFirst < 0) ||
                                            (activeBenchmark.direction === 'higher' && row.deltaFromFirst > 0));
                                    return (
                                        <div key={row.studentId} className="py-3 flex items-center justify-between gap-3">
                                            <div className="flex items-center gap-3 min-w-0">
                                                <div
                                                    className={`w-8 h-8 rounded-xl flex items-center justify-center text-xs font-black shrink-0 ${
                                                        idx === 0
                                                            ? 'bg-amber-400 text-slate-950'
                                                            : idx === 1
                                                            ? 'bg-slate-200 text-slate-800'
                                                            : idx === 2
                                                            ? 'bg-orange-200 text-orange-900'
                                                            : 'bg-slate-100 text-slate-500'
                                                    }`}
                                                >
                                                    #{idx + 1}
                                                </div>
                                                <div className="min-w-0">
                                                    <div className="text-sm font-black text-slate-900 truncate">
                                                        {row.studentName}{' '}
                                                        {row.studentClass && (
                                                            <span className="text-xs font-bold text-slate-400">({row.studentClass})</span>
                                                        )}
                                                    </div>
                                                    <div className="text-[11px] text-slate-400 font-semibold">
                                                        PB 日期：{row.bestDate || '—'} · 累計測試 {row.attempts} 次
                                                    </div>
                                                </div>
                                            </div>
                                            <div className="flex items-center gap-2.5 shrink-0">
                                                {improved && (
                                                    <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[10px] font-black">
                                                        進步 {row.deltaFromFirst > 0 ? `+${row.deltaFromFirst}` : row.deltaFromFirst} {activeBenchmark.unit}
                                                    </span>
                                                )}
                                                <div className="text-right">
                                                    <span className="text-lg font-mono font-black text-blue-600">{row.bestValue}</span>
                                                    <span className="text-xs font-bold text-slate-400 ml-1">{activeBenchmark.unit}</span>
                                                </div>
                                                <button
                                                    type="button"
                                                    onClick={() => handleDeleteFitnessRecord(row.latestRecordId)}
                                                    className="p-1.5 text-slate-300 hover:text-rose-500"
                                                    title="刪除最近一筆紀錄"
                                                >
                                                    <Trash2 size={14} />
                                                </button>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </Card>
                </div>
            ) : (
            <Card className="flex flex-col">
                {/* 頂部選擇區塊 */}
                <div className="mb-8 border-b border-slate-100 pb-6 flex flex-col md:flex-row md:items-end justify-between gap-4 relative">
                    <div className="w-full md:w-1/2 relative">
                        <label className="text-sm font-black text-slate-600 mb-2 block uppercase tracking-widest flex items-center gap-2">
                            1. 選擇受測學員 
                            {newAssessment.studentId && newAssessment.shuttleRun && <span className="text-[10px] bg-emerald-100 text-emerald-600 px-2 py-0.5 rounded-full flex items-center gap-1"><History size={10}/> 已自動載入前次紀錄</span>}
                        </label>
                        <select 
                            value={newAssessment.studentId || ''} 
                            onChange={handleStudentChange}
                            className="w-full bg-blue-50 border border-blue-200 rounded-xl p-4 outline-none focus:border-blue-500 transition-all font-black text-blue-900 appearance-none cursor-pointer text-lg"
                        >
                            <option value="" disabled>請選擇一名球員...</option>
                            {students.sort((a,b) => a.class.localeCompare(b.class)).map(s => (
                                <option key={s.id} value={s.id}>{s.name} ({s.class})</option>
                            ))}
                        </select>
                    </div>
                    <div className="w-full md:w-1/3">
                        <label className="text-sm font-black text-slate-600 mb-2 block uppercase tracking-widest">2. 評測日期</label>
                        <input 
                            type="date" 
                            value={newAssessment.date || new Date().toISOString().split('T')[0]} 
                            onChange={(e) => handleChange('date', e.target.value)}
                            className="w-full bg-slate-50 border border-slate-200 rounded-xl p-4 outline-none focus:border-blue-500 transition-all font-bold text-lg"
                        />
                    </div>
                </div>

                <div className="space-y-8 flex-1">
                    
                    {/* 學業與訓練負荷區塊 */}
                    <div className="bg-indigo-50/50 p-6 md:p-8 rounded-3xl border border-indigo-100 shadow-sm">
                        <div className="flex items-center justify-between border-b border-indigo-200/50 pb-3 mb-5">
                            <h4 className="text-lg font-black text-indigo-800 flex items-center gap-2">
                                <BookOpen className="text-indigo-500"/> 學業排名與訓練負荷
                            </h4>
                            <span className="hidden sm:block text-[10px] bg-indigo-100 text-indigo-600 px-2 py-1 rounded font-bold uppercase tracking-widest">圖表分析專用</span>
                        </div>
                        
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                            <div className="space-y-4">
                                <p className="text-xs font-bold text-indigo-500 bg-indigo-100/50 p-2 rounded-lg">請輸入該學生最近三次學段的「全級排名」</p>
                                <div className="grid grid-cols-3 gap-3">
                                    <div><label className="text-xs font-bold text-slate-500 block mb-1">上學期 (T1)</label><input type="number" placeholder="例: 15" value={newAssessment.rankT1 || ''} onChange={e => handleChange('rankT1', e.target.value)} className="w-full bg-white p-3 rounded-xl border border-slate-200 outline-none font-mono text-lg text-slate-800 focus:border-indigo-500 transition-all shadow-sm" /></div>
                                    <div><label className="text-xs font-bold text-slate-500 block mb-1">下學期 (T2)</label><input type="number" placeholder="例: 12" value={newAssessment.rankT2 || ''} onChange={e => handleChange('rankT2', e.target.value)} className="w-full bg-white p-3 rounded-xl border border-slate-200 outline-none font-mono text-lg text-slate-800 focus:border-indigo-500 transition-all shadow-sm" /></div>
                                    <div><label className="text-xs font-bold text-slate-500 block mb-1">年終大考 (T3)</label><input type="number" placeholder="例: 8" value={newAssessment.rankT3 || ''} onChange={e => handleChange('rankT3', e.target.value)} className="w-full bg-white p-3 rounded-xl border border-slate-200 outline-none font-mono text-lg text-slate-800 focus:border-indigo-500 transition-all shadow-sm" /></div>
                                </div>
                            </div>
                            <div className="space-y-4 md:border-l border-indigo-100 md:pl-8">
                                <p className="text-xs font-bold text-indigo-500 bg-indigo-100/50 p-2 rounded-lg">請輸入該學段的「每週平均訓練時數」</p>
                                <div className="grid grid-cols-3 gap-3">
                                    <div><label className="text-xs font-bold text-slate-500 block mb-1 flex items-center gap-1"><Clock size={12}/> T1 時數</label><input type="number" placeholder="例: 4.5" step="0.5" value={newAssessment.hoursT1 || ''} onChange={e => handleChange('hoursT1', e.target.value)} className="w-full bg-white p-3 rounded-xl border border-slate-200 outline-none font-mono text-lg text-slate-800 focus:border-indigo-500 transition-all shadow-sm" /></div>
                                    <div><label className="text-xs font-bold text-slate-500 block mb-1 flex items-center gap-1"><Clock size={12}/> T2 時數</label><input type="number" placeholder="例: 6.0" step="0.5" value={newAssessment.hoursT2 || ''} onChange={e => handleChange('hoursT2', e.target.value)} className="w-full bg-white p-3 rounded-xl border border-slate-200 outline-none font-mono text-lg text-slate-800 focus:border-indigo-500 transition-all shadow-sm" /></div>
                                    <div><label className="text-xs font-bold text-slate-500 block mb-1 flex items-center gap-1"><Clock size={12}/> T3 時數</label><input type="number" placeholder="例: 5.5" step="0.5" value={newAssessment.hoursT3 || ''} onChange={e => handleChange('hoursT3', e.target.value)} className="w-full bg-white p-3 rounded-xl border border-slate-200 outline-none font-mono text-lg text-slate-800 focus:border-indigo-500 transition-all shadow-sm" /></div>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* 體能數據群組 */}
                    <div className="bg-amber-50/30 p-6 md:p-8 rounded-3xl border border-amber-100 shadow-sm">
                        <h4 className="text-lg font-black text-amber-900 mb-5 flex items-center gap-2 border-b border-amber-200/50 pb-3">
                            <Zap className="text-amber-500"/> 體能與爆發力
                        </h4>
                        {/* 👇 手握力就在這排 👇 */}
                        <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
                            <div>
                                <label className="text-xs font-bold text-slate-500 block mb-1">折返跑 <span className="text-[10px] text-amber-600 bg-amber-100 px-1 rounded">滿分 22趟</span></label>
                                <input type="number" placeholder="趟數" value={newAssessment.shuttleRun || ''} onChange={e => handleChange('shuttleRun', e.target.value)} className="w-full bg-white p-3 rounded-xl border border-slate-200 outline-none font-mono text-lg text-slate-800 focus:border-amber-500 transition-all shadow-sm" />
                            </div>
                            <div>
                                <label className="text-xs font-bold text-slate-500 block mb-1">耐力跑 <span className="text-[10px] text-amber-600 bg-amber-100 px-1 rounded">滿分 1800m</span></label>
                                <input type="number" placeholder="米" value={newAssessment.enduranceRun || ''} onChange={e => handleChange('enduranceRun', e.target.value)} className="w-full bg-white p-3 rounded-xl border border-slate-200 outline-none font-mono text-lg text-slate-800 focus:border-amber-500 transition-all shadow-sm" />
                            </div>
                            {/* 手握力在這裡 */}
                            <div>
                                <label className="text-xs font-bold text-slate-500 block mb-1">手握力 <span className="text-[10px] text-amber-600 bg-amber-100 px-1 rounded">滿分 70kg</span></label>
                                <input type="number" placeholder="kg" value={newAssessment.gripStrength || ''} onChange={e => handleChange('gripStrength', e.target.value)} className="w-full bg-white p-3 rounded-xl border border-slate-200 outline-none font-mono text-lg text-slate-800 focus:border-amber-500 transition-all shadow-sm" />
                            </div>
                            <div>
                                <label className="text-xs font-bold text-slate-500 block mb-1">柔軟度 <span className="text-[10px] text-amber-600 bg-amber-100 px-1 rounded">滿分 30cm</span></label>
                                <input type="number" placeholder="cm" value={newAssessment.flexibility || ''} onChange={e => handleChange('flexibility', e.target.value)} className="w-full bg-white p-3 rounded-xl border border-slate-200 outline-none font-mono text-lg text-slate-800 focus:border-amber-500 transition-all shadow-sm" />
                            </div>
                            <div>
                                <label className="text-xs font-bold text-slate-500 block mb-1">仰臥起坐 <span className="text-[10px] text-slate-400">次/分</span></label>
                                <input type="number" placeholder="次數" value={newAssessment.situps || ''} onChange={e => handleChange('situps', e.target.value)} className="w-full bg-white p-3 rounded-xl border border-slate-200 outline-none font-mono text-lg text-slate-800 focus:border-amber-500 transition-all shadow-sm" />
                            </div>
                        </div>
                    </div>

                    {/* 技術數據群組 */}
                    <div className="bg-blue-50/30 p-6 md:p-8 rounded-3xl border border-blue-100 shadow-sm">
                        <h4 className="text-lg font-black text-blue-900 mb-5 flex items-center gap-2 border-b border-blue-200/50 pb-3">
                            <Dumbbell className="text-blue-500"/> 壁球專項技術
                        </h4>
                        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                            <div>
                                <label className="text-xs font-bold text-slate-500 block mb-1">正手長球 <span className="text-[10px] text-blue-600 bg-blue-100 px-1 rounded">滿 10 球</span></label>
                                <input type="number" min="0" max="10" placeholder="打進幾球" value={newAssessment.fhDrive || ''} onChange={e => handleChange('fhDrive', e.target.value)} className="w-full bg-white p-3 rounded-xl border border-slate-200 outline-none font-mono text-lg text-slate-800 focus:border-blue-500 transition-all shadow-sm" />
                            </div>
                            <div>
                                <label className="text-xs font-bold text-slate-500 block mb-1">反手長球 <span className="text-[10px] text-blue-600 bg-blue-100 px-1 rounded">滿 10 球</span></label>
                                <input type="number" min="0" max="10" placeholder="打進幾球" value={newAssessment.bhDrive || ''} onChange={e => handleChange('bhDrive', e.target.value)} className="w-full bg-white p-3 rounded-xl border border-slate-200 outline-none font-mono text-lg text-slate-800 focus:border-blue-500 transition-all shadow-sm" />
                            </div>
                            <div>
                                <label className="text-xs font-bold text-slate-500 block mb-1">正手截擊 <span className="text-[10px] text-blue-600 bg-blue-100 px-1 rounded">滿 7 球</span></label>
                                <input type="number" min="0" max="7" placeholder="打進幾球" value={newAssessment.fhVolley || ''} onChange={e => handleChange('fhVolley', e.target.value)} className="w-full bg-white p-3 rounded-xl border border-slate-200 outline-none font-mono text-lg text-slate-800 focus:border-blue-500 transition-all shadow-sm" />
                            </div>
                            <div>
                                <label className="text-xs font-bold text-slate-500 block mb-1">反手截擊 <span className="text-[10px] text-blue-600 bg-blue-100 px-1 rounded">滿 7 球</span></label>
                                <input type="number" min="0" max="7" placeholder="打進幾球" value={newAssessment.bhVolley || ''} onChange={e => handleChange('bhVolley', e.target.value)} className="w-full bg-white p-3 rounded-xl border border-slate-200 outline-none font-mono text-lg text-slate-800 focus:border-blue-500 transition-all shadow-sm" />
                            </div>
                        </div>
                    </div>

                    {/* 教練總評 */}
                    <div>
                        <label className="text-sm font-black text-slate-600 mb-2 block uppercase tracking-widest">教練評語與建議 (顯示於學生儀表板)</label>
                        <textarea 
                            rows="3" 
                            placeholder="在此輸入對球員本階段訓練的觀察..." 
                            value={newAssessment.notes || ''} 
                            onChange={e => handleChange('notes', e.target.value)}
                            className="w-full bg-slate-50 border border-slate-200 rounded-2xl p-5 outline-none focus:border-blue-500 transition-all text-base font-medium resize-none shadow-sm" 
                        />
                    </div>
                </div>

                <div className="mt-10 pt-8 border-t border-slate-100 flex justify-end">
                    <PrimaryButton 
                        icon={Save} 
                        onClick={handleSaveAssessment} 
                        loading={isUpdating}
                        className="px-16 text-xl w-full md:w-auto py-5 shadow-xl shadow-blue-200"
                    >
                        送出最新評估數據
                    </PrimaryButton>
                </div>
            </Card>
            )}
        </div>
    );
}
