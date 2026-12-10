// src/features/league/components/TournamentCommandBar.jsx — 專業賽事進度儀表板與篩選列
import React from 'react';
import { Search, Download, Radio, CheckCircle2, Clock, Swords } from 'lucide-react';
import { computeTournamentProgress } from '../model';

export function TournamentCommandBar({
  matches = [],
  liveMatches = [],
  searchQuery,
  setSearchQuery,
  statusFilter,
  setStatusFilter,
  onExportCsv,
}) {
  const progress = computeTournamentProgress(matches, liveMatches);

  return (
    <div className="bg-white rounded-[2rem] border border-slate-100 shadow-sm p-5 sm:p-6 mb-6 space-y-4">
      {/* 上排：賽事即時數據指標 + 進度條 */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 flex-1">
          <div className="bg-slate-50 px-4 py-3 rounded-2xl border border-slate-100">
            <div className="text-[10px] font-black uppercase tracking-widest text-slate-400 flex items-center gap-1">
              <Swords size={12} /> 總場次
            </div>
            <div className="text-2xl font-black text-slate-800 mt-0.5">{progress.total}</div>
          </div>
          <div className="bg-emerald-50/70 px-4 py-3 rounded-2xl border border-emerald-100">
            <div className="text-[10px] font-black uppercase tracking-widest text-emerald-600 flex items-center gap-1">
              <CheckCircle2 size={12} /> 已完賽
            </div>
            <div className="text-2xl font-black text-emerald-700 mt-0.5">{progress.completed}</div>
          </div>
          <div className="bg-red-50/70 px-4 py-3 rounded-2xl border border-red-100">
            <div className="text-[10px] font-black uppercase tracking-widest text-red-600 flex items-center gap-1">
              <Radio size={12} className={progress.live > 0 ? 'animate-pulse' : ''} /> 進行中
            </div>
            <div className="text-2xl font-black text-red-600 mt-0.5">{progress.live}</div>
          </div>
          <div className="bg-blue-50/70 px-4 py-3 rounded-2xl border border-blue-100">
            <div className="text-[10px] font-black uppercase tracking-widest text-blue-600 flex items-center gap-1">
              <Clock size={12} /> 待賽場次
            </div>
            <div className="text-2xl font-black text-blue-700 mt-0.5">{progress.remaining}</div>
          </div>
        </div>

        <div className="lg:w-64 space-y-2">
          <div className="flex items-center justify-between text-xs font-black">
            <span className="text-slate-500">賽事總進度</span>
            <span className="text-blue-600">{progress.percent}%</span>
          </div>
          <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-blue-500 to-emerald-500 rounded-full transition-all duration-500"
              style={{ width: `${progress.percent}%` }}
            />
          </div>
          {onExportCsv && progress.total > 0 && (
            <button
              type="button"
              onClick={onExportCsv}
              className="w-full py-2 px-3 bg-slate-900 text-white rounded-xl text-xs font-black hover:bg-slate-800 transition-all flex items-center justify-center gap-1.5"
            >
              <Download size={13} /> 匯出完整賽果總表 CSV
            </button>
          )}
        </div>
      </div>

      {/* 下排：選手搜尋與狀態快速篩選 */}
      <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="搜尋選手姓名、組別或場地..."
            className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold outline-none focus:border-blue-500 focus:bg-white transition-all"
          />
        </div>

        <div className="flex bg-slate-100 p-1 rounded-xl self-start sm:self-auto">
          {[
            { id: 'ALL', label: '全部場次' },
            { id: 'SCHEDULED', label: '待賽' },
            { id: 'LIVE', label: '進行中' },
            { id: 'COMPLETED', label: '已完賽' },
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setStatusFilter(opt.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-black transition-all ${
                statusFilter === opt.id ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
