// src/components/EditPlayerModal.jsx (Version 1.3 - Multi-class chips & accurate authEmail display)

import React, { useState, useEffect } from 'react';
import { X, UserCog, Upload, Loader2, Trophy as TrophyIcon, Key, ShieldCheck, Layers, Eye, EyeOff, Copy, Check } from 'lucide-react';
import { doc, getDoc, updateDoc, serverTimestamp } from 'firebase/firestore';

// 引入共用 UI 元件 (讓外觀保持一致)
import { PrimaryButton, SecondaryButton } from './ui'; 
import { useFeedback } from '../context/FeedbackContext';
import { parseSquashClasses, formatSquashClasses } from '../features/classes/model';

export default function EditPlayerModal({ 
    student, 
    onClose, 
    db, 
    appId, 
    compressImage,
    handleSetupStudentAuth,
    availableClasses = [],
    permissions = {}
}) {
    const { toast } = useFeedback();
    const [playerData, setPlayerData] = useState(student);
    const [isUploading, setIsUploading] = useState(false);
    const [isUpdating, setIsUpdating] = useState(false);
    
    // 👇 新增：用來暫存教練輸入的新密碼
    const [newPassword, setNewPassword] = useState('');
    const [vaultCred, setVaultCred] = useState(null);
    const [loadingVault, setLoadingVault] = useState(false);
    const [showVaultPwd, setShowVaultPwd] = useState(false);
    const [copiedPwd, setCopiedPwd] = useState(false);

    const canViewPasswordVault = permissions?.isOwner !== false;

    useEffect(() => {
        setPlayerData(student);
    }, [student]);

    useEffect(() => {
        let cancelled = false;
        if (!canViewPasswordVault || !db || !appId || !student?.id) {
            setVaultCred(null);
            return undefined;
        }
        setLoadingVault(true);
        getDoc(doc(db, 'artifacts', appId, 'public', 'data', 'student_credentials', student.id))
            .then((snap) => {
                if (!cancelled) setVaultCred(snap.exists() ? snap.data() : null);
            })
            .catch(() => {
                if (!cancelled) setVaultCred(null);
            })
            .finally(() => {
                if (!cancelled) setLoadingVault(false);
            });
        return () => { cancelled = true; };
    }, [canViewPasswordVault, db, appId, student?.id]);

    const handleFileChange = async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        setIsUploading(true);
        try {
            const compressedBase64 = await compressImage(file, 0.8);
            setPlayerData(prev => ({ ...prev, photo_url: compressedBase64 }));
            toast.info('新頭像處理成功！請記得點擊最下方的「儲存所有變更」來儲存。');
        } catch (error) {
            console.error("Photo compression failed", error);
            toast.error('照片處理失敗，請重試。');
        } finally {
            setIsUploading(false);
        }
    };

    const selectedClasses = parseSquashClasses(playerData.squashClass);
    const toggleClassChip = (className) => {
        const next = selectedClasses.includes(className)
            ? selectedClasses.filter((c) => c !== className)
            : [...selectedClasses, className];
        setPlayerData((prev) => ({ ...prev, squashClass: formatSquashClasses(next) }));
    };

    const handleUpdatePlayer = async () => {
        if (!playerData.name || !playerData.class) {
            toast.warning('姓名和班別為必填項！');
            return;
        }
        setIsUpdating(true);
        try {
            const studentRef = doc(db, 'artifacts', appId, 'public', 'data', 'students', student.id);
            await updateDoc(studentRef, {
                ...playerData,
                squashClass: formatSquashClasses(parseSquashClasses(playerData.squashClass)),
                lastUpdated: serverTimestamp()
            });
            toast.success('成功更新隊員資料！');
            onClose();
        } catch (e) {
            console.error("更新隊員失敗: ", e);
            toast.error('更新失敗，請檢查網絡連線。');
        }
        setIsUpdating(false);
    };

    // 👇 新增：處理在彈跳視窗內設定密碼的邏輯
    const handlePasswordSetup = async () => {
        if (!newPassword || newPassword.length < 6) {
            toast.warning("密碼無效或太短 (最少需要 6 位數)！");
            return;
        }
        // 直接以參數傳遞密碼，零副作用；不再覆寫全域 window.prompt。
        // （舊寫法若 await 拋錯，window.prompt 會永久卡在覆寫狀態，全站對話框失效。）
        await handleSetupStudentAuth(student, newPassword);
        setVaultCred({
            password: newPassword,
            source: 'coach_setup',
            authEmail: student.authEmail || `${(student.class || '').toLowerCase()}${student.classNo}@bcklas.squash`,
        });
        setNewPassword(''); // 清空輸入框
    };

    const handleCopyVaultPwd = async () => {
        if (!vaultCred?.password) return;
        try {
            await navigator.clipboard.writeText(vaultCred.password);
            setCopiedPwd(true);
            toast.success(`已複製 ${student.name} 的登入密碼！`);
            setTimeout(() => setCopiedPwd(false), 2000);
        } catch {
            toast.error('複製失敗，請點眼睛圖示手動查看。');
        }
    };


    return (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-[400] bg-slate-950/55 backdrop-blur-[2px] flex items-center justify-center p-4 animate-in fade-in" onClick={onClose}>
            <div className="bg-white rounded-2xl border border-slate-200/90 w-full max-w-xl shadow-2xl relative flex flex-col max-h-[90vh] overflow-hidden" onClick={(e) => e.stopPropagation()}>
                
                {/* Header */}
                <div className="px-6 py-4.5 border-b border-slate-200/80 flex justify-between items-center bg-[#0B1B3A] text-white">
                    <h3 className="text-lg sm:text-xl font-bold flex items-center gap-2.5 tracking-tight">
                        <UserCog className="text-[#F3D98B]" size={20}/> 編輯隊員檔案
                    </h3>
                    <button type="button" onClick={onClose} aria-label="關閉視窗" className="p-1.5 text-white/70 hover:text-white hover:bg-white/10 rounded-lg transition-colors"><X size={18}/></button>
                </div>
                
                {/* 捲動內容區 */}
                <div className="p-6 overflow-y-auto space-y-6">
                    
                    {/* 區塊 1: 頭像與基本資料 */}
                    <div className="space-y-4">
                        <div className="flex items-center gap-5">
                            <div className="w-20 h-20 bg-slate-100 rounded-2xl flex items-center justify-center border border-slate-200 shadow-2xs overflow-hidden shrink-0">
                                {playerData.photo_url ? (
                                    <img src={playerData.photo_url} alt={playerData.name} className="w-full h-full object-cover"/>
                                ) : (
                                    <span className="text-slate-400 text-2xl font-bold">{playerData.name?.[0]}</span>
                                )}
                            </div>
                            <div className="flex-1">
                                <label className="text-xs font-semibold text-slate-600 mb-1.5 block">個人頭像</label>
                                <input id="edit-photo-upload" type="file" accept="image/*" onChange={handleFileChange} className="hidden"/>
                                <SecondaryButton 
                                    onClick={() => document.getElementById('edit-photo-upload').click()}
                                    disabled={isUploading}
                                    icon={isUploading ? Loader2 : Upload}
                                    className="w-full py-2.5"
                                >
                                    {isUploading ? '處理中...' : '選擇新照片'}
                                </SecondaryButton>
                            </div>
                        </div>

                        <div>
                            <label className="text-xs font-semibold text-slate-600 mb-1 block">姓名</label>
                            <input value={playerData.name} onChange={e => setPlayerData({...playerData, name: e.target.value})} className="w-full px-3.5 py-2.5 bg-white rounded-xl border border-slate-300/90 outline-none font-semibold text-sm text-[#0B1B3A] focus:border-[#0B1B3A] focus:ring-2 focus:ring-[#0B1B3A]/15 transition-colors" />
                        </div>
                        
                        <div className="grid grid-cols-2 gap-3.5">
                            <div>
                                <label className="text-xs font-semibold text-slate-600 mb-1 block">班別</label>
                                <input value={playerData.class} onChange={e => setPlayerData({...playerData, class: e.target.value})} className="w-full px-3.5 py-2.5 bg-white rounded-xl border border-slate-300/90 outline-none font-semibold text-sm uppercase focus:border-[#0B1B3A] focus:ring-2 focus:ring-[#0B1B3A]/15 transition-colors" />
                            </div>
                            <div>
                                <label className="text-xs font-semibold text-slate-600 mb-1 block">班號</label>
                                <input type="number" value={playerData.classNo} onChange={e => setPlayerData({...playerData, classNo: e.target.value})} className="w-full px-3.5 py-2.5 bg-white rounded-xl border border-slate-300/90 outline-none font-semibold text-sm tabular-nums focus:border-[#0B1B3A] focus:ring-2 focus:ring-[#0B1B3A]/15 transition-colors" />
                            </div>
                        </div>
                    </div>

                    <div className="h-px bg-slate-100 w-full"></div>

                    {/* 區塊 2: 壁球專屬資料 */}
                    <div className="space-y-4">
                         <div className="grid grid-cols-2 gap-3.5">
                            <div>
                                <label className="text-xs font-semibold text-slate-600 mb-1 block">出生日期</label>
                                <input type="date" value={playerData.dob || ''} onChange={e => setPlayerData({...playerData, dob: e.target.value})} className="w-full px-3.5 py-2.5 bg-white rounded-xl border border-slate-300/90 outline-none font-medium text-sm focus:border-[#0B1B3A] transition-colors" />
                            </div>
                            <div>
                                <label className="text-xs font-semibold text-slate-600 mb-1 flex items-center gap-1"><TrophyIcon size={12} className="text-[#C9A227]"/> 目前章別</label>
                                <select
                                    value={playerData.badge || ''}
                                    onChange={e => setPlayerData({...playerData, badge: e.target.value})}
                                    className="w-full px-3.5 py-2.5 bg-white rounded-xl border border-slate-300/90 outline-none font-semibold text-sm cursor-pointer focus:border-[#0B1B3A] transition-colors"
                                >
                                    <option value="無">無</option>
                                    <option value="銅章">銅章</option>
                                    <option value="銀章">銀章</option>
                                    <option value="金章">金章</option>
                                    <option value="白金章">白金章</option>
                                </select>
                            </div>
                        </div>

                        <div>
                            <label className="text-xs font-semibold text-slate-600 mb-1 flex items-center gap-1">
                                <Layers size={12} /> 報名訓練班別（支援多班，逗號分隔）
                            </label>
                            <input
                                value={playerData.squashClass || ''}
                                onChange={(e) => setPlayerData({ ...playerData, squashClass: e.target.value })}
                                placeholder="例如：校隊A班, 星期六加操班"
                                className="w-full px-3.5 py-2.5 bg-white rounded-xl border border-slate-300/90 outline-none font-medium text-sm focus:border-[#0B1B3A] transition-colors"
                            />
                            {availableClasses.length > 0 && (
                                <div className="flex flex-wrap gap-1.5 mt-2">
                                    {availableClasses.map((cls) => {
                                        const active = selectedClasses.includes(cls);
                                        return (
                                            <button
                                                key={cls}
                                                type="button"
                                                onClick={() => toggleClassChip(cls)}
                                                className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors ${
                                                    active
                                                        ? 'bg-[#0B1B3A] text-white border-[#0B1B3A]'
                                                        : 'bg-white text-slate-600 border-slate-200 hover:border-[#0B1B3A]/40'
                                                }`}
                                            >
                                                {active ? '✓ ' : '+ '}{cls}
                                            </button>
                                        );
                                    })}
                                </div>
                            )}
                        </div>
                    </div>

                    <div className="h-px bg-slate-100 w-full"></div>

                    {/* 區塊 3: 帳號與安全 */}
                    <div className="bg-slate-50 border border-slate-200/80 p-4 sm:p-5 rounded-xl space-y-3.5">
                        <div className="flex items-center gap-2 text-[#0B1B3A]">
                            <ShieldCheck size={18} className="text-[#C9A227]" />
                            <h4 className="font-bold text-sm">帳號與安全</h4>
                        </div>
                        <p className="text-xs font-medium text-slate-500">
                            {student.authEmail ? (
                                <>已綁定登入帳號：<span className="text-[#0B1B3A] font-semibold">{student.authEmail}</span>（升班後仍沿用原帳號登入）</>
                            ) : (
                                <>建立後登入帳號將設為：<span className="text-[#0B1B3A] font-semibold">{(student.class || '').toLowerCase()}{student.classNo}@bcklas.squash</span></>
                            )}
                        </p>

                        {/* 總教練專屬：即時檢視／複製該學員目前密碼 */}
                        {canViewPasswordVault && student.authEmail && (
                            <div className="bg-white border border-blue-200 rounded-2xl p-3.5 flex items-center justify-between gap-3">
                                <div className="min-w-0">
                                    <div className="flex items-center gap-2">
                                        <span className="text-[11px] font-black text-slate-500">目前登入密碼（僅總教練可見）</span>
                                        {vaultCred?.source && (
                                            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                                vaultCred.source === 'student_changed'
                                                    ? 'bg-emerald-50 text-emerald-700'
                                                    : 'bg-amber-50 text-amber-700'
                                            }`}>
                                                {vaultCred.source === 'student_changed' ? '學員已自訂' : '初始密碼'}
                                            </span>
                                        )}
                                    </div>
                                    <div className="mt-1 font-mono font-black text-base text-slate-900 tracking-wider">
                                        {loadingVault ? (
                                            <span className="text-xs text-slate-400 font-sans">讀取中...</span>
                                        ) : vaultCred?.password ? (
                                            showVaultPwd ? vaultCred.password : '••••••••'
                                        ) : (
                                            <span className="text-xs text-slate-400 font-sans font-medium">
                                                早期建立之帳號未留存紀錄
                                            </span>
                                        )}
                                    </div>
                                </div>
                                {vaultCred?.password && (
                                    <div className="flex items-center gap-1.5 shrink-0">
                                        <button
                                            type="button"
                                            onClick={() => setShowVaultPwd((v) => !v)}
                                            className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors"
                                            title={showVaultPwd ? '隱藏密碼' : '顯示密碼'}
                                        >
                                            {showVaultPwd ? <EyeOff size={16} /> : <Eye size={16} />}
                                        </button>
                                        <button
                                            type="button"
                                            onClick={handleCopyVaultPwd}
                                            className="p-2 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 transition-colors"
                                            title="一鍵複製密碼"
                                        >
                                            {copiedPwd ? <Check size={16} className="text-emerald-600" /> : <Copy size={16} />}
                                        </button>
                                    </div>
                                )}
                            </div>
                        )}
                        <div className="flex gap-2">
                            <div className="relative flex-1">
                                <Key className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={18}/>
                                <input 
                                    type="text" 
                                    placeholder="輸入新密碼 (最少 6 碼)" 
                                    value={newPassword}
                                    onChange={(e) => setNewPassword(e.target.value)}
                                    className="w-full py-3 pl-12 pr-4 bg-white border border-slate-200 rounded-xl outline-none font-bold text-sm focus:border-blue-500 transition-all shadow-sm"
                                />
                            </div>
                            <button 
                                onClick={handlePasswordSetup}
                                className="bg-slate-800 text-white px-6 rounded-xl font-bold hover:bg-slate-700 transition-colors shadow-md text-sm whitespace-nowrap"
                            >
                                建立/重設
                            </button>
                        </div>
                    </div>

                </div>

                {/* Footer 按鈕 */}
                <div className="px-6 py-4 border-t border-slate-200/80 bg-slate-50 flex justify-end gap-2.5">
                    <SecondaryButton onClick={onClose} className="px-4 py-2.5">
                        取消
                    </SecondaryButton>
                    <PrimaryButton 
                        onClick={handleUpdatePlayer} 
                        loading={isUpdating}
                        className="px-6 py-2.5 text-sm"
                    >
                        儲存所有變更
                    </PrimaryButton>
                </div>

            </div>
        </div>
    );
}
