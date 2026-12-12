// src/pages/MyDashboardPage.jsx (Version 2.0 - Student Self-Service: Badges, Season Goal & Password Change)
import React, { useState } from 'react';
import { X, Save, Loader2, Pencil, Flag, KeyRound, Lock } from 'lucide-react';
import { doc, updateDoc, serverTimestamp } from 'firebase/firestore';
import PlayerDashboard from '../components/PlayerDashboard';
import KidQuestBoard from '../components/KidQuestBoard';
import { ACHIEVEMENT_DATA } from '../constants/data';
import { db, auth, EmailAuthProvider, reauthenticateWithCredential, updatePassword } from '../firebase';
import { APP_ID } from '../config';
import { useFeedback } from '../context/FeedbackContext';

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
    achievements = [],
    assessments = [],
    appId = APP_ID
}) {
    const { toast } = useFeedback();
    const activeStudent = rankedStudents.find(s => s.id === currentUserInfo?.id) || currentUserInfo;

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
            {/* 首次使用初始 6 位數密碼提醒橫幅 */}
            {activeStudent?.mustChangePassword && (
                <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
                    <div className="flex items-start gap-3">
                        <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                            <KeyRound size={18} />
                        </div>
                        <div>
                            <h4 className="text-sm font-black text-amber-900">請修改你的初始 6 位數密碼</h4>
                            <p className="text-xs font-medium text-amber-700 mt-0.5">
                                你目前使用的是教練批量產生的初始密碼，建議立即更換成自己的專屬密碼以保障帳號安全。
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={() => setPwdModalOpen(true)}
                        className="px-4 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-black shrink-0 transition-colors self-start sm:self-center"
                    >
                        立即修改密碼
                    </button>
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
