// src/features/league/components/TournamentCommandBar.jsx — 專業賽事進度儀表板與篩選列
import React from 'react';
import { Search, Download, Radio, CheckCircle2, Clock, Swords, Copy, Printer, AlertTriangle, Trophy, Monitor, User } from 'lucide-react';
import { computeTournamentProgress, detectScheduleConflicts } from '../model';

export function TournamentCommandBar({
  matches = [],
  liveMatches = [],
  searchQuery,
  setSearchQuery,
  statusFilter,
  setStatusFilter,
  onExportCsv,
  onCopyWhatsApp,
  onPrintOrderOfPlay,
  onAdvancePoolsToKnockout,
  onOpenVenueTv,
  myPlayerName = '',
}) {
  const progress = computeTournamentProgress(matches, liveMatches);
  const { conflictCount } = detectScheduleConflicts(matches);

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

        <div className="lg:w-72 space-y-2">
          <div className="flex items-center justify-between text-xs font-black">
            <span className="text-slate-500">賽事總進度</span>
            <div className="flex items-center gap-2">
              {conflictCount > 0 && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-black">
                  <AlertTriangle size={11} /> {conflictCount} 場撞場
                </span>
              )}
              <span className="text-blue-600">{progress.percent}%</span>
            </div>
          </div>
          <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-blue-500 to-emerald-500 rounded-full transition-all duration-500"
              style={{ width: `${progress.percent}%` }}
            />
          </div>
          {progress.total > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {onCopyWhatsApp && (
                <button
                  type="button"
                  onClick={onCopyWhatsApp}
                  className="flex-1 py-1.5 px-2.5 bg-emerald-600 text-white rounded-xl text-[11px] font-black hover:bg-emerald-700 transition-all flex items-center justify-center gap-1"
                  title="一鍵複製即時積分榜、最新賽果與待賽賽程，直接貼到 WhatsApp"
                >
                  <Copy size={12} /> WhatsApp 戰報
                </button>
              )}
              {onPrintOrderOfPlay && (
                <button
                  type="button"
                  onClick={onPrintOrderOfPlay}
                  className="py-1.5 px-2.5 bg-blue-50 text-blue-700 border border-blue-200 rounded-xl text-[11px] font-black hover:bg-blue-100 transition-all flex items-center justify-center gap-1"
                  title="開啟官方 A4 場地賽程張貼單列印"
                >
                  <Printer size={12} /> A4 賽程
                </button>
              )}
              {onOpenVenueTv && (
                <button
                  type="button"
                  onClick={onOpenVenueTv}
                  className="py-1.5 px-2.5 bg-indigo-600 text-white rounded-xl text-[11px] font-black hover:bg-indigo-700 transition-all flex items-center justify-center gap-1"
                  title="開啟全螢幕 PSA 賽場電視牆計分看板"
                >
                  <Monitor size={12} /> 電視牆
                </button>
              )}
              {onExportCsv && (
                <button
                  type="button"
                  onClick={onExportCsv}
                  className="py-1.5 px-2.5 bg-slate-900 text-white rounded-xl text-[11px] font-black hover:bg-slate-800 transition-all flex items-center justify-center gap-1"
                  title="匯出完整賽果總表 CSV"
                >
                  <Download size={12} /> CSV
                </button>
              )}
              {onAdvancePoolsToKnockout && (
                <button
                  type="button"
                  onClick={onAdvancePoolsToKnockout}
                  className="w-full py-1.5 px-2.5 bg-amber-500 text-slate-950 rounded-xl text-[11px] font-black hover:bg-amber-400 transition-all flex items-center justify-center gap-1"
                  title="依 WSF 交叉種子規則，將各小組前 2 名自動生成淘汰賽決賽籤表"
                >
                  <Trophy size={12} /> 小組前 2 名一鍵晉級淘汰賽
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* 下排：選手搜尋與狀態快速篩選 */}
      <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-1 max-w-lg">
          <div className="relative flex-1">
            <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="搜尋選手姓名、組別或場地..."
              className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold outline-none focus:border-blue-500 focus:bg-white transition-all"
            />
          </div>
          {myPlayerName && (
            <button
              type="button"
              onClick={() => setSearchQuery(searchQuery === myPlayerName ? '' : myPlayerName)}
              className={`px-3 py-2.5 rounded-xl text-xs font-black border shrink-0 flex items-center gap-1 transition-all ${
                searchQuery === myPlayerName
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100'
              }`}
            >
              <User size={13} /> 我的賽程
            </button>
          )}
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
