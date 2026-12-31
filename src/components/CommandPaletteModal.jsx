// src/components/CommandPaletteModal.jsx — 全站 Ctrl+K / ⌘K 快速導覽與隊員檔案搜尋面板
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Search, ArrowRight, User, Compass, X } from 'lucide-react';

export default function CommandPaletteModal({
  open,
  onClose,
  role,
  navItems = [],
  students = [],
  onNavigate,
  onSelectStudent,
}) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
      setTimeout(() => inputRef.current?.focus(), 10);
    }
  }, [open]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = [];

    // 1. 頁面導覽結果
    navItems.forEach((item) => {
      const hay = `${item.label} ${item.group || ''} ${item.keywords || ''} ${item.to}`.toLowerCase();
      if (!q || hay.includes(q)) {
        list.push({
          id: `nav:${item.to}`,
          kind: 'nav',
          title: item.label,
          subtitle: item.group || '系統頁面',
          icon: item.icon || Compass,
          payload: item.to,
        });
      }
    });

    // 2. 教練專屬：即時搜尋隊員檔案
    if (role === 'admin' && Array.isArray(students) && students.length > 0 && onSelectStudent) {
      const matchedStudents = students
        .filter((s) => {
          if (!q) return false;
          const hay = `${s.name || ''} ${s.class || ''} ${s.classNo ?? ''} ${s.squashClass || ''}`.toLowerCase();
          return hay.includes(q);
        })
        .slice(0, 8);

      matchedStudents.forEach((s) => {
        list.push({
          id: `student:${s.id}`,
          kind: 'student',
          title: s.name || '未命名隊員',
          subtitle: [s.class ? `${s.class} (${s.classNo ?? '-'})` : '', s.squashClass || '', `Elo ${s.points ?? 1000}`]
            .filter(Boolean)
            .join(' · '),
          icon: User,
          payload: s,
        });
      });
    }

    return list;
  }, [query, navItems, role, students, onSelectStudent]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  const handleSelect = (entry) => {
    if (!entry) return;
    if (entry.kind === 'nav') {
      onNavigate?.(entry.payload);
    } else if (entry.kind === 'student') {
      onSelectStudent?.(entry.payload);
    }
    onClose?.();
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose?.();
      return;
    }
    if (results.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % results.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev - 1 + results.length) % results.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      handleSelect(results[activeIndex] || results[0]);
    }
  };

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="全站快速搜尋"
      className="fixed inset-0 z-[580] bg-slate-950/50 backdrop-blur-[2px] flex items-start justify-center pt-[12vh] px-4 animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-white rounded-2xl border border-slate-200/90 shadow-2xl overflow-hidden animate-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        {/* 頂部搜尋輸入列 */}
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-slate-100">
          <Search size={17} className="text-slate-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              role === 'admin'
                ? '搜尋頁面或輸入隊員姓名、班別（例如：6A、點名、聯賽）...'
                : '搜尋頁面（例如：日程、聯賽、排行、戰術）...'
            }
            className="flex-1 bg-transparent text-sm font-medium text-slate-800 placeholder-slate-400 outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
            aria-label="關閉快速搜尋"
          >
            <X size={16} />
          </button>
        </div>

        {/* 搜尋結果清單 */}
        <div className="max-h-[55vh] overflow-y-auto overscroll-contain p-2">
          {results.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-400 font-medium">
              找不到符合「{query}」的頁面或隊員
            </div>
          ) : (
            <div className="space-y-0.5">
              {results.map((entry, idx) => {
                const Icon = entry.icon;
                const isSelected = idx === activeIndex;
                return (
                  <button
                    key={entry.id}
                    type="button"
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => handleSelect(entry)}
                    className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-left transition-colors ${
                      isSelected
                        ? 'bg-slate-100 text-[#0B1B3A]'
                        : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                          entry.kind === 'student'
                            ? 'bg-[#0B1B3A] text-[#F3D98B]'
                            : isSelected
                            ? 'bg-white border border-slate-200 text-[#0B1B3A]'
                            : 'bg-slate-50 border border-slate-200/70 text-slate-400'
                        }`}
                      >
                        <Icon size={15} />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold truncate">{entry.title}</p>
                        <p className="text-[11px] text-slate-400 truncate">{entry.subtitle}</p>
                      </div>
                    </div>
                    <ArrowRight
                      size={14}
                      className={`shrink-0 transition-opacity ${
                        isSelected ? 'opacity-100 text-[#0B1B3A]' : 'opacity-0'
                      }`}
                    />
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* 底部鍵盤提示列 */}
        <div className="px-4 py-2.5 bg-slate-50/80 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-400">
          <div className="flex items-center gap-3">
            <span><kbd className="px-1.5 py-0.5 rounded bg-white border border-slate-200 font-mono text-[10px] text-slate-500">↑↓</kbd> 選擇</span>
            <span><kbd className="px-1.5 py-0.5 rounded bg-white border border-slate-200 font-mono text-[10px] text-slate-500">Enter</kbd> 開啟</span>
            <span><kbd className="px-1.5 py-0.5 rounded bg-white border border-slate-200 font-mono text-[10px] text-slate-500">Esc</kbd> 關閉</span>
          </div>
          <span className="hidden sm:inline font-medium">快速導覽</span>
        </div>
      </div>
    </div>
  );
}
