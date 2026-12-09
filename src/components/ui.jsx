// src/components/ui.jsx (Version 2.0 - Mobile-First Responsive Shared UI Library)
import React from 'react';
import { Loader2 } from 'lucide-react';

// --- 1. 統一的頁面大標題 ---
export const PageHeader = ({ title, subtitle, icon: Icon }) => (
    <div className="mb-6 sm:mb-8 text-left">
        <h2 className="text-2xl sm:text-3xl md:text-4xl font-black text-slate-800 flex items-center gap-3">
            {Icon && <Icon className="text-blue-600 shrink-0" size={32} />}
            <span>{title}</span>
        </h2>
        {subtitle && (
            <p className="text-xs sm:text-sm font-bold text-slate-400 uppercase tracking-widest mt-1.5">
                {subtitle}
            </p>
        )}
    </div>
);

// --- 2. 統一的卡片容器 (Card) ---
export const Card = ({ children, className = "", noPadding = false }) => (
    <div className={`bg-white rounded-3xl md:rounded-[3rem] border border-slate-100 shadow-sm overflow-hidden ${noPadding ? '' : 'p-5 sm:p-8 lg:p-10'} ${className}`}>
        {children}
    </div>
);

// --- 3. 統一的主要按鈕 (Primary Button) ---
export const PrimaryButton = ({ children, onClick, disabled, loading, icon: Icon, className = "" }) => (
    <button 
        onClick={onClick} 
        disabled={disabled || loading}
        className={`bg-blue-600 text-white px-6 sm:px-8 py-3.5 sm:py-4 rounded-2xl font-black shadow-xl shadow-blue-200 hover:bg-blue-700 hover:shadow-2xl hover:-translate-y-0.5 transition-all active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 ${className}`}
    >
        {loading ? <Loader2 size={20} className="animate-spin" /> : Icon && <Icon size={20} />}
        {children}
    </button>
);

// --- 4. 統一的次要按鈕 (Secondary Button) ---
export const SecondaryButton = ({ children, onClick, disabled, icon: Icon, className = "" }) => (
    <button 
        onClick={onClick} 
        disabled={disabled}
        className={`bg-slate-50 text-slate-600 border border-slate-200 px-5 sm:px-6 py-3.5 sm:py-4 rounded-2xl font-bold hover:bg-slate-100 hover:text-blue-600 transition-all active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 ${className}`}
    >
        {Icon && <Icon size={18} />}
        {children}
    </button>
);

// --- 5. 統一的危險操作按鈕 (Danger Button) ---
export const DangerButton = ({ children, onClick, disabled, icon: Icon, className = "" }) => (
    <button 
        onClick={onClick} 
        disabled={disabled}
        className={`bg-red-50 text-red-600 px-5 sm:px-6 py-3.5 sm:py-4 rounded-2xl font-bold hover:bg-red-600 hover:text-white transition-all active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 ${className}`}
    >
        {Icon && <Icon size={18} />}
        {children}
    </button>
);

// --- 6. 路由動態載入骨架過渡元件 (PageLoader) ---
export const PageLoader = () => (
    <div className="py-24 flex flex-col items-center justify-center gap-3 text-slate-400">
        <Loader2 size={32} className="animate-spin text-blue-600" />
        <p className="text-xs font-black uppercase tracking-widest">載入頁面模組中...</p>
    </div>
);
