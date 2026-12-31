// src/pages/MyDashboardPage.jsx (Version 3.0 - Athlete Home Hub: 1-Tap RSVP, Home Practice Streak, FIFA Card & Match Feed)
import React, { useState, useMemo, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    X, Save, Loader2, Pencil, Flag, KeyRound, Lock, Calendar, CalendarPlus, MapPin,
    CheckCircle2, AlertCircle, Swords, Flame, Sparkles, CreditCard, ChevronRight, Dumbbell, ClipboardCheck
} from 'lucide-react';
import { collection, onSnapshot, doc, setDoc, updateDoc, serverTimestamp, query, orderBy, limit } from 'firebase/firestore';
import PlayerDashboard from '../components/PlayerDashboard';
import KidQuestBoard from '../components/KidQuestBoard';
import HomeBanner from '../components/HomeBanner';
import { ACHIEVEMENT_DATA } from '../constants/data';
import { db, auth, EmailAuthProvider, reauthenticateWithCredential, updatePassword } from '../firebase';
import { APP_ID } from '../config';
import { getHkTodayStr } from '../utils/helpers';
import { buildSchedulesIcs, downloadIcsFile } from '../utils/ical';
import { useFeedback } from '../context/FeedbackContext';
import {
    HOME_PRACTICE_DRILLS,
    computePracticeStats,
    getNextStudentSchedule,
    getUpcomingStudentMatches,
    getRecentStudentMatches,
} from '../features/studentHub/model';

export default function MyDashboardPage({
    currentUserInfo,
    rankedStudents,
    playerDashboardData,
    setViewingBadge,
    tacticalShots,
    role,
    handleCheerMatch,
    showcaseEditorOpen,
    setShowcaseEditorOpen,
    selectedFeaturedBadges,
    setSelectedFeaturedBadges,
    handleSaveFeaturedBadges,
    isUpdating,
    playerJournals,
    handleAddJournalEntry,
    handleReplyJournalEntry,
    attendanceLogs = [],
    leagueMatches = [],
    schedules = [],
    achievements = [],
    assessments = [],
    setShowPlayerCard,
    systemConfig,
    appId = APP_ID
}) {
    const navigate = useNavigate();
    const { toast, promptDialog } = useFeedback();
    const activeStudent = rankedStudents.find(s => s.id === currentUserInfo?.id) || currentUserInfo;
    const todayStr = getHkTodayStr();
    const currentUid = auth.currentUser?.uid;

    // 學員今日行動中樞資料
    const nextSchedule = useMemo(
        () => getNextStudentSchedule(schedules, activeStudent, todayStr),
        [schedules, activeStudent, todayStr]
    );
    const nextScheduleRsvp = nextSchedule && currentUid ? nextSchedule.rsvps?.[currentUid] : null;
    const upcomingMatches = useMemo(
        () => getUpcomingStudentMatches(leagueMatches, activeStudent),
        [leagueMatches, activeStudent]
    );
    const recentMatches = useMemo(
        () => getRecentStudentMatches(leagueMatches, activeStudent, 5),
        [leagueMatches, activeStudent]
    );
    const practiceStats = useMemo(
        () => computePracticeStats(activeStudent?.practiceLogs || [], todayStr),
        [activeStudent?.practiceLogs, todayStr]
    );

    const [isUpdatingRsvp, setIsUpdatingRsvp] = useState(false);
    const [savingDrillId, setSavingDrillId] = useState(null);
    const [tacticalHomework, setTacticalHomework] = useState([]);

    useEffect(() => {
        if (!db || !appId || !currentUid) return undefined;
        const colRef = query(
            collection(db, 'artifacts', appId, 'public', 'data', 'tactical_assignments'),
            orderBy('createdAtMs', 'desc'),
            limit(40)
        );
        const unsub = onSnapshot(
            colRef,
            (snap) => {
                const list = snap.docs
                    .map((d) => ({ id: d.id, ...d.data() }))
                    .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
                setTacticalHomework(list);
            },
            () => {}
        );
        return () => unsub();
    }, [appId, currentUid]);

    const pendingTacticalHomework = useMemo(() => {
        const myClasses = Array.isArray(activeStudent?.trainingClasses)
            ? activeStudent.trainingClasses
            : activeStudent?.trainingClass
            ? [activeStudent.trainingClass]
            : [];
        return tacticalHomework.filter(
            (a) =>
                (a.targetType === 'all' || (a.targetClass && myClasses.includes(a.targetClass))) &&
                !a.completions?.[currentUid]
        );
    }, [tacticalHomework, activeStudent, currentUid]);

    const handleQuickTrainingRsvp = async (status) => {
        if (!nextSchedule || !currentUid) return;
        let reason = '';
        if (status === 'excused') {
            const input = await promptDialog({
                title: '申請訓練請假',
                message: `請輸入 ${nextSchedule.date}（${nextSchedule.trainingClass || '訓練'}）的請假原因：`,
                placeholder: '例如：身體不適 / 補習 / 校內測驗',
                required: true,
            });
            if (input === null) return;
            reason = input.trim();
        }
        setIsUpdatingRsvp(true);
        try {
            await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'schedules', nextSchedule.id), {
                [`rsvps.${currentUid}`]: {
                    studentId: activeStudent?.id || currentUid,
                    name: activeStudent?.name || '學員',
                    class: activeStudent?.class || '',
                    status,
                    reason,
                    updatedAt: new Date().toISOString(),
                },
            });
            toast.success(status === 'attending' ? '已為你登記準時出席！球場見！' : '請假申請已送出通知教練！');
        } catch (err) {
            console.error('Quick RSVP failed:', err);
            toast.error('更新失敗，請檢查網絡連線。');
        } finally {
            setIsUpdatingRsvp(false);
        }
    };

    const handleCheckInHomePractice = async (drill) => {
        if (!activeStudent?.id) {
            toast.error('找不到你的學員檔案，請聯絡教練確認帳號綁定。');
            return;
        }
        if (practiceStats.todayDrills.includes(drill.id)) {
            toast.info(`今天已經完成「${drill.label}」打卡囉，明天繼續保持連勝！`);
            return;
        }
        setSavingDrillId(drill.id);
        try {
            const prevLogs = Array.isArray(activeStudent.practiceLogs) ? activeStudent.practiceLogs : [];
            const nextLogs = [
                ...prevLogs,
                {
                    date: todayStr,
                    drillId: drill.id,
                    label: drill.label,
                    xp: drill.xp,
                    loggedAt: new Date().toISOString(),
                },
            ].slice(-60);

            await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'students', activeStudent.id), {
                practiceLogs: nextLogs,
                lastUpdated: serverTimestamp(),
            });
            toast.success(`打卡成功！「${drill.label}」獲得 +${drill.xp} XP 🔥`);
        } catch (err) {
            console.error('Home practice check-in failed:', err);
            toast.error('打卡儲存失敗，請稍後再試（若剛升級系統，請確認教練已更新 Firestore 規則）。');
        } finally {
            setSavingDrillId(null);
        }
    };

    // 個人年度目標 Modal 狀態
    const [goalModalOpen, setGoalModalOpen] = useState(false);
    const [goalDraft, setGoalDraft] = useState('');
    const [isSavingGoal, setIsSavingGoal] = useState(false);

    // 修改登入密碼 Modal 狀態
    const [pwdModalOpen, setPwdModalOpen] = useState(false);
    const [pwdForm, setPwdForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
    const [isChangingPwd, setIsChangingPwd] = useState(false);

    const handleSaveGoal = async (e) => {
        e.preventDefault();
        if (!activeStudent?.id) {
            toast.error('找不到你的學員檔案，請聯絡教練確認帳號綁定。');
            return;
        }
        const trimmed = goalDraft.trim();
        if (trimmed.length > 500) {
            toast.warning('目標內容請控制在 500 字以內。');
            return;
        }
        setIsSavingGoal(true);
        try {
            await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'students', activeStudent.id), {
                seasonGoal: trimmed,
                lastUpdated: serverTimestamp(),
            });
            toast.success('你的本季個人目標已更新！');
            setGoalModalOpen(false);
        } catch (err) {
            console.error('Failed to save season goal:', err);
            toast.error('儲存目標失敗，請稍後再試。');
        } finally {
            setIsSavingGoal(false);
        }
    };

    const handleChangePassword = async (e) => {
        e.preventDefault();
        const user = auth.currentUser;
        if (!user || !user.email) {
            toast.error('目前未偵測到有效登入狀態，請重新登入。');
            return;
        }
        if (!pwdForm.currentPassword) {
            toast.warning('請輸入目前的登入密碼。');
            return;
        }
        if (pwdForm.newPassword.length < 6) {
            toast.warning('新密碼長度最少需要 6 個字元。');
            return;
        }
        if (pwdForm.newPassword !== pwdForm.confirmPassword) {
            toast.warning('兩次輸入的新密碼不一致，請重新確認。');
            return;
        }

        setIsChangingPwd(true);
        try {
            const credential = EmailAuthProvider.credential(user.email, pwdForm.currentPassword);
            await reauthenticateWithCredential(user, credential);
            await updatePassword(user, pwdForm.newPassword);
            if (activeStudent?.id) {
                try {
                    await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'students', activeStudent.id), {
                        mustChangePassword: false,
                        passwordUpdatedAt: serverTimestamp(),
                        lastUpdated: serverTimestamp(),
                    });
                    // 同步新密碼至總教練專屬保險庫（學員本人僅具寫入權，無法讀取任何人密碼）
                    await setDoc(
                        doc(db, 'artifacts', appId, 'public', 'data', 'student_credentials', activeStudent.id),
                        {
                            studentId: activeStudent.id,
                            name: activeStudent.name || '',
                            class: activeStudent.class || '',
                            classNo: activeStudent.classNo ?? '',
                            squashClass: activeStudent.squashClass || '',
                            authEmail: user.email.toLowerCase(),
                            password: pwdForm.newPassword,
                            source: 'student_changed',
                            updatedAt: serverTimestamp(),
                        },
                        { merge: true }
                    );
                } catch (syncErr) {
                    console.warn('Password changed in Auth, but Firestore metadata sync failed:', syncErr);
                }
            }
            toast.success('密碼修改成功並已同步至系統！下次登入請使用新密碼。');
            setPwdForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
            setPwdModalOpen(false);
        } catch (err) {
            console.error('Password update failed:', err);
            if (err.code === 'auth/wrong-password' || err.code === 'auth/invalid-credential') {
                toast.error('目前密碼輸入錯誤，請重新確認。');
            } else {
                toast.error(`修改密碼失敗：${err.message || '請重新登入後再試'}`);
            }
        } finally {
            setIsChangingPwd(false);
        }
    };

    return (
        <div className="space-y-6">
            {/* 首頁宣傳橫額（由教練上傳之 PDF／圖片橫額，點擊可全螢幕細閱） */}
            <HomeBanner systemConfig={systemConfig} role={role} db={db} appId={appId} />

            {/* 皇家深藍＋冠軍金：隊員專屬榮譽歡迎卡 */}
            {activeStudent && (
                <div className="bg-[#0B1B3A] border border-[#D4AF37]/25 rounded-2xl p-5 sm:p-7 text-white relative overflow-hidden shadow-xs">
                    <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                        <div className="min-w-0">
                            <p className="text-[11px] font-semibold tracking-[0.16em] uppercase text-[#E5C158] mb-1.5">
                                SQUASH ATHLETE PORTAL · 校隊隊員專區
                            </p>
                            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight truncate">
                                {activeStudent.name}
                                <span className="ml-2.5 text-sm sm:text-base font-medium text-[#E5C158]">
                                    {activeStudent.class || ''} {activeStudent.classNo ? `(${activeStudent.classNo})` : ''}
                                </span>
                            </h2>
                            <p className="text-xs sm:text-sm text-slate-300/85 font-normal mt-1">
                                {activeStudent.squashClass ? `${activeStudent.squashClass} · ` : ''}
                                持續訓練、突破極限，向全港前列進發！
                            </p>
                        </div>
                        <div className="flex items-center gap-3 shrink-0 flex-wrap">
                            <div className="px-4 py-2.5 rounded-xl bg-white/8 border border-white/12 text-center min-w-[96px]">
                                <div className="text-[10px] font-medium uppercase tracking-wider text-slate-300/90">Elo 戰力</div>
                                <div className="text-xl font-bold text-white tabular-nums leading-tight mt-0.5">
                                    {activeStudent.points ?? 1000}
                                </div>
                            </div>
                            {setShowPlayerCard && (
                                <button
                                    type="button"
                                    onClick={() => setShowPlayerCard(activeStudent)}
                                    className="inline-flex items-center gap-1.5 px-4 py-3 rounded-xl bg-[#D4AF37] hover:bg-[#DFBE4C] text-[#0B1B3A] text-xs font-semibold transition-colors active:scale-[0.99]"
                                >
                                    <CreditCard size={15} /> 我的球員卡
                                </button>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* 首次使用初始 6 位數密碼提醒橫幅 */}
            {activeStudent?.mustChangePassword && (
                <div className="bg-amber-50/90 border border-amber-200/90 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-3">
                        <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                            <KeyRound size={17} />
                        </div>
                        <div>
                            <h4 className="text-sm font-semibold text-amber-950">請修改你的初始 6 位數密碼</h4>
                            <p className="text-xs font-normal text-amber-800/90 mt-0.5">
                                你目前使用的是教練批量產生的初始密碼，建議立即更換成自己的專屬密碼以保障帳號安全。
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={() => setPwdModalOpen(true)}
                        className="px-4 py-2 rounded-xl bg-[#0B1B3A] hover:bg-[#132954] text-white text-xs font-semibold shrink-0 transition-colors self-start sm:self-center"
                    >
                        立即修改密碼
                    </button>
                </div>
            )}

            {/* 教練指派的待學戰術功課提醒（有未完成功課才出現，乾淨不打擾） */}
            {pendingTacticalHomework.length > 0 && (
                <div className="bg-blue-50 border border-blue-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
                    <div className="flex items-start gap-3">
                        <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
                            <ClipboardCheck size={18} />
                        </div>
                        <div>
                            <h4 className="text-sm font-black text-blue-950">
                                教練指派了 {pendingTacticalHomework.length} 項戰術功課等你學習
                            </h4>
                            <p className="text-xs font-medium text-blue-700 mt-0.5">
                                最新：{pendingTacticalHomework[0].patternTitle}
                                {pendingTacticalHomework[0].note ? ` — ${pendingTacticalHomework[0].note}` : ''}
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={() => navigate('/tactics')}
                        className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black shrink-0 flex items-center gap-1 self-start sm:self-center"
                    >
                        前往學習 <ChevronRight size={14} />
                    </button>
                </div>
            )}

            {/* 1. 今日行動中樞：下一堂訓練 1 秒快回 + 下一場賽事 & FIFA 球員卡 */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {/* 下一堂訓練 1-Tap RSVP 卡 */}
                <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs flex flex-col justify-between gap-4">
                    <div className="flex items-start justify-between gap-3">
                        <div>
                            <div className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-blue-600 mb-1">
                                <Calendar size={13} /> 下一堂訓練快回
                            </div>
                            {nextSchedule ? (
                                <>
                                    <h4 className="text-base sm:text-lg font-black text-slate-900">
                                        {nextSchedule.date} · {nextSchedule.time || '16:00'}
                                    </h4>
                                    <p className="text-xs font-semibold text-slate-500 flex items-center gap-1.5 mt-1">
                                        <MapPin size={13} className="text-slate-400" />
                                        {nextSchedule.location || '學校壁球場'}
                                        {nextSchedule.trainingClass && (
                                            <span className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 text-[10px] font-black">
                                                {nextSchedule.trainingClass}
                                            </span>
                                        )}
                                    </p>
                                </>
                            ) : (
                                <>
                                    <h4 className="text-base font-black text-slate-800">近期暫無排定訓練</h4>
                                    <p className="text-xs text-slate-400 font-medium mt-0.5">可在下方進行每日自主練習打卡累積 XP！</p>
                                </>
                            )}
                        </div>
                        <button
                            type="button"
                            onClick={() => navigate('/schedules')}
                            className="text-xs font-bold text-slate-400 hover:text-blue-600 flex items-center gap-0.5 shrink-0"
                        >
                            全部日程 <ChevronRight size={14} />
                        </button>
                    </div>

                    {nextSchedule && (
                        <div className="space-y-2">
                            <div className="grid grid-cols-2 gap-2.5">
                                <button
                                    type="button"
                                    disabled={isUpdatingRsvp}
                                    onClick={() => handleQuickTrainingRsvp('attending')}
                                    className={`py-2.5 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-all active:scale-95 ${
                                        nextScheduleRsvp?.status === 'attending'
                                            ? 'bg-emerald-600 text-white shadow-xs'
                                            : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200'
                                    }`}
                                >
                                    <CheckCircle2 size={15} />
                                    {nextScheduleRsvp?.status === 'attending' ? '已登記出席' : '準時出席'}
                                </button>
                                <button
                                    type="button"
                                    disabled={isUpdatingRsvp}
                                    onClick={() => handleQuickTrainingRsvp('excused')}
                                    className={`py-2.5 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-all active:scale-95 ${
                                        nextScheduleRsvp?.status === 'excused'
                                            ? 'bg-purple-600 text-white shadow-xs'
                                            : 'bg-purple-50 text-purple-700 hover:bg-purple-100 border border-purple-200'
                                    }`}
                                >
                                    <AlertCircle size={15} />
                                    {nextScheduleRsvp?.status === 'excused' ? '已申請請假' : '申請請假'}
                                </button>
                            </div>
                            <button
                                type="button"
                                onClick={() => {
                                    const ics = buildSchedulesIcs([nextSchedule], {
                                        calendarName: `正覺壁球 — ${nextSchedule.trainingClass || '校隊訓練'}`,
                                    });
                                    downloadIcsFile(ics, `壁球訓練_${nextSchedule.date}.ics`);
                                    toast.success('已下載日曆檔（.ics），開啟即可加入家長／你的手機日曆並自動提醒！');
                                }}
                                className="w-full py-2 px-3 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200/80 text-slate-700 text-xs font-medium flex items-center justify-center gap-1.5 transition-colors"
                            >
                                <CalendarPlus size={14} className="text-[#B8901E]" /> 加入家長手機日曆 (.ics)
                            </button>
                        </div>
                    )}
                </div>

                {/* 下一場待打聯賽 ＋ FIFA 專屬球員卡快捷入口 */}
                <div className="bg-slate-900 text-white rounded-2xl border border-slate-800 p-5 shadow-xs flex flex-col justify-between gap-4 relative overflow-hidden">
                    <div className="absolute -right-10 -top-10 w-36 h-36 bg-blue-500/20 rounded-full blur-2xl pointer-events-none" />
                    <div className="relative z-10 flex items-start justify-between gap-3">
                        <div>
                            <div className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-amber-400 mb-1">
                                <Swords size={13} /> 我的下一場賽事
                            </div>
                            {upcomingMatches.length > 0 ? (
                                <>
                                    <h4 className="text-base sm:text-lg font-black text-white">
                                        VS {upcomingMatches[0].opponentName}
                                    </h4>
                                    <p className="text-xs text-slate-400 font-medium mt-1">
                                        {upcomingMatches[0].tournamentName}
                                        {upcomingMatches[0].court ? ` · ${upcomingMatches[0].court}` : ''}
                                        {upcomingMatches[0].date ? ` · ${upcomingMatches[0].date}` : ''}
                                    </p>
                                </>
                            ) : (
                                <>
                                    <h4 className="text-base font-black text-white">隨時備戰下一場聯賽</h4>
                                    <p className="text-xs text-slate-400 font-medium mt-0.5">目前 Elo 戰力：{activeStudent?.totalPoints ?? activeStudent?.points ?? 1000} 分</p>
                                </>
                            )}
                        </div>
                        <button
                            type="button"
                            onClick={() => navigate('/league')}
                            className="text-xs font-bold text-slate-400 hover:text-white flex items-center gap-0.5 shrink-0"
                        >
                            前往聯賽 <ChevronRight size={14} />
                        </button>
                    </div>

                    <div className="relative z-10 flex flex-wrap gap-2">
                        {setShowPlayerCard && activeStudent && (
                            <button
                                type="button"
                                onClick={() => setShowPlayerCard(activeStudent)}
                                className="flex-1 min-w-[140px] py-2.5 px-3.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white text-xs font-black flex items-center justify-center gap-1.5 shadow-sm transition-all active:scale-95"
                            >
                                <CreditCard size={15} /> 我的 FIFA 球員卡
                            </button>
                        )}
                        <button
                            type="button"
                            onClick={() => navigate('/tactics')}
                            className="flex-1 min-w-[140px] py-2.5 px-3.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white text-xs font-black flex items-center justify-center gap-1.5 transition-all active:scale-95"
                        >
                            <Sparkles size={15} className="text-amber-400" /> PSA 戰術動畫學院
                        </button>
                    </div>
                </div>
            </div>

            {/* 2. 每日自主練習打卡（Duolingo 式連續練習火焰 🔥） */}
            <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                        <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                            practiceStats.practicedToday ? 'bg-orange-100 text-orange-600' : 'bg-slate-100 text-slate-500'
                        }`}>
                            <Flame size={20} className={practiceStats.practicedToday ? 'fill-orange-500 text-orange-600' : ''} />
                        </div>
                        <div>
                            <h4 className="text-sm sm:text-base font-black text-slate-900 flex items-center gap-2">
                                每日自主練習打卡
                                <span className="px-2 py-0.5 rounded-full bg-orange-50 text-orange-600 border border-orange-200 text-[11px] font-black tabular-nums">
                                    連續 {practiceStats.streakDays} 天 🔥
                                </span>
                            </h4>
                            <p className="text-xs text-slate-500 font-medium mt-0.5">
                                課餘在家練完點一下打卡，累積自主練習 XP（累計 {practiceStats.totalSessions} 次 · +{practiceStats.totalPracticeXp} XP）
                            </p>
                        </div>
                    </div>
                </div>

                <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
                    {HOME_PRACTICE_DRILLS.map((drill) => {
                        const doneToday = practiceStats.todayDrills.includes(drill.id);
                        const isBusy = savingDrillId === drill.id;
                        return (
                            <button
                                key={drill.id}
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleCheckInHomePractice(drill)}
                                className={`p-3.5 rounded-xl border text-left transition-all active:scale-[0.98] flex flex-col justify-between gap-2 ${
                                    doneToday
                                        ? 'bg-emerald-50/70 border-emerald-300 text-emerald-900'
                                        : 'bg-slate-50/70 border-slate-200 hover:border-blue-400 hover:bg-blue-50/30 text-slate-800'
                                }`}
                            >
                                <div className="flex items-center justify-between gap-1">
                                    <span className="text-xs font-black flex items-center gap-1.5">
                                        {isBusy ? <Loader2 size={13} className="animate-spin" /> : <Dumbbell size={13} className={doneToday ? 'text-emerald-600' : 'text-blue-600'} />}
                                        {drill.label}
                                    </span>
                                    <span className={`text-[10px] font-black px-1.5 py-0.5 rounded-md ${
                                        doneToday ? 'bg-emerald-600 text-white' : 'bg-blue-100 text-blue-700'
                                    }`}>
                                        {doneToday ? '今日完成' : `+${drill.xp} XP`}
                                    </span>
                                </div>
                                <span className="text-[11px] text-slate-500 font-medium">{drill.desc}</span>
                            </button>
                        );
                    })}
                </div>
            </div>

            {/* 3. 近期實戰戰績卡（My Match Feed） */}
            {recentMatches.length > 0 && (
                <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs space-y-3">
                    <div className="flex items-center justify-between">
                        <h4 className="text-sm sm:text-base font-black text-slate-900 flex items-center gap-2">
                            <Sparkles size={16} className="text-blue-600" /> 近期實戰戰績（最近 {recentMatches.length} 場）
                        </h4>
                        <button
                            type="button"
                            onClick={() => navigate('/league')}
                            className="text-xs font-bold text-slate-400 hover:text-blue-600 flex items-center gap-0.5"
                        >
                            全部戰績 <ChevronRight size={14} />
                        </button>
                    </div>
                    <div className="divide-y divide-slate-100">
                        {recentMatches.map((m) => (
                            <div key={m.id} className="py-2.5 flex items-center justify-between gap-3">
                                <div className="flex items-center gap-3 min-w-0">
                                    <span className={`w-7 h-7 rounded-lg text-xs font-black flex items-center justify-center shrink-0 ${
                                        m.isWin ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'
                                    }`}>
                                        {m.isWin ? '勝' : '負'}
                                    </span>
                                    <div className="min-w-0">
                                        <div className="text-sm font-black text-slate-800 truncate">vs {m.opponentName}</div>
                                        <div className="text-[11px] text-slate-400 font-medium truncate">
                                            {m.tournamentName}{m.date ? ` · ${m.date}` : ''}{m.gameScoresStr ? ` · ${m.gameScoresStr}` : ''}
                                        </div>
                                    </div>
                                </div>
                                <div className="text-base font-black font-mono tabular-nums text-slate-900 shrink-0">
                                    {m.myGames} - {m.oppGames}
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            )}

            {/* 小學壁球學員遊戲化等級與任務板 */}
            <KidQuestBoard
                student={activeStudent}
                attendanceLogs={attendanceLogs}
                leagueMatches={leagueMatches}
                achievements={achievements}
                playerJournals={playerJournals}
                assessments={assessments}
            />

            {/* 學員自主管理快捷列 */}
            <div className="bg-white p-4 sm:p-6 rounded-3xl border border-slate-100 shadow-sm flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h4 className="font-black text-slate-800 text-sm sm:text-base">個人檔案與自主設定</h4>
                    <p className="text-xs text-slate-400 font-bold">管理你的專屬勳章牆、本季訓練目標與帳號密碼</p>
                </div>
                <div className="flex flex-wrap gap-2.5 w-full sm:w-auto">
                    <button
                        onClick={() => {
                            setGoalDraft(activeStudent?.seasonGoal || '');
                            setGoalModalOpen(true);
                        }}
                        className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 rounded-xl text-xs font-black transition-all"
                    >
                        <Flag size={15} /> 設定本季目標
                    </button>
                    <button
                        onClick={() => {
                            const savedBadges = activeStudent?.featuredBadges || [];
                            const uniqueBadges = [...new Set(savedBadges)].slice(0, 3);
                            setSelectedFeaturedBadges(uniqueBadges);
                            setShowcaseEditorOpen(true);
                        }}
                        className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-blue-50 text-blue-700 hover:bg-blue-100 rounded-xl text-xs font-black transition-all"
                    >
                        <Pencil size={15} /> 勳章展示牆
                    </button>
                    <button
                        onClick={() => setPwdModalOpen(true)}
                        className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-slate-100 text-slate-700 hover:bg-slate-200 rounded-xl text-xs font-black transition-all"
                    >
                        <KeyRound size={15} /> 修改密碼
                    </button>
                </div>
            </div>

            {/* 核心：學生的個人數據儀表板 */}
            <PlayerDashboard 
                student={activeStudent} 
                data={playerDashboardData} 
                onClose={null} 
                onBadgeClick={setViewingBadge} 
                tacticalShots={tacticalShots}
                currentUserInfo={currentUserInfo}
                role={role}
                handleCheerMatch={handleCheerMatch}
                playerJournals={playerJournals}
                handleAddJournalEntry={handleAddJournalEntry}
                handleReplyJournalEntry={handleReplyJournalEntry}
            />

            {/* 本季個人目標 Modal */}
            {goalModalOpen && (
                <div className="fixed inset-0 z-[350] bg-slate-900/75 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setGoalModalOpen(false)}>
                    <form onSubmit={handleSaveGoal} className="bg-white rounded-3xl w-full max-w-lg p-6 sm:p-8 shadow-2xl space-y-5 animate-in zoom-in-95" onClick={(e) => e.stopPropagation()}>
                        <div className="flex justify-between items-center border-b border-slate-100 pb-4">
                            <h3 className="text-xl sm:text-2xl font-black text-slate-800 flex items-center gap-2">
                                <Flag className="text-indigo-600" size={22} /> 設定本季個人目標
                            </h3>
                            <button type="button" onClick={() => setGoalModalOpen(false)} className="p-2 text-slate-400 hover:text-slate-700 rounded-full hover:bg-slate-100">
                                <X size={20} />
                            </button>
                        </div>
                        <p className="text-xs font-bold text-slate-500">
                            寫下你本學年的訓練或比賽目標（教練也能在你的球員檔案上看到並協助你達成！）：
                        </p>
                        <textarea
                            rows="4"
                            maxLength={500}
                            value={goalDraft}
                            onChange={(e) => setGoalDraft(e.target.value)}
                            placeholder="例如：本學年提升反手直線穩定度，並在學界賽打入八強！"
                            className="w-full bg-slate-50 border-2 border-slate-200 focus:border-indigo-500 focus:bg-white rounded-2xl p-4 outline-none font-bold text-sm text-slate-800 resize-none"
                        />
                        <div className="flex justify-end gap-3">
                            <button type="button" onClick={() => setGoalModalOpen(false)} className="px-5 py-2.5 rounded-xl bg-slate-100 text-slate-600 font-bold text-sm hover:bg-slate-200">
                                取消
                            </button>
                            <button type="submit" disabled={isSavingGoal} className="px-6 py-2.5 rounded-xl bg-indigo-600 text-white font-black text-sm hover:bg-indigo-700 shadow-lg shadow-indigo-200 disabled:opacity-50 flex items-center gap-2">
                                {isSavingGoal ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />} 儲存目標
                            </button>
                        </div>
                    </form>
                </div>
            )}

            {/* 修改登入密碼 Modal */}
            {pwdModalOpen && (
                <div className="fixed inset-0 z-[350] bg-slate-900/75 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setPwdModalOpen(false)}>
                    <form onSubmit={handleChangePassword} className="bg-white rounded-3xl w-full max-w-md p-6 sm:p-8 shadow-2xl space-y-4 animate-in zoom-in-95" onClick={(e) => e.stopPropagation()}>
                        <div className="flex justify-between items-center border-b border-slate-100 pb-4">
                            <h3 className="text-xl font-black text-slate-800 flex items-center gap-2">
                                <Lock className="text-blue-600" size={20} /> 修改登入密碼
                            </h3>
                            <button type="button" onClick={() => setPwdModalOpen(false)} className="p-2 text-slate-400 hover:text-slate-700 rounded-full hover:bg-slate-100">
                                <X size={20} />
                            </button>
                        </div>
                        <div>
                            <label className="text-xs font-bold text-slate-500 block mb-1">目前密碼 *</label>
                            <input
                                type="password"
                                required
                                value={pwdForm.currentPassword}
                                onChange={(e) => setPwdForm({ ...pwdForm, currentPassword: e.target.value })}
                                className="w-full bg-slate-50 border border-slate-200 focus:border-blue-500 rounded-xl p-3 outline-none font-bold"
                                placeholder="輸入目前使用的密碼"
                            />
                        </div>
                        <div>
                            <label className="text-xs font-bold text-slate-500 block mb-1">新密碼（最少 6 位字元）*</label>
                            <input
                                type="password"
                                required
                                minLength={6}
                                value={pwdForm.newPassword}
                                onChange={(e) => setPwdForm({ ...pwdForm, newPassword: e.target.value })}
                                className="w-full bg-slate-50 border border-slate-200 focus:border-blue-500 rounded-xl p-3 outline-none font-bold"
                                placeholder="輸入新密碼"
                            />
                        </div>
                        <div>
                            <label className="text-xs font-bold text-slate-500 block mb-1">確認新密碼 *</label>
                            <input
                                type="password"
                                required
                                minLength={6}
                                value={pwdForm.confirmPassword}
                                onChange={(e) => setPwdForm({ ...pwdForm, confirmPassword: e.target.value })}
                                className="w-full bg-slate-50 border border-slate-200 focus:border-blue-500 rounded-xl p-3 outline-none font-bold"
                                placeholder="再次輸入新密碼"
                            />
                        </div>
                        <div className="flex justify-end gap-3 pt-2">
                            <button type="button" onClick={() => setPwdModalOpen(false)} className="px-5 py-2.5 rounded-xl bg-slate-100 text-slate-600 font-bold text-sm hover:bg-slate-200">
                                取消
                            </button>
                            <button type="submit" disabled={isChangingPwd} className="px-6 py-2.5 rounded-xl bg-blue-600 text-white font-black text-sm hover:bg-blue-700 shadow-lg shadow-blue-200 disabled:opacity-50 flex items-center gap-2">
                                {isChangingPwd ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />} 更新密碼
                            </button>
                        </div>
                    </form>
                </div>
            )}

            {/* 勳章展示牆編輯器 Modal */}
            {showcaseEditorOpen && (
                <div className="fixed inset-0 z-[350] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setShowcaseEditorOpen(false)}>
                    <div className="bg-white rounded-3xl sm:rounded-[3rem] w-full max-w-3xl p-6 sm:p-10 shadow-2xl relative animate-in fade-in zoom-in-95 max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
                        <button onClick={() => setShowcaseEditorOpen(false)} className="absolute top-6 right-6 p-2 text-slate-400 hover:text-slate-800 transition-colors">
                            <X size={24} />
                        </button>
                        <h3 className="text-2xl sm:text-3xl font-black text-slate-800 mb-2">編輯我的勳章展示牆</h3>
                        <p className="text-xs sm:text-sm text-slate-400 mb-6 sm:mb-8">選擇最多 3 個你最自豪的勳章，它們將會顯示在你的名字旁邊！</p>
                        
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 sm:gap-8">
                            <div className="bg-slate-50 p-5 sm:p-6 rounded-3xl border">
                                <h4 className="font-bold text-slate-600 mb-4 text-center">我獲得的勳章</h4>
                                <div className="grid grid-cols-4 gap-3 sm:gap-4 max-h-80 overflow-y-auto">
                                    {playerDashboardData?.achievements.map(ach => {
                                        const badgeData = ACHIEVEMENT_DATA[ach.badgeId];
                                        if (!badgeData) return null;
                                        const levelData = badgeData.levels?.[ach.level] || badgeData.levels?.[1] || {};
                                        const isSelected = selectedFeaturedBadges.includes(ach.badgeId);
                                        const isDisabled = !isSelected && selectedFeaturedBadges.length >= 3;

                                        return (
                                            <button 
                                                key={ach.badgeId}
                                                disabled={isDisabled}
                                                onClick={() => {
                                                    setSelectedFeaturedBadges(prev => {
                                                        if (isSelected) return prev.filter(b => b !== ach.badgeId);
                                                        const cleanPrev = [...new Set(prev)];
                                                        return cleanPrev.length < 3 ? [...cleanPrev, ach.badgeId] : cleanPrev;
                                                    });
                                                }}
                                                className={`flex flex-col items-center justify-center p-2 rounded-2xl border-2 transition-all ${
                                                    isSelected ? 'border-blue-500 bg-blue-50 ring-2 ring-blue-200' : 'border-transparent hover:bg-slate-200'
                                                } ${isDisabled ? 'opacity-30 cursor-not-allowed' : ''}`}
                                                title={levelData.name}
                                            >
                                                <div className="w-10 h-10 sm:w-12 sm:h-12 flex items-center justify-center">{badgeData.icon}</div>
                                                <p className="text-[9px] font-bold text-slate-500 mt-1 truncate w-full">{levelData.name}</p>
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>

                            <div className="p-4 sm:p-6">
                                <h4 className="font-bold text-slate-600 mb-4 text-center">我的展示牆 (預覽)</h4>
                                <div className="flex justify-center items-center gap-4 p-4 rounded-3xl bg-slate-100 min-h-[100px]">
                                    {selectedFeaturedBadges.map(badgeId => {
                                        const badgeData = ACHIEVEMENT_DATA[badgeId];
                                        if (!badgeData) return null;
                                        return (
                                            <div key={badgeId} className="w-16 h-16 bg-white rounded-2xl flex items-center justify-center shadow-md border animate-in zoom-in-50" title={badgeData.baseName}>
                                                {badgeData.icon}
                                            </div>
                                        );
                                    })}
                                    {selectedFeaturedBadges.length === 0 && <p className="text-xs text-slate-400">請從左側選擇勳章</p>}
                                </div>
                            </div>
                        </div>

                        <div className="mt-8 flex justify-end">
                            <button onClick={handleSaveFeaturedBadges} disabled={isUpdating} className="flex items-center gap-3 px-8 py-3.5 bg-blue-600 text-white rounded-2xl shadow-xl shadow-blue-100 hover:bg-blue-700 transition-all font-black disabled:opacity-50">
                                {isUpdating ? <Loader2 className="animate-spin" /> : <Save />} 儲存展示牆
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
