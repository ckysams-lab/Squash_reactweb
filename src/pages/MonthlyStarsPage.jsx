// src/pages/MonthlyStarsPage.jsx (Version 3.4 - UI Standardized)

import React from 'react';
import { Star, Target, Quote, Image as ImageIcon, User, Trophy } from 'lucide-react';

// 👇 引入共用 UI 元件
import { PageHeader, Card } from '../components/ui.jsx';

export default function MonthlyStarsPage({ monthlyStarsData }) {
    
    // 如果沒有任何資料的預設畫面
    if (!monthlyStarsData || monthlyStarsData.length === 0) {
        return (
            <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-700 font-bold">
                <PageHeader 
                    title="每月之星" 
                    subtitle="表揚每月表現優異、態度積極的隊員" 
                    icon={Star} 
                />
                <Card className="flex flex-col items-center justify-center p-20 text-center border-dashed border-2 bg-slate-50/50">
                    <div className="w-24 h-24 bg-white rounded-full flex items-center justify-center text-slate-300 shadow-sm mb-6">
                        <Star size={48} />
                    </div>
                    <p className="text-xl font-black text-slate-500">目前尚無每月之星紀錄</p>
                    <p className="text-sm text-slate-400 mt-2">請教練至「每月之星管理」頁面發佈</p>
                </Card>
            </div>
        );
    }

    // 負責渲染單一得獎者資料的內部小元件（皇家深藍＋香檳金頒獎台規格）
    const WinnerProfile = ({ winner, gender }) => {
        if (!winner || !winner.studentId) return null;
        
        const isMale = gender === 'male';
        const theme = isMale
            ? {
                badgeBg: 'bg-[#0B1B3A] text-[#F3D98B] border-[#C9A227]/40',
                accentBar: 'from-[#0B1B3A] via-[#C9A227] to-[#0B1B3A]',
                quoteIcon: 'text-[#0B1B3A]',
            }
            : {
                badgeBg: 'bg-[#7A1C46] text-[#FDE68A] border-amber-300/40',
                accentBar: 'from-[#7A1C46] via-[#C9A227] to-[#7A1C46]',
                quoteIcon: 'text-[#7A1C46]',
            };
        const ThemeIcon = isMale ? Trophy : Star;

        return (
            <div className="flex flex-col bg-white rounded-2xl border border-slate-200/90 hover:border-[#0B1B3A]/35 shadow-[0_2px_12px_rgba(11,27,58,0.05)] hover:shadow-[0_12px_28px_-10px_rgba(11,27,58,0.14)] overflow-hidden transition-all relative group card-metallic-sheen">
                <div className={`h-1 w-full bg-gradient-to-r ${theme.accentBar}`} />

                {/* 照片區塊（預設完整顯示不裁切人臉＋柔和模糊底圖；若教練選擇滿版裁切則套用精準人臉焦點座標） */}
                <div className="w-full aspect-[4/3.6] max-h-[420px] bg-slate-900/5 relative flex items-center justify-center border-b border-slate-100 overflow-hidden">
                    {winner.fullBodyPhotoUrl ? (
                        <>
                            {(winner.photoFit || 'contain') === 'contain' && (
                                <img
                                    src={winner.fullBodyPhotoUrl}
                                    alt=""
                                    aria-hidden="true"
                                    loading="lazy"
                                    decoding="async"
                                    className="absolute inset-0 w-full h-full object-cover blur-2xl scale-110 opacity-35 pointer-events-none"
                                />
                            )}
                            <img
                                src={winner.fullBodyPhotoUrl}
                                alt={winner.studentName}
                                loading="lazy"
                                decoding="async"
                                className={`relative z-10 w-full h-full transition-transform duration-700 group-hover:scale-[1.03] ${
                                    (winner.photoFit || 'contain') === 'contain' ? 'object-contain' : 'object-cover'
                                }`}
                                style={
                                    (winner.photoFit || 'contain') === 'cover'
                                        ? { objectPosition: `${winner.photoPosX ?? 50}% ${winner.photoPosY ?? 22}%` }
                                        : undefined
                                }
                            />
                        </>
                    ) : (
                        <div className="flex flex-col items-center text-slate-300">
                            <ImageIcon size={56} className="mb-2 opacity-50" />
                            <span className="text-xs font-medium">尚未上傳照片</span>
                        </div>
                    )}
                    {/* 性別與獎項標籤 */}
                    <div className={`absolute top-3.5 left-3.5 z-20 ${theme.badgeBg} border px-3.5 py-1.5 rounded-full text-xs font-semibold shadow-md flex items-center gap-1.5 tracking-wide`}>
                        <ThemeIcon size={13} /> 
                        {isMale ? '最佳男隊員' : '最佳女隊員'}
                    </div>
                </div>

                {/* 資料區塊 */}
                <div className="p-6 sm:p-7 flex-1 flex flex-col relative z-10">
                    <div className="mb-5 border-b border-slate-100 pb-4 flex items-end justify-between gap-3">
                        <div>
                            <h3 className="text-2xl sm:text-3xl font-bold text-[#0B1B3A] tracking-tight">{winner.studentName}</h3>
                            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider flex items-center gap-1.5 mt-1">
                                 <User size={13} className="text-slate-400" /> Class {winner.studentClass}
                            </p>
                        </div>
                        <span className="text-[11px] font-semibold text-[#9A7414] bg-amber-50 border border-amber-200/80 px-2.5 py-1 rounded-lg">
                            Monthly Star
                        </span>
                    </div>

                    <div className="space-y-4 flex-1">
                        {/* 獲選原因 */}
                        <div>
                            <h4 className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                                <Quote size={13} className={theme.quoteIcon} /> 教練評語（獲選原因）
                            </h4>
                            <p className="text-slate-700 font-normal leading-relaxed bg-slate-50/80 p-4 rounded-xl text-sm border border-slate-200/70">
                                {winner.reason || "教練尚未填寫評語。"}
                            </p>
                        </div>

                        {/* 本年度目標 */}
                        <div>
                            <h4 className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                                <Target size={13} className="text-[#C9A227]" /> 球員期許（年度目標）
                            </h4>
                            <p className="text-slate-700 font-normal leading-relaxed bg-amber-50/40 p-4 rounded-xl text-sm border border-amber-200/60">
                                {winner.goals || "尚未設定目標。"}
                            </p>
                        </div>
                    </div>
                </div>
            </div>
        );
    };

    return (
        <div className="space-y-10 animate-in fade-in duration-300 max-w-6xl mx-auto">
            
            <PageHeader 
                title="每月之星" 
                subtitle="表揚每月表現優異、態度積極的隊員" 
                icon={Star} 
            />

            {/* 列表渲染：依據月份降冪排列 (最新的在最上面) */}
            {monthlyStarsData
                .sort((a, b) => b.month.localeCompare(a.month))
                .map((data) => {
                    // 解析 YYYY-MM 格式
                    const [year, monthNum] = data.month.split('-');
                    const monthNames = ["一月", "二月", "三月", "四月", "五月", "六月", "七月", "八月", "九月", "十月", "十一月", "十二月"];
                    const displayMonth = `${year} 年 ${monthNames[parseInt(monthNum, 10) - 1]}`;

                    return (
                        <div key={data.id} className="space-y-4">
                            <div className="flex items-center gap-3">
                                <div className="inline-flex items-center gap-2 bg-[#0B1B3A] text-white px-4 py-2 rounded-xl text-sm font-bold shadow-xs">
                                    <Star className="text-[#F3D98B]" fill="currentColor" size={15} />
                                    {displayMonth}
                                </div>
                                <div className="h-px flex-1 bg-slate-200/80" />
                            </div>

                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                                <WinnerProfile winner={data.maleWinner} gender="male" />
                                <WinnerProfile winner={data.femaleWinner} gender="female" />
                            </div>
                        </div>
                    );
                })
            }
        </div>
    );
}
