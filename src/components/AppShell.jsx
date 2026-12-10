// src/components/AppShell.jsx — 響應式側邊導覽列、手機遮罩與頂部狀態列
import React, { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  Activity, Archive, Award, BookMarked, Calendar as CalendarIcon,
  ClipboardCheck, Clock, Crown, DollarSign, Download, Image as ImageIcon,
  Layers, LayoutDashboard, Loader2, LogOut, Mail, Megaphone, Menu, MessageSquare,
  Settings2, ShieldCheck, Star, Swords, Trophy, User, UserCheck, Users, WifiOff, X
} from 'lucide-react';

const DEFAULT_LOGO_URL = 'https://cdn.jsdelivr.net/gh/ckysams-lab/Squash_reactweb@56552b6e92b3e5d025c5971640eeb4e5b1973e13/image%20(1).png';

export function SchoolLogo({ size = 40, className = '', systemConfig }) {
  const [error, setError] = useState(false);
  const logoUrl = systemConfig?.schoolLogo || DEFAULT_LOGO_URL;

  if (error) return <ShieldCheck className={className} size={size} />;
  return (
    <img
      src={logoUrl}
      alt="BCKLAS Logo"
      className={`object-contain ${className}`}
      style={{ width: size * 1.6, height: size * 1.6 }}
      loading="eager"
      crossOrigin="anonymous"
      onError={() => setError(true)}
    />
  );
}

function NavButton({ to, setSidebarOpen, icon, children }) {
  const [isHovered, setIsHovered] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  const isActive = location.pathname === to;

  const activeStyle = {
    backgroundColor: 'var(--theme-sidebar-active-bg)',
    color: 'var(--theme-sidebar-active-text)',
    boxShadow: '0 8px 14px -3px rgba(var(--theme-accent-rgb, 59, 130, 246), 0.2)',
  };
  const inactiveStyle = { color: 'var(--theme-sidebar-text)', backgroundColor: 'transparent' };
  const hoverStyle = { backgroundColor: 'rgba(128, 128, 128, 0.06)' };
  let style = isActive ? activeStyle : inactiveStyle;
  if (!isActive && isHovered) style = { ...style, ...hoverStyle };

  return (
    <button
      onClick={() => {
        navigate(to);
        setSidebarOpen(false);
      }}
      className="w-full flex items-center gap-3.5 px-4 py-3 rounded-2xl transition-all text-left font-bold text-sm"
      style={style}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      <span className="shrink-0">{icon}</span>
      <span className="truncate">{children}</span>
    </button>
  );
}

const ROUTE_TITLES = {
  '/my-dashboard': '📊 我的儀表板',
  '/feed': '💬 球隊動態牆',
  '/wall-of-fame': '🏛️ 榮譽殿堂',
  '/rankings': '🏆 積分排行榜',
  '/dashboard': '📊 管理總結',
  '/admin/students': '👥 隊員檔案庫',
  '/admin/training-classes': '🏫 訓練班與全校名冊',
  '/admin/parent-center': '✉️ 家長通告與報告',
  '/admin/attendance': '✅ 球場快速點名',
  '/admin/external-matches': '🌐 校外賽批量紀錄',
  '/competitions': '🏸 比賽資訊公告',
  '/schedules': '📅 訓練班日程表',
  '/gallery': '📸 精彩花絮',
  '/awards': '🏆 獎項成就',
  '/league': '🗓️ 聯賽專區',
  '/season-archives': '🏛️ 歷年賽季',
  '/admin/financial': '💰 財務收支管理',
  '/admin/settings': '⚙️ 系統核心設定',
  '/admin/monthly-stars': '🌟 每月之星管理',
  '/monthly-stars': '🌟 每月之星',
  '/assessments': '📋 綜合能力評估',
};

export default function AppShell({
  role,
  currentUserInfo,
  systemConfig,
  version,
  isSidebarOpen,
  setSidebarOpen,
  handleLogout,
  viewingStudent,
  isUpdating,
  children,
}) {
  const location = useLocation();
  const pageTitle = viewingStudent ? '👨‍🎓 球員儀表板' : (ROUTE_TITLES[location.pathname] || '正覺壁球管理系統');

  const [isOffline, setIsOffline] = useState(typeof navigator !== 'undefined' ? !navigator.onLine : false);
  const [deferredInstallPrompt, setDeferredInstallPrompt] = useState(null);

  useEffect(() => {
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    const onBeforeInstall = (e) => {
      e.preventDefault();
      setDeferredInstallPrompt(e);
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
    };
  }, []);

  const handleInstallPwa = async () => {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    try {
      await deferredInstallPrompt.userChoice;
    } finally {
      setDeferredInstallPrompt(null);
    }
  };

  return (
    <div
      className="min-h-screen flex font-sans overflow-hidden"
      style={{ backgroundColor: 'var(--theme-bg)', color: 'var(--theme-text-primary)' }}
    >
      {/* 手機版側邊欄背景遮罩（點擊空白處自動收合選單） */}
      {isSidebarOpen && (
        <div
          className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs z-[55] md:hidden animate-in fade-in duration-200"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* 側邊導覽列 */}
      <aside
        className={`fixed md:static inset-y-0 left-0 z-[60] w-72 lg:w-80 border-r transition-transform duration-300 ease-in-out ${
          isSidebarOpen ? 'translate-x-0 shadow-2xl' : '-translate-x-full'
        } md:translate-x-0`}
        style={{ backgroundColor: 'var(--theme-sidebar-bg)', borderColor: 'var(--theme-border)' }}
      >
        <div className="p-6 lg:p-8 h-full flex flex-col font-bold">
          <div className="flex items-center justify-between gap-3 mb-8 px-1">
            <div className="flex items-center gap-3">
              <SchoolLogo size={30} systemConfig={systemConfig} />
              <div>
                <h2 className="text-xl lg:text-2xl font-black tracking-tighter">正覺壁球</h2>
                <p className="text-[10px] text-slate-400 uppercase tracking-[0.2em] -mt-0.5">
                  BCKLAS v{version}
                </p>
              </div>
            </div>
            <button
              onClick={() => setSidebarOpen(false)}
              className="md:hidden p-2 rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              aria-label="關閉選單"
            >
              <X size={20} />
            </button>
          </div>

          <nav className="space-y-1.5 flex-1 overflow-y-auto pr-1">
            {(role === 'admin' || role === 'student') && (
              <>
                <div className="text-[10px] uppercase tracking-widest mb-2 px-4" style={{ color: 'var(--theme-text-faint)' }}>
                  主選單
                </div>
                {role === 'student' && (
                  <NavButton to="/my-dashboard" icon={<UserCheck size={19} />} setSidebarOpen={setSidebarOpen}>我的表現</NavButton>
                )}
                <NavButton to="/competitions" icon={<Megaphone size={19} />} setSidebarOpen={setSidebarOpen}>比賽與公告</NavButton>
                <NavButton to="/feed" icon={<MessageSquare size={19} />} setSidebarOpen={setSidebarOpen}>球隊動態牆</NavButton>
                <NavButton to="/monthly-stars" icon={<Star size={19} />} setSidebarOpen={setSidebarOpen}>每月之星</NavButton>
                <NavButton to="/rankings" icon={<Trophy size={19} />} setSidebarOpen={setSidebarOpen}>積分排行</NavButton>
                <NavButton to="/league" icon={<Swords size={19} />} setSidebarOpen={setSidebarOpen}>聯賽專區</NavButton>
                <NavButton to="/schedules" icon={<CalendarIcon size={19} />} setSidebarOpen={setSidebarOpen}>訓練日程</NavButton>
                <NavButton to="/gallery" icon={<ImageIcon size={19} />} setSidebarOpen={setSidebarOpen}>精彩花絮</NavButton>
                <NavButton to="/awards" icon={<Award size={19} />} setSidebarOpen={setSidebarOpen}>獎項成就</NavButton>
                <NavButton to="/wall-of-fame" icon={<Crown size={19} />} setSidebarOpen={setSidebarOpen}>榮譽殿堂</NavButton>
                <NavButton to="/season-archives" icon={<Archive size={19} />} setSidebarOpen={setSidebarOpen}>歷年賽季</NavButton>
              </>
            )}

            {role === 'admin' && (
              <>
                <div
                  className="text-[10px] uppercase tracking-widest my-4 px-4 pt-4 border-t"
                  style={{ color: 'var(--theme-text-faint)', borderColor: 'var(--theme-border)' }}
                >
                  教練工具
                </div>
                <NavButton to="/dashboard" icon={<LayoutDashboard size={19} />} setSidebarOpen={setSidebarOpen}>管理概況</NavButton>
                <NavButton to="/admin/attendance" icon={<ClipboardCheck size={19} />} setSidebarOpen={setSidebarOpen}>快速點名</NavButton>
                <NavButton to="/admin/training-classes" icon={<Layers size={19} />} setSidebarOpen={setSidebarOpen}>訓練班與全校名冊</NavButton>
                <NavButton to="/admin/students" icon={<Users size={19} />} setSidebarOpen={setSidebarOpen}>隊員管理</NavButton>
                <NavButton to="/admin/parent-center" icon={<Mail size={19} />} setSidebarOpen={setSidebarOpen}>家長通告與報告</NavButton>
                <NavButton to="/assessments" icon={<Activity size={19} />} setSidebarOpen={setSidebarOpen}>綜合能力評估</NavButton>
                <NavButton to="/admin/external-matches" icon={<BookMarked size={19} />} setSidebarOpen={setSidebarOpen}>校外賽批量紀錄</NavButton>
                <NavButton to="/admin/monthly-stars" icon={<Crown size={19} />} setSidebarOpen={setSidebarOpen}>每月之星管理</NavButton>
                <NavButton to="/admin/financial" icon={<DollarSign size={19} />} setSidebarOpen={setSidebarOpen}>財務收支</NavButton>
                <NavButton to="/admin/settings" icon={<Settings2 size={19} />} setSidebarOpen={setSidebarOpen}>系統設定</NavButton>
              </>
            )}
          </nav>

          <div className="pt-5 mt-4 border-t" style={{ borderColor: 'var(--theme-border)' }}>
            <div className="bg-slate-50 rounded-2xl p-4 mb-3">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 bg-white rounded-full flex items-center justify-center text-blue-600 shadow-sm shrink-0">
                  {role === 'admin' ? <ShieldCheck size={18} /> : <User size={18} />}
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] text-slate-400">登入身份</p>
                  <p className="text-sm font-black text-slate-800 truncate">
                    {role === 'admin' ? '校隊教練' : (currentUserInfo?.name || '學員')}
                  </p>
                </div>
              </div>
            </div>
            <button
              onClick={handleLogout}
              className="w-full py-3 bg-white border border-slate-100 rounded-2xl text-xs font-black text-slate-400 hover:text-red-500 hover:bg-red-50 transition-all flex items-center justify-center gap-2"
            >
              <LogOut size={14} /> 登出系統
            </button>
          </div>
        </div>
      </aside>

      {/* 主內容捲動區 */}
      <main className="flex-1 h-screen overflow-y-auto relative min-w-0" style={{ backgroundColor: 'var(--theme-bg)' }}>
        <header
          className="px-4 sm:px-6 lg:px-10 py-4 sm:py-6 sticky top-0 backdrop-blur-xl z-40 border-b flex items-center justify-between gap-3"
          style={{ backgroundColor: 'var(--theme-header-bg)', borderColor: 'var(--theme-border)' }}
        >
          <div className="flex items-center gap-3 sm:gap-5 min-w-0">
            <button
              onClick={() => setSidebarOpen(true)}
              className="md:hidden p-2.5 bg-white rounded-xl shadow-sm text-slate-500 hover:text-blue-600 transition-all shrink-0"
              aria-label="開啟選單"
            >
              <Menu size={22} />
            </button>
            <div className="min-w-0">
              <h1 className="text-xl sm:text-2xl lg:text-3xl font-black tracking-tight text-slate-800 truncate">
                {pageTitle}
              </h1>
              <p className="hidden sm:block text-[11px] text-slate-400 font-bold uppercase tracking-widest mt-0.5">
                BCKLAS SQUASH TEAM MANAGEMENT SYSTEM
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {isOffline && (
              <div className="flex items-center gap-1.5 text-amber-700 text-xs font-black bg-amber-50 border border-amber-200 px-3 py-1.5 rounded-full">
                <WifiOff size={13} />
                <span className="hidden sm:inline">離線快取模式</span>
              </div>
            )}
            {deferredInstallPrompt && (
              <button
                onClick={handleInstallPwa}
                className="flex items-center gap-1.5 text-blue-700 text-xs font-black bg-blue-50 hover:bg-blue-100 border border-blue-200 px-3 py-1.5 rounded-full transition-colors"
                title="安裝至平板或手機主畫面"
              >
                <Download size={13} />
                <span className="hidden sm:inline">安裝 App</span>
              </button>
            )}
            {isUpdating && (
              <div className="flex items-center gap-1.5 text-blue-600 text-xs font-black bg-blue-50 px-3 py-1.5 rounded-full animate-pulse">
                <Loader2 size={13} className="animate-spin" />
                <span className="hidden sm:inline">同步中...</span>
              </div>
            )}
            <div className="hidden md:flex bg-slate-100 p-1 rounded-2xl items-center font-black">
              <div className="px-3.5 py-1.5 bg-white rounded-xl shadow-sm text-xs text-blue-600 flex items-center gap-1.5">
                <Clock size={13} /> {new Date().toLocaleDateString()}
              </div>
            </div>
          </div>
        </header>

        <div className="p-4 sm:p-6 lg:p-10 max-w-7xl mx-auto pb-28 sm:pb-36">
          {children}
        </div>
      </main>
    </div>
  );
}
