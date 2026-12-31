// src/pages/DashboardPage.jsx (Version 4.0 - Team Academic-Sports Balance)

import React, { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Users, Calendar as CalendarIcon, Award, LayoutDashboard, TrendingUp,
  Download, Copy, FileBarChart, ClipboardCheck, Swords, Activity, ArrowUpRight
} from 'lucide-react';
import {
  BarChart, Bar, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip, ResponsiveContainer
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

// 壁球章別獎勵計劃（Junior Squash Award Scheme）級別與配色：白金章僅在有隊員考獲時顯示
const BADGE_TIERS = [
    { key: '白金章', color: '#7C8DA6', chip: 'bg-slate-100 text-slate-700 border-slate-300', optional: true },
    { key: '金章', color: '#C9A227', chip: 'bg-amber-50 text-amber-800 border-amber-200' },
    { key: '銀章', color: '#94A3B8', chip: 'bg-slate-50 text-slate-700 border-slate-200' },
    { key: '銅章', color: '#B4642D', chip: 'bg-orange-50 text-orange-800 border-orange-200' },
];

export default function DashboardPage({
    competitions,
    schedules,
    students,
    dashboardStats,
    setViewingStudent,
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


    // --- 2. 壁球章別獎勵計劃：各級考獲名單與人數 ---
    const badgeSummary = useMemo(() => {
        const tiers = BADGE_TIERS.map((tier) => {
            const holders = safeStudents
                .filter((s) => (s.badge || '').trim() === tier.key)
                .sort(
                    (a, b) =>
                        String(a.class || '').localeCompare(String(b.class || '')) ||
                        Number(a.classNo || 0) - Number(b.classNo || 0) ||
                        String(a.name || '').localeCompare(String(b.name || ''))
                );
            return { ...tier, holders, count: holders.length };
        }).filter((tier) => !tier.optional || tier.count > 0);
        const awardedCount = tiers.reduce((sum, t) => sum + t.count, 0);
        const awardedPct = safeStudents.length > 0 ? Math.round((awardedCount / safeStudents.length) * 100) : 0;
        return { tiers, awardedCount, awardedPct };
    }, [safeStudents]);

    const handleCopyBadgeRoster = async () => {
        const lines = ['壁球章別獎勵計劃 — 考章名單', ''];
        badgeSummary.tiers.forEach((tier) => {
            const names = tier.holders.map((s) => `${s.name}${s.class ? ` (${s.class})` : ''}`).join('、');
            lines.push(`${tier.key}（${tier.count} 人）：${names || '暫無'}`);
        });
        lines.push('', `合共 ${badgeSummary.awardedCount} 人考獲章別（佔全隊 ${badgeSummary.awardedPct}%）`);
        try {
            await navigator.clipboard.writeText(lines.join('\n'));
            toast.success('已複製章別考獲名單！');
        } catch {
            toast.error('複製失敗，請檢查瀏覽器權限。');
        }
    };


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

                {/* 區塊 3: 壁球章別獎勵計劃 — 考章成績分佈 */}
                <Card className="flex flex-col h-[460px]">
                    <div className="mb-3 flex justify-between items-start gap-3">
                        <div>
                            <h3 className="text-base font-bold text-[#0B1B3A]">壁球章別獎勵計劃</h3>
                            <p className="text-xs text-slate-500 font-normal mt-0.5">
                                已考章 <span className="font-semibold text-[#0B1B3A] tabular-nums">{badgeSummary.awardedCount}</span> 人 · 佔全隊{' '}
                                <span className="font-semibold text-[#0B1B3A] tabular-nums">{badgeSummary.awardedPct}%</span>
                            </p>
                        </div>
                        <button
                            type="button"
                            onClick={handleCopyBadgeRoster}
                            disabled={badgeSummary.awardedCount === 0}
                            className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 text-xs font-semibold hover:bg-slate-50 hover:text-[#0B1B3A] transition-colors disabled:opacity-40"
                        >
                            <Copy size={13} /> 複製名單
                        </button>
                    </div>

                    {badgeSummary.awardedCount === 0 ? (
                        <div className="flex-1 w-full flex flex-col items-center justify-center text-slate-400 bg-slate-50/60 rounded-xl border border-slate-100">
                            <Award size={36} className="mb-2.5 opacity-30" />
                            <p className="text-sm font-medium">暫未有隊員考獲章別</p>
                            <p className="text-xs mt-1">請於「隊員檔案庫」編輯隊員的「目前章別」</p>
                        </div>
                    ) : (
                        <>
                            <div className="h-[130px] w-full bg-slate-50/60 rounded-xl px-3 py-2 border border-slate-100 shrink-0">
                                <ResponsiveContainer width="100%" height="100%">
                                    <BarChart data={badgeSummary.tiers} layout="vertical" margin={{ top: 4, right: 24, left: 4, bottom: 4 }}>
                                        <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#e2e8f0" />
                                        <XAxis type="number" allowDecimals={false} axisLine={false} tickLine={false} tick={{ fill: '#94a3b8', fontSize: 11 }} />
                                        <YAxis type="category" dataKey="key" width={52} axisLine={false} tickLine={false} tick={{ fill: '#334155', fontSize: 12, fontWeight: 600 }} />
                                        <RechartsTooltip
                                            cursor={{ fill: '#f1f5f9' }}
                                            formatter={(value) => [`${value} 人`, '人數']}
                                            contentStyle={{ borderRadius: '12px', border: '1px solid #e2e8f0', fontWeight: 600, fontSize: '12px' }}
                                        />
                                        <Bar dataKey="count" radius={[0, 6, 6, 0]} maxBarSize={22}>
                                            {badgeSummary.tiers.map((tier) => (
                                                <Cell key={tier.key} fill={tier.color} />
                                            ))}
                                        </Bar>
                                    </BarChart>
                                </ResponsiveContainer>
                            </div>

                            <div className={`flex-1 min-h-0 mt-3 grid gap-2.5 ${badgeSummary.tiers.length === 4 ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3'}`}>
                                {badgeSummary.tiers.map((tier) => (
                                    <div key={tier.key} className="flex flex-col min-h-0 rounded-xl border border-slate-200/80 bg-white overflow-hidden">
                                        <div className="px-3 py-2 border-b border-slate-100 flex items-center justify-between gap-1.5 bg-slate-50/70">
                                            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0B1B3A]">
                                                <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: tier.color }} />
                                                {tier.key}
                                            </span>
                                            <span className="text-[11px] font-semibold text-slate-500 tabular-nums">{tier.count} 人</span>
                                        </div>
                                        <div className="flex-1 overflow-y-auto p-1.5 space-y-1">
                                            {tier.holders.length === 0 ? (
                                                <p className="text-[11px] text-slate-400 text-center py-3">暫無</p>
                                            ) : (
                                                tier.holders.map((s) => (
                                                    <button
                                                        key={s.id}
                                                        type="button"
                                                        onClick={() => typeof setViewingStudent === 'function' && setViewingStudent(s)}
                                                        className={`w-full text-left px-2 py-1.5 rounded-lg border text-xs font-semibold truncate transition-colors hover:brightness-95 ${tier.chip}`}
                                                        title={`查看 ${s.name} 的球員檔案`}
                                                    >
                                                        {s.name}
                                                        {s.class && <span className="ml-1 font-normal opacity-70">{s.class}</span>}
                                                    </button>
                                                ))
                                            )}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </>
                    )}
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
