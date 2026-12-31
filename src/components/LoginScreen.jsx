// src/components/LoginScreen.jsx — 名校壁球球會雙欄編輯風格登入門面
import React, { useState } from 'react';
import { Lock, Mail, User, Hash, ArrowRight, Eye, EyeOff, ShieldCheck, Activity, Trophy } from 'lucide-react';
import { resolveBranding } from '../features/rbac/model';
import { DEFAULT_SCHOOL_LOGO_URL } from '../config';

export default function LoginScreen({ onLogin, systemConfig }) {
  const branding = resolveBranding(systemConfig);
  const [loginTab, setLoginTab] = useState('student');
  const [loginEmail, setLoginEmail] = useState('');
  const [loginClass, setLoginClass] = useState('');
  const [loginClassNo, setLoginClassNo] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  const logoUrl = systemConfig?.schoolLogo || DEFAULT_SCHOOL_LOGO_URL;

  const handleSubmit = (type, e) => {
    if (e) e.preventDefault();
    setIsLoading(true);

    setTimeout(() => {
      if (type === 'admin') {
        onLogin('admin', { email: loginEmail, password: loginPassword });
      } else {
        onLogin('student', { classStr: loginClass, classNo: loginClassNo, password: loginPassword });
      }
      setIsLoading(false);
    }, 300);
  };

  return (
    <div className="fixed inset-0 z-[100] bg-[#f8fafc] overflow-y-auto overflow-x-hidden">
      <div className="min-h-full grid grid-cols-1 lg:grid-cols-12">
        {/* 左側／手機頂部：沉穩皇家深藍名校品牌展板（含極簡壁球場 T-Zone 幾何線條） */}
        <section className="relative lg:col-span-5 bg-[#0B1B3A] text-white px-6 py-8 sm:px-10 lg:px-12 lg:py-14 flex flex-col justify-between overflow-hidden">
          {/* 極細壁球場幾何線條背景（純 SVG，零外部圖片載入延遲） */}
          <svg
            aria-hidden="true"
            viewBox="0 0 640 975"
            fill="none"
            className="pointer-events-none absolute inset-0 w-full h-full object-cover opacity-[0.09]"
            preserveAspectRatio="xMidYMid slice"
          >
            <rect x="40" y="40" width="560" height="895" stroke="#D4AF37" strokeWidth="2" />
            <line x1="40" y1="544" x2="600" y2="544" stroke="#D4AF37" strokeWidth="2" />
            <line x1="320" y1="544" x2="320" y2="935" stroke="#D4AF37" strokeWidth="2" />
            <rect x="40" y="544" width="160" height="160" stroke="#D4AF37" strokeWidth="1.5" />
            <rect x="440" y="544" width="160" height="160" stroke="#D4AF37" strokeWidth="1.5" />
            <circle cx="320" cy="544" r="24" stroke="#D4AF37" strokeWidth="1.5" strokeDasharray="4 4" />
          </svg>

          {/* 頂部校徽與系統識別 */}
          <div className="relative z-10 flex items-center gap-3.5">
            <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-white p-2 shadow-sm border border-[#D4AF37]/40 flex items-center justify-center shrink-0">
              <img
                src={logoUrl}
                alt="School Emblem"
                className="object-contain w-full h-full"
              />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold tracking-[0.18em] uppercase text-[#E5C158] truncate">
                {branding.clubSubtitle}
              </p>
              <h1 className="text-lg sm:text-xl font-bold tracking-tight text-white truncate">
                {branding.clubName}
              </h1>
            </div>
          </div>

          {/* 中央核心標語與三大校隊支柱（桌面端完整顯示） */}
          <div className="relative z-10 mt-8 lg:mt-0 space-y-6">
            <div>
              <p className="text-xs font-medium tracking-[0.16em] uppercase text-slate-300/80 mb-2">
                SQUASH ACADEMY MANAGEMENT
              </p>
              <h2 className="text-2xl sm:text-3xl lg:text-[32px] font-bold tracking-tight leading-snug text-white">
                以數據與紀律，
                <br className="hidden sm:inline" />
                培育世界級小學壁球校隊
              </h2>
            </div>

            <div className="hidden lg:grid grid-cols-1 gap-3 pt-4 border-t border-white/10">
              <div className="flex items-start gap-3">
                <div className="w-8 h-8 rounded-lg bg-white/8 border border-white/10 flex items-center justify-center text-[#E5C158] shrink-0 mt-0.5">
                  <ShieldCheck size={15} />
                </div>
                <div>
                  <p className="text-sm font-semibold text-white">球場點名與離線同步</p>
                  <p className="text-xs text-slate-300/80 mt-0.5">支援地下室無網點名、學員一鍵報到及暴雨停課推播。</p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <div className="w-8 h-8 rounded-lg bg-white/8 border border-white/10 flex items-center justify-center text-[#E5C158] shrink-0 mt-0.5">
                  <Trophy size={15} />
                </div>
                <div>
                  <p className="text-sm font-semibold text-white">Elo 聯賽與榮譽檔案</p>
                  <p className="text-xs text-slate-300/80 mt-0.5">實時積分排名、淘汰賽簽表與家長學期表現報告。</p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <div className="w-8 h-8 rounded-lg bg-white/8 border border-white/10 flex items-center justify-center text-[#E5C158] shrink-0 mt-0.5">
                  <Activity size={15} />
                </div>
                <div>
                  <p className="text-sm font-semibold text-white">3D 戰術與揮拍分析</p>
                  <p className="text-xs text-slate-300/80 mt-0.5">結合 PSA 戰術動畫學院與 AI 揮拍動作評估。</p>
                </div>
              </div>
            </div>
          </div>

          {/* 底部版權註記（桌面端） */}
          <div className="relative z-10 hidden lg:flex items-center justify-between text-[11px] text-slate-400 pt-6 border-t border-white/10">
            <span>{branding.systemTitle}</span>
            <span className="font-mono">HK · PSA Standard</span>
          </div>
        </section>

        {/* 右側／手機下方：純淨白底登入表單區 */}
        <section className="lg:col-span-7 flex items-center justify-center px-5 py-8 sm:px-10 lg:px-16 bg-[#f8fafc]">
          <div className="w-full max-w-[420px] bg-white rounded-2xl border border-slate-200/90 shadow-[0_1px_3px_rgba(11,27,58,0.04),0_12px_32px_-12px_rgba(11,27,58,0.08)] p-6 sm:p-8">
            <div className="mb-6">
              <h2 className="text-xl font-bold tracking-tight text-[#0B1B3A]">
                {loginTab === 'student' ? '學員登入' : '教練管理登入'}
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 mt-1">
                {loginTab === 'student'
                  ? '輸入你的班別、學號及個人密碼以檢視訓練日程與戰績。'
                  : '使用教練管理員電郵登入以管理校隊名冊、聯賽與點名。'}
              </p>
            </div>

            {/* 身份切換分頁（高對比克制分段控制） */}
            <div
              className="bg-slate-100 p-1 rounded-xl grid grid-cols-2 gap-1 mb-6 border border-slate-200/70"
              role="tablist"
              aria-label="登入身份切換"
            >
              <button
                type="button"
                role="tab"
                aria-selected={loginTab === 'student'}
                onClick={() => setLoginTab('student')}
                className={`min-h-[42px] py-2 text-sm rounded-lg transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B1B3A]/30 ${
                  loginTab === 'student'
                    ? 'bg-white text-[#0B1B3A] font-semibold shadow-xs border border-slate-200/80'
                    : 'text-slate-500 font-medium hover:text-slate-800'
                }`}
              >
                學員入口
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={loginTab === 'admin'}
                onClick={() => setLoginTab('admin')}
                className={`min-h-[42px] py-2 text-sm rounded-lg transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B1B3A]/30 ${
                  loginTab === 'admin'
                    ? 'bg-white text-[#0B1B3A] font-semibold shadow-xs border border-slate-200/80'
                    : 'text-slate-500 font-medium hover:text-slate-800'
                }`}
              >
                教練登入
              </button>
            </div>

            <form onSubmit={(e) => handleSubmit(loginTab, e)} className="space-y-4">
              {loginTab === 'student' ? (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="login-class" className="block text-xs font-semibold text-slate-700 mb-1.5">
                        班別
                      </label>
                      <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none">
                          <User size={15} />
                        </span>
                        <input
                          id="login-class"
                          name="studentClass"
                          type="text"
                          required
                          autoComplete="off"
                          value={loginClass}
                          onChange={(e) => setLoginClass(e.target.value)}
                          className="w-full min-h-[44px] bg-white border border-slate-300/90 focus:border-[#0B1B3A] focus:ring-2 focus:ring-[#0B1B3A]/15 focus:outline-none transition-colors rounded-xl py-2.5 pl-9 pr-3 text-slate-900 placeholder-slate-400 font-medium text-sm"
                          placeholder="例如 6A"
                        />
                      </div>
                    </div>
                    <div>
                      <label htmlFor="login-class-no" className="block text-xs font-semibold text-slate-700 mb-1.5">
                        學號
                      </label>
                      <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none">
                          <Hash size={15} />
                        </span>
                        <input
                          id="login-class-no"
                          name="studentClassNo"
                          type="text"
                          required
                          autoComplete="off"
                          value={loginClassNo}
                          onChange={(e) => setLoginClassNo(e.target.value)}
                          className="w-full min-h-[44px] bg-white border border-slate-300/90 focus:border-[#0B1B3A] focus:ring-2 focus:ring-[#0B1B3A]/15 focus:outline-none transition-colors rounded-xl py-2.5 pl-9 pr-3 text-slate-900 placeholder-slate-400 font-medium text-sm tabular-nums"
                          placeholder="例如 01"
                        />
                      </div>
                    </div>
                  </div>

                  <div>
                    <label htmlFor="login-student-password" className="block text-xs font-semibold text-slate-700 mb-1.5">
                      學員密碼
                    </label>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none">
                        <Lock size={15} />
                      </span>
                      <input
                        id="login-student-password"
                        name="password"
                        type={showPassword ? 'text' : 'password'}
                        required
                        autoComplete="current-password"
                        value={loginPassword}
                        onChange={(e) => setLoginPassword(e.target.value)}
                        className="w-full min-h-[44px] bg-white border border-slate-300/90 focus:border-[#0B1B3A] focus:ring-2 focus:ring-[#0B1B3A]/15 focus:outline-none transition-colors rounded-xl py-2.5 pl-9 pr-11 text-slate-900 placeholder-slate-400 font-medium text-sm"
                        placeholder="請輸入密碼"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
                        aria-label={showPassword ? '隱藏密碼' : '顯示密碼'}
                      >
                        {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={isLoading}
                    className="w-full min-h-[46px] mt-2 bg-[#0B1B3A] hover:bg-[#132954] text-white py-3 rounded-xl font-semibold text-sm shadow-xs transition-colors active:scale-[0.99] disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B1B3A]/40 focus-visible:ring-offset-2 flex justify-center items-center gap-2"
                  >
                    {isLoading ? (
                      <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    ) : (
                      <>
                        進入校隊系統 <ArrowRight size={16} className="text-[#E5C158]" />
                      </>
                    )}
                  </button>
                </>
              ) : (
                <>
                  <div>
                    <label htmlFor="login-coach-email" className="block text-xs font-semibold text-slate-700 mb-1.5">
                      教練電郵
                    </label>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none">
                        <Mail size={15} />
                      </span>
                      <input
                        id="login-coach-email"
                        name="email"
                        type="email"
                        required
                        autoComplete="email"
                        value={loginEmail}
                        onChange={(e) => setLoginEmail(e.target.value)}
                        className="w-full min-h-[44px] bg-white border border-slate-300/90 focus:border-[#0B1B3A] focus:ring-2 focus:ring-[#0B1B3A]/15 focus:outline-none transition-colors rounded-xl py-2.5 pl-9 pr-3 text-slate-900 placeholder-slate-400 font-medium text-sm"
                        placeholder="coach@school.edu.hk"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="login-coach-password" className="block text-xs font-semibold text-slate-700 mb-1.5">
                      管理員密碼
                    </label>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none">
                        <Lock size={15} />
                      </span>
                      <input
                        id="login-coach-password"
                        name="password"
                        type={showPassword ? 'text' : 'password'}
                        required
                        autoComplete="current-password"
                        value={loginPassword}
                        onChange={(e) => setLoginPassword(e.target.value)}
                        className="w-full min-h-[44px] bg-white border border-slate-300/90 focus:border-[#0B1B3A] focus:ring-2 focus:ring-[#0B1B3A]/15 focus:outline-none transition-colors rounded-xl py-2.5 pl-9 pr-11 text-slate-900 placeholder-slate-400 font-medium text-sm"
                        placeholder="請輸入密碼"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
                        aria-label={showPassword ? '隱藏密碼' : '顯示密碼'}
                      >
                        {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={isLoading}
                    className="w-full min-h-[46px] mt-2 bg-[#0B1B3A] hover:bg-[#132954] text-white py-3 rounded-xl font-semibold text-sm shadow-xs transition-colors active:scale-[0.99] disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B1B3A]/40 focus-visible:ring-offset-2 flex justify-center items-center gap-2"
                  >
                    {isLoading ? (
                      <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    ) : (
                      <>
                        教練管理員登入 <ArrowRight size={16} className="text-[#E5C158]" />
                      </>
                    )}
                  </button>
                </>
              )}
            </form>

            <p className="mt-6 pt-5 border-t border-slate-100 text-[11px] text-slate-400 text-center">
              忘記密碼或初次啟用帳號，請聯絡壁球校隊負責老師。
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
