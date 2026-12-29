// src/components/ui.jsx — 名校校隊典雅金藍設計系統共用元件庫（Royal Navy & Championship Gold）
import React from 'react';
import { Loader2 } from 'lucide-react';

// --- 1. 統一的頁面標題 ---
export const PageHeader = ({ title, subtitle, icon: Icon, actions }) => (
  <div className="mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200/80">
    <div className="flex items-start gap-3.5 min-w-0">
      {Icon && (
        <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#0B1B3A] to-[#163168] text-[#F3D98B] ring-1 ring-[#D4AF37]/40 flex items-center justify-center shrink-0 shadow-sm mt-0.5">
          <Icon size={20} strokeWidth={2.1} />
        </div>
      )}
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <h2 className="text-xl sm:text-2xl font-black tracking-tight text-[#0B1B3A] leading-tight truncate">
            {title}
          </h2>
        </div>
        {subtitle && (
          <p className="text-xs sm:text-sm font-medium text-slate-500 mt-1">
            {subtitle}
          </p>
        )}
      </div>
    </div>
    {actions && <div className="flex items-center gap-2 shrink-0 flex-wrap">{actions}</div>}
  </div>
);

// --- 2. 統一的卡片容器 (Card) ---
export const Card = ({ children, className = '', noPadding = false }) => (
  <div
    className={`bg-white rounded-2xl border border-slate-200/80 shadow-[0_4px_20px_-6px_rgba(11,27,58,0.06)] overflow-hidden ${
      noPadding ? '' : 'p-5 sm:p-6'
    } ${className}`}
  >
    {children}
  </div>
);

// --- 3. 統一的主要按鈕 (Primary Button — 皇家深藍配冠軍金細節) ---
export const PrimaryButton = ({ children, onClick, disabled, loading, icon: Icon, className = '' }) => (
  <button
    onClick={onClick}
    disabled={disabled || loading}
    className={`bg-gradient-to-r from-[#0B1B3A] to-[#153166] text-white border border-[#D4AF37]/35 px-5 py-2.5 rounded-xl text-sm font-bold shadow-sm hover:from-[#122952] hover:to-[#1C3D7A] transition-all duration-150 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center justify-center gap-2 ${className}`}
  >
    {loading ? <Loader2 size={16} className="animate-spin text-[#F3D98B]" /> : Icon && <Icon size={16} className="text-[#F3D98B]" />}
    {children}
  </button>
);

// --- 4. 統一的次要按鈕 (Secondary Button) ---
export const SecondaryButton = ({ children, onClick, disabled, icon: Icon, className = '' }) => (
  <button
    onClick={onClick}
    disabled={disabled}
    className={`bg-white text-[#0B1B3A] border border-slate-200 px-4 py-2.5 rounded-xl text-sm font-semibold hover:bg-slate-50 hover:border-[#D4AF37]/60 transition-all duration-150 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center justify-center gap-2 ${className}`}
  >
    {Icon && <Icon size={16} className="text-[#B8901E]" />}
    {children}
  </button>
);

// --- 5. 統一的危險操作按鈕 (Danger Button) ---
export const DangerButton = ({ children, onClick, disabled, icon: Icon, className = '' }) => (
  <button
    onClick={onClick}
    disabled={disabled}
    className={`bg-white text-rose-600 border border-rose-200 px-4 py-2.5 rounded-xl text-sm font-semibold hover:bg-rose-600 hover:text-white hover:border-rose-600 transition-colors duration-150 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center justify-center gap-2 ${className}`}
  >
    {Icon && <Icon size={16} />}
    {children}
  </button>
);

// --- 6. 路由動態載入骨架過渡元件 (PageLoader) ---
export const PageLoader = () => (
  <div className="py-24 flex flex-col items-center justify-center gap-3 text-slate-400">
    <div className="w-11 h-11 rounded-2xl bg-[#0B1B3A] text-[#F3D98B] flex items-center justify-center shadow-md ring-1 ring-[#D4AF37]/40">
      <Loader2 size={20} className="animate-spin" />
    </div>
    <p className="text-xs font-bold tracking-widest uppercase text-[#0B1B3A]/60">載入頁面中...</p>
  </div>
);
