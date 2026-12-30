// src/pages/SettingsPage.jsx (Version 4.0 - White-Label Branding Studio + Multi-Coach RBAC Staff Directory)

import React, { useState, lazy, Suspense } from 'react';
import {
  ImageIcon, Trash2, History, Save, Settings2, GraduationCap, Download, Database,
  Loader2, Palette, ShieldCheck, UserPlus, Check, X as XIcon, Users, KeyRound
} from 'lucide-react';
import { initializeApp, deleteApp } from 'firebase/app';
import { getAuth, createUserWithEmailAndPassword, signOut } from 'firebase/auth';
import { collection, doc, setDoc, getDocs } from 'firebase/firestore';
import { firebaseConfig } from '../firebase';
import HomeBanner from '../components/HomeBanner';

const SchoolYearPromotionModal = lazy(() => import('../components/SchoolYearPromotionModal'));
import { PageHeader, Card, PrimaryButton, DangerButton } from '../components/ui';
import { useFeedback } from '../context/FeedbackContext';
import {
  BRAND_COLOR_PRESETS,
  OWNER_EMAIL_WHITELIST,
  resolveBranding,
} from '../features/rbac/model';

const PERMISSION_MATRIX = [
  { label: '球場點名與地下室離線同步', owner: true, assistant: true },
  { label: 'PSA 裁判控制台與聯賽記分', owner: true, assistant: true },
  { label: '綜合能力評估與成長日誌', owner: true, assistant: true },
  { label: '暴雨／颱風／改期緊急推播', owner: true, assistant: true },
  { label: '財務收支管理與備份匯出', owner: true, assistant: false },
  { label: '刪除隊員檔案與批量開通帳號', owner: true, assistant: false },
  { label: '系統設定、白牌品牌與教練權限', owner: true, assistant: false },
];

export default function SettingsPage({
  systemConfig,
  setSystemConfig,
  importEncoding,
  setImportEncoding,
  handleSeasonReset,
  setIsUpdating,
  db,
  appId,
  students = [],
}) {
  const { toast, confirmDialog } = useFeedback();
  const [showPromotionModal, setShowPromotionModal] = useState(false);
  const [isBackingUp, setIsBackingUp] = useState(false);

  // 新增教練／助教表單
  const [staffForm, setStaffForm] = useState({
    name: '',
    email: '',
    role: 'assistant',
    password: '',
  });
  const [isSavingStaff, setIsSavingStaff] = useState(false);

  const branding = resolveBranding(systemConfig);
  const staffDirectory = Array.isArray(systemConfig?.staffDirectory) ? systemConfig.staffDirectory : [];

  const persistSystemConfig = async (nextConfig, successMsg = '系統設定已更新！') => {
    setIsUpdating(true);
    try {
      // 同步維護 staffRoles Map（供 Firestore Rules O(1) 查詢總教練 / 助教權限）
      const staffRoles = {};
      (nextConfig?.staffDirectory || []).forEach((m) => {
        const em = String(m?.email || '').trim().toLowerCase();
        if (em && m.active !== false) {
          staffRoles[em] = m.role === 'owner' ? 'owner' : 'assistant';
        }
      });
      const payload = { ...nextConfig, staffRoles };
      await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'config', 'system'), payload);
      setSystemConfig(payload);
      toast.success(successMsg);
      return true;
    } catch (e) {
      console.error(e);
      toast.error('儲存失敗，請檢查總教練權限或網絡連線。');
      return false;
    } finally {
      setIsUpdating(false);
    }
  };

  const handleSaveSystemConfig = async () => {
    await persistSystemConfig(systemConfig, '白牌品牌與系統設定已即時套用並儲存！');
  };

  const handleAddStaff = async (e) => {
    e.preventDefault();
    const cleanEmail = staffForm.email.trim().toLowerCase();
    const cleanName = staffForm.name.trim();
    if (!cleanName || !cleanEmail || !cleanEmail.includes('@')) {
      toast.warning('請填寫有效的教練姓名與電郵地址！');
      return;
    }
    if (cleanEmail.endsWith('@bcklas.squash')) {
      toast.warning('請勿使用學員網域（@bcklas.squash）作為教練電郵。');
      return;
    }
    if (staffForm.password && staffForm.password.length < 6) {
      toast.warning('Firebase 登入密碼最少需要 6 位字元！');
      return;
    }

    setIsSavingStaff(true);
    let authStatusNote = '';
    let tempApp = null;

    try {
      // 若有填寫密碼，一併於 Firebase Auth 建立登入帳號（不影響目前總教練登入階段）
      if (staffForm.password) {
        try {
          tempApp = initializeApp(firebaseConfig, `StaffProvision_${Date.now()}`);
          const tempAuth = getAuth(tempApp);
          await createUserWithEmailAndPassword(tempAuth, cleanEmail, staffForm.password);
          try {
            await signOut(tempAuth);
          } catch {
            // ignore
          }
          authStatusNote = '並已自動建立登入密碼帳號';
        } catch (authErr) {
          if (authErr?.code === 'auth/email-already-in-use') {
            authStatusNote = '（該電郵已有登入帳號，已直接綁定權限）';
          } else {
            throw authErr;
          }
        }
      }

      const nextStaff = [
        ...staffDirectory.filter((m) => String(m.email || '').toLowerCase() !== cleanEmail),
        {
          id: `staff_${Date.now()}`,
          name: cleanName,
          email: cleanEmail,
          role: staffForm.role === 'owner' ? 'owner' : 'assistant',
          active: true,
          addedAt: new Date().toISOString(),
        },
      ];

      const nextConfig = {
        ...systemConfig,
        staffDirectory: nextStaff,
      };
      const ok = await persistSystemConfig(
        nextConfig,
        `已新增${staffForm.role === 'owner' ? '總教練' : '駐場助教'}「${cleanName}」${authStatusNote}！`
      );
      if (ok) {
        setStaffForm({ name: '', email: '', role: 'assistant', password: '' });
      }
    } catch (err) {
      console.error('Add staff failed:', err);
      toast.error(`新增教練失敗：${err?.message || '請稍後再試'}`);
    } finally {
      if (tempApp) {
        try {
          await deleteApp(tempApp);
        } catch {
          // ignore
        }
      }
      setIsSavingStaff(false);
    }
  };

  const handleToggleStaffRole = async (member) => {
    const email = String(member.email || '').toLowerCase();
    if (OWNER_EMAIL_WHITELIST.includes(email)) {
      toast.info('核心預設總教練帳號受保護，維持總教練權限。');
      return;
    }
    const nextRole = member.role === 'owner' ? 'assistant' : 'owner';
    const nextStaff = staffDirectory.map((m) =>
      String(m.email || '').toLowerCase() === email ? { ...m, role: nextRole } : m
    );
    await persistSystemConfig(
      { ...systemConfig, staffDirectory: nextStaff },
      `已將 ${member.name} 調整為「${nextRole === 'owner' ? '總教練 (Owner)' : '駐場助教 (Assistant)'}」！`
    );
  };

  const handleRemoveStaff = async (member) => {
    const email = String(member.email || '').toLowerCase();
    if (OWNER_EMAIL_WHITELIST.includes(email)) {
      toast.warning('核心預設總教練不可移除。');
      return;
    }
    const ok = await confirmDialog({
      title: '移除教練權限',
      message: `確定要從團隊名冊移除 ${member.name}（${member.email}）嗎？`,
      confirmText: '確定移除',
      danger: true,
    });
    if (!ok) return;
    const nextStaff = staffDirectory.filter((m) => String(m.email || '').toLowerCase() !== email);
    await persistSystemConfig({ ...systemConfig, staffDirectory: nextStaff }, `已移除 ${member.name} 的教練權限。`);
  };

  const handleExportDatabaseBackup = async () => {
    setIsBackingUp(true);
    try {
      const collectionsToBackup = [
        'students', 'school_students', 'training_classes', 'schedules',
        'attendance_logs', 'league_matches', 'competitions', 'awards',
        'achievements', 'assessments', 'player_journals', 'monthly_stars',
        'trophies', 'alumni', 'external_tournaments', 'season_archives',
        'financial_items', 'feed_posts', 'urgent_alerts',
      ];
      const backupPayload = {
        exportedAt: new Date().toISOString(),
        appId,
        collections: {},
      };
      const snaps = await Promise.all(
        collectionsToBackup.map((name) =>
          getDocs(collection(db, 'artifacts', appId, 'public', 'data', name))
            .then((snap) => ({ name, docs: snap.docs.map((d) => ({ id: d.id, ...d.data() })) }))
            .catch(() => ({ name, docs: [] }))
        )
      );
      snaps.forEach(({ name, docs }) => {
        backupPayload.collections[name] = docs;
      });

      const jsonStr = JSON.stringify(backupPayload, null, 2);
      const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `squash_backup_${new Date(Date.now() + 8 * 3600 * 1000).toISOString().split('T')[0]}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      toast.success(`資料庫備份完成！共匯出 ${collectionsToBackup.length} 個資料表。`);
    } catch (err) {
      console.error('Database backup failed:', err);
      toast.error('備份匯出失敗，請檢查網絡連線或管理員權限。');
    } finally {
      setIsBackingUp(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <PageHeader
        title="系統核心設定"
        subtitle="白牌品牌客製、多教練權限分級（RBAC）、年度升班與資料備份"
        icon={Settings2}
      />

      {/* 區塊 1: 白牌品牌客製中心 (White-Label Studio) */}
      <Card>
        <div className="flex items-center justify-between border-b border-slate-100 pb-4 mb-6">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
              <Palette size={18} />
            </div>
            <div>
              <h3 className="text-lg font-black text-slate-900">白牌品牌客製中心（White-Label）</h3>
              <p className="text-xs text-slate-500 font-medium">
                自訂球會／學校名稱、專屬品牌主色調與 Logo，即時套用至登入頁、側邊欄、瀏覽器標題與學員登入小卡
              </p>
            </div>
          </div>
        </div>

        {/* 即時品牌預覽條 */}
        <div className="mb-6 p-4 rounded-2xl bg-slate-900 text-white flex items-center justify-between gap-4 border border-slate-800">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-11 h-11 rounded-xl flex items-center justify-center overflow-hidden bg-white/10 border border-white/15 shrink-0"
              style={{ boxShadow: `0 0 0 2px ${branding.accentColor}` }}
            >
              {branding.schoolLogo ? (
                <img src={branding.schoolLogo} alt="Brand Logo" className="w-8 h-8 object-contain" />
              ) : (
                <ShieldCheck size={20} style={{ color: branding.accentColor }} />
              )}
            </div>
            <div className="min-w-0">
              <div className="text-sm font-black tracking-tight truncate">{branding.clubName}</div>
              <div className="text-[10px] font-bold uppercase tracking-widest text-slate-400 truncate">
                {branding.clubSubtitle}
              </div>
            </div>
          </div>
          <span
            className="px-3 py-1 rounded-full text-[11px] font-black text-white shrink-0"
            style={{ backgroundColor: branding.accentColor }}
          >
            即時預覽
          </span>
        </div>

        <div className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="text-xs text-slate-500 font-bold block mb-1.5">球會／校隊中文名稱</label>
              <input
                type="text"
                value={systemConfig.clubName ?? ''}
                onChange={(e) => setSystemConfig({ ...systemConfig, clubName: e.target.value })}
                placeholder="例如：正覺壁球 / 香港壁球精英學院"
                className="w-full bg-slate-50 border border-slate-200 px-4 py-3 rounded-xl outline-none font-bold text-sm focus:border-blue-500 focus:bg-white transition-all"
              />
            </div>
            <div>
              <label className="text-xs text-slate-500 font-bold block mb-1.5">英文品牌副標題</label>
              <input
                type="text"
                value={systemConfig.clubSubtitle ?? ''}
                onChange={(e) => setSystemConfig({ ...systemConfig, clubSubtitle: e.target.value })}
                placeholder="例如：BCKLAS SQUASH / HK SQUASH ACADEMY"
                className="w-full bg-slate-50 border border-slate-200 px-4 py-3 rounded-xl outline-none font-bold text-sm uppercase focus:border-blue-500 focus:bg-white transition-all"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="text-xs text-slate-500 font-bold block mb-1.5">系統全稱（瀏覽器分頁標題）</label>
              <input
                type="text"
                value={systemConfig.systemTitle ?? ''}
                onChange={(e) => setSystemConfig({ ...systemConfig, systemTitle: e.target.value })}
                placeholder="留空則自動使用「球會名稱 + 管理系統」"
                className="w-full bg-slate-50 border border-slate-200 px-4 py-3 rounded-xl outline-none font-bold text-sm focus:border-blue-500 focus:bg-white transition-all"
              />
            </div>
            <div>
              <label className="text-xs text-slate-500 font-bold block mb-1.5">系統外觀基底主題</label>
              <select
                value={systemConfig.theme || 'default'}
                onChange={(e) => setSystemConfig({ ...systemConfig, theme: e.target.value })}
                className="w-full bg-slate-50 border border-slate-200 px-4 py-3 rounded-xl outline-none font-bold text-sm focus:border-blue-500 transition-all"
              >
                <option value="default">預設 (專業白底藍)</option>
                <option value="championship-gold">冠軍金 (黑金質感)</option>
                <option value="fresh-green">清新綠 (賽場活力)</option>
              </select>
            </div>
          </div>

          {/* 品牌主色調色票 */}
          <div>
            <label className="text-xs text-slate-500 font-bold block mb-2">品牌專屬主色調（Accent Color）</label>
            <div className="flex flex-wrap items-center gap-2.5">
              {BRAND_COLOR_PRESETS.map((c) => {
                const selected = branding.accentColor.toLowerCase() === c.hex.toLowerCase();
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setSystemConfig({ ...systemConfig, accentColor: c.hex })}
                    className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-bold transition-all ${
                      selected
                        ? 'border-slate-900 bg-slate-900 text-white shadow-xs'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span className="w-3.5 h-3.5 rounded-full border border-white/40" style={{ backgroundColor: c.hex }} />
                    {c.label}
                  </button>
                );
              })}
              <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-600 cursor-pointer">
                <span>自訂色碼</span>
                <input
                  type="color"
                  value={branding.accentColor}
                  onChange={(e) => setSystemConfig({ ...systemConfig, accentColor: e.target.value })}
                  className="w-6 h-6 rounded cursor-pointer border-0 bg-transparent"
                />
              </label>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
            <div>
              <label className="text-xs text-slate-500 font-bold block mb-1.5">數據導入編碼</label>
              <select
                value={importEncoding}
                onChange={(e) => setImportEncoding(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 px-4 py-3 rounded-xl outline-none font-bold text-sm focus:border-blue-500 transition-all"
              >
                <option value="AUTO">自動偵測 (推薦)</option>
                <option value="UTF8">萬用編碼 (UTF-8)</option>
                <option value="BIG5">繁體中文 (BIG5)</option>
              </select>
            </div>
            <div>
              <label className="text-xs text-slate-500 font-bold block mb-1.5">學校／球會 Logo</label>
              <div
                className="flex flex-col items-center justify-center gap-2 p-4 border-2 border-dashed border-slate-300 rounded-2xl bg-slate-50 hover:bg-slate-100 transition-all cursor-pointer relative min-h-[104px]"
                onClick={() => document.getElementById('logoInput').click()}
              >
                {systemConfig.schoolLogo ? (
                  <img src={systemConfig.schoolLogo} className="h-16 object-contain" alt="Current Logo" />
                ) : (
                  <div className="text-slate-400 flex flex-col items-center">
                    <ImageIcon size={24} className="mb-1" />
                    <span className="text-xs font-bold">點擊上傳 PNG / JPG</span>
                  </div>
                )}
                <input
                  id="logoInput"
                  type="file"
                  className="hidden"
                  accept="image/png, image/jpeg"
                  onChange={(e) => {
                    const file = e.target.files[0];
                    if (file) {
                      const reader = new FileReader();
                      reader.onload = (ev) => setSystemConfig({ ...systemConfig, schoolLogo: ev.target.result });
                      reader.readAsDataURL(file);
                    }
                  }}
                />
                {systemConfig.schoolLogo && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSystemConfig({ ...systemConfig, schoolLogo: null });
                    }}
                    className="absolute top-2 right-2 p-1.5 bg-white rounded-full shadow-sm text-rose-500 hover:bg-rose-500 hover:text-white transition-all"
                    title="重設預設校徽"
                  >
                    <Trash2 size={13} />
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* 首頁 PDF / 圖片橫額管理 */}
          <div className="pt-2 border-t border-slate-100">
            <label className="text-xs text-slate-500 font-bold block mb-2">首頁宣傳橫額（支援上傳 PDF 海報或圖片）</label>
            <HomeBanner
              systemConfig={systemConfig}
              role="admin"
              db={db}
              appId={appId}
              compactEmpty={false}
            />
          </div>
        </div>
      </Card>

      {/* 區塊 2: 多教練團隊與權限分級管理 (RBAC) */}
      <Card>
        <div className="flex items-center gap-2.5 border-b border-slate-100 pb-4 mb-6">
          <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
            <Users size={18} />
          </div>
          <div>
            <h3 className="text-lg font-black text-slate-900">多教練權限分級管理（RBAC）</h3>
            <p className="text-xs text-slate-500 font-medium">
              分配「總教練 (Owner)」與「駐場助教 (Assistant)」角色；助教不可檢視財務收支、不可刪除隊員或進入系統設定
            </p>
          </div>
        </div>

        {/* 權限對照矩陣 */}
        <div className="mb-6 border border-slate-200 rounded-2xl overflow-hidden">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-4 font-bold">功能模組權限</th>
                <th className="py-2.5 px-4 font-bold text-center">總教練 (Owner)</th>
                <th className="py-2.5 px-4 font-bold text-center">駐場助教 (Assistant)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {PERMISSION_MATRIX.map((row) => (
                <tr key={row.label}>
                  <td className="py-2 px-4 font-semibold text-slate-700">{row.label}</td>
                  <td className="py-2 px-4 text-center">
                    <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-emerald-50 text-emerald-600">
                      <Check size={12} />
                    </span>
                  </td>
                  <td className="py-2 px-4 text-center">
                    {row.assistant ? (
                      <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-emerald-50 text-emerald-600">
                        <Check size={12} />
                      </span>
                    ) : (
                      <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-slate-100 text-slate-400">
                        <XIcon size={12} />
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* 新增教練／助教表單 */}
        <form onSubmit={handleAddStaff} className="bg-slate-50 border border-slate-200/80 rounded-2xl p-4 space-y-3 mb-6">
          <div className="text-xs font-black text-slate-700 flex items-center gap-1.5">
            <UserPlus size={14} className="text-indigo-600" /> 新增教練／助教帳號
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            <input
              type="text"
              required
              value={staffForm.name}
              onChange={(e) => setStaffForm({ ...staffForm, name: e.target.value })}
              placeholder="教練姓名（如 陳助教）"
              className="px-3 py-2.5 bg-white border border-slate-200 rounded-xl text-xs font-bold outline-none focus:border-indigo-500"
            />
            <input
              type="email"
              required
              value={staffForm.email}
              onChange={(e) => setStaffForm({ ...staffForm, email: e.target.value })}
              placeholder="登入電郵（如 coach2@club.hk）"
              className="px-3 py-2.5 bg-white border border-slate-200 rounded-xl text-xs font-bold outline-none focus:border-indigo-500"
            />
            <select
              value={staffForm.role}
              onChange={(e) => setStaffForm({ ...staffForm, role: e.target.value })}
              className="px-3 py-2.5 bg-white border border-slate-200 rounded-xl text-xs font-bold outline-none focus:border-indigo-500"
            >
              <option value="assistant">駐場助教（限制財務與設定）</option>
              <option value="owner">總教練（完整管理權限）</option>
            </select>
            <div className="relative">
              <KeyRound size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="password"
                value={staffForm.password}
                onChange={(e) => setStaffForm({ ...staffForm, password: e.target.value })}
                placeholder="初始密碼（選填，≥6位）"
                className="w-full pl-8 pr-3 py-2.5 bg-white border border-slate-200 rounded-xl text-xs font-bold outline-none focus:border-indigo-500"
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <p className="text-[11px] text-slate-500">
              填寫密碼可自動於 Firebase 建立登入帳號；若該電郵已在 Firebase 建立則可留空直接綁定權限。
            </p>
            <button
              type="submit"
              disabled={isSavingStaff}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black transition-colors disabled:opacity-50"
            >
              {isSavingStaff ? <Loader2 size={14} className="animate-spin" /> : <UserPlus size={14} />}
              加入團隊名冊
            </button>
          </div>
        </form>

        {/* 現有教練團隊列表 */}
        <div className="space-y-2">
          <div className="text-xs font-black text-slate-500 uppercase tracking-wider">
            團隊名冊（預設總教練 {OWNER_EMAIL_WHITELIST.length} 位 ＋ 自訂 {staffDirectory.length} 位）
          </div>
          <div className="border border-slate-200 rounded-2xl divide-y divide-slate-100 overflow-hidden">
            {OWNER_EMAIL_WHITELIST.map((email) => (
              <div key={email} className="px-4 py-3 flex items-center justify-between gap-3 bg-slate-50/50">
                <div>
                  <div className="text-xs font-black text-slate-900">{email}</div>
                  <div className="text-[11px] text-slate-400 font-medium">系統核心預設總教練</div>
                </div>
                <span className="px-2.5 py-1 rounded-full text-[11px] font-black bg-indigo-50 text-indigo-700 border border-indigo-200">
                  總教練 (Owner)
                </span>
              </div>
            ))}
            {staffDirectory.map((member) => (
              <div key={member.email} className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 bg-white">
                <div>
                  <div className="text-xs font-black text-slate-900">{member.name}</div>
                  <div className="text-[11px] text-slate-500 font-mono">{member.email}</div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleToggleStaffRole(member)}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-black border transition-colors ${
                      member.role === 'owner'
                        ? 'bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100'
                        : 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
                    }`}
                    title="點擊切換總教練／駐場助教權限"
                  >
                    {member.role === 'owner' ? '總教練 (Owner)' : '駐場助教 (Assistant)'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemoveStaff(member)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                    title="移除權限"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </Card>

      {/* 區塊 3: 小學年度升班與畢業轉校友 */}
      <Card className="border-indigo-100 bg-gradient-to-br from-indigo-50/50 to-white">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <h3 className="text-xl font-black text-slate-800 flex items-center gap-2">
              <GraduationCap className="text-indigo-600" size={24} /> 小學年度升班與畢業精靈
            </h3>
            <p className="text-slate-500 text-xs sm:text-sm mt-1">
              新學年一鍵將 P1–P5 自動升班、小六畢業生移入「傳奇校友錄」，支援預覽微調與重新分班 CSV 匯入。
            </p>
          </div>
          <button
            onClick={() => setShowPromotionModal(true)}
            className="w-full sm:w-auto px-6 py-3.5 bg-indigo-600 text-white rounded-2xl font-black text-sm hover:bg-indigo-700 shadow-lg shadow-indigo-200 transition-all flex items-center justify-center gap-2 shrink-0"
          >
            <GraduationCap size={18} /> 開啟升班精靈
          </button>
        </div>
      </Card>

      {/* 區塊 4: 資料庫一鍵安全備份 */}
      <Card className="border-emerald-100 bg-gradient-to-br from-emerald-50/50 to-white">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <h3 className="text-xl font-black text-slate-800 flex items-center gap-2">
              <Database className="text-emerald-600" size={22} /> 資料庫一鍵完整備份 (JSON)
            </h3>
            <p className="text-slate-500 text-xs sm:text-sm mt-1">
              下載包含所有學員、全校名冊、訓練班、點名、聯賽、評估、推播與財務紀錄的 JSON 備份檔。
            </p>
          </div>
          <button
            type="button"
            disabled={isBackingUp}
            onClick={handleExportDatabaseBackup}
            className="w-full sm:w-auto px-6 py-3.5 bg-emerald-600 text-white rounded-2xl font-black text-sm hover:bg-emerald-700 shadow-lg shadow-emerald-200 transition-all flex items-center justify-center gap-2 shrink-0 disabled:opacity-50"
          >
            {isBackingUp ? <Loader2 size={18} className="animate-spin" /> : <Download size={18} />}
            {isBackingUp ? '備份匯出中...' : '下載完整備份'}
          </button>
        </div>
      </Card>

      {/* 區塊 5: 底部操作列 */}
      <div className="flex flex-col md:flex-row gap-4 items-center justify-between mt-8">
        <DangerButton icon={History} onClick={handleSeasonReset} className="w-full md:w-auto">
          重置積分 (新賽季)
        </DangerButton>

        <PrimaryButton icon={Save} onClick={handleSaveSystemConfig} className="w-full md:w-auto md:px-16 text-lg">
          保存所有設定
        </PrimaryButton>
      </div>

      {showPromotionModal && (
        <Suspense fallback={null}>
          <SchoolYearPromotionModal
            students={students}
            importEncoding={importEncoding}
            db={db}
            appId={appId}
            onClose={() => setShowPromotionModal(false)}
          />
        </Suspense>
      )}
    </div>
  );
}
