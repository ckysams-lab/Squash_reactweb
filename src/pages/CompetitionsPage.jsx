// src/pages/CompetitionsPage.jsx
import React, { useState } from 'react';
import { Megaphone, ListChecks, Plus, Trophy as TrophyIcon, Calendar as CalendarIcon, ExternalLink, Trash2, X } from 'lucide-react';
import { collection, addDoc, serverTimestamp } from 'firebase/firestore';
import { sanitizeHttpUrl } from '../utils/helpers';
import { useFeedback } from '../context/FeedbackContext';

export default function CompetitionsPage({
    role,
    competitions,
    generateCompetitionRoster,
    deleteItem,
    db,
    appId
}) {
    const { toast } = useFeedback();
    const [showAddModal, setShowAddModal] = useState(false);
    const [form, setForm] = useState({
        title: '',
        date: new Date().toISOString().split('T')[0],
        url: '',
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
                createdAt: serverTimestamp()
            });
            toast.success('比賽公告發佈成功！');
            setForm({ title: '', date: new Date().toISOString().split('T')[0], url: '' });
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

    return (
        <div className="space-y-10 animate-in fade-in duration-500 font-bold">
            {showAddModal && (
                <div className="fixed inset-0 z-[300] bg-slate-900/70 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setShowAddModal(false)}>
                    <form onSubmit={handleAddCompetition} className="bg-white rounded-[2.5rem] w-full max-w-lg p-8 shadow-2xl relative space-y-5" onClick={(e) => e.stopPropagation()}>
                        <div className="flex justify-between items-center border-b border-slate-100 pb-4">
                            <h3 className="text-2xl font-black text-slate-800">新增比賽與公告</h3>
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
                            <label className="text-xs font-bold text-slate-500 block mb-1.5">發佈日期 *</label>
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
                        <div className="flex justify-end gap-3 pt-2">
                            <button type="button" onClick={() => setShowAddModal(false)} className="px-6 py-3 rounded-xl bg-slate-100 text-slate-600 font-bold hover:bg-slate-200">
                                取消
                            </button>
                            <button type="submit" disabled={isSaving} className="px-8 py-3 rounded-xl bg-blue-600 text-white font-black hover:bg-blue-700 shadow-lg shadow-blue-200 disabled:opacity-50">
                                {isSaving ? '發佈中...' : '發佈公告'}
                            </button>
                        </div>
                    </form>
                </div>
            )}

            <div className="bg-white p-12 rounded-[4rem] border border-slate-100 shadow-sm relative overflow-hidden">
                <div className="absolute -right-10 -top-10 text-slate-50 rotate-12">
                    <Megaphone size={120}/>
                </div>
                
                <div className="flex justify-between items-center mb-10 relative z-10">
                    <div>
                        <h3 className="text-3xl font-black">最新比賽與公告</h3>
                        <p className="text-slate-400 text-xs mt-1">追蹤校隊最新動態與賽程詳情</p>
                    </div>
                    {role === 'admin' && (
                        <div className="flex gap-2">
                            <button 
                                onClick={generateCompetitionRoster} 
                                className="p-4 bg-emerald-500 text-white rounded-2xl shadow-xl shadow-emerald-100 hover:bg-emerald-600 transition-all flex items-center gap-2" 
                                title="生成推薦名單"
                            >
                                <ListChecks size={24}/>
                                <span className="text-xs font-black">推薦名單</span>
                            </button>
                            <button 
                                onClick={() => setShowAddModal(true)} 
                                className="p-4 bg-blue-600 text-white rounded-2xl shadow-xl shadow-blue-100 hover:bg-blue-700 transition-all"
                                title="新增公告"
                            >
                                <Plus size={24}/>
                            </button>
                        </div>
                    )}
                </div>
                
                <div className="space-y-4 relative z-10">
                    {competitions.length === 0 && (
                        <div className="text-center py-20 bg-slate-50 rounded-[3rem] border border-dashed border-slate-200">
                            <p className="text-slate-300 font-black">目前暫無公告發佈</p>
                        </div>
                    )}
                    
                    {[...competitions].sort((a,b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0)).map(c => (
                        <div key={c.id} className="p-8 bg-slate-50 rounded-[2.5rem] border border-slate-100 flex flex-col md:flex-row justify-between items-start md:items-center gap-4 hover:bg-white hover:shadow-lg hover:shadow-slate-100 transition-all group">
                            <div className="flex gap-6 items-center flex-1">
                                <div className="w-14 h-14 bg-white rounded-2xl flex items-center justify-center text-blue-600 shadow-sm group-hover:scale-110 transition-all">
                                    <TrophyIcon size={24}/>
                                </div>
                                <div>
                                    <p className="font-black text-xl text-slate-800">{c.title}</p>
                                    <div className="flex items-center gap-2 text-slate-400 text-[10px] font-black uppercase tracking-widest mt-1">
                                        <CalendarIcon size={12}/> {c.date}
                                    </div>
                                </div>
                            </div>
                            
                            <div className="flex items-center gap-3 w-full md:w-auto">
                                <button 
                                    onClick={() => handleOpenLink(c.url)}
                                    className={`flex-1 md:flex-none px-6 py-3 border rounded-xl text-xs font-black transition-all flex items-center gap-2 ${c.url ? 'bg-blue-600 text-white border-transparent hover:bg-blue-700' : 'bg-white border-slate-200 text-slate-400 hover:text-slate-600'}`}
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
                    ))}
                </div>
            </div>
        </div>
    );
}
