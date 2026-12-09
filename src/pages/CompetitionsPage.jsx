// src/pages/CompetitionsPage.jsx (Version 2.0 - Student Tournament RSVP & Mobile Responsive)
import React, { useState } from 'react';
import {
    Megaphone, ListChecks, Plus, Trophy as TrophyIcon, Calendar as CalendarIcon,
    ExternalLink, Trash2, X, UserCheck, Users, Copy
} from 'lucide-react';
import { collection, addDoc, doc, updateDoc, deleteField, serverTimestamp } from 'firebase/firestore';
import { auth } from '../firebase';
import { sanitizeHttpUrl } from '../utils/helpers';
import { useFeedback } from '../context/FeedbackContext';

export default function CompetitionsPage({
    role,
    currentUserInfo,
    competitions,
    generateCompetitionRoster,
    deleteItem,
    db,
    appId
}) {
    const { toast } = useFeedback();
    const [showAddModal, setShowAddModal] = useState(false);
    const [expandedRsvpCompId, setExpandedRsvpCompId] = useState(null);
    const [form, setForm] = useState({
        title: '',
        date: new Date().toISOString().split('T')[0],
        url: '',
        allowRsvp: true,
    });
    const [isSaving, setIsSaving] = useState(false);

    const handleAddCompetition = async (e) => {
        e.preventDefault();
        const title = form.title.trim();
        const date = form.date.trim();
        const rawUrl = form.url.trim();

        if (!title || !date) {
            toast.warning('請填寫公告標題及發佈日期。');
            return;
        }

        let cleanUrl = '';
        if (rawUrl) {
            const validated = sanitizeHttpUrl(rawUrl);
            if (!validated) {
                toast.error('連結格式無效，只支援 http:// 或 https:// 網址。');
                return;
            }
            cleanUrl = validated;
        }

        setIsSaving(true);
        try {
            await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'competitions'), {
                title,
                date,
                url: cleanUrl,
                allowRsvp: Boolean(form.allowRsvp),
                rsvps: {},
                createdAt: serverTimestamp()
            });
            toast.success('比賽公告發佈成功！');
            setForm({ title: '', date: new Date().toISOString().split('T')[0], url: '', allowRsvp: true });
            setShowAddModal(false);
        } catch (err) {
            console.error("Error adding competition:", err);
            toast.error("新增公告失敗，請檢查網絡。");
        } finally {
            setIsSaving(false);
        }
    };

    const handleOpenLink = (rawUrl) => {
        if (!rawUrl) {
            toast.info('此公告暫無詳細連結');
            return;
        }
        const safeUrl = sanitizeHttpUrl(rawUrl);
        if (!safeUrl) {
            toast.error('該連結包含不安全或無效的網址協定，已攔截開啟。');
            return;
        }
        window.open(safeUrl, '_blank', 'noopener,noreferrer');
    };

    const handleToggleCompetitionRsvp = async (comp) => {
        const uid = auth.currentUser?.uid;
        if (!uid || role !== 'student') return;
        const compRef = doc(db, 'artifacts', appId, 'public', 'data', 'competitions', comp.id);
        const alreadySignedUp = Boolean(comp.rsvps?.[uid]);

        try {
            if (alreadySignedUp) {
                await updateDoc(compRef, { [`rsvps.${uid}`]: deleteField() });
                toast.info(`已取消「${comp.title}」的報名意向`);
            } else {
                await updateDoc(compRef, {
                    [`rsvps.${uid}`]: {
                        studentId: currentUserInfo?.id || uid,
                        name: currentUserInfo?.name || '學員',
                        class: currentUserInfo?.class || '',
                        classNo: currentUserInfo?.classNo || '',
                        updatedAt: new Date().toISOString(),
                    },
                });
                toast.success(`已登記報名「${comp.title}」！`);
            }
        } catch (err) {
            console.error('Competition RSVP failed:', err);
            toast.error('更新報名狀態失敗，請稍後再試。');
        }
    };

    const copyRsvpList = (comp) => {
        const entries = Object.values(comp.rsvps || {});
        if (entries.length === 0) {
            toast.info('目前尚無隊員報名此賽事。');
            return;
        }
        let text = `🏸 ${comp.title} (${comp.date}) — 報名意向名單 (${entries.length} 人)\n\n`;
        entries
            .sort((a, b) => (a.class || '').localeCompare(b.class || '') || (a.classNo || '').localeCompare(b.classNo || ''))
            .forEach((p, idx) => {
                text += `${idx + 1}. ${p.name} (${p.class} ${p.classNo})\n`;
            });
        navigator.clipboard.writeText(text)
            .then(() => toast.success('報名名單已複製到剪貼簿！'))
            .catch(() => toast.error('複製失敗，請重試。'));
    };

    const currentUid = auth.currentUser?.uid;

    return (
        <div className="space-y-8 animate-in fade-in duration-500 font-bold">
            {showAddModal && (
                <div className="fixed inset-0 z-[300] bg-slate-900/70 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setShowAddModal(false)}>
                    <form onSubmit={handleAddCompetition} className="bg-white rounded-3xl sm:rounded-[2.5rem] w-full max-w-lg p-6 sm:p-8 shadow-2xl relative space-y-5" onClick={(e) => e.stopPropagation()}>
                        <div className="flex justify-between items-center border-b border-slate-100 pb-4">
                            <h3 className="text-xl sm:text-2xl font-black text-slate-800">新增比賽與公告</h3>
                            <button type="button" onClick={() => setShowAddModal(false)} className="p-2 text-slate-400 hover:text-slate-700 rounded-full hover:bg-slate-100">
                                <X size={20} />
                            </button>
                        </div>
                        <div>
                            <label className="text-xs font-bold text-slate-500 block mb-1.5">公告標題 *</label>
                            <input
                                type="text"
                                required
                                value={form.title}
                                onChange={(e) => setForm({ ...form, title: e.target.value })}
                                placeholder="例如：全港校際壁球錦標賽報名"
                                className="w-full bg-slate-50 border border-slate-200 focus:border-blue-500 rounded-xl p-3.5 outline-none font-bold"
                            />
                        </div>
                        <div>
                            <label className="text-xs font-bold text-slate-500 block mb-1.5">比賽 / 發佈日期 *</label>
                            <input
                                type="date"
                                required
                                value={form.date}
                                onChange={(e) => setForm({ ...form, date: e.target.value })}
                                className="w-full bg-slate-50 border border-slate-200 focus:border-blue-500 rounded-xl p-3.5 outline-none font-bold"
                            />
                        </div>
                        <div>
                            <label className="text-xs font-bold text-slate-500 block mb-1.5">相關連結 (https://... 可選)</label>
                            <input
                                type="url"
                                value={form.url}
                                onChange={(e) => setForm({ ...form, url: e.target.value })}
                                placeholder="https://drive.google.com/..."
                                className="w-full bg-slate-50 border border-slate-200 focus:border-blue-500 rounded-xl p-3.5 outline-none font-bold"
                            />
                        </div>
                        <label className="flex items-center gap-2.5 cursor-pointer select-none bg-blue-50/70 p-3.5 rounded-xl border border-blue-100">
                            <input
                                type="checkbox"
                                checked={form.allowRsvp}
                                onChange={(e) => setForm({ ...form, allowRsvp: e.target.checked })}
                                className="w-4 h-4 accent-blue-600 rounded"
                            />
                            <span className="text-xs sm:text-sm font-bold text-blue-900">開放學員一鍵登記參賽報名意向</span>
                        </label>
                        <div className="flex justify-end gap-3 pt-2">
                            <button type="button" onClick={() => setShowAddModal(false)} className="px-5 py-3 rounded-xl bg-slate-100 text-slate-600 font-bold hover:bg-slate-200">
                                取消
                            </button>
                            <button type="submit" disabled={isSaving} className="px-7 py-3 rounded-xl bg-blue-600 text-white font-black hover:bg-blue-700 shadow-lg shadow-blue-200 disabled:opacity-50">
                                {isSaving ? '發佈中...' : '發佈公告'}
                            </button>
                        </div>
                    </form>
                </div>
            )}

            <div className="bg-white p-6 sm:p-10 lg:p-12 rounded-3xl sm:rounded-[3.5rem] border border-slate-100 shadow-sm relative overflow-hidden">
                <div className="absolute -right-10 -top-10 text-slate-50 rotate-12 pointer-events-none">
                    <Megaphone size={120}/>
                </div>
                
                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-8 sm:mb-10 relative z-10">
                    <div>
                        <h3 className="text-2xl sm:text-3xl font-black">最新比賽與公告</h3>
                        <p className="text-slate-400 text-xs mt-1">追蹤校隊最新動態、賽程詳情與線上報名意向</p>
                    </div>
                    {role === 'admin' && (
                        <div className="flex gap-2 w-full sm:w-auto">
                            <button 
                                onClick={generateCompetitionRoster} 
                                className="flex-1 sm:flex-none px-4 py-3.5 bg-emerald-500 text-white rounded-2xl shadow-lg shadow-emerald-100 hover:bg-emerald-600 transition-all flex items-center justify-center gap-2" 
                                title="生成推薦名單"
                            >
                                <ListChecks size={20}/>
                                <span className="text-xs font-black">推薦名單</span>
                            </button>
                            <button 
                                onClick={() => setShowAddModal(true)} 
                                className="px-4 py-3.5 bg-blue-600 text-white rounded-2xl shadow-lg shadow-blue-100 hover:bg-blue-700 transition-all flex items-center justify-center gap-1.5"
                                title="新增公告"
                            >
                                <Plus size={20}/>
                                <span className="text-xs font-black sm:hidden">新增</span>
                            </button>
                        </div>
                    )}
                </div>
                
                <div className="space-y-4 relative z-10">
                    {competitions.length === 0 && (
                        <div className="text-center py-16 sm:py-20 bg-slate-50 rounded-3xl border border-dashed border-slate-200">
                            <p className="text-slate-300 font-black">目前暫無公告發佈</p>
                        </div>
                    )}
                    
                    {[...competitions].sort((a,b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0)).map(c => {
                        const rsvpList = Object.values(c.rsvps || {});
                        const isSignedUp = Boolean(currentUid && c.rsvps?.[currentUid]);
                        const rsvpEnabled = c.allowRsvp !== false;
                        const isExpanded = expandedRsvpCompId === c.id;

                        return (
                            <div key={c.id} className="p-5 sm:p-8 bg-slate-50 rounded-3xl border border-slate-100 hover:bg-white hover:shadow-lg hover:shadow-slate-100 transition-all group space-y-4">
                                <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                                    <div className="flex gap-4 sm:gap-6 items-center flex-1 min-w-0">
                                        <div className="w-12 h-12 sm:w-14 sm:h-14 bg-white rounded-2xl flex items-center justify-center text-blue-600 shadow-sm shrink-0">
                                            <TrophyIcon size={24}/>
                                        </div>
                                        <div className="min-w-0">
                                            <p className="font-black text-lg sm:text-xl text-slate-800 break-words">{c.title}</p>
                                            <div className="flex flex-wrap items-center gap-3 text-slate-400 text-[11px] font-black uppercase tracking-widest mt-1">
                                                <span className="flex items-center gap-1"><CalendarIcon size={12}/> {c.date}</span>
                                                {rsvpEnabled && (
                                                    <span className="bg-blue-100/80 text-blue-700 px-2.5 py-0.5 rounded-full flex items-center gap-1">
                                                        <Users size={11} /> 已報名 {rsvpList.length} 人
                                                    </span>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                    
                                    <div className="flex flex-wrap items-center gap-2.5 w-full md:w-auto">
                                        {role === 'student' && rsvpEnabled && (
                                            <button
                                                onClick={() => handleToggleCompetitionRsvp(c)}
                                                className={`flex-1 md:flex-none px-4 py-3 rounded-xl text-xs font-black transition-all flex items-center justify-center gap-1.5 ${
                                                    isSignedUp
                                                        ? 'bg-emerald-100 text-emerald-700 border border-emerald-300 hover:bg-emerald-200'
                                                        : 'bg-indigo-600 text-white hover:bg-indigo-700 shadow-md shadow-indigo-100'
                                                }`}
                                            >
                                                <UserCheck size={14} />
                                                {isSignedUp ? '已報名 (點擊取消)' : '我要報名參賽'}
                                            </button>
                                        )}

                                        {role === 'admin' && rsvpEnabled && (
                                            <button
                                                onClick={() => setExpandedRsvpCompId(isExpanded ? null : c.id)}
                                                className="flex-1 md:flex-none px-4 py-3 bg-white border border-slate-200 text-slate-700 hover:border-blue-400 hover:text-blue-600 rounded-xl text-xs font-black transition-all flex items-center justify-center gap-1.5"
                                            >
                                                <Users size={14} /> 報名名單 ({rsvpList.length})
                                            </button>
                                        )}

                                        <button 
                                            onClick={() => handleOpenLink(c.url)}
                                            className={`flex-1 md:flex-none px-5 py-3 border rounded-xl text-xs font-black transition-all flex items-center justify-center gap-1.5 ${c.url ? 'bg-blue-600 text-white border-transparent hover:bg-blue-700' : 'bg-white border-slate-200 text-slate-400 hover:text-slate-600'}`}
                                        >
                                            <ExternalLink size={14}/> 查看詳情
                                        </button>

                                        {role === 'admin' && (
                                            <button onClick={() => deleteItem('competitions', c.id)} className="p-3 text-slate-300 hover:text-red-500">
                                                <Trash2 size={18}/>
                                            </button>
                                        )}
                                    </div>
                                </div>

                                {/* 教練展開查看報名隊員名單 */}
                                {role === 'admin' && isExpanded && (
                                    <div className="pt-4 border-t border-slate-200/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3 animate-in fade-in">
                                        {rsvpList.length === 0 ? (
                                            <p className="text-xs text-slate-400">目前尚無學員登記報名此賽事。</p>
                                        ) : (
                                            <>
                                                <div className="flex flex-wrap gap-2">
                                                    {rsvpList.map((p, idx) => (
                                                        <span key={idx} className="px-3 py-1 bg-white border border-slate-200 rounded-full text-xs font-bold text-slate-700">
                                                            {p.name} <span className="text-slate-400">({p.class} {p.classNo})</span>
                                                        </span>
                                                    ))}
                                                </div>
                                                <button
                                                    onClick={() => copyRsvpList(c)}
                                                    className="self-end sm:self-center shrink-0 px-3.5 py-2 bg-blue-50 text-blue-600 hover:bg-blue-100 rounded-xl text-xs font-black flex items-center gap-1.5"
                                                >
                                                    <Copy size={13} /> 複製名單
                                                </button>
                                            </>
                                        )}
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </div>
            </div>
        </div>
    );
}
