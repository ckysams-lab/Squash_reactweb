// src/components/LoginScreen.jsx
import React, { useState } from 'react';
import { Lock, Mail, User, Hash, ArrowRight } from 'lucide-react';
import { resolveBranding } from '../features/rbac/model';

export default function LoginScreen({ onLogin, systemConfig }) {
    const branding = resolveBranding(systemConfig);
    const [loginTab, setLoginTab] = useState('student');
    const [loginEmail, setLoginEmail] = useState('');
    const [loginClass, setLoginClass] = useState('');
    const [loginClassNo, setLoginClassNo] = useState('');
    const [loginPassword, setLoginPassword] = useState('');
    const [isLoading, setIsLoading] = useState(false);

    const handleSubmit = (type, e) => {
        if (e) e.preventDefault();
        setIsLoading(true);
        
        // 稍微延遲以顯示點擊特效 (可選)
        setTimeout(() => {
            if (type === 'admin') {
                onLogin('admin', { email: loginEmail, password: loginPassword });
            } else {
                onLogin('student', { classStr: loginClass, classNo: loginClassNo, password: loginPassword });
            }
            setIsLoading(false);
        }, 400);
    };

    const Logo = ({ size = 72 }) => {
        const defaultLogoUrl = "https://cdn.jsdelivr.net/gh/ckysams-lab/Squash_reactweb@56552b6e92b3e5d025c5971640eeb4e5b1973e13/image%20(1).png";
        const logoUrl = systemConfig?.schoolLogo || defaultLogoUrl;
        return (
            <div className="relative inline-flex items-center justify-center">
                <div className="absolute -inset-3 bg-[#D4AF37]/20 blur-2xl rounded-full pointer-events-none" />
                <div className="relative z-10 w-24 h-24 sm:w-28 sm:h-28 rounded-3xl bg-white/95 p-3 shadow-[0_12px_36px_rgba(0,0,0,0.45)] ring-2 ring-[#D4AF37]/60 flex items-center justify-center">
                    <img
                        src={logoUrl}
                        alt="School Emblem"
                        className="object-contain w-full h-full"
                        style={{ maxWidth: size * 1.4, maxHeight: size * 1.4 }}
                        crossOrigin="anonymous"
                    />
                </div>
            </div>
        );
    };

    return (
        <div className="fixed inset-0 z-[100] overflow-y-auto overflow-x-hidden">
            {/* 固定裁切背景層：避免裝飾光暈超出視窗導致 390px 手機出現多餘捲軸與偏左 */}
            <div
                className="fixed inset-0 bg-cover bg-center overflow-hidden pointer-events-none"
                style={{ backgroundImage: "url('https://images.unsplash.com/photo-1594420314182-1a48c4349635?q=80&w=2000&auto=format&fit=crop')" }}
                aria-hidden="true"
            >
                <div className="absolute inset-0 bg-gradient-to-br from-[#060E20]/95 via-[#0B1B3A]/92 to-[#142D5E]/90 backdrop-blur-md" />
                <div className="absolute top-[-18%] left-[-8%] w-[26rem] h-[26rem] bg-[#D4AF37]/12 rounded-full blur-[120px]" />
                <div className="absolute bottom-[-14%] right-[-10%] w-[28rem] h-[28rem] bg-blue-500/15 rounded-full blur-[130px]" />
            </div>

            <div className="relative min-h-full flex items-center justify-center p-4 sm:p-6">
                {/* 名校金藍質感登入卡 */}
                <div className="relative bg-[#0B1B3A]/80 backdrop-blur-2xl w-full max-w-md rounded-[2rem] shadow-[0_24px_64px_rgba(3,8,20,0.7)] p-7 sm:p-10 border border-[#D4AF37]/35 overflow-hidden animate-in fade-in-50 zoom-in-95 duration-500">
                    {/* 頂部冠軍金裝飾細線 */}
                    <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-transparent via-[#D4AF37] to-transparent" />

                    <div className="flex justify-center mb-5">
                        <Logo size={70} />
                    </div>

                    <div className="mb-6 text-center">
                        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#D4AF37]/15 border border-[#D4AF37]/35 text-[#F3D98B] text-[10px] font-black tracking-[0.2em] uppercase mb-2.5">
                            ELITE SCHOOL SQUASH TEAM
                        </div>
                        <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight">{branding.clubName}</h1>
                        <p className="text-slate-300/90 text-xs font-bold tracking-[0.18em] uppercase mt-1">{branding.clubSubtitle}</p>
                    </div>

                    <div>
                        {/* 金藍切換標籤（高度 >= 44px 符合手機觸控標準） */}
                        <div className="bg-[#060F22]/80 p-1.5 rounded-2xl flex mb-6 relative border border-white/10" role="tablist" aria-label="登入身份切換">
                            <div className={`absolute top-1.5 bottom-1.5 w-[calc(50%-6px)] bg-gradient-to-r from-[#C9A227] to-[#E2BE4D] rounded-xl shadow-md transition-all duration-300 ease-out ${loginTab === 'admin' ? 'left-[calc(50%+3px)]' : 'left-1.5'}`} />
                            <button type="button" role="tab" aria-selected={loginTab === 'student'} onClick={() => setLoginTab('student')} className={`flex-1 min-h-[44px] py-2.5 text-sm font-black z-10 rounded-xl transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F3D98B] ${loginTab === 'student' ? 'text-[#0B1B3A]' : 'text-slate-200 hover:text-white'}`}>學員入口</button>
                            <button type="button" role="tab" aria-selected={loginTab === 'admin'} onClick={() => setLoginTab('admin')} className={`flex-1 min-h-[44px] py-2.5 text-sm font-black z-10 rounded-xl transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F3D98B] ${loginTab === 'admin' ? 'text-[#0B1B3A]' : 'text-slate-200 hover:text-white'}`}>教練登入</button>
                        </div>

                        <form onSubmit={(e) => handleSubmit(loginTab, e)} className="space-y-4">
                            {loginTab === 'student' ? (
                                <div className="space-y-4 animate-in fade-in slide-in-from-right-4 duration-300">
                                    <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
                                        <div className="relative group">
                                            <label htmlFor="login-class" className="sr-only">班別</label>
                                            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-300 group-focus-within:text-[#F3D98B] transition-colors pointer-events-none"><User size={16}/></span>
                                            <input id="login-class" name="studentClass" type="text" required autoComplete="off" aria-label="班別（例如 6A）" value={loginClass} onChange={(e) => setLoginClass(e.target.value)} className="w-full min-h-[48px] bg-white/10 border border-white/15 focus:border-[#D4AF37] focus:bg-white/15 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F3D98B] transition-all rounded-xl py-3 pl-9 pr-2.5 text-white placeholder-slate-300/75 font-bold text-sm" placeholder="班別 (6A)" />
                                        </div>
                                        <div className="relative group">
                                            <label htmlFor="login-class-no" className="sr-only">學號</label>
                                            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-300 group-focus-within:text-[#F3D98B] transition-colors pointer-events-none"><Hash size={16}/></span>
                                            <input id="login-class-no" name="studentClassNo" type="text" required autoComplete="off" aria-label="學號（例如 01）" value={loginClassNo} onChange={(e) => setLoginClassNo(e.target.value)} className="w-full min-h-[48px] bg-white/10 border border-white/15 focus:border-[#D4AF37] focus:bg-white/15 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F3D98B] transition-all rounded-xl py-3 pl-9 pr-2.5 text-white placeholder-slate-300/75 font-bold text-sm" placeholder="學號 (01)" />
                                        </div>
                                    </div>
                                    <div className="relative group">
                                        <label htmlFor="login-student-password" className="sr-only">學員密碼</label>
                                        <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-300 group-focus-within:text-[#F3D98B] transition-colors pointer-events-none"><Lock size={16}/></span>
                                        <input id="login-student-password" name="password" type="password" required autoComplete="current-password" aria-label="學員密碼" value={loginPassword} onChange={(e) => setLoginPassword(e.target.value)} className="w-full min-h-[48px] bg-white/10 border border-white/15 focus:border-[#D4AF37] focus:bg-white/15 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F3D98B] transition-all rounded-xl py-3 pl-10 pr-4 text-white placeholder-slate-300/75 font-bold text-sm tracking-widest" placeholder="學員密碼" />
                                    </div>
                                    <button type="submit" disabled={isLoading} className="w-full min-h-[50px] mt-1 bg-gradient-to-r from-[#C9A227] via-[#DFBA45] to-[#C9A227] hover:brightness-105 text-[#0B1B3A] py-3.5 rounded-xl font-black text-base shadow-[0_10px_28px_-6px_rgba(212,175,55,0.55)] transition-all active:scale-[0.98] disabled:opacity-70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white flex justify-center items-center gap-2">
                                        {isLoading ? <div className="w-5 h-5 border-2 border-[#0B1B3A]/30 border-t-[#0B1B3A] rounded-full animate-spin" /> : <>進入校隊系統 <ArrowRight size={18} /></>}
                                    </button>
                                </div>
                            ) : (
                                <div className="space-y-4 animate-in fade-in slide-in-from-left-4 duration-300">
                                    <div className="relative group">
                                        <label htmlFor="login-coach-email" className="sr-only">教練電郵</label>
                                        <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-300 group-focus-within:text-[#F3D98B] transition-colors pointer-events-none"><Mail size={16}/></span>
                                        <input id="login-coach-email" name="email" type="email" required autoComplete="email" aria-label="教練電郵" value={loginEmail} onChange={(e) => setLoginEmail(e.target.value)} className="w-full min-h-[48px] bg-white/10 border border-white/15 focus:border-[#D4AF37] focus:bg-white/15 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F3D98B] transition-all rounded-xl py-3 pl-10 pr-4 text-white placeholder-slate-300/75 font-bold text-sm" placeholder="教練電郵" />
                                    </div>
                                    <div className="relative group">
                                        <label htmlFor="login-coach-password" className="sr-only">教練密碼</label>
                                        <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-300 group-focus-within:text-[#F3D98B] transition-colors pointer-events-none"><Lock size={16}/></span>
                                        <input id="login-coach-password" name="password" type="password" required autoComplete="current-password" aria-label="教練密碼" value={loginPassword} onChange={(e) => setLoginPassword(e.target.value)} className="w-full min-h-[48px] bg-white/10 border border-white/15 focus:border-[#D4AF37] focus:bg-white/15 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F3D98B] transition-all rounded-xl py-3 pl-10 pr-4 text-white placeholder-slate-300/75 font-bold text-sm tracking-widest" placeholder="教練密碼" />
                                    </div>
                                    <button type="submit" disabled={isLoading} className="w-full min-h-[50px] mt-1 bg-gradient-to-r from-[#C9A227] via-[#DFBA45] to-[#C9A227] hover:brightness-105 text-[#0B1B3A] py-3.5 rounded-xl font-black text-base shadow-[0_10px_28px_-6px_rgba(212,175,55,0.55)] transition-all active:scale-[0.98] disabled:opacity-70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white flex justify-center items-center gap-2">
                                        {isLoading ? <div className="w-5 h-5 border-2 border-[#0B1B3A]/30 border-t-[#0B1B3A] rounded-full animate-spin" /> : <>教練管理員登入 <ArrowRight size={18} /></>}
                                    </button>
                                </div>
                            )}
                        </form>
                    </div>
                </div>
            </div>
        </div>
    );
}
