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
    <div className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_3px_rgba(11,27,58,0.04)] p-4 sm:p-5 mb-6 space-y-4">
      {/* 上排：克制等寬數據指標 + 進度條與工具列 */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 flex-1">
          <div className="bg-slate-50/70 px-3.5 py-2.5 rounded-xl border border-slate-200/70">
            <div className="text-[11px] font-medium text-slate-500 flex items-center gap-1">
              <Swords size={12} className="text-slate-400" /> 總場次
            </div>
            <div className="text-xl font-bold text-[#0B1B3A] mt-0.5 tabular-nums">{progress.total}</div>
          </div>
          <div className="bg-slate-50/70 px-3.5 py-2.5 rounded-xl border border-slate-200/70">
            <div className="text-[11px] font-medium text-slate-500 flex items-center gap-1">
              <CheckCircle2 size={12} className="text-emerald-600" /> 已完賽
            </div>
            <div className="text-xl font-bold text-emerald-700 mt-0.5 tabular-nums">{progress.completed}</div>
          </div>
          <div className="bg-slate-50/70 px-3.5 py-2.5 rounded-xl border border-slate-200/70">
            <div className="text-[11px] font-medium text-slate-500 flex items-center gap-1">
              <Radio size={12} className={progress.live > 0 ? 'text-rose-600 animate-pulse' : 'text-slate-400'} /> 進行中
            </div>
            <div className={`text-xl font-bold mt-0.5 tabular-nums ${progress.live > 0 ? 'text-rose-600' : 'text-slate-700'}`}>
              {progress.live}
            </div>
          </div>
          <div className="bg-slate-50/70 px-3.5 py-2.5 rounded-xl border border-slate-200/70">
            <div className="text-[11px] font-medium text-slate-500 flex items-center gap-1">
              <Clock size={12} className="text-slate-400" /> 待賽場次
            </div>
            <div className="text-xl font-bold text-[#0B1B3A] mt-0.5 tabular-nums">{progress.remaining}</div>
          </div>
        </div>

        <div className="lg:w-80 space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-slate-500">賽事完成進度</span>
            <div className="flex items-center gap-2">
              {conflictCount > 0 && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-semibold">
                  <AlertTriangle size={11} /> {conflictCount} 場撞期
                </span>
              )}
              <span className="font-bold text-[#0B1B3A] tabular-nums">{progress.percent}%</span>
            </div>
          </div>
          <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-[#0B1B3A] rounded-full transition-all duration-500"
              style={{ width: `${progress.percent}%` }}
            />
          </div>
          {progress.total > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {onCopyWhatsApp && (
                <button
                  type="button"
                  onClick={onCopyWhatsApp}
                  className="flex-1 py-1.5 px-2.5 bg-white border border-slate-200/90 text-slate-700 rounded-lg text-[11px] font-semibold hover:bg-slate-50 hover:text-[#0B1B3A] transition-colors flex items-center justify-center gap-1"
                  title="一鍵複製即時積分榜、最新賽果與待賽賽程，直接貼到 WhatsApp"
                >
                  <Copy size={12} className="text-emerald-600" /> WhatsApp 戰報
                </button>
              )}
              {onPrintOrderOfPlay && (
                <button
                  type="button"
                  onClick={onPrintOrderOfPlay}
                  className="py-1.5 px-2.5 bg-white border border-slate-200/90 text-slate-700 rounded-lg text-[11px] font-semibold hover:bg-slate-50 hover:text-[#0B1B3A] transition-colors flex items-center justify-center gap-1"
                  title="開啟官方 A4 場地賽程張貼單列印"
                >
                  <Printer size={12} className="text-slate-500" /> A4 賽程
                </button>
              )}
              {onOpenVenueTv && (
                <button
                  type="button"
                  onClick={onOpenVenueTv}
                  className="py-1.5 px-2.5 bg-white border border-slate-200/90 text-slate-700 rounded-lg text-[11px] font-semibold hover:bg-slate-50 hover:text-[#0B1B3A] transition-colors flex items-center justify-center gap-1"
                  title="開啟全螢幕 PSA 賽場電視牆計分看板"
                >
                  <Monitor size={12} className="text-[#0B1B3A]" /> 電視牆
                </button>
              )}
              {onExportCsv && (
                <button
                  type="button"
                  onClick={onExportCsv}
                  className="py-1.5 px-2.5 bg-white border border-slate-200/90 text-slate-700 rounded-lg text-[11px] font-semibold hover:bg-slate-50 hover:text-[#0B1B3A] transition-colors flex items-center justify-center gap-1"
                  title="匯出完整賽果總表 CSV"
                >
                  <Download size={12} className="text-slate-500" /> CSV
                </button>
              )}
              {onAdvancePoolsToKnockout && (
                <button
                  type="button"
                  onClick={onAdvancePoolsToKnockout}
                  className="w-full py-1.5 px-2.5 bg-[#0B1B3A] text-white rounded-lg text-[11px] font-semibold hover:bg-[#132954] transition-colors flex items-center justify-center gap-1.5"
                  title="依 WSF 交叉種子規則，將各小組前 2 名自動生成淘汰賽決賽籤表"
                >
                  <Trophy size={12} className="text-[#F3D98B]" /> 小組前 2 名一鍵晉級淘汰賽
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
            <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="搜尋選手姓名、組別或場地..."
              className="w-full pl-9 pr-4 py-2 bg-white border border-slate-200 rounded-xl text-xs font-medium outline-none focus:border-[#0B1B3A] focus:ring-2 focus:ring-[#0B1B3A]/15 transition-colors"
            />
          </div>
          {myPlayerName && (
            <button
              type="button"
              onClick={() => setSearchQuery(searchQuery === myPlayerName ? '' : myPlayerName)}
              className={`px-3 py-2 rounded-xl text-xs font-semibold border shrink-0 flex items-center gap-1 transition-colors ${
                searchQuery === myPlayerName
                  ? 'bg-[#0B1B3A] text-white border-[#0B1B3A]'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <User size={13} /> 我的賽程
            </button>
          )}
        </div>

        <div className="flex bg-slate-100 p-1 rounded-xl border border-slate-200/70 self-start sm:self-auto">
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
              className={`px-3 py-1.5 rounded-lg text-xs transition-colors ${
                statusFilter === opt.id ? 'bg-white text-[#0B1B3A] font-semibold shadow-2xs' : 'text-slate-500 font-medium hover:text-slate-800'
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

