// src/pages/CompetitionsPage.jsx (Version 3.0 - Live HK Squash & ASF Feed + One-Click Import + Student RSVP)
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
    Megaphone, ListChecks, Plus, Trophy as TrophyIcon, Calendar as CalendarIcon,
    ExternalLink, Trash2, X, UserCheck, Users, Copy, Globe, RefreshCw, Sparkles, CheckCircle2, Loader2,
    FileDown, Printer
} from 'lucide-react';
import { collection, addDoc, doc, updateDoc, deleteField, serverTimestamp } from 'firebase/firestore';
import { auth } from '../firebase';
import { sanitizeHttpUrl, getHkTodayStr } from '../utils/helpers';
import { parseAsfStrapiJson, deduplicateFeedItems } from '../features/competitions/feedParser';
import { buildCompetitionEntryCsv, printCompetitionEntrySheet } from '../features/competitions/entryExport';
import { useFeedback } from '../context/FeedbackContext';
import { findUnrespondedStudents, buildRsvpReminderWhatsApp } from '../features/fitness/benchmarks';
import HomeBanner from '../components/HomeBanner';

const OFFICIAL_FEED_CACHE_KEY = 'squash_pro_official_feed_cache_v1';
const OFFICIAL_FEED_TTL_MS = 15 * 60 * 1000;

export default function CompetitionsPage({
    role,
    currentUserInfo,
    students = [],
    competitions,
    generateCompetitionRoster,
    deleteItem,
    systemConfig,
    db,
    appId
}) {
    const { toast } = useFeedback();
    const [showAddModal, setShowAddModal] = useState(false);
    const [expandedRsvpCompId, setExpandedRsvpCompId] = useState(null);
    const [form, setForm] = useState({
        title: '',
        date: getHkTodayStr(),
        url: '',
        allowRsvp: true,
    });
    const [isSaving, setIsSaving] = useState(false);

    // --- 官方賽事自動情報站（HK Squash & ASF）---
    const [officialFeed, setOfficialFeed] = useState({ items: [], sources: null, updatedAt: null });
    const [feedLoading, setFeedLoading] = useState(false);
    const [feedError, setFeedError] = useState('');
    const [feedFilter, setFeedFilter] = useState('ALL'); // 'ALL' | 'hksquash' | 'asf' | 'junior'
    const [importingFeedId, setImportingFeedId] = useState(null);

    const loadOfficialFeed = useCallback(async (forceRefresh = false) => {
        if (!forceRefresh) {
            try {
                const rawCache = window.sessionStorage?.getItem(OFFICIAL_FEED_CACHE_KEY);
                if (rawCache) {
                    const cached = JSON.parse(rawCache);
                    if (cached?.savedAt && Date.now() - cached.savedAt < OFFICIAL_FEED_TTL_MS && Array.isArray(cached.items)) {
                        setOfficialFeed({
                            items: cached.items,
                            sources: cached.sources || null,
                            updatedAt: cached.updatedAt || null,
                        });
                        return;
                    }
                }
            } catch {
                // ignore malformed cache
            }
        }

        setFeedLoading(true);
        setFeedError('');
        let serverItems = [];
        let serverSources = null;
        let serverUpdatedAt = null;
        let serverFailed = false;

        try {
            const endpoint = forceRefresh ? `/api/squash-feed?t=${Date.now()}` : '/api/squash-feed';
            const res = await fetch(endpoint);
            const contentType = res.headers.get('content-type') || '';
            if (!res.ok || !contentType.includes('application/json')) {
                serverFailed = true;
            } else {
                const data = await res.json();
                serverItems = Array.isArray(data.items) ? data.items : [];
                serverSources = data.sources || null;
                serverUpdatedAt = data.updatedAt || null;
            }
        } catch (err) {
            console.warn('[CompetitionsPage] /api/squash-feed unavailable:', err);
            serverFailed = true;
        }

        // 若伺服器端未能取得 ASF AJSS 賽事（例如海外機房被限流或本地開發模式），直接由瀏覽器直連 ASF 官方公開 Strapi JSON API
        const hasAsfFromServer = serverItems.some((i) => i.source === 'asf');
        let clientAsfItems = [];
        if (!hasAsfFromServer) {
            try {
                const asfApiUrl =
                    'https://api.asiansquash.org/api/events?filters[category][$eq]=ajss&filters[type][$eq]=coming&populate[link][populate]=*&sort=id:desc&pagination[pageSize]=20';
                const asfRes = await fetch(asfApiUrl);
                if (asfRes.ok) {
                    const asfJson = await asfRes.json();
                    clientAsfItems = parseAsfStrapiJson(asfJson, {
                        source: 'asf',
                        sourceLabel: 'ASF 亞青巡迴賽 (AJSS)',
                        portalUrl: 'https://www.asiansquash.org/eventpage/ajss-event',
                        forceJunior: true,
                    });
                }
            } catch (asfErr) {
                console.warn('[CompetitionsPage] Direct ASF API fallback failed:', asfErr);
            }
        }

        const mergedItems = deduplicateFeedItems([...serverItems, ...clientAsfItems]);
        const nextFeed = {
            items: mergedItems,
            sources: serverSources,
            updatedAt: serverUpdatedAt || new Date().toISOString(),
        };
        setOfficialFeed(nextFeed);

        if (mergedItems.length > 0) {
            try {
                window.sessionStorage?.setItem(
                    OFFICIAL_FEED_CACHE_KEY,
                    JSON.stringify({ ...nextFeed, savedAt: Date.now() })
                );
            } catch {
                // ignore storage quota errors
            }
        }

        if (mergedItems.length === 0 && serverFailed) {
            setFeedError('暫時無法自動抓取官網公告，您仍可點擊上方連結直達官網查看。');
        } else if (forceRefresh) {
            toast.success(`已同步最新官方賽事（共 ${mergedItems.length} 則）`);
        }

        setFeedLoading(false);
    }, [toast]);

    useEffect(() => {
        loadOfficialFeed(false);
    }, [loadOfficialFeed]);

    const importedUrlSet = useMemo(
        () => new Set((competitions || []).map((c) => String(c.url || '').replace(/\/$/, '').toLowerCase()).filter(Boolean)),
        [competitions]
    );
    const importedTitleSet = useMemo(
        () => new Set((competitions || []).map((c) => String(c.title || '').trim().toLowerCase()).filter(Boolean)),
        [competitions]
    );

    const filteredFeedItems = useMemo(() => {
        return (officialFeed.items || []).filter((item) => {
            if (feedFilter === 'hksquash') return item.source === 'hksquash';
            if (feedFilter === 'asf') return item.source === 'asf';
            if (feedFilter === 'junior') return Boolean(item.isJunior);
            return true;
        });
    }, [officialFeed.items, feedFilter]);

    const handleImportOfficialItem = async (item) => {
        if (role !== 'admin' || !db || !appId) return;
        const safeUrl = sanitizeHttpUrl(item.url) || '';
        setImportingFeedId(item.id);
        try {
            await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'competitions'), {
                title: `[${item.source === 'hksquash' ? 'HK Squash' : 'ASF'}] ${item.title}`,
                date: item.date || getHkTodayStr(),
                url: safeUrl,
                source: item.source,
                allowRsvp: true,
                rsvps: {},
                createdAt: serverTimestamp(),
            });
            toast.success(`已將「${item.title}」發佈至校隊比賽與公告，並開放學員報名！`);
        } catch (err) {
            console.error('Import official competition failed:', err);
            toast.error('匯入失敗，請檢查網絡連線。');
        } finally {
            setImportingFeedId(null);
        }
    };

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
            setForm({ title: '', date: getHkTodayStr(), url: '', allowRsvp: true });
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
        <div className="space-y-6 animate-in fade-in duration-300">
            {/* 首頁宣傳橫額（支援 PDF / 圖片，教練可直接點擊上傳或更換） */}
            <HomeBanner systemConfig={systemConfig} role={role} db={db} appId={appId} />

            {showAddModal && (
                <div
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="add-competition-modal-title"
                    className="fixed inset-0 z-[300] bg-slate-950/50 backdrop-blur-[2px] flex items-center justify-center p-4"
                    onClick={() => setShowAddModal(false)}
                >
                    <form onSubmit={handleAddCompetition} className="bg-white rounded-2xl w-full max-w-lg p-6 sm:p-7 shadow-2xl border border-slate-200/90 relative space-y-4" onClick={(e) => e.stopPropagation()}>
                        <div className="flex justify-between items-center border-b border-slate-100 pb-3.5">
                            <h3 id="add-competition-modal-title" className="text-lg font-bold text-[#0B1B3A]">新增比賽與公告</h3>
                            <button type="button" onClick={() => setShowAddModal(false)} className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100" aria-label="關閉視窗">
                                <X size={18} />
                            </button>
                        </div>
                        <div>
                            <label className="text-xs font-semibold text-slate-700 block mb-1.5">公告標題 *</label>
                            <input
                                type="text"
                                required
                                value={form.title}
                                onChange={(e) => setForm({ ...form, title: e.target.value })}
                                placeholder="例如：全港校際壁球錦標賽報名"
                                className="w-full bg-white border border-slate-300/90 focus:border-[#0B1B3A] focus:ring-2 focus:ring-[#0B1B3A]/15 rounded-xl px-3.5 py-2.5 text-sm font-medium outline-none transition-colors"
                            />
                        </div>
                        <div>
                            <label className="text-xs font-semibold text-slate-700 block mb-1.5">比賽 / 發佈日期 *</label>
                            <input
                                type="date"
                                required
                                value={form.date}
                                onChange={(e) => setForm({ ...form, date: e.target.value })}
                                className="w-full bg-white border border-slate-300/90 focus:border-[#0B1B3A] focus:ring-2 focus:ring-[#0B1B3A]/15 rounded-xl px-3.5 py-2.5 text-sm font-medium outline-none transition-colors"
                            />
                        </div>
                        <div>
                            <label className="text-xs font-semibold text-slate-700 block mb-1.5">相關連結 (https://... 可選)</label>
                            <input
                                type="url"
                                value={form.url}
                                onChange={(e) => setForm({ ...form, url: e.target.value })}
                                placeholder="https://drive.google.com/..."
                                className="w-full bg-white border border-slate-300/90 focus:border-[#0B1B3A] focus:ring-2 focus:ring-[#0B1B3A]/15 rounded-xl px-3.5 py-2.5 text-sm font-medium outline-none transition-colors"
                            />
                        </div>
                        <label className="flex items-center gap-2.5 cursor-pointer select-none bg-slate-50 p-3.5 rounded-xl border border-slate-200/80">
                            <input
                                type="checkbox"
                                checked={form.allowRsvp}
                                onChange={(e) => setForm({ ...form, allowRsvp: e.target.checked })}
                                className="w-4 h-4 accent-[#0B1B3A] rounded"
                            />
                            <span className="text-xs sm:text-sm font-medium text-slate-700">開放學員一鍵登記參賽報名意向</span>
                        </label>
                        <div className="flex justify-end gap-2.5 pt-2">
                            <button type="button" onClick={() => setShowAddModal(false)} className="px-4 py-2.5 rounded-xl bg-white border border-slate-200 text-slate-700 text-sm font-medium hover:bg-slate-50 transition-colors">
                                取消
                            </button>
                            <button type="submit" disabled={isSaving} className="px-5 py-2.5 rounded-xl bg-[#0B1B3A] text-white text-sm font-semibold hover:bg-[#132954] shadow-xs disabled:opacity-50 transition-colors">
                                {isSaving ? '發佈中...' : '發佈公告'}
                            </button>
                        </div>
                    </form>
                </div>
            )}

            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_3px_rgba(11,27,58,0.04)] relative overflow-hidden">
                {/* 沉穩皇家深藍頂部標頭 */}
                <div className="bg-[#0B1B3A] px-6 sm:px-7 py-5 sm:py-6 text-white relative overflow-hidden">
                    <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 relative z-10">
                        <div>
                            <p className="text-[11px] font-semibold tracking-[0.16em] uppercase text-[#E5C158] mb-1">
                                OFFICIAL BULLETIN · 校隊官方資訊
                            </p>
                            <h3 className="text-xl sm:text-2xl font-bold tracking-tight text-white">最新比賽與公告</h3>
                            <p className="text-slate-300/85 text-xs sm:text-sm font-normal mt-1">追蹤校隊最新動態、賽程詳情與線上報名意向</p>
                        </div>
                        {role === 'admin' && (
                            <div className="flex gap-2 w-full sm:w-auto">
                                <button
                                    onClick={generateCompetitionRoster}
                                    className="flex-1 sm:flex-none px-4 py-2.5 bg-white/10 hover:bg-white/15 text-white border border-white/15 rounded-xl text-xs font-semibold transition-colors flex items-center justify-center gap-2"
                                    title="生成推薦名單"
                                >
                                    <ListChecks size={17} className="text-[#F3D98B]" />
                                    <span className="text-xs font-black">推薦名單</span>
                                </button>
                                <button
                                    onClick={() => setShowAddModal(true)}
                                    className="px-4 py-2.5 bg-gradient-to-r from-[#C9A227] to-[#E2BE4D] text-[#0B1B3A] rounded-xl shadow-md hover:brightness-105 transition-all flex items-center justify-center gap-1.5"
                                    title="新增公告"
                                >
                                    <Plus size={17}/>
                                    <span className="text-xs font-black">新增公告</span>
                                </button>
                            </div>
                        )}
                    </div>
                </div>

                <div className="p-5 sm:p-8 space-y-4 relative z-10">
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

                                {/* 教練展開查看報名隊員名單 ＋ 未回覆催促 */}
                                {role === 'admin' && isExpanded && (() => {
                                    const unresponded = findUnrespondedStudents(students, c.rsvps || {});
                                    return (
                                        <div className="pt-4 border-t border-slate-200/70 space-y-3 animate-in fade-in">
                                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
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
                                                        <div className="flex flex-wrap items-center gap-1.5 self-end sm:self-center shrink-0">
                                                            <button
                                                                onClick={() => copyRsvpList(c)}
                                                                className="px-3 py-2 bg-blue-50 text-blue-600 hover:bg-blue-100 rounded-xl text-xs font-black flex items-center gap-1.5"
                                                            >
                                                                <Copy size={13} /> 複製名單
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={() => {
                                                                    const csv = buildCompetitionEntryCsv({ competition: c, rsvpList, students });
                                                                    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
                                                                    const url = URL.createObjectURL(blob);
                                                                    const a = document.createElement('a');
                                                                    a.href = url;
                                                                    a.download = `比賽報名表_${(c.title || 'squash').replace(/[^\w\u4e00-\u9fff-]+/g, '_')}.csv`;
                                                                    a.click();
                                                                    setTimeout(() => URL.revokeObjectURL(url), 2000);
                                                                    toast.success(`已匯出 ${rsvpList.length} 人報名表 CSV（含自動 U9/U11/U13 年齡組別）！`);
                                                                }}
                                                                className="px-3 py-2 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 rounded-xl text-xs font-black flex items-center gap-1.5"
                                                            >
                                                                <FileDown size={13} /> 報名表 CSV
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={() => {
                                                                    const ok = printCompetitionEntrySheet({ competition: c, rsvpList, students });
                                                                    if (!ok) toast.warning('瀏覽器封鎖了列印視窗，請允許彈出視窗。');
                                                                }}
                                                                className="px-3 py-2 bg-slate-900 text-white hover:bg-slate-800 rounded-xl text-xs font-black flex items-center gap-1.5"
                                                            >
                                                                <Printer size={13} /> 列印帶隊點名表
                                                            </button>
                                                        </div>
                                                    </>
                                                )}
                                            </div>
                                            {unresponded.length > 0 && (
                                                <div className="p-3.5 rounded-2xl bg-amber-50/80 border border-amber-200 space-y-2">
                                                    <div className="flex items-center justify-between gap-2">
                                                        <span className="text-xs font-black text-amber-900">
                                                            ⏳ 尚未報名／回覆 ({unresponded.length} 人)
                                                        </span>
                                                        <button
                                                            type="button"
                                                            onClick={async () => {
                                                                const msg = buildRsvpReminderWhatsApp({
                                                                    title: c.title,
                                                                    date: c.date,
                                                                    unrespondedStudents: unresponded,
                                                                });
                                                                try {
                                                                    await navigator.clipboard.writeText(msg);
                                                                    toast.success(`已複製 ${unresponded.length} 位未回覆名單催促訊息，可直接貼到 WhatsApp！`);
                                                                } catch {
                                                                    toast.error('複製失敗，請檢查瀏覽器權限。');
                                                                }
                                                            }}
                                                            className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-[11px] font-black flex items-center gap-1"
                                                        >
                                                            <Copy size={12} /> 複製 WhatsApp 催促名單
                                                        </button>
                                                    </div>
                                                    <div className="flex flex-wrap gap-1.5">
                                                        {unresponded.slice(0, 20).map((s) => (
                                                            <span key={s.id} className="px-2.5 py-0.5 bg-white text-amber-900 border border-amber-200 rounded-full text-[11px] font-bold">
                                                                {s.name}{s.class ? `(${s.class})` : ''}
                                                            </span>
                                                        ))}
                                                        {unresponded.length > 20 && (
                                                            <span className="text-[11px] font-bold text-amber-700">…等共 {unresponded.length} 人</span>
                                                        )}
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    );
                                })()}
                            </div>
                        );
                    })}
                </div>
            </div>

            {/* 🌐 HK Squash & ASF 官方賽事自動情報站 */}
            <div className="bg-white p-6 sm:p-8 rounded-2xl border border-slate-200/80 shadow-xs space-y-6">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-100 pb-6">
                    <div className="flex items-start gap-4">
                        <div className="p-3.5 bg-indigo-50 text-indigo-600 rounded-2xl shrink-0">
                            <Globe size={26} />
                        </div>
                        <div>
                            <div className="flex flex-wrap items-center gap-2">
                                <h3 className="text-xl sm:text-2xl font-black text-slate-800">官方賽事自動情報站</h3>
                                <span className="text-[10px] font-black px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-600 border border-indigo-100">
                                    HK Squash + ASF 自動同步
                                </span>
                            </div>
                            <p className="text-xs text-slate-400 mt-1">
                                自動抓取中國香港壁球總會與亞洲壁球總會最新賽事公告；教練可一鍵匯入成為校隊報名公告
                                {officialFeed.updatedAt && (
                                    <span className="ml-2 text-slate-300">
                                        • 更新於 {new Date(officialFeed.updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                    </span>
                                )}
                            </p>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        <a
                            href="https://www.hksquash.org.hk/public/index.php/tournaments/list/pages_id/4.html"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-3.5 py-2.5 bg-blue-50 text-blue-700 hover:bg-blue-100 rounded-xl text-xs font-black flex items-center gap-1.5 transition-all"
                        >
                            HK Squash 官網 <ExternalLink size={12} />
                        </a>
                        <a
                            href="https://www.asiansquash.org/eventpage/ajss-event"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-3.5 py-2.5 bg-purple-50 text-purple-700 hover:bg-purple-100 rounded-xl text-xs font-black flex items-center gap-1.5 transition-all"
                        >
                            ASF AJSS 官網 <ExternalLink size={12} />
                        </a>
                        <button
                            type="button"
                            disabled={feedLoading}
                            onClick={() => loadOfficialFeed(true)}
                            className="px-4 py-2.5 bg-slate-900 text-white hover:bg-slate-800 rounded-xl text-xs font-black flex items-center gap-1.5 transition-all disabled:opacity-50"
                        >
                            <RefreshCw size={13} className={feedLoading ? 'animate-spin' : ''} />
                            {feedLoading ? '同步中...' : '立即同步'}
                        </button>
                    </div>
                </div>

                {/* 來源與青少年篩選標籤 */}
                <div className="flex flex-wrap items-center gap-2">
                    {[
                        { id: 'ALL', label: `全部官方公告 (${officialFeed.items.length})` },
                        { id: 'hksquash', label: `🇭🇰 HK Squash (${officialFeed.items.filter((i) => i.source === 'hksquash').length})` },
                        { id: 'asf', label: `🌏 ASF 亞洲壁聯 (${officialFeed.items.filter((i) => i.source === 'asf').length})` },
                        { id: 'junior', label: `🌟 青少年 / 學界推薦 (${officialFeed.items.filter((i) => i.isJunior).length})` },
                    ].map((tab) => (
                        <button
                            key={tab.id}
                            type="button"
                            onClick={() => setFeedFilter(tab.id)}
                            className={`px-3.5 py-2 rounded-xl text-xs font-black transition-all ${
                                feedFilter === tab.id
                                    ? 'bg-indigo-600 text-white shadow-sm'
                                    : 'bg-slate-50 text-slate-500 hover:bg-slate-100 border border-slate-100'
                            }`}
                        >
                            {tab.label}
                        </button>
                    ))}
                </div>

                {/* 情報列表 */}
                {feedLoading && officialFeed.items.length === 0 ? (
                    <div className="py-14 text-center text-slate-400 flex flex-col items-center gap-3">
                        <Loader2 size={28} className="animate-spin text-indigo-500" />
                        <p className="text-xs font-bold">正在連接 HK Squash 與 ASF 官網抓取最新賽事...</p>
                    </div>
                ) : feedError ? (
                    <div className="py-10 px-6 bg-amber-50/70 border border-amber-200 rounded-3xl text-center space-y-2">
                        <p className="text-sm font-black text-amber-800">{feedError}</p>
                        <p className="text-xs text-amber-700">您可點擊上方「HK Squash 官網」或「ASF 亞壁聯官網」直接瀏覽最新賽事。</p>
                    </div>
                ) : filteredFeedItems.length === 0 ? (
                    <div className="py-12 text-center bg-slate-50 rounded-3xl border border-dashed border-slate-200 text-slate-400 text-xs">
                        此分類暫無抓取到官方公告，可點「立即同步」重試或直接前往官網查看。
                    </div>
                ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {filteredFeedItems.map((item) => {
                            const normUrl = String(item.url || '').replace(/\/$/, '').toLowerCase();
                            const normTitle = String(item.title || '').trim().toLowerCase();
                            const alreadyImported =
                                importedUrlSet.has(normUrl) ||
                                importedTitleSet.has(normTitle) ||
                                importedTitleSet.has(`[${item.source === 'hksquash' ? 'hk squash' : 'asf'}] ${normTitle}`);
                            const isImporting = importingFeedId === item.id;

                            return (
                                <div
                                    key={item.id}
                                    className="p-5 bg-slate-50/80 hover:bg-white rounded-3xl border border-slate-100 hover:border-indigo-200 hover:shadow-md transition-all flex flex-col justify-between gap-3"
                                >
                                    <div className="space-y-2">
                                        <div className="flex flex-wrap items-center gap-1.5">
                                            <span className={`text-[10px] font-black px-2.5 py-0.5 rounded-full ${
                                                item.source === 'hksquash'
                                                    ? 'bg-blue-100 text-blue-700'
                                                    : 'bg-purple-100 text-purple-700'
                                            }`}>
                                                {item.sourceLabel}
                                            </span>
                                            {item.isJunior && (
                                                <span className="text-[10px] font-black px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-700 flex items-center gap-1">
                                                    <Sparkles size={10} /> 青少年推薦
                                                </span>
                                            )}
                                            {item.date && (
                                                <span className="text-[10px] font-bold text-slate-400 flex items-center gap-1 ml-auto">
                                                    <CalendarIcon size={11} /> {item.date}
                                                </span>
                                            )}
                                        </div>
                                        <h4 className="text-sm sm:text-base font-black text-slate-800 leading-snug">
                                            {item.title}
                                        </h4>
                                        {item.summary && (
                                            <p className="text-xs text-slate-500 line-clamp-2">{item.summary}</p>
                                        )}
                                    </div>

                                    <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                                        <button
                                            type="button"
                                            onClick={() => handleOpenLink(item.url)}
                                            className="px-3.5 py-2 bg-white border border-slate-200 text-slate-600 hover:text-blue-600 hover:border-blue-300 rounded-xl text-xs font-black flex items-center gap-1.5 transition-all"
                                        >
                                            <ExternalLink size={12} /> 前往官網
                                        </button>

                                        {role === 'admin' && (
                                            alreadyImported ? (
                                                <span className="px-3 py-2 bg-emerald-50 text-emerald-700 rounded-xl text-xs font-black flex items-center gap-1">
                                                    <CheckCircle2 size={13} /> 已發佈至校隊
                                                </span>
                                            ) : (
                                                <button
                                                    type="button"
                                                    disabled={isImporting}
                                                    onClick={() => handleImportOfficialItem(item)}
                                                    className="px-3.5 py-2 bg-indigo-600 text-white hover:bg-indigo-700 rounded-xl text-xs font-black flex items-center gap-1.5 shadow-sm transition-all disabled:opacity-50"
                                                >
                                                    {isImporting ? <Loader2 size={12} className="animate-spin" /> : <Plus size={13} />}
                                                    一鍵發佈至校隊公告
                                                </button>
                                            )
                                        )}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>
        </div>
    );
}
