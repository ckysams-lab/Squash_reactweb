// src/components/ui.jsx — 專業 SaaS 設計系統共用元件庫（克制圓角、1px 邊框、清晰字重層級）
import React from 'react';
import { Loader2 } from 'lucide-react';

// --- 1. 統一的頁面標題 ---
export const PageHeader = ({ title, subtitle, icon: Icon, actions }) => (
  <div className="mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
    <div className="flex items-start gap-3.5 min-w-0">
      {Icon && (
        <div className="w-10 h-10 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0 shadow-xs mt-0.5">
          <Icon size={20} strokeWidth={2} />
        </div>
      )}
      <div className="min-w-0">
        <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 leading-tight truncate">
          {title}
        </h2>
        {subtitle && (
          <p className="text-xs sm:text-sm font-normal text-slate-500 mt-1">
            {subtitle}
          </p>
        )}
      </div>
    </div>
    {actions && <div className="flex items-center gap-2 shrink-0">{actions}</div>}
  </div>
);

// --- 2. 統一的卡片容器 (Card) ---
export const Card = ({ children, className = '', noPadding = false }) => (
  <div
    className={`bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.04)] overflow-hidden ${
      noPadding ? '' : 'p-5 sm:p-6'
    } ${className}`}
  >
    {children}
  </div>
);

// --- 3. 統一的主要按鈕 (Primary Button) ---
export const PrimaryButton = ({ children, onClick, disabled, loading, icon: Icon, className = '' }) => (
  <button
    onClick={onClick}
    disabled={disabled || loading}
    className={`bg-blue-700 text-white px-5 py-2.5 rounded-xl text-sm font-semibold shadow-xs hover:bg-blue-800 transition-colors duration-150 active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center justify-center gap-2 ${className}`}
  >
    {loading ? <Loader2 size={16} className="animate-spin" /> : Icon && <Icon size={16} />}
    {children}
  </button>
);

// --- 4. 統一的次要按鈕 (Secondary Button) ---
export const SecondaryButton = ({ children, onClick, disabled, icon: Icon, className = '' }) => (
  <button
    onClick={onClick}
    disabled={disabled}
    className={`bg-white text-slate-700 border border-slate-200 px-4 py-2.5 rounded-xl text-sm font-medium hover:bg-slate-50 hover:border-slate-300 transition-colors duration-150 active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center justify-center gap-2 ${className}`}
  >
    {Icon && <Icon size={16} className="text-slate-500" />}
    {children}
  </button>
);

// --- 5. 統一的危險操作按鈕 (Danger Button) ---
export const DangerButton = ({ children, onClick, disabled, icon: Icon, className = '' }) => (
  <button
    onClick={onClick}
    disabled={disabled}
    className={`bg-white text-rose-600 border border-rose-200 px-4 py-2.5 rounded-xl text-sm font-semibold hover:bg-rose-600 hover:text-white hover:border-rose-600 transition-colors duration-150 active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center justify-center gap-2 ${className}`}
  >
    {Icon && <Icon size={16} />}
    {children}
  </button>
);

// --- 6. 路由動態載入骨架過渡元件 (PageLoader) ---
export const PageLoader = () => (
  <div className="py-24 flex flex-col items-center justify-center gap-3 text-slate-400">
    <Loader2 size={24} className="animate-spin text-blue-700" />
    <p className="text-xs font-medium tracking-wide">載入頁面中...</p>
  </div>
);
