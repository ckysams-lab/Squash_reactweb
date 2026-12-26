// src/pages/DashboardPage.jsx (Version 4.0 - Team Academic-Sports Balance)

import React, { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { 
  Users, CalendarIcon, Award, LayoutDashboard, TrendingUp, CheckCircle2, 
  Download, BookOpen, Copy, FileBarChart
} from 'lucide-react';
import { 
  BarChart, Bar, Cell,
  ScatterChart, Scatter, XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip, ResponsiveContainer, ZAxis
} from 'recharts';

import { PageHeader, Card, SecondaryButton } from '../components/ui.jsx';
import { parseSquashClasses } from '../features/classes/model';
import { getHkTodayStr } from '../utils/helpers';
import { useFeedback } from '../context/FeedbackContext';
import {
  computeTermEffectivenessReport,
  buildAnnualReportText,
  buildAnnualReportCsv,
} from '../features/admin/annualReport';

export default function DashboardPage({
    competitions,
    schedules,
    students,
    dashboardStats,
    assessments,
    attendanceLogs = [],
    awards = [],
}) {
    const navigate = useNavigate();
    const { toast } = useFeedback();

    // 體育科主任：學年／學期校隊成效統計日期區間（預設本學年 9 月 1 日至今日）
    const hkToday = getHkTodayStr();
    const defaultYearStart = (() => {
        const [y, m] = hkToday.split('-').map(Number);
        const startYear = m >= 9 ? y : y - 1;
        return `${startYear}-09-01`;
    })();
    const [reportStart, setReportStart] = useState(defaultYearStart);
    const [reportEnd, setReportEnd] = useState(hkToday);

    const termReport = useMemo(
        () =>
            computeTermEffectivenessReport({
                schedules,
                attendanceLogs,
                competitions,
                awards,
                students,
                startDate: reportStart,
                endDate: reportEnd,
            }),
        [schedules, attendanceLogs, competitions, awards, students, reportStart, reportEnd]
    );

    // ✅ FIX: Guard props that may be undefined on first render (Firebase loads async)
    const safeStudents = Array.isArray(students) ? students : [];
    const safeAssessments = Array.isArray(assessments) ? assessments : [];

    // --- 1. 各班級人數分佈資料 ---
    const classDistributionData = useMemo(() => {
        if (safeStudents.length === 0) return [];
        const classCounts = {};
        safeStudents.forEach(s => {
            const classes = parseSquashClasses(s.squashClass);
            const buckets = classes.length > 0 ? classes : ['未分班'];
            buckets.forEach((className) => {
                classCounts[className] = (classCounts[className] || 0) + 1;
            });
        });
        return Object.entries(classCounts)
            .map(([name, count]) => ({ name, count }))
            .sort((a, b) => b.count - a.count);
    }, [safeStudents]);


    // --- 2. 👇 全新：全隊學業與訓練散佈圖資料處理 👇 ---
    const [showExam, setShowExam] = useState({ T1: true, T2: true, T3: true });

    const toggleExam = (term) => setShowExam(prev => ({ ...prev, [term]: !prev[term] }));

    const { scatterDataT1, scatterDataT2, scatterDataT3 } = useMemo(() => {
        const t1 = []; const t2 = []; const t3 = [];
        
        if (safeAssessments.length === 0 || safeStudents.length === 0) {
            return { scatterDataT1: t1, scatterDataT2: t2, scatterDataT3: t3 };
        }

        // 針對每一個學生，只取他「最新」的一筆評估紀錄 (避免重複畫點)
        safeStudents.forEach(student => {
            const studentAssessments = safeAssessments
                .filter(a => a.studentId === student.id)
                .sort((a, b) => b.date.localeCompare(a.date));
            if (studentAssessments.length > 0) {
                const latestAsm = studentAssessments[0];
                if (latestAsm.rankT1 && latestAsm.hoursT1) {
                    t1.push({ x: Number(latestAsm.hoursT1), y: Number(latestAsm.rankT1), name: student.name });
                }
                if (latestAsm.rankT2 && latestAsm.hoursT2) {
                    t2.push({ x: Number(latestAsm.hoursT2), y: Number(latestAsm.rankT2), name: student.name });
                }
                if (latestAsm.rankT3 && latestAsm.hoursT3) {
                    t3.push({ x: Number(latestAsm.hoursT3), y: Number(latestAsm.rankT3), name: student.name });
                }
            }
        });

        return { scatterDataT1: t1, scatterDataT2: t2, scatterDataT3: t3 };
    }, [safeAssessments, safeStudents]);
    // ----------------------------------------------------


    return (
        <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-700 font-bold max-w-7xl mx-auto">
            
            <PageHeader 
                title="管理概況" 
                subtitle="球隊運作數據與待辦事項摘要" 
                icon={LayoutDashboard} 
            />

            {/* 區塊 1: 核心數據摘要 */}
            <Card className="p-6 md:p-10">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                    <div className="bg-blue-50/50 rounded-3xl p-6 border border-blue-100 flex items-center gap-6 hover:shadow-md transition-shadow">
                        <div className="w-16 h-16 bg-white rounded-full flex items-center justify-center text-blue-600 shadow-sm shrink-0"><CalendarIcon size={32}/></div>
                        <div>
                            <p className="text-xs font-bold text-slate-500 uppercase tracking-widest mb-1">本月訓練總數</p>
                            <div className="flex items-baseline gap-2"><span className="text-4xl font-black text-slate-800">{dashboardStats.thisMonthTrainings}</span><span className="text-sm font-bold text-slate-400">堂</span></div>
                        </div>
                    </div>
                    <div className="bg-orange-50/50 rounded-3xl p-6 border border-orange-100 flex items-center gap-6 hover:shadow-md transition-shadow">
                        <div className="w-16 h-16 bg-white rounded-full flex items-center justify-center text-orange-500 shadow-sm shrink-0"><TrendingUp size={32}/></div>
                        <div>
                            <p className="text-xs font-bold text-slate-500 uppercase tracking-widest mb-1">距離下一場比賽</p>
                            <div className="flex items-baseline gap-2">
                                <span className="text-4xl font-black text-slate-800">{dashboardStats.daysToNextMatch}</span>
                                {dashboardStats.daysToNextMatch !== "Today!" && dashboardStats.daysToNextMatch !== "-" && <span className="text-sm font-bold text-slate-400">天</span>}
                            </div>
                        </div>
                    </div>
                    <div className="bg-yellow-50/50 rounded-3xl p-6 border border-yellow-100 flex items-center gap-6 hover:shadow-md transition-shadow">
                        <div className="w-16 h-16 bg-white rounded-full flex items-center justify-center text-yellow-500 shadow-sm shrink-0"><Award size={32}/></div>
                        <div>
                            <p className="text-xs font-bold text-slate-500 uppercase tracking-widest mb-1">本學年榮譽總數</p>
                            <div className="flex items-baseline gap-2"><span className="text-4xl font-black text-slate-800">{dashboardStats.awardsThisYear}</span><span className="text-sm font-bold text-slate-400">項</span></div>
                        </div>
                    </div>
                </div>
            </Card>

            {/* 區塊 1.5: 體育科主任 — 學期／周年校隊成效一鍵統計（供科務報告及全方位學習津貼檢討） */}
            <Card className="p-6 space-y-5 border-indigo-100 bg-gradient-to-br from-indigo-50/40 to-white">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-100 pb-4">
                    <div>
                        <h3 className="text-lg font-black text-slate-900 flex items-center gap-2">
                            <FileBarChart size={20} className="text-indigo-600" />
                            體育科務／學年校隊成效一鍵統計
                        </h3>
                        <p className="text-xs text-slate-500 mt-0.5">
                            自動彙整指定時段內之總訓練節數、總受訓人次、出席率、參賽人次與獲獎數目，可直接貼入科務或全方位學習津貼報告。
                        </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        <input
                            type="date"
                            value={reportStart}
                            onChange={(e) => setReportStart(e.target.value)}
                            className="px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs font-bold outline-none focus:border-indigo-500"
                        />
                        <span className="text-xs text-slate-400">至</span>
                        <input
                            type="date"
                            value={reportEnd}
                            onChange={(e) => setReportEnd(e.target.value)}
                            className="px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs font-bold outline-none focus:border-indigo-500"
                        />
                        <button
                            type="button"
                            onClick={async () => {
                                try {
                                    await navigator.clipboard.writeText(buildAnnualReportText(termReport));
                                    toast.success('已複製校隊成效統計摘要！可直接貼入科務報告或 WhatsApp。');
                                } catch {
                                    toast.error('複製失敗，請檢查瀏覽器權限。');
                                }
                            }}
                            className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black flex items-center gap-1.5"
                        >
                            <Copy size={13} /> 複製報告文字
                        </button>
                        <button
                            type="button"
                            onClick={() => {
                                const csv = buildAnnualReportCsv(termReport);
                                const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
                                const url = URL.createObjectURL(blob);
                                const a = document.createElement('a');
                                a.href = url;
                                a.download = `校隊成效統計_${reportStart}_${reportEnd}.csv`;
                                a.click();
                                setTimeout(() => URL.revokeObjectURL(url), 2000);
                                toast.success('已下載校隊成效統計 CSV！');
                            }}
                            className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black flex items-center gap-1.5"
                        >
                            <Download size={13} /> 匯出 CSV
                        </button>
                    </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                    <div className="p-4 rounded-2xl bg-white border border-slate-200/80">
                        <div className="text-[11px] font-bold text-slate-400">總訓練節數</div>
                        <div className="text-2xl font-black text-slate-900 mt-1">{termReport.totalSessions} <span className="text-xs text-slate-400">節</span></div>
                    </div>
                    <div className="p-4 rounded-2xl bg-white border border-slate-200/80">
                        <div className="text-[11px] font-bold text-slate-400">總受訓出席人次</div>
                        <div className="text-2xl font-black text-blue-600 mt-1">{termReport.attendedCount} <span className="text-xs text-slate-400">人次</span></div>
                    </div>
                    <div className="p-4 rounded-2xl bg-white border border-slate-200/80">
                        <div className="text-[11px] font-bold text-slate-400">平均出席率</div>
                        <div className="text-2xl font-black text-emerald-600 mt-1">{termReport.avgAttendanceRate}%</div>
                    </div>
                    <div className="p-4 rounded-2xl bg-white border border-slate-200/80">
                        <div className="text-[11px] font-bold text-slate-400">參賽項目 / 人次</div>
                        <div className="text-2xl font-black text-indigo-600 mt-1">{termReport.competitionCount} <span className="text-xs text-slate-400">/ {termReport.competitionEntries}人</span></div>
                    </div>
                    <div className="p-4 rounded-2xl bg-white border border-slate-200/80 col-span-2 sm:col-span-1">
                        <div className="text-[11px] font-bold text-slate-400">期內獲獎總數</div>
                        <div className="text-2xl font-black text-amber-500 mt-1">{termReport.awardCount} <span className="text-xs text-slate-400">項</span></div>
                    </div>
                </div>
            </Card>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                
                {/* 區塊 2: 訓練班人數分佈圖表 */}
                <Card className="flex flex-col h-[500px]">
                    <div className="mb-6 flex justify-between items-center">
                        <div>
                            <h3 className="text-xl font-black text-slate-800">班級人數分佈</h3>
                            <p className="text-xs text-slate-400 font-bold mt-1">目前各訓練梯隊之在籍人數</p>
                        </div>
                        <Users className="text-slate-300" size={24} />
                    </div>
                    <div className="flex-1 w-full min-h-0 bg-slate-50/50 rounded-3xl p-4 border border-slate-100">
                        {classDistributionData.length > 0 ? (
                            <ResponsiveContainer width="100%" height="100%">
                                <BarChart data={classDistributionData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                                    <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{fill: '#94a3b8', fontSize: 12, fontWeight: 'bold'}} />
                                    <YAxis axisLine={false} tickLine={false} tick={{fill: '#94a3b8', fontSize: 12}} />
                                    <RechartsTooltip cursor={{fill: '#f1f5f9'}} contentStyle={{borderRadius: '16px', border: 'none', boxShadow: '0 10px 15px -3px rgba(0,0,0,0.1)', fontWeight: 'bold'}} />
                                    <Bar dataKey="count" radius={[8, 8, 0, 0]} maxBarSize={50}>
                                        {classDistributionData.map((entry, index) => (
                                            <Cell key={`cell-${index}`} fill={index === 0 ? '#3b82f6' : '#93c5fd'} />
                                        ))}
                                    </Bar>
                                </BarChart>
                            </ResponsiveContainer>
                        ) : (
                            <div className="w-full h-full flex items-center justify-center text-slate-400 font-bold">暫無分班資料</div>
                        )}
                    </div>
                </Card>

                {/* 👇 區塊 3: 全隊學業與訓練關聯散佈圖 👇 */}
                <Card className="flex flex-col h-[500px]">
                    <div className="mb-6 flex justify-between items-center">
                        <div>
                            <h3 className="text-xl font-black text-slate-800">學業與訓練平衡分析</h3>
                            <p className="text-xs text-slate-400 font-bold mt-1">全隊訓練時數與學期排名之關聯性</p>
                        </div>
                        <BookOpen className="text-indigo-400" size={24} />
                    </div>

                    {/* 互動式過濾按鈕 */}
                    <div className="flex flex-wrap gap-2 mb-4">
                        <button onClick={() => toggleExam('T1')} className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all border-2 flex items-center gap-1.5 ${showExam.T1 ? 'bg-indigo-50 border-indigo-500 text-indigo-700' : 'bg-white border-slate-200 text-slate-400 hover:border-indigo-300'}`}>
                            <div className={`w-2 h-2 rounded-full ${showExam.T1 ? 'bg-indigo-500' : 'bg-slate-300'}`}></div> T1 評估
                        </button>
                        <button onClick={() => toggleExam('T2')} className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all border-2 flex items-center gap-1.5 ${showExam.T2 ? 'bg-emerald-50 border-emerald-500 text-emerald-700' : 'bg-white border-slate-200 text-slate-400 hover:border-emerald-300'}`}>
                            <div className={`w-2 h-2 rounded-full ${showExam.T2 ? 'bg-emerald-500' : 'bg-slate-300'}`}></div> T2 評估
                        </button>
                        <button onClick={() => toggleExam('T3')} className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all border-2 flex items-center gap-1.5 ${showExam.T3 ? 'bg-amber-50 border-amber-500 text-amber-700' : 'bg-white border-slate-200 text-slate-400 hover:border-amber-300'}`}>
                            <div className={`w-2 h-2 rounded-full ${showExam.T3 ? 'bg-amber-500' : 'bg-slate-300'}`}></div> T3 評估
                        </button>
                    </div>

                    <div className="flex-1 w-full min-h-0 bg-slate-50/50 rounded-3xl p-4 border border-slate-100">
                        {(!scatterDataT1.length && !scatterDataT2.length && !scatterDataT3.length) ? (
                            <div className="w-full h-full flex flex-col items-center justify-center text-slate-300 font-bold">
                                <BookOpen size={40} className="mb-3 opacity-30"/>
                                <p className="text-sm">尚未有足夠的學業與時數資料</p>
                                <p className="text-[10px] mt-1 opacity-70">請至「綜合能力評估」錄入資料</p>
                            </div>
                        ) : (
                            <ResponsiveContainer width="100%" height="100%">
                                <ScatterChart margin={{ top: 20, right: 20, bottom: 10, left: -10 }}>
                                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                                    
                                    <XAxis type="number" dataKey="x" name="訓練時數" unit=" 小時" domain={[0, 'auto']} tick={{fontSize: 12, fill: '#64748b', fontWeight: 'bold'}} axisLine={false} tickLine={false} />
                                    <YAxis type="number" dataKey="y" name="排名" reversed={true} domain={['dataMax + 5', 1]} tick={{fontSize: 12, fill: '#64748b', fontWeight: 'bold'}} axisLine={false} tickLine={false} />
                                    <ZAxis type="number" range={[150, 150]} /> 
                                    
                                    <RechartsTooltip 
                                        cursor={{strokeDasharray: '3 3'}}
                                        contentStyle={{borderRadius: '16px', border: 'none', boxShadow: '0 10px 25px -5px rgb(0 0 0 / 0.1)', fontWeight: 'bold'}}
                                        formatter={(value, name, props) => {
                                            if (name === "排名") return [`第 ${value} 名`, name];
                                            return [value, name];
                                        }}
                                        labelFormatter={() => ''} 
                                        content={({ active, payload }) => {
                                            if (active && payload && payload.length) {
                                              const data = payload[0].payload;
                                              return (
                                                <div className="bg-white p-3 rounded-xl shadow-lg border border-slate-100 font-bold text-sm">
                                                  <p className="text-slate-800 mb-1 border-b pb-1">{data.name}</p>
                                                  <p className="text-slate-500">時數: <span className="text-blue-600">{data.x} 小時</span></p>
                                                  <p className="text-slate-500">排名: <span className="text-indigo-600">第 {data.y} 名</span></p>
                                                </div>
                                              );
                                            }
                                            return null;
                                        }}
                                    />
                                    
                                    {showExam.T1 && <Scatter name="T1" data={scatterDataT1} fill="#6366f1" opacity={0.8} />}
                                    {showExam.T2 && <Scatter name="T2" data={scatterDataT2} fill="#10b981" opacity={0.8} />}
                                    {showExam.T3 && <Scatter name="T3" data={scatterDataT3} fill="#f59e0b" opacity={0.8} />}
                                </ScatterChart>
                            </ResponsiveContainer>
                        )}
                    </div>
                </Card>
                {/* 👆 全隊學業與訓練關聯散佈圖結束 👆 */}
            </div>

            {/* 區塊 4: 教練待辦事項 */}
            <Card>
                <div className="flex items-center gap-3 mb-6">
                    <CheckCircle2 className="text-emerald-500" size={28}/>
                    <h3 className="text-2xl font-black text-slate-800">管理捷徑</h3>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
                     <SecondaryButton icon={Download} onClick={() => navigate('/admin/attendance')}>匯出本月出席總表</SecondaryButton>
                     <SecondaryButton icon={Award} onClick={() => navigate('/admin/students')}>更新本月晉級名單</SecondaryButton>
                     <SecondaryButton icon={CalendarIcon} onClick={() => navigate('/schedules')}>發佈下個月訓練日程</SecondaryButton>
                </div>
            </Card>

        </div>
    );
}
