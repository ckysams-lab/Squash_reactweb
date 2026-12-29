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
        <div
            className="fixed inset-0 z-[100] flex items-center justify-center p-5 sm:p-6 bg-cover bg-center overflow-y-auto"
            style={{ backgroundImage: "url('https://images.unsplash.com/photo-1594420314182-1a48c4349635?q=80&w=2000&auto=format&fit=crop')" }}
        >
            {/* 皇家深藍漸層遮罩 + 冠軍金光暈 */}
            <div className="absolute inset-0 bg-gradient-to-br from-[#060E20]/95 via-[#0B1B3A]/92 to-[#142D5E]/90 backdrop-blur-md" />
            <div className="absolute top-[-18%] left-[-8%] w-[28rem] h-[28rem] bg-[#D4AF37]/12 rounded-full blur-[120px] pointer-events-none" />
            <div className="absolute bottom-[-14%] right-[-10%] w-[32rem] h-[32rem] bg-blue-500/15 rounded-full blur-[130px] pointer-events-none" />

            {/* 名校金藍質感登入卡 */}
            <div className="relative bg-[#0B1B3A]/75 backdrop-blur-2xl w-full max-w-md rounded-[2rem] shadow-[0_24px_64px_rgba(3,8,20,0.7)] p-8 sm:p-10 border border-[#D4AF37]/30 overflow-hidden animate-in fade-in-50 zoom-in-95 duration-500">
                {/* 頂部冠軍金裝飾細線 */}
                <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-transparent via-[#D4AF37] to-transparent" />

                <div className="flex justify-center mb-6">
                    <Logo size={70} />
                </div>

                <div className="mb-7 text-center">
                    <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#D4AF37]/15 border border-[#D4AF37]/35 text-[#F3D98B] text-[10px] font-black tracking-[0.2em] uppercase mb-2.5">
                        ELITE SCHOOL SQUASH TEAM
                    </div>
                    <h2 className="text-2xl sm:text-3xl font-black text-white tracking-tight">{branding.clubName}</h2>
                    <p className="text-slate-300/80 text-xs font-bold tracking-[0.18em] uppercase mt-1">{branding.clubSubtitle}</p>
                </div>

                <div>
                    {/* 金藍切換標籤 */}
                    <div className="bg-[#060F22]/80 p-1.5 rounded-2xl flex mb-7 relative border border-white/10">
                        <div className={`absolute top-1.5 bottom-1.5 w-[calc(50%-6px)] bg-gradient-to-r from-[#C9A227] to-[#E2BE4D] rounded-xl shadow-md transition-all duration-300 ease-out ${loginTab === 'admin' ? 'left-[calc(50%+3px)]' : 'left-1.5'}`} />
                        <button type="button" onClick={() => setLoginTab('student')} className={`flex-1 py-2.5 text-sm font-black z-10 transition-colors ${loginTab === 'student' ? 'text-[#0B1B3A]' : 'text-slate-300 hover:text-white'}`}>學員入口</button>
                        <button type="button" onClick={() => setLoginTab('admin')} className={`flex-1 py-2.5 text-sm font-black z-10 transition-colors ${loginTab === 'admin' ? 'text-[#0B1B3A]' : 'text-slate-300 hover:text-white'}`}>教練登入</button>
                    </div>

                    <form onSubmit={(e) => handleSubmit(loginTab, e)} className="space-y-5">
                        {loginTab === 'student' ? (
                            <div className="space-y-4 animate-in fade-in slide-in-from-right-4 duration-300">
                                <div className="flex gap-3">
                                    <div className="relative flex-1 group">
                                        <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-[#F3D98B] transition-colors"><User size={17}/></span>
                                        <input type="text" required value={loginClass} onChange={(e) => setLoginClass(e.target.value)} className="w-full bg-white/8 border border-white/15 focus:border-[#D4AF37]/70 focus:bg-white/12 transition-all rounded-xl py-3.5 pl-10 pr-3 outline-none text-white placeholder-slate-400 font-bold text-sm" placeholder="班別 (如 6A)" />
                                    </div>
                                    <div className="relative flex-1 group">
                                        <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-[#F3D98B] transition-colors"><Hash size={17}/></span>
                                        <input type="text" required value={loginClassNo} onChange={(e) => setLoginClassNo(e.target.value)} className="w-full bg-white/8 border border-white/15 focus:border-[#D4AF37]/70 focus:bg-white/12 transition-all rounded-xl py-3.5 pl-10 pr-3 outline-none text-white placeholder-slate-400 font-bold text-sm" placeholder="學號 (如 01)" />
                                    </div>
                                </div>
                                <div className="relative group">
                                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-[#F3D98B] transition-colors"><Lock size={17}/></span>
                                    <input type="password" required value={loginPassword} onChange={(e) => setLoginPassword(e.target.value)} className="w-full bg-white/8 border border-white/15 focus:border-[#D4AF37]/70 focus:bg-white/12 transition-all rounded-xl py-3.5 pl-11 pr-4 outline-none text-white placeholder-slate-400 font-bold text-sm tracking-widest" placeholder="學員密碼" />
                                </div>
                                <button type="submit" disabled={isLoading} className="w-full mt-2 bg-gradient-to-r from-[#C9A227] via-[#DFBA45] to-[#C9A227] hover:brightness-105 text-[#0B1B3A] py-3.5 rounded-xl font-black text-base shadow-[0_10px_28px_-6px_rgba(212,175,55,0.55)] transition-all active:scale-[0.98] disabled:opacity-70 flex justify-center items-center gap-2">
                                    {isLoading ? <div className="w-5 h-5 border-2 border-[#0B1B3A]/30 border-t-[#0B1B3A] rounded-full animate-spin" /> : <>進入校隊系統 <ArrowRight size={18} /></>}
                                </button>
                            </div>
                        ) : (
                            <div className="space-y-4 animate-in fade-in slide-in-from-left-4 duration-300">
                                <div className="relative group">
                                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-[#F3D98B] transition-colors"><Mail size={17}/></span>
                                    <input type="email" required value={loginEmail} onChange={(e) => setLoginEmail(e.target.value)} className="w-full bg-white/8 border border-white/15 focus:border-[#D4AF37]/70 focus:bg-white/12 transition-all rounded-xl py-3.5 pl-11 pr-4 outline-none text-white placeholder-slate-400 font-bold text-sm" placeholder="教練電郵" />
                                </div>
                                <div className="relative group">
                                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-[#F3D98B] transition-colors"><Lock size={17}/></span>
                                    <input type="password" required value={loginPassword} onChange={(e) => setLoginPassword(e.target.value)} className="w-full bg-white/8 border border-white/15 focus:border-[#D4AF37]/70 focus:bg-white/12 transition-all rounded-xl py-3.5 pl-11 pr-4 outline-none text-white placeholder-slate-400 font-bold text-sm tracking-widest" placeholder="教練密碼" />
                                </div>
                                <button type="submit" disabled={isLoading} className="w-full mt-2 bg-gradient-to-r from-[#C9A227] via-[#DFBA45] to-[#C9A227] hover:brightness-105 text-[#0B1B3A] py-3.5 rounded-xl font-black text-base shadow-[0_10px_28px_-6px_rgba(212,175,55,0.55)] transition-all active:scale-[0.98] disabled:opacity-70 flex justify-center items-center gap-2">
                                    {isLoading ? <div className="w-5 h-5 border-2 border-[#0B1B3A]/30 border-t-[#0B1B3A] rounded-full animate-spin" /> : <>教練管理員登入 <ArrowRight size={18} /></>}
                                </button>
                            </div>
                        )}
                    </form>
                </div>
            </div>
        </div>
    );
}
