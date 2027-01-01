// src/components/AppShell.jsx — 專業 SaaS 側邊導覽列（256px）、輕薄 56px 麵包屑頂欄與全站 Ctrl+K 快速搜尋
import React, { useState, useEffect, useMemo, lazy, Suspense } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  Activity, AlertTriangle, Archive, Award, Bell, BellRing, Calendar as CalendarIcon, ChevronRight,
  ClipboardCheck, CloudUpload, Crown, DollarSign, Download,
  Layers, LayoutDashboard, LayoutGrid, Loader2, LogOut, Mail, Megaphone, Menu, MessageSquare,
  Search, Settings2, Share, ShieldCheck, Smartphone, Star, Swords, Trophy, User, UserCheck, Users, WifiOff, X
} from 'lucide-react';
import { resolveBranding } from '../features/rbac/model';
import { DEFAULT_SCHOOL_LOGO_URL } from '../config';

const CommandPaletteModal = lazy(() => import('./CommandPaletteModal'));

const DEFAULT_LOGO_URL = DEFAULT_SCHOOL_LOGO_URL;

export function SchoolLogo({ size = 28, className = '', systemConfig }) {
  const [error, setError] = useState(false);
  const logoUrl = systemConfig?.schoolLogo || DEFAULT_LOGO_URL;

  if (error) return <ShieldCheck className={className} size={size} />;
  return (
    <img
      src={logoUrl}
      alt="BCKLAS Logo"
      className={`object-contain ${className}`}
      style={{ width: size, height: size }}
      loading="eager"
      crossOrigin="anonymous"
      onError={() => setError(true)}
    />
  );
}

function NavButton({ to, setSidebarOpen, icon, children }) {
  const navigate = useNavigate();
  const location = useLocation();
  const isActive = location.pathname === to;

  return (
    <button
      type="button"
      aria-current={isActive ? 'page' : undefined}
      onClick={() => {
        navigate(to);
        setSidebarOpen(false);
      }}
      className={`relative w-full flex items-center gap-2.5 px-3 py-2 rounded-lg transition-colors duration-150 text-left text-[13px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B1B3A]/25 ${
        isActive ? 'font-semibold' : 'font-medium hover:bg-slate-100/80'
      }`}
      style={
        isActive
          ? {
              backgroundColor: 'var(--theme-sidebar-active-bg)',
              color: 'var(--theme-sidebar-active-text)',
            }
          : { color: 'var(--theme-sidebar-text)' }
      }
    >
      {isActive && (
        <span
          className="absolute left-0 top-1.5 bottom-1.5 w-[2.5px] rounded-r-full"
          style={{ backgroundColor: 'var(--theme-gold, #C9A227)' }}
        />
      )}
      <span className={`shrink-0 ${isActive ? 'text-[#B8901E]' : 'text-slate-400'}`}>{icon}</span>
      <span className="truncate">{children}</span>
    </button>
  );
}

const ROUTE_TITLES = {
  '/my-dashboard': '我的表現',
  '/feed': '球隊動態牆',
  '/wall-of-fame': '榮譽殿堂',
  '/rankings': '積分排行榜',
  '/dashboard': '管理概況',
  '/admin/students': '隊員檔案庫',
  '/admin/training-classes': '訓練班與全校名冊',
  '/admin/parent-center': '家長通告與報告',
  '/admin/attendance': '球場快速點名',
  '/competitions': '比賽與公告',
  '/schedules': '訓練日程表',
  '/awards': '獎項成就',
  '/league': '聯賽中心',
  '/tactics': 'PSA 戰術動畫學院',
  '/season-archives': '歷年賽季',
  '/admin/financial': '財務收支管理',
  '/admin/settings': '系統設定',
  '/admin/monthly-stars': '每月之星管理',
  '/monthly-stars': '每月之星',
  '/assessments': '綜合能力評估',
};

export default function AppShell({
  role,
  permissions = {},
  staffProfile = null,
  currentUserInfo,
  systemConfig,
  version,
  isSidebarOpen,
  setSidebarOpen,
  handleLogout,
  viewingStudent,
  isUpdating,
  visibleBannerAlerts = [],
  dismissBannerAlert,
  notifPermission = 'default',
  requestNotificationPermission,
  onOpenUrgentAlertModal,
  offlineQueueCount = 0,
  onSyncOfflineQueue,
  students = [],
  onSelectStudent,
  children,
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const branding = resolveBranding(systemConfig);
  const pageTitle = viewingStudent ? '球員個人檔案' : (ROUTE_TITLES[location.pathname] || branding.systemTitle);

  const [isOffline, setIsOffline] = useState(typeof navigator !== 'undefined' ? !navigator.onLine : false);
  const [deferredInstallPrompt, setDeferredInstallPrompt] = useState(null);
  const [showIosInstallGuide, setShowIosInstallGuide] = useState(false);
  const [showMobileMoreSheet, setShowMobileMoreSheet] = useState(false);
  const [showCommandPalette, setShowCommandPalette] = useState(false);

  const mobilePrimaryTabs =
    role === 'student'
      ? [
          { to: '/my-dashboard', label: '主頁', icon: UserCheck },
          { to: '/schedules', label: '日程', icon: CalendarIcon },
          { to: '/league', label: '聯賽', icon: Swords },
          { to: '/rankings', label: '排行', icon: Trophy },
        ]
      : [
          { to: '/dashboard', label: '概況', icon: LayoutDashboard },
          { to: '/admin/attendance', label: '點名', icon: ClipboardCheck },
          { to: '/league', label: '聯賽', icon: Swords },
          { to: '/admin/students', label: '隊員', icon: Users },
        ];

  const isMoreTabActive =
    showMobileMoreSheet || !mobilePrimaryTabs.some((t) => t.to === location.pathname);

  const mobileTeamItems = [
    ...(role === 'student' ? [{ to: '/my-dashboard', label: '我的表現', icon: UserCheck }] : []),
    { to: '/competitions', label: '比賽與公告', icon: Megaphone },
    { to: '/feed', label: '球隊動態牆', icon: MessageSquare },
    { to: '/monthly-stars', label: '每月之星', icon: Star },
    { to: '/rankings', label: '積分排行榜', icon: Trophy },
    { to: '/league', label: '聯賽中心', icon: Swords },
    { to: '/tactics', label: '戰術動畫', icon: Activity },
    { to: '/schedules', label: '訓練日程', icon: CalendarIcon },
    { to: '/awards', label: '獎項成就', icon: Award },
    { to: '/wall-of-fame', label: '榮譽殿堂', icon: Crown },
    { to: '/season-archives', label: '歷年賽季', icon: Archive },
  ];

  const mobileAdminItems =
    role === 'admin'
      ? [
          { to: '/dashboard', label: '管理概況', icon: LayoutDashboard },
          { to: '/admin/attendance', label: '快速點名', icon: ClipboardCheck },
          { to: '/admin/training-classes', label: '訓練班名冊', icon: Layers },
          { to: '/admin/students', label: '隊員檔案庫', icon: Users },
          { to: '/admin/parent-center', label: '家長通告', icon: Mail },
          { to: '/assessments', label: '能力評估', icon: Activity },
          { to: '/admin/monthly-stars', label: '每月之星管理', icon: Crown },
          ...(permissions.canViewFinance !== false
            ? [{ to: '/admin/financial', label: '財務收支', icon: DollarSign }]
            : []),
          ...(permissions.canManageSettings !== false
            ? [{ to: '/admin/settings', label: '系統設定', icon: Settings2 }]
            : []),
        ]
      : [];

  const isStandalone =
    typeof window !== 'undefined' &&
    (window.matchMedia?.('(display-mode: standalone)').matches || window.navigator?.standalone === true);
  const isIosDevice =
    typeof navigator !== 'undefined' && /iphone|ipad|ipod/i.test(navigator.userAgent || '');
  const canShowIosInstall = isIosDevice && !isStandalone;

  useEffect(() => {
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    const onBeforeInstall = (e) => {
      e.preventDefault();
      setDeferredInstallPrompt(e);
    };
    const onGlobalKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShowCommandPalette((prev) => !prev);
      }
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('keydown', onGlobalKeyDown);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('keydown', onGlobalKeyDown);
    };
  }, []);

  const commandNavItems = useMemo(() => {
    const team = mobileTeamItems.map((i) => ({ ...i, group: '校隊專區' }));
    const admin = mobileAdminItems.map((i) => ({ ...i, group: '教練管理' }));
    return [...team, ...admin];
  }, [role, permissions.canViewFinance, permissions.canManageSettings]);

  const handleInstallPwa = async () => {
    if (deferredInstallPrompt) {
      deferredInstallPrompt.prompt();
      try {
        await deferredInstallPrompt.userChoice;
      } finally {
        setDeferredInstallPrompt(null);
      }
      return;
    }
    if (canShowIosInstall) {
      setShowIosInstallGuide(true);
    }
  };

  return (
    <div
      className="min-h-screen flex overflow-hidden"
      style={{ backgroundColor: 'var(--theme-bg)', color: 'var(--theme-text-primary)' }}
    >
      {/* 手機版側邊欄背景遮罩 */}
      {isSidebarOpen && (
        <div
          className="fixed inset-0 bg-slate-900/40 backdrop-blur-[2px] z-[55] md:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* 潔白典雅側邊導覽列 (256px，配皇家深藍與冠軍金細節) */}
      <aside
        className={`royal-sidebar fixed md:static inset-y-0 left-0 z-[60] w-64 transition-transform duration-200 ease-out shrink-0 ${
          isSidebarOpen ? 'translate-x-0 shadow-2xl' : '-translate-x-full'
        } md:translate-x-0`}
      >
        <div className="px-4 py-4 h-full flex flex-col" style={{ paddingBottom: 'calc(env(safe-area-inset-bottom) + 1rem)' }}>
          {/* 品牌標頭（簡潔校徽與隊名） */}
          <div className="flex items-center justify-between gap-2.5 px-2 pb-3.5 mb-3 border-b" style={{ borderColor: 'var(--theme-border)' }}>
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-white p-1 border border-slate-200/90 flex items-center justify-center shrink-0">
                <SchoolLogo size={26} systemConfig={systemConfig} />
              </div>
              <div className="min-w-0">
                <h2 className="text-[13px] font-bold tracking-tight text-[#0B1B3A] truncate">{branding.clubName}</h2>
                <p className="text-[10px] font-medium uppercase tracking-wider text-slate-400 truncate">
                  {branding.clubSubtitle} · v{version}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              className="md:hidden min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              aria-label="關閉選單"
            >
              <X size={18} />
            </button>
          </div>

          {/* 導覽選單 */}
          <nav className="space-y-0.5 flex-1 overflow-y-auto pr-0.5" aria-label="主導覽選單">
            {(role === 'admin' || role === 'student') && (
              <>
                <div className="text-[11px] font-semibold tracking-wide px-3 pt-1 pb-1.5 text-slate-400">
                  校隊專區
                </div>
                {role === 'student' && (
                  <NavButton to="/my-dashboard" icon={<UserCheck size={16} />} setSidebarOpen={setSidebarOpen}>我的表現</NavButton>
                )}
                <NavButton to="/competitions" icon={<Megaphone size={16} />} setSidebarOpen={setSidebarOpen}>比賽與公告</NavButton>
                <NavButton to="/feed" icon={<MessageSquare size={16} />} setSidebarOpen={setSidebarOpen}>球隊動態牆</NavButton>
                <NavButton to="/monthly-stars" icon={<Star size={16} />} setSidebarOpen={setSidebarOpen}>每月之星</NavButton>
                <NavButton to="/rankings" icon={<Trophy size={16} />} setSidebarOpen={setSidebarOpen}>積分排行榜</NavButton>
                <NavButton to="/league" icon={<Swords size={16} />} setSidebarOpen={setSidebarOpen}>聯賽中心</NavButton>
                <NavButton to="/tactics" icon={<Activity size={16} />} setSidebarOpen={setSidebarOpen}>戰術動畫學院</NavButton>
                <NavButton to="/schedules" icon={<CalendarIcon size={16} />} setSidebarOpen={setSidebarOpen}>訓練日程</NavButton>
                <NavButton to="/awards" icon={<Award size={16} />} setSidebarOpen={setSidebarOpen}>獎項成就</NavButton>
                <NavButton to="/wall-of-fame" icon={<Crown size={16} />} setSidebarOpen={setSidebarOpen}>榮譽殿堂</NavButton>
                <NavButton to="/season-archives" icon={<Archive size={16} />} setSidebarOpen={setSidebarOpen}>歷年賽季</NavButton>
              </>
            )}

            {role === 'admin' && (
              <>
                <div
                  className="text-[11px] font-semibold tracking-wide mt-4 mb-1.5 px-3 pt-3.5 border-t text-slate-400"
                  style={{ borderColor: 'var(--theme-border)' }}
                >
                  教練管理
                </div>
                <NavButton to="/dashboard" icon={<LayoutDashboard size={16} />} setSidebarOpen={setSidebarOpen}>管理概況</NavButton>
                <NavButton to="/admin/attendance" icon={<ClipboardCheck size={16} />} setSidebarOpen={setSidebarOpen}>球場快速點名</NavButton>
                <NavButton to="/admin/training-classes" icon={<Layers size={16} />} setSidebarOpen={setSidebarOpen}>訓練班與全校名冊</NavButton>
                <NavButton to="/admin/students" icon={<Users size={16} />} setSidebarOpen={setSidebarOpen}>隊員檔案庫</NavButton>
                <NavButton to="/admin/parent-center" icon={<Mail size={16} />} setSidebarOpen={setSidebarOpen}>家長通告與報告</NavButton>
                <NavButton to="/assessments" icon={<Activity size={16} />} setSidebarOpen={setSidebarOpen}>綜合能力評估</NavButton>
                <NavButton to="/admin/monthly-stars" icon={<Crown size={16} />} setSidebarOpen={setSidebarOpen}>每月之星管理</NavButton>
                {permissions.canViewFinance !== false && (
                  <NavButton to="/admin/financial" icon={<DollarSign size={16} />} setSidebarOpen={setSidebarOpen}>財務收支</NavButton>
                )}
                {permissions.canManageSettings !== false && (
                  <NavButton to="/admin/settings" icon={<Settings2 size={16} />} setSidebarOpen={setSidebarOpen}>系統設定</NavButton>
                )}
              </>
            )}
          </nav>

          {/* 底部身份與登出 */}
          <div className="pt-3 mt-3 border-t flex items-center justify-between gap-2 px-1" style={{ borderColor: 'var(--theme-border)' }}>
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-full bg-[#0B1B3A] flex items-center justify-center text-[#F3D98B] shrink-0">
                {role === 'admin' ? <ShieldCheck size={14} /> : <User size={14} />}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#0B1B3A] truncate">
                  {role === 'admin' ? (staffProfile?.name || permissions.roleLabel || '校隊教練') : (currentUserInfo?.name || '學員')}
                </p>
                <p className="text-[11px] text-slate-400 truncate">
                  {role === 'admin' ? (permissions.roleBadge || 'Owner 完整權限') : (currentUserInfo?.class || '現役隊員')}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors shrink-0"
              title="登出系統"
              aria-label="登出系統"
            >
              <LogOut size={15} />
            </button>
          </div>
        </div>
      </aside>

      {/* 主內容區 */}
      <main className="flex-1 h-screen overflow-y-auto relative min-w-0" style={{ backgroundColor: 'var(--theme-bg)' }}>
        {/* 簡潔 56px 麵包屑頂欄 */}
        <header
          className="h-14 px-4 sm:px-6 lg:px-8 sticky top-0 backdrop-blur-md z-40 border-b flex items-center justify-between gap-3"
          style={{ backgroundColor: 'var(--theme-header-bg)', borderColor: 'var(--theme-border)' }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="md:hidden min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl bg-white border border-slate-200/90 text-[#0B1B3A] hover:bg-slate-50 transition-colors shrink-0"
              aria-label="開啟選單"
            >
              <Menu size={18} />
            </button>
            <div className="flex items-center gap-1.5 text-sm min-w-0">
              <span className="hidden sm:inline font-medium text-slate-400">{branding.clubName}</span>
              <ChevronRight size={14} className="hidden sm:inline text-slate-300 shrink-0" />
              <span className="font-semibold tracking-tight text-[#0B1B3A] truncate">{pageTitle}</span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowCommandPalette(true)}
              className="min-h-[38px] min-w-[38px] flex items-center justify-center gap-2 text-slate-500 text-xs font-medium bg-white hover:bg-slate-50 hover:text-[#0B1B3A] border border-slate-200/90 px-2.5 sm:px-3 py-1.5 rounded-lg transition-colors"
              title="快速搜尋頁面或隊員 (Ctrl+K / ⌘K)"
              aria-label="開啟快速搜尋"
            >
              <Search size={14} className="text-slate-400" />
              <span className="hidden md:inline text-slate-400">快速搜尋…</span>
              <kbd className="hidden md:inline-flex items-center px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200/80 font-mono text-[10px] text-slate-500">
                ⌘K
              </kbd>
            </button>
            {isOffline && (
              <div className="flex items-center gap-1.5 text-amber-800 text-xs font-medium bg-amber-50 border border-amber-200/90 px-2.5 py-1.5 rounded-lg">
                <WifiOff size={13} />
                <span className="hidden sm:inline">地下室離線</span>
                {offlineQueueCount > 0 && (
                  <span className="px-1.5 rounded bg-amber-200/90 text-amber-950 text-[10px] font-semibold tabular-nums">
                    {offlineQueueCount}
                  </span>
                )}
              </div>
            )}
            {!isOffline && offlineQueueCount > 0 && (
              <button
                type="button"
                onClick={onSyncOfflineQueue}
                className="flex items-center gap-1.5 text-[#0B1B3A] text-xs font-semibold bg-white hover:bg-slate-50 border border-slate-200/90 px-2.5 py-1.5 rounded-lg transition-colors"
                title="點擊立即同步地下室離線點名"
              >
                <CloudUpload size={13} className="text-[#C9A227]" />
                <span className="hidden sm:inline">同步點名</span>
                <span className="tabular-nums font-semibold text-[#0B1B3A]">{offlineQueueCount}</span>
              </button>
            )}
            {isUpdating && (
              <div className="flex items-center gap-1.5 text-slate-500 text-xs font-medium px-2 py-1">
                <Loader2 size={13} className="animate-spin text-[#0B1B3A]" />
                <span className="hidden sm:inline">同步中</span>
              </div>
            )}
            {role === 'admin' && onOpenUrgentAlertModal && (
              <button
                type="button"
                onClick={onOpenUrgentAlertModal}
                className="min-h-[38px] min-w-[38px] flex items-center justify-center gap-1.5 text-slate-700 text-xs font-medium bg-white hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 border border-slate-200/90 px-2.5 py-1.5 rounded-lg transition-colors"
                title="發送暴雨／颱風／改期緊急推播"
                aria-label="發送緊急推播"
              >
                <Megaphone size={14} className="text-rose-600" />
                <span className="hidden sm:inline">緊急推播</span>
              </button>
            )}
            {requestNotificationPermission && (
              <button
                type="button"
                onClick={requestNotificationPermission}
                className="relative min-h-[38px] min-w-[38px] flex items-center justify-center gap-1.5 text-xs font-medium px-2.5 py-1.5 rounded-lg bg-white text-slate-600 border border-slate-200/90 hover:bg-slate-50 hover:text-slate-900 transition-colors"
                title={
                  notifPermission === 'granted'
                    ? '已開啟暴雨／改期推播通知'
                    : '點擊開啟手機推播通知（暴雨停課／改期提醒）'
                }
                aria-label={notifPermission === 'granted' ? '推播通知已開啟' : '開啟推播通知'}
              >
                {notifPermission === 'granted' ? (
                  <>
                    <BellRing size={14} className="text-emerald-600" />
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 absolute top-1.5 right-1.5 sm:hidden" />
                  </>
                ) : (
                  <Bell size={14} className="text-slate-500" />
                )}
                <span className="hidden lg:inline">{notifPermission === 'granted' ? '推播已開' : '開啟通知'}</span>
              </button>
            )}
            {(deferredInstallPrompt || canShowIosInstall) && (
              <button
                type="button"
                onClick={handleInstallPwa}
                className="min-h-[38px] flex items-center gap-1.5 text-slate-700 text-xs font-medium bg-white hover:bg-slate-50 border border-slate-200/90 px-2.5 py-1.5 rounded-lg transition-colors"
                title="安裝至手機或平板主畫面（支援離線開啟）"
              >
                <Download size={13} className="text-[#0B1B3A]" />
                <span className="hidden sm:inline">安裝 App</span>
              </button>
            )}
          </div>
        </header>

        {/* 全站置頂緊急廣播橫幅（暴雨／颱風／改期） */}
        {visibleBannerAlerts.length > 0 && (
          <div className="px-4 sm:px-6 lg:px-8 pt-4 max-w-7xl mx-auto space-y-2">
            {visibleBannerAlerts.map((alert) => {
              const isCritical = alert.severity === 'critical';
              const isWarning = alert.severity === 'warning';
              return (
                <div
                  key={alert.id}
                  className={`rounded-2xl border px-4 py-3.5 shadow-sm flex items-start justify-between gap-3 animate-in slide-in-from-top-2 ${
                    isCritical
                      ? 'bg-rose-600 text-white border-rose-700'
                      : isWarning
                      ? 'bg-amber-50 text-amber-950 border-amber-300'
                      : 'bg-blue-600 text-white border-blue-700'
                  }`}
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <AlertTriangle size={18} className="shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-black">{alert.title}</span>
                        {alert.targetClass && alert.targetClass !== 'ALL' && (
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                              isWarning ? 'bg-amber-200/80 text-amber-900' : 'bg-white/20 text-white'
                            }`}
                          >
                            {alert.targetClass}
                          </span>
                        )}
                      </div>
                      <p className={`text-xs mt-1 leading-relaxed ${isWarning ? 'text-amber-900/90' : 'text-white/90'}`}>
                        {alert.message}
                      </p>
                      {alert.targetUrl && (
                        <button
                          type="button"
                          onClick={() => navigate(alert.targetUrl)}
                          className={`mt-2 text-xs font-black underline underline-offset-2 ${
                            isWarning ? 'text-amber-900' : 'text-white'
                          }`}
                        >
                          查看最新安排 →
                        </button>
                      )}
                    </div>
                  </div>
                  {dismissBannerAlert && (
                    <button
                      type="button"
                      onClick={() => dismissBannerAlert(alert.id)}
                      className={`p-1.5 rounded-lg shrink-0 transition-colors ${
                        isWarning ? 'hover:bg-amber-200/70 text-amber-800' : 'hover:bg-white/15 text-white/80'
                      }`}
                      title="暫時收起通知"
                    >
                      <X size={16} />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <div className="px-4 sm:px-6 lg:px-8 py-6 max-w-7xl mx-auto pb-28 md:pb-24">
          {children}
        </div>
      </main>

      {/* 手機端原生風格底部 5 大導覽列（克制純白配 iPhone Safe Area） */}
      <nav
        aria-label="手機底部導覽"
        className="md:hidden fixed bottom-0 inset-x-0 z-50 bg-white/95 backdrop-blur-md border-t border-slate-200/90"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        <div className="grid grid-cols-5 h-15 max-w-lg mx-auto px-1">
          {mobilePrimaryTabs.map((item) => {
            const Icon = item.icon;
            const active = !showMobileMoreSheet && location.pathname === item.to;
            return (
              <button
                key={item.to}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => {
                  setShowMobileMoreSheet(false);
                  navigate(item.to);
                }}
                className="relative flex flex-col items-center justify-center gap-0.5 transition-colors active:scale-95"
                style={{ color: active ? '#0B1B3A' : '#64748b' }}
              >
                {active && (
                  <span className="absolute top-0 w-7 h-[2px] rounded-b-full bg-[#C9A227]" />
                )}
                <Icon size={19} strokeWidth={active ? 2.2 : 1.75} />
                <span className={`text-[10px] leading-tight ${active ? 'font-semibold' : 'font-medium'}`}>
                  {item.label}
                </span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setShowMobileMoreSheet((prev) => !prev)}
            className="relative flex flex-col items-center justify-center gap-0.5 transition-colors active:scale-95"
            style={{ color: isMoreTabActive ? '#0B1B3A' : '#64748b' }}
            aria-expanded={showMobileMoreSheet}
            aria-label="展開全部功能選單"
          >
            {isMoreTabActive && (
              <span className="absolute top-0 w-7 h-[2px] rounded-b-full bg-[#C9A227]" />
            )}
            <LayoutGrid size={19} strokeWidth={isMoreTabActive ? 2.2 : 1.75} />
            <span className={`text-[10px] leading-tight ${isMoreTabActive ? 'font-semibold' : 'font-medium'}`}>
              更多
            </span>
          </button>
        </div>
      </nav>

      {/* 手機端「全部功能」原生抽屜面板（與桌面側邊欄視覺統一） */}
      {showMobileMoreSheet && (
        <div
          className="md:hidden fixed inset-0 z-[55] bg-slate-950/45 backdrop-blur-[2px] flex items-end animate-in fade-in duration-150"
          onClick={() => setShowMobileMoreSheet(false)}
          role="dialog"
          aria-modal="true"
          aria-label="全部功能選單"
        >
          <div
            className="w-full bg-white rounded-t-2xl shadow-2xl border-t border-slate-200 max-h-[82vh] flex flex-col overflow-hidden overscroll-contain animate-in slide-in-from-bottom-6 duration-200"
            style={{ paddingBottom: 'calc(env(safe-area-inset-bottom) + 1rem)' }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* 原生頂部拖曳條 */}
            <div className="flex justify-center pt-2.5 pb-1 shrink-0">
              <span className="w-9 h-1 rounded-full bg-slate-200" aria-hidden="true" />
            </div>

            <div className="flex items-center justify-between px-5 py-3 shrink-0 border-b border-slate-100">
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-[#0B1B3A]">全部功能</h3>
                <p className="text-[11px] text-slate-400 font-normal truncate">{branding.clubName}</p>
              </div>
              <button
                type="button"
                onClick={() => setShowMobileMoreSheet(false)}
                className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="關閉全部功能選單"
              >
                <X size={16} />
              </button>
            </div>

            <div className="overflow-y-auto overscroll-contain px-4 py-4 space-y-5">
              {(role === 'admin' || role === 'student') && (
                <div>
                  <p className="text-[11px] font-semibold tracking-wide text-slate-400 px-1 mb-2">
                    校隊專區
                  </p>
                  <div className="grid grid-cols-2 gap-1.5">
                    {mobileTeamItems.map((item) => {
                      const Icon = item.icon;
                      const active = location.pathname === item.to;
                      return (
                        <button
                          key={item.to}
                          type="button"
                          aria-current={active ? 'page' : undefined}
                          onClick={() => {
                            setShowMobileMoreSheet(false);
                            navigate(item.to);
                          }}
                          className={`flex items-center gap-2.5 py-2.5 px-3 rounded-xl border text-left transition-colors active:scale-[0.99] ${
                            active
                              ? 'bg-slate-100 border-slate-300/90 text-[#0B1B3A]'
                              : 'bg-white border-slate-200/70 text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <Icon size={16} strokeWidth={active ? 2.2 : 1.8} className={active ? 'text-[#B8901E] shrink-0' : 'text-slate-400 shrink-0'} />
                          <span className={`text-xs truncate ${active ? 'font-semibold' : 'font-medium'}`}>
                            {item.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {mobileAdminItems.length > 0 && (
                <div>
                  <p className="text-[11px] font-semibold tracking-wide text-slate-400 px-1 mb-2">
                    教練管理
                  </p>
                  <div className="grid grid-cols-2 gap-1.5">
                    {mobileAdminItems.map((item) => {
                      const Icon = item.icon;
                      const active = location.pathname === item.to;
                      return (
                        <button
                          key={item.to}
                          type="button"
                          aria-current={active ? 'page' : undefined}
                          onClick={() => {
                            setShowMobileMoreSheet(false);
                            navigate(item.to);
                          }}
                          className={`flex items-center gap-2.5 py-2.5 px-3 rounded-xl border text-left transition-colors active:scale-[0.99] ${
                            active
                              ? 'bg-slate-100 border-slate-300/90 text-[#0B1B3A]'
                              : 'bg-white border-slate-200/70 text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <Icon size={16} strokeWidth={active ? 2.2 : 1.8} className={active ? 'text-[#B8901E] shrink-0' : 'text-slate-400 shrink-0'} />
                          <span className={`text-xs truncate ${active ? 'font-semibold' : 'font-medium'}`}>
                            {item.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500 truncate">
                  {role === 'admin'
                    ? (staffProfile?.name || permissions.roleLabel || '校隊教練')
                    : (currentUserInfo?.name || '學員')}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setShowMobileMoreSheet(false);
                    handleLogout();
                  }}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-rose-200 text-rose-600 text-xs font-medium hover:bg-rose-50"
                >
                  <LogOut size={13} /> 登出系統
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 全站快速搜尋指令面板（Ctrl+K / ⌘K，按需延遲載入） */}
      {showCommandPalette && (
        <Suspense fallback={null}>
          <CommandPaletteModal
            open={showCommandPalette}
            onClose={() => setShowCommandPalette(false)}
            role={role}
            navItems={commandNavItems}
            students={students}
            onNavigate={(to) => navigate(to)}
            onSelectStudent={onSelectStudent}
          />
        </Suspense>
      )}

      {/* iOS Safari 加入主畫面引導視窗 */}
      {showIosInstallGuide && (
        <div
          className="fixed inset-0 z-[450] bg-slate-900/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-4 animate-in fade-in"
          onClick={() => setShowIosInstallGuide(false)}
        >
          <div
            className="bg-white rounded-3xl w-full max-w-sm p-6 shadow-2xl space-y-4 border border-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center">
                  <Smartphone size={18} />
                </div>
                <h3 className="text-base font-black text-slate-900">安裝至 iPhone 主畫面</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowIosInstallGuide(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"
              >
                <X size={18} />
              </button>
            </div>
            <p className="text-xs text-slate-500 leading-relaxed font-medium">
              安裝後即可像原生 App 一樣全螢幕開啟、支援地下室離線點名與暴雨／改期推播通知：
            </p>
            <ol className="space-y-2.5 text-xs font-bold text-slate-700 bg-slate-50 p-4 rounded-2xl border border-slate-100">
              <li className="flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-blue-600 text-white text-[11px] flex items-center justify-center shrink-0">1</span>
                <span>點擊 Safari 底部工具列的 <Share size={13} className="inline text-blue-600 mx-0.5" />「分享」按鈕</span>
              </li>
              <li className="flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-blue-600 text-white text-[11px] flex items-center justify-center shrink-0">2</span>
                <span>往下滑選擇「加入主畫面」並按右上角「新增」</span>
              </li>
            </ol>
            <button
              type="button"
              onClick={() => setShowIosInstallGuide(false)}
              className="w-full py-2.5 rounded-xl bg-slate-900 text-white text-xs font-black"
            >
              我知道了
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
