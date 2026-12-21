// src/components/ClubRegisterModal.jsx — 新學校／壁球會「30 秒自助開通專屬獨立資料庫空間」精靈
import React, { useState } from 'react';
import { X, Building2, Globe, Mail, Lock, CheckCircle2, Loader2, ShieldCheck } from 'lucide-react';
import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore';
import { auth, db, createUserWithEmailAndPassword } from '../firebase';
import { normalizeClubSlug, buildClubPortalUrl } from '../features/platform/tenants';
import { useFeedback } from '../context/FeedbackContext';

export default function ClubRegisterModal({ open, onClose, onClubCreated }) {
  const { toast } = useFeedback();
  const [clubName, setClubName] = useState('');
  const [slugInput, setSlugInput] = useState('');
  const [coachEmail, setCoachEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (!open) return null;

  const cleanSlug = normalizeClubSlug(slugInput);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!clubName.trim()) return toast.warning('請輸入學校或壁球會名稱！');
    if (!cleanSlug) return toast.warning('專屬代碼需為 3–32 字元小寫英文、數字或連字號（且不可為系統保留字）。');
    const normEmail = coachEmail.trim().toLowerCase();
    if (!normEmail || !normEmail.includes('@')) return toast.warning('請輸入有效的總教練電郵！');
    if (password.length < 6) return toast.warning('密碼最少需要 6 個字元！');

    setIsSubmitting(true);
    try {
      // 0. 立即切換至新球會租戶 ID，確保建立帳號觸發 onAuthStateChanged 時絕對不會閃現舊球會資料！
      onClubCreated?.(cleanSlug);

      // 1. 建立總教練 Firebase Auth 帳號
      const cred = await createUserWithEmailAndPassword(auth, normEmail, password);
      const ownerUid = cred.user.uid;

      // 2. 檢查該球會代碼是否已被註冊
      const tenantDocRef = doc(db, 'platform_tenants', cleanSlug);
      const existing = await getDoc(tenantDocRef);
      if (existing.exists()) {
        toast.error(`專屬代碼「${cleanSlug}」已被其他球會使用，請更換代碼再試！`);
        setIsSubmitting(false);
        return;
      }

      // 3. 寫入平台總表 platform_tenants/{cleanSlug}（作為 Firestore 隔離驗證的唯一來源）
      await setDoc(tenantDocRef, {
        tenantId: cleanSlug,
        clubName: clubName.trim(),
        ownerEmail: normEmail,
        ownerUid,
        plan: 'trial',
        createdAtMs: Date.now(),
        createdAt: serverTimestamp(),
      });

      // 4. 初始化該球會專屬獨立資料庫的 config/system（白牌名稱與總教練權限）
      await setDoc(
        doc(db, 'artifacts', cleanSlug, 'public', 'data', 'config', 'system'),
        {
          clubName: clubName.trim(),
          clubSubtitle: 'SQUASH MANAGEMENT SYSTEM',
          staffRoles: { [normEmail]: 'owner' },
          tenantId: cleanSlug,
          plan: 'trial',
          createdAt: serverTimestamp(),
        },
        { merge: true }
      );

      toast.success(`🎉 歡迎進駐！「${clubName.trim()}」專屬獨立空間已開通！`);
      onClubCreated?.(cleanSlug);
      onClose?.();
    } catch (err) {
      console.error('Club registration failed:', err);
      if (err?.code === 'auth/email-already-in-use') {
        toast.error('此電郵已註冊過帳號，請更換新電郵或直接使用教練登入。');
      } else if (err?.code === 'permission-denied') {
        toast.error('權限不足：請確認平台管理員已在 Firebase Console 發布最新 firestore.rules。');
      } else {
        toast.error(`開通失敗：${err?.message || '請稍後再試'}`);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[200] bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in"
      onClick={() => !isSubmitting && onClose?.()}
    >
      <div
        className="bg-white rounded-3xl max-w-md w-full shadow-2xl overflow-hidden border border-slate-200"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-6 bg-slate-900 text-white flex items-center justify-between">
          <div>
            <div className="text-[10px] font-mono uppercase tracking-widest text-blue-400">MULTI-CLUB PLATFORM</div>
            <h3 className="text-lg font-black mt-0.5">免費建立學校／球會專屬空間</h3>
          </div>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-slate-300"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-emerald-900 flex items-start gap-2">
            <ShieldCheck size={16} className="text-emerald-600 shrink-0 mt-0.5" />
            <span>每間球會擁有 100% 獨立隔離資料庫與專屬登入網址，與其他球會資料完全互不相通。</span>
          </div>

          <div>
            <label className="text-xs font-black text-slate-600 block mb-1">學校或壁球會名稱 *</label>
            <div className="relative">
              <Building2 size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                required
                value={clubName}
                onChange={(e) => setClubName(e.target.value)}
                placeholder="例如：拔萃壁球校隊 / HK Squash Academy"
                className="w-full pl-10 pr-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold outline-none focus:border-blue-500"
              />
            </div>
          </div>

          <div>
            <label className="text-xs font-black text-slate-600 block mb-1">專屬英文代碼 (Slug) *</label>
            <div className="relative">
              <Globe size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                required
                value={slugInput}
                onChange={(e) => setSlugInput(e.target.value)}
                placeholder="例如：dbs-squash 或 hksc-2026"
                className="w-full pl-10 pr-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-mono font-bold outline-none focus:border-blue-500"
              />
            </div>
            {cleanSlug && (
              <p className="text-[11px] text-blue-600 font-mono mt-1 truncate">
                專屬網址：{buildClubPortalUrl(cleanSlug)}
              </p>
            )}
          </div>

          <div>
            <label className="text-xs font-black text-slate-600 block mb-1">總教練登入電郵 *</label>
            <div className="relative">
              <Mail size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="email"
                required
                value={coachEmail}
                onChange={(e) => setCoachEmail(e.target.value)}
                placeholder="coach@yourclub.hk"
                className="w-full pl-10 pr-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold outline-none focus:border-blue-500"
              />
            </div>
          </div>

          <div>
            <label className="text-xs font-black text-slate-600 block mb-1">設定管理員密碼（至少 6 位）*</label>
            <div className="relative">
              <Lock size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full pl-10 pr-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold outline-none focus:border-blue-500"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full py-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-black shadow-lg flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {isSubmitting ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}
            {isSubmitting ? '正在建立獨立資料庫...' : '立即免費開通專屬空間'}
          </button>
        </form>
      </div>
    </div>
  );
}
