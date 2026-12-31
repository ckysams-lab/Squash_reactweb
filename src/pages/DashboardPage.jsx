// src/pages/DashboardPage.jsx (Version 4.0 - Team Academic-Sports Balance)

import React, { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Users, Calendar as CalendarIcon, Award, LayoutDashboard, TrendingUp,
  Download, BookOpen, Copy, FileBarChart, ClipboardCheck, Swords, Activity, ArrowUpRight
} from 'lucide-react';
import {
  BarChart, Bar, Cell,
  ScatterChart, Scatter, XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip, ResponsiveContainer, ZAxis
} from 'recharts';

import { PageHeader, Card, PrimaryButton, SecondaryButton } from '../components/ui.jsx';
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
        <div className="space-y-6 animate-in fade-in duration-300 max-w-7xl mx-auto">
            
            <PageHeader
                title="管理概況"
                subtitle="校隊運作核心指標、科務成效統計與高頻工作台"
                icon={LayoutDashboard}
            />

            {/* 高頻指揮捷徑列 */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                {[
                    { label: '球場快速點名', desc: '登記出席與離線同步', to: '/admin/attendance', icon: ClipboardCheck },
                    { label: '隊員檔案庫', desc: `管理 ${safeStudents.length} 位隊員資料`, to: '/admin/students', icon: Users },
                    { label: '聯賽中心', desc: '賽程、簽表與 Elo 結算', to: '/league', icon: Swords },
                    { label: '綜合能力評估', desc: '體能基準與技術評分', to: '/assessments', icon: Activity },
                ].map((item) => {
                    const Icon = item.icon;
                    return (
                        <button
                            key={item.to}
                            type="button"
                            onClick={() => navigate(item.to)}
                            className="group bg-white rounded-xl border border-slate-200/80 p-3.5 sm:p-4 text-left hover:border-[#0B1B3A]/35 hover:shadow-xs transition-all flex items-start justify-between gap-2"
                        >
                            <div className="flex items-start gap-3 min-w-0">
                                <div className="w-9 h-9 rounded-lg bg-slate-100 text-[#0B1B3A] group-hover:bg-[#0B1B3A] group-hover:text-[#F3D98B] transition-colors flex items-center justify-center shrink-0">
                                    <Icon size={16} />
                                </div>
                                <div className="min-w-0">
                                    <p className="text-sm font-semibold text-[#0B1B3A] truncate">{item.label}</p>
                                    <p className="text-[11px] font-normal text-slate-500 truncate mt-0.5">{item.desc}</p>
                                </div>
                            </div>
                            <ArrowUpRight size={14} className="text-slate-300 group-hover:text-[#0B1B3A] shrink-0 mt-0.5 transition-colors" />
                        </button>
                    );
                })}
            </div>

            {/* 區塊 1: 核心數據 KPI 總覽（克制純白卡片＋等寬數字） */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <Card className="p-5">
                    <div className="flex items-center justify-between">
                        <p className="text-xs font-medium text-slate-500">在籍校隊人數</p>
                        <Users size={15} className="text-slate-400" />
                    </div>
                    <div className="mt-3 flex items-baseline gap-1.5">
                        <span className="text-3xl font-bold tracking-tight text-[#0B1B3A] tabular-nums">{safeStudents.length}</span>
                        <span className="text-xs font-medium text-slate-400">人</span>
                    </div>
                </Card>
                <Card className="p-5">
                    <div className="flex items-center justify-between">
                        <p className="text-xs font-medium text-slate-500">本月訓練總數</p>
                        <CalendarIcon size={15} className="text-slate-400" />
                    </div>
                    <div className="mt-3 flex items-baseline gap-1.5">
                        <span className="text-3xl font-bold tracking-tight text-[#0B1B3A] tabular-nums">{dashboardStats.thisMonthTrainings}</span>
                        <span className="text-xs font-medium text-slate-400">堂</span>
                    </div>
                </Card>
                <Card className="p-5">
                    <div className="flex items-center justify-between">
                        <p className="text-xs font-medium text-slate-500">距離下一場比賽</p>
                        <TrendingUp size={15} className="text-slate-400" />
                    </div>
                    <div className="mt-3 flex items-baseline gap-1.5">
                        <span className="text-3xl font-bold tracking-tight text-[#0B1B3A] tabular-nums">{dashboardStats.daysToNextMatch}</span>
                        {dashboardStats.daysToNextMatch !== "Today!" && dashboardStats.daysToNextMatch !== "-" && (
                            <span className="text-xs font-medium text-slate-400">天</span>
                        )}
                    </div>
                </Card>
                <Card className="p-5">
                    <div className="flex items-center justify-between">
                        <p className="text-xs font-medium text-slate-500">本學年榮譽總數</p>
                        <Award size={15} className="text-[#C9A227]" />
                    </div>
                    <div className="mt-3 flex items-baseline gap-1.5">
                        <span className="text-3xl font-bold tracking-tight text-[#0B1B3A] tabular-nums">{dashboardStats.awardsThisYear}</span>
                        <span className="text-xs font-medium text-slate-400">項</span>
                    </div>
                </Card>
            </div>

            {/* 區塊 1.5: 體育科主任 — 學期／周年校隊成效一鍵統計（供科務報告及全方位學習津貼檢討） */}
            <Card className="p-5 sm:p-6 space-y-5">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-100 pb-4">
                    <div>
                        <h3 className="text-base font-bold text-[#0B1B3A] flex items-center gap-2">
                            <FileBarChart size={18} className="text-[#C9A227]" />
                            體育科務／學年校隊成效一鍵統計
                        </h3>
                        <p className="text-xs font-normal text-slate-500 mt-1">
                            自動彙整指定時段內之總訓練節數、總受訓人次、出席率、參賽人次與獲獎數目，可直接貼入科務或全方位學習津貼報告。
                        </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        <input
                            type="date"
                            aria-label="統計開始日期"
                            value={reportStart}
                            onChange={(e) => setReportStart(e.target.value)}
                            className="px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-medium text-slate-700 outline-none focus:border-[#0B1B3A]"
                        />
                        <span className="text-xs text-slate-400">至</span>
                        <input
                            type="date"
                            aria-label="統計結束日期"
                            value={reportEnd}
                            onChange={(e) => setReportEnd(e.target.value)}
                            className="px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-medium text-slate-700 outline-none focus:border-[#0B1B3A]"
                        />
                        <PrimaryButton
                            icon={Copy}
                            className="py-2 px-3.5 text-xs"
                            onClick={async () => {
                                try {
                                    await navigator.clipboard.writeText(buildAnnualReportText(termReport));
                                    toast.success('已複製校隊成效統計摘要！可直接貼入科務報告或 WhatsApp。');
                                } catch {
                                    toast.error('複製失敗，請檢查瀏覽器權限。');
                                }
                            }}
                        >
                            複製報告文字
                        </PrimaryButton>
                        <SecondaryButton
                            icon={Download}
                            className="py-2 px-3.5 text-xs"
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
                        >
                            匯出 CSV
                        </SecondaryButton>
                    </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                    <div className="p-4 rounded-xl bg-slate-50/70 border border-slate-200/70">
                        <div className="text-[11px] font-medium text-slate-500">總訓練節數</div>
                        <div className="text-2xl font-bold text-[#0B1B3A] mt-1 tabular-nums">{termReport.totalSessions} <span className="text-xs font-normal text-slate-400">節</span></div>
                    </div>
                    <div className="p-4 rounded-xl bg-slate-50/70 border border-slate-200/70">
                        <div className="text-[11px] font-medium text-slate-500">總受訓出席人次</div>
                        <div className="text-2xl font-bold text-[#0B1B3A] mt-1 tabular-nums">{termReport.attendedCount} <span className="text-xs font-normal text-slate-400">人次</span></div>
                    </div>
                    <div className="p-4 rounded-xl bg-slate-50/70 border border-slate-200/70">
                        <div className="text-[11px] font-medium text-slate-500">平均出席率</div>
                        <div className="text-2xl font-bold text-emerald-700 mt-1 tabular-nums">{termReport.avgAttendanceRate}%</div>
                    </div>
                    <div className="p-4 rounded-xl bg-slate-50/70 border border-slate-200/70">
                        <div className="text-[11px] font-medium text-slate-500">參賽項目 / 人次</div>
                        <div className="text-2xl font-bold text-[#0B1B3A] mt-1 tabular-nums">{termReport.competitionCount} <span className="text-xs font-normal text-slate-400">/ {termReport.competitionEntries}人</span></div>
                    </div>
                    <div className="p-4 rounded-xl bg-slate-50/70 border border-slate-200/70 col-span-2 sm:col-span-1">
                        <div className="text-[11px] font-medium text-slate-500">期內獲獎總數</div>
                        <div className="text-2xl font-bold text-[#B8901E] mt-1 tabular-nums">{termReport.awardCount} <span className="text-xs font-normal text-slate-400">項</span></div>
                    </div>
                </div>
            </Card>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                
                {/* 區塊 2: 訓練班人數分佈圖表 */}
                <Card className="flex flex-col h-[460px]">
                    <div className="mb-5 flex justify-between items-center">
                        <div>
                            <h3 className="text-base font-bold text-[#0B1B3A]">班級人數分佈</h3>
                            <p className="text-xs text-slate-500 font-normal mt-0.5">目前各訓練梯隊之在籍人數</p>
                        </div>
                        <Users className="text-slate-300" size={20} />
                    </div>
                    <div className="flex-1 w-full min-h-0 bg-slate-50/60 rounded-xl p-4 border border-slate-100">
                        {classDistributionData.length > 0 ? (
                            <ResponsiveContainer width="100%" height="100%">
                                <BarChart data={classDistributionData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                                    <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{fill: '#64748b', fontSize: 12, fontWeight: 500}} />
                                    <YAxis axisLine={false} tickLine={false} tick={{fill: '#94a3b8', fontSize: 12}} />
                                    <RechartsTooltip cursor={{fill: '#f1f5f9'}} contentStyle={{borderRadius: '12px', border: '1px solid #e2e8f0', boxShadow: '0 8px 20px -6px rgba(11,27,58,0.12)', fontWeight: 600, fontSize: '12px'}} />
                                    <Bar dataKey="count" radius={[6, 6, 0, 0]} maxBarSize={44}>
                                        {classDistributionData.map((entry, index) => (
                                            <Cell key={`cell-${index}`} fill={index === 0 ? '#0B1B3A' : '#94a3b8'} />
                                        ))}
                                    </Bar>
                                </BarChart>
                            </ResponsiveContainer>
                        ) : (
                            <div className="w-full h-full flex items-center justify-center text-slate-400 text-sm font-medium">暫無分班資料</div>
                        )}
                    </div>
                </Card>

                {/* 區塊 3: 全隊學業與訓練關聯散佈圖 */}
                <Card className="flex flex-col h-[460px]">
                    <div className="mb-4 flex justify-between items-center">
                        <div>
                            <h3 className="text-base font-bold text-[#0B1B3A]">學業與訓練平衡分析</h3>
                            <p className="text-xs text-slate-500 font-normal mt-0.5">全隊訓練時數與學期排名之關聯性</p>
                        </div>
                        <BookOpen className="text-slate-300" size={20} />
                    </div>

                    {/* 互動式過濾按鈕 */}
                    <div className="flex flex-wrap gap-2 mb-4">
                        <button type="button" onClick={() => toggleExam('T1')} className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors border flex items-center gap-1.5 ${showExam.T1 ? 'bg-slate-100 border-[#0B1B3A]/40 text-[#0B1B3A]' : 'bg-white border-slate-200 text-slate-400 hover:border-slate-300'}`}>
                            <div className={`w-2 h-2 rounded-full ${showExam.T1 ? 'bg-[#0B1B3A]' : 'bg-slate-300'}`}></div> T1 評估
                        </button>
                        <button type="button" onClick={() => toggleExam('T2')} className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors border flex items-center gap-1.5 ${showExam.T2 ? 'bg-emerald-50 border-emerald-300 text-emerald-800' : 'bg-white border-slate-200 text-slate-400 hover:border-slate-300'}`}>
                            <div className={`w-2 h-2 rounded-full ${showExam.T2 ? 'bg-emerald-600' : 'bg-slate-300'}`}></div> T2 評估
                        </button>
                        <button type="button" onClick={() => toggleExam('T3')} className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors border flex items-center gap-1.5 ${showExam.T3 ? 'bg-amber-50 border-amber-300 text-amber-800' : 'bg-white border-slate-200 text-slate-400 hover:border-slate-300'}`}>
                            <div className={`w-2 h-2 rounded-full ${showExam.T3 ? 'bg-[#C9A227]' : 'bg-slate-300'}`}></div> T3 評估
                        </button>
                    </div>

                    <div className="flex-1 w-full min-h-0 bg-slate-50/60 rounded-xl p-4 border border-slate-100">
                        {(!scatterDataT1.length && !scatterDataT2.length && !scatterDataT3.length) ? (
                            <div className="w-full h-full flex flex-col items-center justify-center text-slate-400 font-medium">
                                <BookOpen size={36} className="mb-2.5 opacity-30"/>
                                <p className="text-sm">尚未有足夠的學業與時數資料</p>
                                <p className="text-xs mt-1 text-slate-400">請至「綜合能力評估」錄入資料</p>
                            </div>
                        ) : (
                            <ResponsiveContainer width="100%" height="100%">
                                <ScatterChart margin={{ top: 20, right: 20, bottom: 10, left: -10 }}>
                                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                                    
                                    <XAxis type="number" dataKey="x" name="訓練時數" unit=" 小時" domain={[0, 'auto']} tick={{fontSize: 12, fill: '#64748b', fontWeight: 500}} axisLine={false} tickLine={false} />
                                    <YAxis type="number" dataKey="y" name="排名" reversed={true} domain={['dataMax + 5', 1]} tick={{fontSize: 12, fill: '#64748b', fontWeight: 500}} axisLine={false} tickLine={false} />
                                    <ZAxis type="number" range={[140, 140]} /> 
                                    
                                    <RechartsTooltip 
                                        cursor={{strokeDasharray: '3 3'}}
                                        content={({ active, payload }) => {
                                            if (active && payload && payload.length) {
                                              const data = payload[0].payload;
                                              return (
                                                <div className="bg-white p-3 rounded-xl shadow-lg border border-slate-200/90 text-xs">
                                                  <p className="font-semibold text-[#0B1B3A] mb-1.5 border-b border-slate-100 pb-1">{data.name}</p>
                                                  <p className="text-slate-500">訓練時數：<span className="font-semibold text-[#0B1B3A] tabular-nums">{data.x} 小時</span></p>
                                                  <p className="text-slate-500 mt-0.5">學期排名：<span className="font-semibold text-[#0B1B3A] tabular-nums">第 {data.y} 名</span></p>
                                                </div>
                                              );
                                            }
                                            return null;
                                        }}
                                    />
                                    
                                    {showExam.T1 && <Scatter name="T1" data={scatterDataT1} fill="#0B1B3A" opacity={0.85} />}
                                    {showExam.T2 && <Scatter name="T2" data={scatterDataT2} fill="#059669" opacity={0.85} />}
                                    {showExam.T3 && <Scatter name="T3" data={scatterDataT3} fill="#C9A227" opacity={0.85} />}
                                </ScatterChart>
                            </ResponsiveContainer>
                        )}
                    </div>
                </Card>
            </div>

            {/* 區塊 4: 常用行政捷徑 */}
            <Card className="p-5 sm:p-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                    <div>
                        <h3 className="text-base font-bold text-[#0B1B3A]">常用行政捷徑</h3>
                        <p className="text-xs font-normal text-slate-500 mt-0.5">一鍵前往每月例行點名、名冊維護與訓練排程</p>
                    </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                     <SecondaryButton icon={Download} onClick={() => navigate('/admin/attendance')}>匯出本月出席總表</SecondaryButton>
                     <SecondaryButton icon={Award} onClick={() => navigate('/admin/students')}>更新本月晉級名單</SecondaryButton>
                     <SecondaryButton icon={CalendarIcon} onClick={() => navigate('/schedules')}>發佈下個月訓練日程</SecondaryButton>
                </div>
            </Card>

        </div>
    );
}
