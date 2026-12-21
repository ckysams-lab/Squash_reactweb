// src/pages/PlatformAdminPage.jsx — Super Admin 平台總管後台（管理全平台 20+ 間進駐球會／學校的方案、開通、暫停與專屬連結）
import React, { useEffect, useState } from 'react';
import {
  Building2, ShieldCheck, Copy, ExternalLink, Trash2, CheckCircle2,
  PauseCircle, Crown, Search, ArrowRightLeft
} from 'lucide-react';
import { collection, onSnapshot, doc, updateDoc, deleteDoc, serverTimestamp } from 'firebase/firestore';
import { PageHeader, Card } from '../components/ui.jsx';
import { useFeedback } from '../context/FeedbackContext';
import {
  DEFAULT_TENANT_ID,
  PLAN_META,
  buildClubPortalUrl,
} from '../features/platform/tenants';

export default function PlatformAdminPage({ db, activeAppId, onSwitchTenant }) {
  const { toast, confirmDialog } = useFeedback();
  const [tenants, setTenants] = useState([]);
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (!db) return undefined;
    const unsub = onSnapshot(
      collection(db, 'platform_tenants'),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
        setTenants(list);
      },
      (err) => console.warn('platform_tenants listener error:', err?.message || err)
    );
    return () => unsub();
  }, [db]);

  const handleChangePlan = async (tenant, nextPlan) => {
    try {
      await updateDoc(doc(db, 'platform_tenants', tenant.id), {
        plan: nextPlan,
        updatedAt: serverTimestamp(),
      });
      toast.success(`已將「${tenant.clubName || tenant.id}」方案更新為 ${PLAN_META[nextPlan]?.label || nextPlan}！`);
    } catch (err) {
      console.error('Update tenant plan failed:', err);
      toast.error('更新方案失敗，請確認最新 firestore.rules 已發布。');
    }
  };

  const handleDeleteTenant = async (tenant) => {
    const ok = await confirmDialog({
      title: '移除進駐球會登記',
      message: `確定要從平台總表移除「${tenant.clubName || tenant.id}」(${tenant.id}) 嗎？（該球會將立即無法登入讀取資料）`,
      confirmText: '確定移除',
      danger: true,
    });
    if (!ok) return;
    try {
      await deleteDoc(doc(db, 'platform_tenants', tenant.id));
      toast.success('已從平台總表移除該球會。');
    } catch {
      toast.error('移除失敗。');
    }
  };

  const handleCopyLink = async (tenantId, label) => {
    const url = buildClubPortalUrl(tenantId);
    try {
      await navigator.clipboard.writeText(url);
      toast.success(`已複製「${label}」專屬登入網址：${url}`);
    } catch {
      toast.error('複製失敗，請檢查瀏覽器權限。');
    }
  };

  const filtered = tenants.filter((t) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      (t.clubName || '').toLowerCase().includes(q) ||
      (t.tenantId || t.id || '').toLowerCase().includes(q) ||
      (t.ownerEmail || '').toLowerCase().includes(q)
    );
  });

  const proCount = tenants.filter((t) => t.plan === 'pro').length;
  const trialCount = tenants.filter((t) => (t.plan || 'trial') === 'trial').length;
  const suspendedCount = tenants.filter((t) => t.plan === 'suspended').length;

  return (
    <div className="space-y-6 max-w-6xl mx-auto animate-in fade-in">
      <PageHeader
        title="平台總管後台 (Super Admin)"
        subtitle="集中管理所有進駐學校與壁球會的獨立資料庫空間、訂閱方案與專屬連結（彼此資料 100% 伺服器端隔離）"
        icon={Crown}
        actions={
          activeAppId !== DEFAULT_TENANT_ID && (
            <button
              type="button"
              onClick={() => {
                onSwitchTenant?.(DEFAULT_TENANT_ID);
                toast.info('已切換回預設主校隊空間。');
              }}
              className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-black flex items-center gap-1.5"
            >
              <ArrowRightLeft size={14} /> 切回主校隊 ({DEFAULT_TENANT_ID})
            </button>
          )
        }
      />

      {/* 平台 KPI 總覽 */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-4">
          <div className="text-[11px] font-black text-slate-400">已進駐球會總數</div>
          <div className="text-3xl font-black text-slate-900 mt-1">{tenants.length + 1}</div>
          <div className="text-[11px] text-slate-400 mt-0.5">含預設主校隊</div>
        </Card>
        <Card className="p-4">
          <div className="text-[11px] font-black text-emerald-600">專業版 Pro 球會</div>
          <div className="text-3xl font-black text-emerald-700 mt-1">{proCount}</div>
          <div className="text-[11px] text-slate-400 mt-0.5">付費活躍中</div>
        </Card>
        <Card className="p-4">
          <div className="text-[11px] font-black text-amber-600">試用中球會</div>
          <div className="text-3xl font-black text-amber-700 mt-1">{trialCount}</div>
          <div className="text-[11px] text-slate-400 mt-0.5">可一鍵升級 Pro</div>
        </Card>
        <Card className="p-4">
          <div className="text-[11px] font-black text-rose-600">已暫停球會</div>
          <div className="text-3xl font-black text-rose-700 mt-1">{suspendedCount}</div>
          <div className="text-[11px] text-slate-400 mt-0.5">Firestore 即時阻斷讀寫</div>
        </Card>
      </div>

      {/* 球會清單與搜尋 */}
      <Card className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2 text-sm font-black text-slate-900">
            <ShieldCheck size={18} className="text-blue-600" />
            進駐球會名冊（每間球會資料皆隔離於 artifacts/{'{tenantId}'}）
          </div>
          <div className="relative sm:w-64">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="搜尋球會名稱、代碼或電郵..."
              className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold outline-none focus:border-blue-500"
            />
          </div>
        </div>

        {/* 預設旗艦主校隊卡片 */}
        <div className="p-4 rounded-2xl bg-blue-50/60 border border-blue-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-black text-slate-900">旗艦主校隊空間</span>
              <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-blue-600 text-white">DEFAULT</span>
              {activeAppId === DEFAULT_TENANT_ID && (
                <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-emerald-600 text-white">目前檢視中</span>
              )}
            </div>
            <div className="text-xs font-mono text-slate-500 mt-0.5">Tenant ID: {DEFAULT_TENANT_ID}</div>
          </div>
          <button
            type="button"
            onClick={() => handleCopyLink(DEFAULT_TENANT_ID, '主校隊')}
            className="px-3 py-1.5 rounded-xl bg-white border border-blue-200 text-blue-700 text-xs font-black flex items-center gap-1 self-start sm:self-center"
          >
            <Copy size={12} /> 複製主網域連結
          </button>
        </div>

        {filtered.length === 0 ? (
          <div className="py-12 text-center bg-slate-50 rounded-2xl border border-dashed border-slate-200 space-y-1">
            <Building2 size={28} className="mx-auto text-slate-300" />
            <p className="text-xs font-bold text-slate-500">目前尚無其他自助註冊進駐的球會。</p>
            <p className="text-[11px] text-slate-400">
              任何新學校／球會可在登入頁點「30 秒免費開通」，完成後會自動出現在此清單！
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {filtered.map((t) => {
              const planMeta = PLAN_META[t.plan] || PLAN_META.trial;
              const isCurrent = activeAppId === t.id;
              return (
                <div
                  key={t.id}
                  className={`p-4 rounded-2xl border flex flex-col lg:flex-row lg:items-center justify-between gap-3 transition-all ${
                    isCurrent ? 'bg-indigo-50/50 border-indigo-300' : 'bg-white border-slate-200'
                  }`}
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-black text-slate-900">{t.clubName || t.id}</span>
                      <span className={`text-[10px] font-black px-2 py-0.5 rounded-full border ${planMeta.badgeCls}`}>
                        {planMeta.label}
                      </span>
                      {isCurrent && (
                        <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-indigo-600 text-white">
                          目前檢視中
                        </span>
                      )}
                    </div>
                    <div className="text-xs font-mono text-slate-500">
                      代碼：<b className="text-slate-700">{t.id}</b> · 總教練：{t.ownerEmail || '—'} · 建立於{' '}
                      {t.createdAtMs ? new Date(t.createdAtMs).toISOString().slice(0, 10) : '—'}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <select
                      value={t.plan || 'trial'}
                      onChange={(e) => handleChangePlan(t, e.target.value)}
                      className="px-2.5 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-700 outline-none"
                    >
                      <option value="trial">免費試用</option>
                      <option value="starter">基礎校隊版</option>
                      <option value="pro">專業球會 Pro</option>
                      <option value="suspended">已暫停</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => handleCopyLink(t.id, t.clubName || t.id)}
                      className="px-2.5 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-black flex items-center gap-1"
                      title="複製此球會專屬登入網址"
                    >
                      <Copy size={12} /> 專屬網址
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onSwitchTenant?.(t.id);
                        toast.info(`已切換至「${t.clubName || t.id}」空間！`);
                      }}
                      className="px-2.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black flex items-center gap-1"
                    >
                      <ExternalLink size={12} /> 進入空間
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteTenant(t)}
                      className="p-1.5 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                      title="移除此球會"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}
