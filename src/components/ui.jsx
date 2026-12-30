// src/components/ui.jsx — 名校校隊克制專業設計系統共用元件庫（Royal Navy & Championship Gold）
import React from 'react';
import { Loader2 } from 'lucide-react';

// --- 1. 統一的頁面標題 ---
export const PageHeader = ({ title, subtitle, icon: Icon, actions }) => (
  <div className="mb-6 flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-slate-200/80">
    <div className="flex items-start gap-3 min-w-0">
      {Icon && (
        <div className="w-10 h-10 rounded-xl bg-slate-100/90 text-[#0B1B3A] border border-slate-200/80 flex items-center justify-center shrink-0 mt-0.5">
          <Icon size={18} strokeWidth={2} />
        </div>
      )}
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-[#0B1B3A] leading-snug truncate">
            {title}
          </h2>
        </div>
        {subtitle && (
          <p className="text-xs sm:text-sm font-normal text-slate-500 mt-1 leading-relaxed">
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
    className={`bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_3px_rgba(11,27,58,0.04)] overflow-hidden ${
      noPadding ? '' : 'p-5 sm:p-6'
    } ${className}`}
  >
    {children}
  </div>
);

// --- 3. 統一的主要按鈕 (Primary Button — 純色皇家深藍) ---
export const PrimaryButton = ({ children, onClick, disabled, loading, icon: Icon, className = '', type = 'button' }) => (
  <button
    type={type}
    onClick={onClick}
    disabled={disabled || loading}
    className={`bg-[#0B1B3A] text-white border border-[#0B1B3A] px-4 py-2.5 rounded-xl text-sm font-semibold shadow-xs hover:bg-[#132954] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B1B3A]/40 focus-visible:ring-offset-2 transition-colors duration-150 active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center justify-center gap-2 ${className}`}
  >
    {loading ? <Loader2 size={15} className="animate-spin text-[#F3D98B]" /> : Icon && <Icon size={15} className="text-[#F3D98B]" />}
    {children}
  </button>
);

// --- 4. 統一的次要按鈕 (Secondary Button) ---
export const SecondaryButton = ({ children, onClick, disabled, icon: Icon, className = '', type = 'button' }) => (
  <button
    type={type}
    onClick={onClick}
    disabled={disabled}
    className={`bg-white text-slate-700 border border-slate-200/90 px-4 py-2.5 rounded-xl text-sm font-medium hover:bg-slate-50 hover:text-[#0B1B3A] hover:border-slate-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B1B3A]/25 focus-visible:ring-offset-1 transition-colors duration-150 active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center justify-center gap-2 ${className}`}
  >
    {Icon && <Icon size={15} className="text-slate-500" />}
    {children}
  </button>
);

// --- 5. 統一的危險操作按鈕 (Danger Button) ---
export const DangerButton = ({ children, onClick, disabled, icon: Icon, className = '', type = 'button' }) => (
  <button
    type={type}
    onClick={onClick}
    disabled={disabled}
    className={`bg-white text-rose-600 border border-rose-200 px-4 py-2.5 rounded-xl text-sm font-medium hover:bg-rose-600 hover:text-white hover:border-rose-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/35 focus-visible:ring-offset-1 transition-colors duration-150 active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center justify-center gap-2 ${className}`}
  >
    {Icon && <Icon size={15} />}
    {children}
  </button>
);

// --- 6. 路由動態載入骨架過渡元件 (PageLoader) ---
export const PageLoader = () => (
  <div className="py-24 flex flex-col items-center justify-center gap-3 text-slate-400" role="status" aria-live="polite">
    <div className="w-9 h-9 rounded-xl bg-white border border-slate-200/90 text-[#0B1B3A] flex items-center justify-center shadow-xs">
      <Loader2 size={18} className="animate-spin" />
    </div>
    <p className="text-xs font-medium tracking-wide text-slate-500">載入頁面中…</p>
  </div>
);
