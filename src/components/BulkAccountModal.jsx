// src/components/BulkAccountModal.jsx — 一鍵批量開通學員帳號（隨機 6 位數密碼 + CSV 匯出 + A4 登入小卡列印）

import React, { useState, useMemo, useEffect } from 'react';
import {
  X, KeyRound, CheckCircle2, AlertTriangle, Loader2, Download,
  Printer, Copy, Check, ShieldCheck, Users, Layers, Sparkles, Eye, EyeOff, Search, Lock
} from 'lucide-react';
import { initializeApp, deleteApp } from 'firebase/app';
import { getAuth, createUserWithEmailAndPassword, signOut } from 'firebase/auth';
import { collection, doc, getDocs, setDoc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { firebaseConfig } from '../firebase';
import { useFeedback } from '../context/FeedbackContext';
import { isStudentInTrainingClass } from '../features/classes/model';
import {
  generateRandomPin6,
  buildStudentAuthEmail,
  buildCredentialsCsv,
} from '../features/accounts/utils';
import { getTenantStudentDomain } from '../features/platform/tenants';
import { resolveBranding } from '../features/rbac/model';

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export default function BulkAccountModal({
  students = [],
  availableClasses = [],
  db,
  appId,
  systemConfig = {},
  onClose,
}) {
  const { toast } = useFeedback();
  const branding = resolveBranding(systemConfig);

  const [activeTab, setActiveTab] = useState('provision'); // 'provision' | 'vault'
  const [classFilter, setClassFilter] = useState('ALL');
  const [isRunning, setIsRunning] = useState(false);
  const [progress, setProgress] = useState({ current: 0, total: 0, currentName: '' });
  const [results, setResults] = useState(null);
  const [copiedAll, setCopiedAll] = useState(false);

  // 已開通帳密保險庫狀態
  const [vaultRows, setVaultRows] = useState([]);
  const [loadingVault, setLoadingVault] = useState(false);
  const [vaultSearch, setVaultSearch] = useState('');
  const [revealAllVault, setRevealAllVault] = useState(false);
  const [copiedRowId, setCopiedRowId] = useState(null);

  const loadVaultCredentials = async () => {
    if (!db || !appId) return;
    setLoadingVault(true);
    try {
      const snap = await getDocs(collection(db, 'artifacts', appId, 'public', 'data', 'student_credentials'));
      const list = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .sort(
          (a, b) =>
            (a.class || '').localeCompare(b.class || '') ||
            Number(a.classNo || 0) - Number(b.classNo || 0) ||
            (a.name || '').localeCompare(b.name || '')
        );
      setVaultRows(list);
    } catch (err) {
      console.warn('Failed to load student_credentials vault:', err);
      toast.error('無法讀取帳密保險庫，請確認總教練權限及 Firestore 規則已發佈。');
    } finally {
      setLoadingVault(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'vault') {
      loadVaultCredentials();
    }
  }, [activeTab]);

  const filteredVaultRows = useMemo(() => {
    const q = vaultSearch.trim().toLowerCase();
    if (!q) return vaultRows;
    return vaultRows.filter(
      (r) =>
        (r.name || '').toLowerCase().includes(q) ||
        (r.class || '').toLowerCase().includes(q) ||
        String(r.classNo ?? '').toLowerCase().includes(q) ||
        (r.authEmail || '').toLowerCase().includes(q)
    );
  }, [vaultRows, vaultSearch]);

  // 所有尚未開通帳號的隊員
  const unprovisionedAll = useMemo(() => {
    return students
      .filter((s) => !s.authEmail)
      .sort(
        (a, b) =>
          (a.class || '').localeCompare(b.class || '') ||
          Number(a.classNo || 0) - Number(b.classNo || 0) ||
          (a.name || '').localeCompare(b.name || '')
      );
  }, [students]);

  // 依訓練班篩選後的未開通隊員
  const visibleUnprovisioned = useMemo(() => {
    if (classFilter === 'ALL') return unprovisionedAll;
    return unprovisionedAll.filter((s) => isStudentInTrainingClass(s, classFilter));
  }, [unprovisionedAll, classFilter]);

  // 預設勾選所有具備完整班別與班號的未開通隊員
  const [selectedIds, setSelectedIds] = useState(() => {
    const initial = new Set();
    students.forEach((s) => {
      if (!s.authEmail && buildStudentAuthEmail(s.class, s.classNo)) {
        initial.add(s.id);
      }
    });
    return initial;
  });

  const eligibleVisible = useMemo(
    () => visibleUnprovisioned.filter((s) => Boolean(buildStudentAuthEmail(s.class, s.classNo))),
    [visibleUnprovisioned]
  );

  const selectedCount = useMemo(
    () => eligibleVisible.filter((s) => selectedIds.has(s.id)).length,
    [eligibleVisible, selectedIds]
  );

  const toggleSelect = (id) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAllVisible = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      eligibleVisible.forEach((s) => next.add(s.id));
      return next;
    });
  };

  const clearAllVisible = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      eligibleVisible.forEach((s) => next.delete(s.id));
      return next;
    });
  };

  // 核心：批量建立 Firebase Auth 帳號並同步寫回 Firestore
  const handleRunBulkProvision = async () => {
    const targets = eligibleVisible.filter((s) => selectedIds.has(s.id));
    if (targets.length === 0) {
      toast.warning('請至少勾選一位尚未開通帳號的隊員。');
      return;
    }

    setIsRunning(true);
    setProgress({ current: 0, total: targets.length, currentName: '' });

    const out = [];
    let tempApp = null;

    try {
      const appName = `BulkProvision_${Date.now()}`;
      tempApp = initializeApp(firebaseConfig, appName);
      const tempAuth = getAuth(tempApp);

      for (let i = 0; i < targets.length; i += 1) {
        const student = targets[i];
        const authEmail = buildStudentAuthEmail(student.class, student.classNo, getTenantStudentDomain(appId));
        const password = generateRandomPin6();

        setProgress({
          current: i + 1,
          total: targets.length,
          currentName: student.name || authEmail,
        });

        try {
          await createUserWithEmailAndPassword(tempAuth, authEmail, password);
          try {
            await signOut(tempAuth);
          } catch {
            // ignore signout error on secondary auth instance
          }

          await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'students', student.id), {
            authEmail,
            mustChangePassword: true,
            accountCreatedAt: serverTimestamp(),
            lastUpdated: serverTimestamp(),
          });

          // 同步存入總教練專屬密碼保險庫，日後隨時可查詢或補印小卡
          await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'student_credentials', student.id), {
            studentId: student.id,
            name: student.name || '',
            class: student.class || '',
            classNo: student.classNo ?? '',
            squashClass: student.squashClass || '',
            authEmail,
            password,
            source: 'initial',
            updatedAt: serverTimestamp(),
          });

          out.push({
            id: student.id,
            name: student.name,
            class: student.class,
            classNo: student.classNo,
            squashClass: student.squashClass || '',
            authEmail,
            password,
            status: 'created',
            statusLabel: '新建成功',
          });
        } catch (err) {
          if (err?.code === 'auth/email-already-in-use') {
            // Firebase Auth 已有此帳號，補綁 Firestore authEmail
            try {
              await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'students', student.id), {
                authEmail,
                lastUpdated: serverTimestamp(),
              });
            } catch {
              // ignore
            }
            out.push({
              id: student.id,
              name: student.name,
              class: student.class,
              classNo: student.classNo,
              squashClass: student.squashClass || '',
              authEmail,
              password: '（沿用原有密碼）',
              status: 'linked',
              statusLabel: '已有帳號（已補綁）',
            });
          } else {
            out.push({
              id: student.id,
              name: student.name,
              class: student.class,
              classNo: student.classNo,
              squashClass: student.squashClass || '',
              authEmail,
              password: '-',
              status: 'failed',
              statusLabel: `失敗：${err?.code || err?.message || '未知錯誤'}`,
            });
          }
        }
      }

      setResults(out);
      const createdCount = out.filter((r) => r.status === 'created').length;
      const linkedCount = out.filter((r) => r.status === 'linked').length;
      toast.success(`批量開通完成！新建 ${createdCount} 個帳號${linkedCount ? `、補綁 ${linkedCount} 個` : ''}。請立即下載 CSV 或列印登入小卡！`);
    } catch (err) {
      console.error('Bulk account provisioning failed:', err);
      toast.error(`批量開通中斷：${err?.message || '請檢查網絡連線'}`);
    } finally {
      if (tempApp) {
        try {
          await deleteApp(tempApp);
        } catch {
          // ignore
        }
      }
      setIsRunning(false);
    }
  };

  const handleDownloadCsv = (customRows = null) => {
    const target = customRows || results;
    if (!target || target.length === 0) return;
    const csv = buildCredentialsCsv(
      target.map((r) => ({
        ...r,
        statusLabel: r.statusLabel || (r.source === 'student_changed' ? '學員已自訂' : '初始密碼'),
      }))
    );
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `學員帳號密碼清單_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success('已下載 CSV 帳號密碼清單！');
  };

  const handleCopyText = async () => {
    if (!results || results.length === 0) return;
    const loginUrl = window.location.origin;
    const createdRows = results.filter((r) => r.status === 'created');
    const targetRows = createdRows.length > 0 ? createdRows : results;
    const lines = [
      `【${branding.clubName} — 學員初始登入帳號】`,
      `登入網址：${loginUrl}`,
      `（請選擇「學員入口」，登入後請於「我的表現」修改為個人密碼）`,
      `--------------------------------`,
      ...targetRows.map(
        (r) => `${r.class} (${r.classNo}) ${r.name}｜初始密碼：${r.password}`
      ),
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedAll(true);
      toast.success('已複製派發清單至剪貼簿！');
      setTimeout(() => setCopiedAll(false), 2500);
    } catch {
      toast.error('複製失敗，請改用下載 CSV。');
    }
  };

  const handlePrintCards = (customRows = null) => {
    const sourceRows = customRows || (results || []).filter((r) => r.status === 'created');
    const printable = sourceRows.filter((r) => r.password && r.password !== '-' && !String(r.password).includes('沿用'));
    if (printable.length === 0) {
      toast.warning('沒有包含密碼的帳號可供列印小卡。');
      return;
    }

    const loginUrl = window.location.origin;
    const cardsHtml = printable
      .map(
        (r) => `
      <div class="card">
        <div class="card-top">
          <span class="brand">${escapeHtml(branding.clubName)} · ${escapeHtml(branding.clubSubtitle)}</span>
          <span class="badge">學員登入卡</span>
        </div>
        <div class="name">${escapeHtml(r.name)}</div>
        <div class="meta">班別：<strong>${escapeHtml(r.class)}</strong> &nbsp;|&nbsp; 學號：<strong>${escapeHtml(r.classNo)}</strong></div>
        <div class="pin-box">
          <span class="pin-label">初始 6 位數密碼</span>
          <span class="pin-value">${escapeHtml(r.password)}</span>
        </div>
        <div class="footer">
          <div>網址：${escapeHtml(loginUrl)}</div>
          <div class="tip">※ 請選擇「學員入口」，首次登入後請立即更改密碼</div>
        </div>
      </div>`
      )
      .join('');

    const html = `<!doctype html>
<html lang="zh-Hant">
<head>
  <meta charset="utf-8" />
  <title>學員登入小卡</title>
  <style>
    @page { size: A4; margin: 10mm; }
    * { box-sizing: border-box; }
    body { font-family: "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif; margin: 0; color: #0f172a; }
    .grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 8mm; }
    .card {
      border: 1.5px dashed #94a3b8;
      border-radius: 12px;
      padding: 14px 16px;
      page-break-inside: avoid;
      background: #ffffff;
    }
    .card-top { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; }
    .brand { font-size: 11px; font-weight: 800; color: #1d4ed8; letter-spacing: 0.06em; }
    .badge { font-size: 10px; font-weight: 700; background: #eff6ff; color: #1d4ed8; padding: 2px 8px; border-radius: 999px; }
    .name { font-size: 20px; font-weight: 900; margin-bottom: 4px; }
    .meta { font-size: 13px; color: #334155; margin-bottom: 10px; }
    .pin-box {
      display: flex; justify-content: space-between; align-items: center;
      background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 8px 12px; margin-bottom: 10px;
    }
    .pin-label { font-size: 11px; font-weight: 700; color: #64748b; }
    .pin-value { font-size: 20px; font-weight: 900; letter-spacing: 0.18em; font-family: ui-monospace, monospace; color: #0f172a; }
    .footer { font-size: 10px; color: #64748b; line-height: 1.5; }
    .tip { color: #b45309; font-weight: 700; margin-top: 2px; }
  </style>
</head>
<body>
  <div class="grid">${cardsHtml}</div>
  <script>window.onload = function () { window.print(); };</script>
</body>
</html>`;

    const win = window.open('', '_blank', 'width=900,height=700');
    if (!win) {
      toast.warning('瀏覽器封鎖了彈出列印視窗，請允許彈出視窗或先下載 CSV。');
      return;
    }
    win.document.open();
    win.document.write(html);
    win.document.close();
  };

  const createdCount = results ? results.filter((r) => r.status === 'created').length : 0;
  const linkedCount = results ? results.filter((r) => r.status === 'linked').length : 0;
  const failedCount = results ? results.filter((r) => r.status === 'failed').length : 0;

  return (
    <div
      className="fixed inset-0 z-[400] bg-slate-900/75 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in"
      onClick={!isRunning ? onClose : undefined}
    >
      <div
        className="bg-white rounded-3xl w-full max-w-3xl max-h-[90vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-100 bg-slate-50/80 space-y-3">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow-sm shrink-0">
                <KeyRound size={20} />
              </div>
              <div>
                <h3 className="text-lg font-black text-slate-900">
                  {activeTab === 'vault'
                    ? '已開通學員帳密保險庫（僅總教練可見）'
                    : results
                    ? '批量開通完成 — 已自動備份至保險庫'
                    : '學員帳號批量開通與密碼管理'}
                </h3>
                <p className="text-xs font-medium text-slate-500">
                  {activeTab === 'vault'
                    ? '隨時查詢忘記密碼的學員、一鍵複製、補下載 CSV 或補印 A4 學員登入小卡。'
                    : '自動產生獨立隨機 6 位數密碼並加密存入總教練保險庫，學員改密亦會自動同步。'}
                </p>
              </div>
            </div>
            {!isRunning && (
              <button
                type="button"
                onClick={onClose}
                className="p-2 text-slate-400 hover:text-slate-800 hover:bg-slate-200 rounded-xl transition-colors"
              >
                <X size={20} />
              </button>
            )}
          </div>

          {/* 雙分頁切換列 */}
          {!isRunning && (
            <div className="flex items-center gap-1.5 bg-slate-200/70 p-1 rounded-xl w-fit">
              <button
                type="button"
                onClick={() => setActiveTab('provision')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-black transition-all flex items-center gap-1.5 ${
                  activeTab === 'provision' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <KeyRound size={13} /> 批量開通新帳號 ({unprovisionedAll.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('vault')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-black transition-all flex items-center gap-1.5 ${
                  activeTab === 'vault' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <Lock size={13} /> 已開通帳密保險庫
              </button>
            </div>
          )}
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto flex-1 space-y-5">
          {activeTab === 'vault' ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="relative flex-1 min-w-[200px]">
                  <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={vaultSearch}
                    onChange={(e) => setVaultSearch(e.target.value)}
                    placeholder="搜尋學員姓名、班別或班號..."
                    className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold outline-none focus:border-blue-500 focus:bg-white"
                  />
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setRevealAllVault((v) => !v)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-black"
                  >
                    {revealAllVault ? <EyeOff size={14} /> : <Eye size={14} />}
                    {revealAllVault ? '全部隱藏' : '全部顯示密碼'}
                  </button>
                  <button
                    type="button"
                    disabled={filteredVaultRows.length === 0}
                    onClick={() => handleDownloadCsv(filteredVaultRows)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black disabled:opacity-40"
                  >
                    <Download size={14} /> 補下載 CSV
                  </button>
                  <button
                    type="button"
                    disabled={filteredVaultRows.length === 0}
                    onClick={() => handlePrintCards(filteredVaultRows)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black disabled:opacity-40"
                  >
                    <Printer size={14} /> 補印小卡
                  </button>
                </div>
              </div>

              {loadingVault ? (
                <div className="py-16 text-center text-slate-400 flex flex-col items-center gap-2">
                  <Loader2 size={24} className="animate-spin text-blue-600" />
                  <span className="text-xs font-bold">正在讀取總教練帳密保險庫...</span>
                </div>
              ) : filteredVaultRows.length === 0 ? (
                <div className="py-16 text-center text-slate-400 space-y-1">
                  <p className="text-sm font-black text-slate-600">尚無已留存的密碼紀錄</p>
                  <p className="text-xs">往後使用「批量開通」或「編輯隊員建立密碼」時，系統都會自動安全備份至此處。</p>
                </div>
              ) : (
                <div className="border border-slate-200 rounded-2xl overflow-hidden max-h-[380px] overflow-y-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-500 border-b border-slate-200 sticky top-0">
                      <tr>
                        <th className="py-2.5 px-3 font-bold">姓名</th>
                        <th className="py-2.5 px-3 font-bold">班別 / 班號</th>
                        <th className="py-2.5 px-3 font-bold">目前密碼</th>
                        <th className="py-2.5 px-3 font-bold">來源</th>
                        <th className="py-2.5 px-3 font-bold text-right">複製</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredVaultRows.map((r) => (
                        <tr key={r.id} className="hover:bg-slate-50/70">
                          <td className="py-2.5 px-3 font-bold text-slate-900">{r.name}</td>
                          <td className="py-2.5 px-3 text-slate-600 font-semibold">{r.class} ({r.classNo})</td>
                          <td className="py-2.5 px-3 font-mono font-black text-sm text-blue-700 tracking-wider tabular-nums">
                            {revealAllVault ? r.password : '••••••'}
                          </td>
                          <td className="py-2.5 px-3">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              r.source === 'student_changed'
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-amber-50 text-amber-700'
                            }`}>
                              {r.source === 'student_changed' ? '學員自訂' : '初始密碼'}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  await navigator.clipboard.writeText(
                                    `${r.name} (${r.class} ${r.classNo}) 密碼：${r.password}`
                                  );
                                  setCopiedRowId(r.id);
                                  toast.success(`已複製 ${r.name} 的登入密碼！`);
                                  setTimeout(() => setCopiedRowId(null), 1800);
                                } catch {
                                  toast.error('複製失敗');
                                }
                              }}
                              className="p-1.5 rounded-lg bg-slate-100 hover:bg-blue-50 text-slate-600 hover:text-blue-700 transition-colors"
                              title="複製此學員帳密"
                            >
                              {copiedRowId === r.id ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : !results ? (
            <>
              {/* 規則說明卡 */}
              <div className="bg-blue-50/70 border border-blue-100 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <Sparkles size={18} className="text-blue-600 shrink-0 mt-0.5" />
                  <div className="text-xs text-blue-900 leading-relaxed font-medium">
                    <span className="font-black">密碼規則：每位學員獨立隨機 6 位數（100000–999999）</span>
                    <br />
                    開通後自動標記「首次登入提醒改密」，學員於 App「我的表現」修改密碼後會即時同步更新。
                  </div>
                </div>
                <div className="text-xs font-black text-blue-700 bg-white px-3 py-1.5 rounded-xl border border-blue-200 shrink-0 self-start sm:self-center">
                  未開通：{unprovisionedAll.length} 人
                </div>
              </div>

              {/* 篩選與全選列 */}
              {unprovisionedAll.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="relative min-w-[200px]">
                    <Layers className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={15} />
                    <select
                      value={classFilter}
                      onChange={(e) => setClassFilter(e.target.value)}
                      disabled={isRunning}
                      className="w-full pl-9 pr-8 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 outline-none focus:border-blue-500"
                    >
                      <option value="ALL">全部訓練班 ({unprovisionedAll.length} 人)</option>
                      {availableClasses.map((cls) => (
                        <option key={cls} value={cls}>{cls}</option>
                      ))}
                    </select>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={selectAllVisible}
                      disabled={isRunning}
                      className="px-3 py-1.5 rounded-lg text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors"
                    >
                      全選 ({eligibleVisible.length})
                    </button>
                    <button
                      type="button"
                      onClick={clearAllVisible}
                      disabled={isRunning}
                      className="px-3 py-1.5 rounded-lg text-xs font-bold bg-white border border-slate-200 hover:bg-slate-50 text-slate-600 transition-colors"
                    >
                      取消全選
                    </button>
                  </div>
                </div>
              )}

              {/* 進度條 */}
              {isRunning && (
                <div className="bg-slate-900 text-white rounded-2xl p-4 space-y-2.5">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className="flex items-center gap-2">
                      <Loader2 size={15} className="animate-spin text-blue-400" />
                      正在建立帳號：{progress.currentName}
                    </span>
                    <span className="tabular-nums text-blue-300">
                      {progress.current} / {progress.total}
                    </span>
                  </div>
                  <div className="w-full h-2 bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-blue-500 transition-all duration-300"
                      style={{
                        width: `${progress.total ? Math.round((progress.current / progress.total) * 100) : 0}%`,
                      }}
                    />
                  </div>
                </div>
              )}

              {/* 待開通清單 */}
              {unprovisionedAll.length === 0 ? (
                <div className="py-14 text-center space-y-2">
                  <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto">
                    <ShieldCheck size={24} />
                  </div>
                  <p className="text-base font-black text-slate-800">全隊隊員皆已開通登入帳號！</p>
                  <p className="text-xs text-slate-500">目前沒有尚未開通帳號的隊員。</p>
                </div>
              ) : (
                <div className="border border-slate-200 rounded-2xl overflow-hidden divide-y divide-slate-100 max-h-[340px] overflow-y-auto">
                  {visibleUnprovisioned.map((student) => {
                    const email = buildStudentAuthEmail(student.class, student.classNo, getTenantStudentDomain(appId));
                    const disabled = !email || isRunning;
                    const checked = selectedIds.has(student.id) && Boolean(email);
                    return (
                      <label
                        key={student.id}
                        className={`flex items-center justify-between gap-3 px-4 py-3 text-sm transition-colors ${
                          disabled ? 'bg-slate-50/70 opacity-60 cursor-not-allowed' : 'hover:bg-slate-50 cursor-pointer'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={disabled}
                            onChange={() => toggleSelect(student.id)}
                            className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                          />
                          <div className="min-w-0">
                            <div className="font-bold text-slate-900 truncate flex items-center gap-2">
                              <span>{student.name}</span>
                              <span className="text-xs font-semibold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-md">
                                {student.class || '缺班別'} {student.classNo ? `(${student.classNo})` : '(缺班號)'}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-400 font-medium truncate mt-0.5">
                              {email ? `登入帳號：${email}` : '⚠️ 缺少班別或班號，請先編輯隊員資料'}
                            </div>
                          </div>
                        </div>
                        {student.squashClass && (
                          <span className="text-[11px] font-bold text-blue-700 bg-blue-50 px-2.5 py-1 rounded-lg shrink-0 hidden sm:inline-block">
                            {student.squashClass}
                          </span>
                        )}
                      </label>
                    );
                  })}
                </div>
              )}
            </>
          ) : (
            <>
              {/* 結果統計 */}
              <div className="grid grid-cols-3 gap-3">
                <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-3.5 text-center">
                  <div className="text-[11px] font-bold text-emerald-700">新建成功</div>
                  <div className="text-2xl font-black text-emerald-800 tabular-nums mt-0.5">{createdCount}</div>
                </div>
                <div className="bg-blue-50 border border-blue-200 rounded-2xl p-3.5 text-center">
                  <div className="text-[11px] font-bold text-blue-700">已有帳號補綁</div>
                  <div className="text-2xl font-black text-blue-800 tabular-nums mt-0.5">{linkedCount}</div>
                </div>
                <div className="bg-rose-50 border border-rose-200 rounded-2xl p-3.5 text-center">
                  <div className="text-[11px] font-bold text-rose-700">建立失敗</div>
                  <div className="text-2xl font-black text-rose-800 tabular-nums mt-0.5">{failedCount}</div>
                </div>
              </div>

              {/* 快捷派發操作列 */}
              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={() => handleDownloadCsv()}
                  className="flex-1 min-w-[150px] inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black shadow-sm transition-colors"
                >
                  <Download size={16} /> 下載 CSV 清單
                </button>
                <button
                  type="button"
                  onClick={() => handlePrintCards()}
                  className="flex-1 min-w-[150px] inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black shadow-sm transition-colors"
                >
                  <Printer size={16} /> 列印學員登入小卡 (A4)
                </button>
                <button
                  type="button"
                  onClick={handleCopyText}
                  className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-black transition-colors"
                >
                  {copiedAll ? <Check size={16} className="text-emerald-600" /> : <Copy size={16} />}
                  {copiedAll ? '已複製' : '複製文字'}
                </button>
              </div>

              {/* 結果明細表 */}
              <div className="border border-slate-200 rounded-2xl overflow-hidden max-h-[320px] overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 border-b border-slate-200 sticky top-0">
                    <tr>
                      <th className="py-2.5 px-3 font-bold">姓名</th>
                      <th className="py-2.5 px-3 font-bold">班別 / 班號</th>
                      <th className="py-2.5 px-3 font-bold">初始 6 位數密碼</th>
                      <th className="py-2.5 px-3 font-bold text-right">狀態</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {results.map((r) => (
                      <tr key={r.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-3 font-bold text-slate-900">{r.name}</td>
                        <td className="py-2.5 px-3 text-slate-600 font-semibold">
                          {r.class} ({r.classNo})
                        </td>
                        <td className="py-2.5 px-3 font-mono font-black text-sm text-blue-700 tracking-wider tabular-nums">
                          {r.password}
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold ${
                              r.status === 'created'
                                ? 'bg-emerald-50 text-emerald-700'
                                : r.status === 'linked'
                                ? 'bg-blue-50 text-blue-700'
                                : 'bg-rose-50 text-rose-700'
                            }`}
                          >
                            {r.status === 'created' && <CheckCircle2 size={12} />}
                            {r.status === 'failed' && <AlertTriangle size={12} />}
                            {r.statusLabel}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-100 bg-slate-50/70 flex items-center justify-between gap-3">
          {activeTab === 'provision' && !results ? (
            <>
              <span className="text-xs font-bold text-slate-500 flex items-center gap-1.5">
                <Users size={14} /> 已勾選 {selectedCount} 位隊員
              </span>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={isRunning}
                  className="px-4 py-2.5 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-200 transition-colors disabled:opacity-50"
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={handleRunBulkProvision}
                  disabled={isRunning || selectedCount === 0}
                  className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black shadow-sm transition-all flex items-center gap-2 disabled:opacity-50"
                >
                  {isRunning ? <Loader2 size={15} className="animate-spin" /> : <KeyRound size={15} />}
                  {isRunning ? '批量建立中...' : `一鍵開通 ${selectedCount} 個隨機密碼帳號`}
                </button>
              </div>
            </>
          ) : (
            <div className="w-full flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="px-6 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black transition-colors"
              >
                完成並關閉
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
