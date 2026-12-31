// src/features/league/components/BoxLeagueModal.jsx — 對標 ClubLocker 的組別升降循環賽（Box League）開季與月結升降班工作台
import React, { useState, useMemo, useEffect } from 'react';
import {
  X, Layers, ArrowUp, ArrowDown, Minus, Users, Sparkles, CheckCircle2,
  Loader2, Plus, Trash2, RefreshCw
} from 'lucide-react';
import { parseSquashClasses, isStudentInTrainingClass } from '../../classes/model';
import {
  MAX_BOX_SIZE,
  formatBoxName,
  parseBoxIndex,
  seedInitialBoxes,
  computeNextCycleBoxes,
  suggestNextBoxCycleName,
} from '../boxLeague';

export function BoxLeagueModal({
  open,
  onClose,
  students = [],
  selectedTournament = '',
  tournamentStandings = {},
  isSaving = false,
  onCreateBoxLeague,
}) {
  // 檢查目前選取的聯賽是否已包含 Box 組別（可供一鍵月結升降班）
  const existingBoxStandings = useMemo(() => {
    const entries = Object.entries(tournamentStandings || {})
      .filter(([groupName, list]) => parseBoxIndex(groupName) >= 0 && Array.isArray(list) && list.length > 0)
      .map(([groupName, standings]) => ({
        groupName,
        boxIndex: parseBoxIndex(groupName),
        standings,
      }))
      .sort((a, b) => a.boxIndex - b.boxIndex);
    return entries;
  }, [tournamentStandings]);

  const canRolloverCurrent = existingBoxStandings.length >= 2;

  const [mode, setMode] = useState('seed'); // 'seed' | 'rollover'
  const [cycleName, setCycleName] = useState('');
  const [boxSize, setBoxSize] = useState(4);
  const [promoteCount, setPromoteCount] = useState(1);
  const [relegateCount, setRelegateCount] = useState(1);

  // 首期分組：班別快篩與勾選名單
  const [classFilter, setClassFilter] = useState('ALL');
  const [selectedIds, setSelectedIds] = useState([]);

  // 預覽與微調後的 Boxes 狀態
  const [draftBoxes, setDraftBoxes] = useState([]);
  const [extraStudentId, setExtraStudentId] = useState('');

  const availableClasses = useMemo(() => {
    const set = new Set();
    students.forEach((s) => parseSquashClasses(s.squashClass).forEach((c) => set.add(c)));
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [students]);

  const sortedRoster = useMemo(() => {
    return [...students].sort((a, b) => (Number(b.points) || 0) - (Number(a.points) || 0));
  }, [students]);

  const visibleRoster = useMemo(() => {
    if (classFilter === 'ALL') return sortedRoster;
    return sortedRoster.filter((s) => isStudentInTrainingClass(s, classFilter));
  }, [sortedRoster, classFilter]);

  useEffect(() => {
    if (!open) return;
    if (canRolloverCurrent) {
      setMode('rollover');
      setCycleName(suggestNextBoxCycleName(selectedTournament));
    } else {
      setMode('seed');
      const now = new Date();
      setCycleName(`${now.getFullYear()}年${now.getMonth() + 1}月 校隊升降級 Box League`);
      setSelectedIds(sortedRoster.slice(0, Math.min(16, sortedRoster.length)).map((s) => s.id));
    }
  }, [open, canRolloverCurrent, selectedTournament, sortedRoster]);

  // 當模式或參數改變時，自動重算預覽 Boxes
  useEffect(() => {
    if (!open) return;
    if (mode === 'seed') {
      const chosen = sortedRoster.filter((s) => selectedIds.includes(s.id));
      setDraftBoxes(seedInitialBoxes(chosen, { boxSize }));
    } else if (mode === 'rollover' && existingBoxStandings.length > 0) {
      setDraftBoxes(
        computeNextCycleBoxes(existingBoxStandings, {
          promoteCount,
          relegateCount,
        })
      );
    }
  }, [open, mode, selectedIds, boxSize, promoteCount, relegateCount, sortedRoster, existingBoxStandings]);

  if (!open) return null;

  const toggleStudent = (id) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const selectAllVisible = () => {
    const visibleIds = visibleRoster.map((s) => s.id);
    setSelectedIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
  };

  const clearSelection = () => setSelectedIds([]);

  // 教練手動微調：將隊員上移一格 Box 或下移一格 Box（目標組別不超過 MAX_BOX_SIZE 上限）
  const movePlayerBetweenBoxes = (fromBoxIdx, playerId, direction) => {
    const toBoxIdx = fromBoxIdx + direction;
    if (toBoxIdx < 0 || toBoxIdx >= draftBoxes.length) return;
    setDraftBoxes((prev) => {
      if ((prev[toBoxIdx]?.players?.length || 0) >= MAX_BOX_SIZE) return prev;
      const next = prev.map((b) => ({ ...b, players: [...b.players] }));
      const pIdx = next[fromBoxIdx].players.findIndex((p) => p.id === playerId);
      if (pIdx < 0) return prev;
      const [moved] = next[fromBoxIdx].players.splice(pIdx, 1);
      if (direction < 0) {
        next[toBoxIdx].players.push({ ...moved, movement: 'promoted' });
      } else {
        next[toBoxIdx].players.unshift({ ...moved, movement: 'relegated' });
      }
      return next;
    });
  };

  const removePlayerFromDraft = (boxIdx, playerId) => {
    setDraftBoxes((prev) =>
      prev.map((b, idx) => (idx === boxIdx ? { ...b, players: b.players.filter((p) => p.id !== playerId) } : b))
    );
  };

  const handleAddExtraStudentToBottomBox = () => {
    if (!extraStudentId || draftBoxes.length === 0) return;
    const st = students.find((s) => s.id === extraStudentId);
    if (!st) return;
    setDraftBoxes((prev) => {
      if (prev.some((b) => b.players.some((p) => p.id === st.id))) return prev;
      const next = prev.map((b) => ({ ...b, players: [...b.players] }));
      const newEntry = {
        id: st.id,
        name: st.name,
        class: st.class || '',
        points: Number(st.points) || 0,
        movement: 'new',
      };
      const lastIdx = next.length - 1;
      if (next[lastIdx].players.length >= MAX_BOX_SIZE) {
        next.push({
          boxIndex: next.length,
          groupName: formatBoxName(next.length),
          players: [newEntry],
        });
      } else {
        next[lastIdx].players.push(newEntry);
      }
      return next;
    });
    setExtraStudentId('');
  };

  const handleAddNewEmptyBox = () => {
    setDraftBoxes((prev) => [
      ...prev,
      {
        boxIndex: prev.length,
        groupName: formatBoxName(prev.length),
        players: [],
      },
    ]);
  };

  const assignedIdSet = new Set(draftBoxes.flatMap((b) => b.players.map((p) => p.id)));
  const unassignedStudents = sortedRoster.filter((s) => !assignedIdSet.has(s.id));

  const validDraftBoxes = draftBoxes.filter((b) => b.players.length >= 2);
  const totalMatchesToCreate = validDraftBoxes.reduce(
    (sum, b) => sum + (b.players.length * (b.players.length - 1)) / 2,
    0
  );

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!cycleName.trim() || validDraftBoxes.length === 0) return;
    // 重新正規化 Box 名稱（Box A, Box B...）避免中間有空組
    const normalizedBoxes = validDraftBoxes.map((b, idx) => ({
      ...b,
      boxIndex: idx,
      groupName: formatBoxName(idx),
    }));
    onCreateBoxLeague?.({
      tournamentName: cycleName.trim(),
      boxes: normalizedBoxes,
      promoteCount,
      relegateCount,
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="box-league-modal-title"
      className="fixed inset-0 z-[520] bg-slate-950/55 backdrop-blur-[2px] flex items-center justify-center p-4 animate-in fade-in duration-150"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-2xl border border-slate-200/90 shadow-2xl w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden"
      >
        {/* 頂部皇家深藍標頭 */}
        <div className="bg-[#0B1B3A] text-white px-6 py-4.5 flex items-center justify-between gap-4 shrink-0">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#E5C158] flex items-center gap-1.5">
              <Sparkles size={12} /> ClubLocker Style · 組別升降循環賽
            </p>
            <h3 id="box-league-modal-title" className="text-lg sm:text-xl font-bold tracking-tight mt-0.5">
              升降級 Box League 賽季管理台
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-white/70 hover:text-white hover:bg-white/10 transition-colors"
            aria-label="關閉視窗"
          >
            <X size={18} />
          </button>
        </div>

        {/* 模式切換與核心規則設定 */}
        <div className="px-6 py-4 bg-slate-50/80 border-b border-slate-200/80 space-y-3.5 shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex bg-slate-200/70 p-1 rounded-xl">
              <button
                type="button"
                onClick={() => setMode('seed')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 ${
                  mode === 'seed' ? 'bg-white text-[#0B1B3A] shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Layers size={13} /> 按 Elo 實力自動分 Box（開首季）
              </button>
              <button
                type="button"
                disabled={!canRolloverCurrent}
                onClick={() => setMode('rollover')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed ${
                  mode === 'rollover' ? 'bg-white text-[#0B1B3A] shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
                title={
                  canRolloverCurrent
                    ? `根據「${selectedTournament}」目前排名自動執行升降班`
                    : '請先在聯賽中心選擇一個包含至少 2 個 Box (Box A / Box B) 的賽事，即可一鍵升降班開新季'
                }
              >
                <RefreshCw size={13} /> 由目前賽季一鍵升降班開新期
              </button>
            </div>

            <div className="text-xs text-slate-500 font-medium">
              預計建立 <span className="font-bold text-[#0B1B3A] tabular-nums">{validDraftBoxes.length}</span> 個組別 · 共{' '}
              <span className="font-bold text-[#0B1B3A] tabular-nums">{totalMatchesToCreate}</span> 場單循環對戰
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-6">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">新賽期名稱 *</label>
              <input
                type="text"
                required
                value={cycleName}
                onChange={(e) => setCycleName(e.target.value)}
                placeholder="例如：2026年2月 校隊升降級 Box League"
                className="w-full px-3.5 py-2 bg-white border border-slate-300/90 rounded-xl text-sm font-medium text-slate-800 outline-none focus:border-[#0B1B3A]"
              />
            </div>

            {mode === 'seed' ? (
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">每 Box 人數</label>
                <select
                  value={boxSize}
                  onChange={(e) => setBoxSize(Number(e.target.value))}
                  className="w-full px-3 py-2 bg-white border border-slate-300/90 rounded-xl text-sm font-medium text-slate-800 outline-none focus:border-[#0B1B3A]"
                >
                  <option value={3}>3 人一組</option>
                  <option value={4}>4 人一組 (推薦)</option>
                  <option value={5}>5 人一組</option>
                  <option value={6}>6 人一組</option>
                  <option value={7}>7 人一組</option>
                  <option value={8}>8 人一組</option>
                  <option value={9}>9 人一組</option>
                  <option value={10}>10 人一組 (上限)</option>
                </select>
              </div>
            ) : (
              <div className="sm:col-span-2 flex items-end">
                <div className="w-full px-3 py-2 rounded-xl bg-amber-50 border border-amber-200/80 text-[11px] font-medium text-amber-900 truncate">
                  來源：{selectedTournament}
                </div>
              </div>
            )}

            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">每組升班名額</label>
              <select
                value={promoteCount}
                onChange={(e) => setPromoteCount(Number(e.target.value))}
                className="w-full px-3 py-2 bg-white border border-slate-300/90 rounded-xl text-sm font-medium text-emerald-700 outline-none focus:border-[#0B1B3A]"
              >
                <option value={1}>前 1 名升班</option>
                <option value={2}>前 2 名升班</option>
                <option value={3}>前 3 名升班</option>
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">每組降班名額</label>
              <select
                value={relegateCount}
                onChange={(e) => setRelegateCount(Number(e.target.value))}
                className="w-full px-3 py-2 bg-white border border-slate-300/90 rounded-xl text-sm font-medium text-amber-700 outline-none focus:border-[#0B1B3A]"
              >
                <option value={1}>尾 1 名降班</option>
                <option value={2}>尾 2 名降班</option>
                <option value={3}>尾 3 名降班</option>
              </select>
            </div>
          </div>
        </div>

        {/* 主體內容區 */}
        <div className="flex-1 overflow-y-auto p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* 左側：首期勾選隊員 或 月結補入新隊員 */}
          {mode === 'seed' ? (
            <div className="lg:col-span-5 flex flex-col border border-slate-200/80 rounded-xl overflow-hidden bg-slate-50/40 max-h-[52vh]">
              <div className="p-3.5 bg-white border-b border-slate-200/80 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#0B1B3A] flex items-center gap-1.5">
                    <Users size={14} /> 勾選參賽隊員（已選 {selectedIds.length} 人）
                  </span>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={selectAllVisible}
                      className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold"
                    >
                      全選目前班別
                    </button>
                    <button
                      type="button"
                      onClick={clearSelection}
                      className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-slate-500 text-[11px] font-medium"
                    >
                      清空
                    </button>
                  </div>
                </div>
                <select
                  value={classFilter}
                  onChange={(e) => setClassFilter(e.target.value)}
                  className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-700 outline-none"
                >
                  <option value="ALL">顯示全部訓練班（按 Elo 高至低）</option>
                  {availableClasses.map((cls) => (
                    <option key={cls} value={cls}>{cls}</option>
                  ))}
                </select>
              </div>

              <div className="flex-1 overflow-y-auto divide-y divide-slate-100 p-1.5">
                {visibleRoster.map((s) => {
                  const checked = selectedIds.includes(s.id);
                  return (
                    <label
                      key={s.id}
                      className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg cursor-pointer transition-colors ${
                        checked ? 'bg-white shadow-2xs' : 'hover:bg-white/60'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleStudent(s.id)}
                          className="w-4 h-4 accent-[#0B1B3A] rounded"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-slate-800 truncate">
                            {s.name}{' '}
                            <span className="text-slate-400 font-normal">
                              {s.class ? `(${s.class})` : ''}
                            </span>
                          </p>
                        </div>
                      </div>
                      <span className="text-xs font-mono font-semibold text-[#0B1B3A] tabular-nums shrink-0">
                        {s.points ?? 1000}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="lg:col-span-4 space-y-4">
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2.5">
                <h4 className="text-xs font-bold text-[#0B1B3A]">月結升降班說明</h4>
                <p className="text-xs text-slate-600 leading-relaxed">
                  系統已自動讀取「<span className="font-semibold">{selectedTournament}</span>」各組排名：
                </p>
                <ul className="text-xs text-slate-600 space-y-1.5">
                  <li className="flex items-center gap-1.5">
                    <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                      ▲ 升班
                    </span>
                    每組前 {promoteCount} 名自動晉升上一格 Box
                  </li>
                  <li className="flex items-center gap-1.5">
                    <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                      ▼ 降班
                    </span>
                    每組尾 {relegateCount} 名自動降落下一格 Box
                  </li>
                </ul>
                <p className="text-[11px] text-slate-400 pt-1">
                  你可在右側卡片用 ↑ / ↓ 微調個別隊員（例如因傷請假豁免降班），或於下方補入新參賽隊員。
                </p>
              </div>

              <div className="p-4 rounded-xl bg-white border border-slate-200/80 space-y-2.5">
                <label className="block text-xs font-bold text-[#0B1B3A]">補入新隊員至最底組</label>
                <div className="flex gap-2">
                  <select
                    value={extraStudentId}
                    onChange={(e) => setExtraStudentId(e.target.value)}
                    className="flex-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium outline-none"
                  >
                    <option value="">-- 選擇未入組隊員 --</option>
                    {unassignedStudents.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.class || '-'}) · Elo {s.points ?? 1000}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={!extraStudentId}
                    onClick={handleAddExtraStudentToBottomBox}
                    className="px-3 py-2 rounded-xl bg-[#0B1B3A] text-white text-xs font-semibold disabled:opacity-40"
                  >
                    加入
                  </button>
                </div>
                <button
                  type="button"
                  onClick={handleAddNewEmptyBox}
                  className="w-full py-2 rounded-xl bg-slate-50 hover:bg-slate-100 border border-dashed border-slate-300 text-slate-600 text-xs font-medium flex items-center justify-center gap-1"
                >
                  <Plus size={13} /> 新增一個新 Box（{formatBoxName(draftBoxes.length)}）
                </button>
              </div>
            </div>
          )}

          {/* 右側：各 Box 分組即時預覽與手動升降微調 */}
          <div className={mode === 'seed' ? 'lg:col-span-7 space-y-3' : 'lg:col-span-8 space-y-3'}>
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                分組與對戰預覽（可用箭頭微調組別）
              </h4>
            </div>

            {draftBoxes.length === 0 ? (
              <div className="py-16 text-center text-sm text-slate-400 border border-dashed border-slate-200 rounded-2xl">
                請先在左側勾選至少 3 位參賽隊員以自動產生 Box 分組
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {draftBoxes.map((box, bIdx) => {
                  const matchCount =
                    box.players.length >= 2 ? (box.players.length * (box.players.length - 1)) / 2 : 0;
                  const upBoxFull = bIdx > 0 && (draftBoxes[bIdx - 1]?.players?.length || 0) >= MAX_BOX_SIZE;
                  const downBoxFull =
                    bIdx < draftBoxes.length - 1 && (draftBoxes[bIdx + 1]?.players?.length || 0) >= MAX_BOX_SIZE;
                  return (
                    <div
                      key={box.groupName}
                      className="rounded-xl border border-slate-200/90 bg-white overflow-hidden shadow-2xs"
                    >
                      <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200/80 flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="px-2 py-0.5 rounded-md bg-[#0B1B3A] text-[#F3D98B] text-xs font-bold">
                            {formatBoxName(bIdx)}
                          </span>
                          <span className="text-[11px] font-medium text-slate-500 tabular-nums">
                            {box.players.length} 人 · {matchCount} 場
                          </span>
                        </div>
                        {box.players.length >= MAX_BOX_SIZE && (
                          <span className="text-[10px] font-semibold text-slate-500 bg-slate-200/70 px-2 py-0.5 rounded-full">
                            已滿 {MAX_BOX_SIZE} 人
                          </span>
                        )}
                      </div>

                      <div className="divide-y divide-slate-100 p-1.5">
                        {box.players.length === 0 ? (
                          <p className="py-4 text-center text-xs text-slate-400">空組別（少於 2 人將自動略過）</p>
                        ) : (
                          box.players.map((p, pIdx) => (
                            <div
                              key={p.id}
                              className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg hover:bg-slate-50"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="w-5 h-5 rounded-full bg-slate-100 text-slate-500 text-[10px] font-bold flex items-center justify-center shrink-0 tabular-nums">
                                  {pIdx + 1}
                                </span>
                                <span className="text-xs font-semibold text-slate-800 truncate">{p.name}</span>
                                {p.movement === 'promoted' && (
                                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold shrink-0">
                                    <ArrowUp size={10} /> 升班
                                  </span>
                                )}
                                {p.movement === 'relegated' && (
                                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200 text-[10px] font-bold shrink-0">
                                    <ArrowDown size={10} /> 降班
                                  </span>
                                )}
                                {p.movement === 'stayed' && (
                                  <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 text-[10px] font-medium shrink-0">
                                    <Minus size={9} className="mr-0.5" /> 留組
                                  </span>
                                )}
                                {p.movement === 'new' && (
                                  <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 text-[10px] font-bold shrink-0">
                                    新加入
                                  </span>
                                )}
                              </div>

                              <div className="flex items-center gap-0.5 shrink-0">
                                <button
                                  type="button"
                                  disabled={bIdx === 0 || upBoxFull}
                                  onClick={() => movePlayerBetweenBoxes(bIdx, p.id, -1)}
                                  className="p-1 rounded text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 disabled:opacity-25"
                                  title={upBoxFull ? `上一格 Box 已達 ${MAX_BOX_SIZE} 人上限` : '調升至上一格 Box'}
                                >
                                  <ArrowUp size={13} />
                                </button>
                                <button
                                  type="button"
                                  disabled={bIdx === draftBoxes.length - 1 || downBoxFull}
                                  onClick={() => movePlayerBetweenBoxes(bIdx, p.id, 1)}
                                  className="p-1 rounded text-slate-400 hover:text-amber-600 hover:bg-amber-50 disabled:opacity-25"
                                  title={downBoxFull ? `下一格 Box 已達 ${MAX_BOX_SIZE} 人上限` : '調降至下一格 Box'}
                                >
                                  <ArrowDown size={13} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => removePlayerFromDraft(bIdx, p.id)}
                                  className="p-1 rounded text-slate-300 hover:text-rose-600 hover:bg-rose-50"
                                  title="從本期移除"
                                >
                                  <Trash2 size={12} />
                                </button>
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* 底部確認操作列 */}
        <div className="px-6 py-4 bg-slate-50 border-t border-slate-200/80 flex items-center justify-end gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl bg-white border border-slate-200 text-slate-700 text-sm font-medium hover:bg-slate-100 transition-colors"
          >
            取消
          </button>
          <button
            type="submit"
            disabled={isSaving || validDraftBoxes.length === 0 || !cycleName.trim()}
            className="px-5 py-2.5 rounded-xl bg-[#0B1B3A] hover:bg-[#132954] text-white text-sm font-semibold shadow-xs disabled:opacity-50 flex items-center gap-2 transition-colors"
          >
            {isSaving ? (
              <Loader2 size={15} className="animate-spin text-[#F3D98B]" />
            ) : (
              <CheckCircle2 size={15} className="text-[#F3D98B]" />
            )}
            {mode === 'rollover'
              ? `確認升降班並建立新賽期（${totalMatchesToCreate} 場）`
              : `確認建立 Box League（${totalMatchesToCreate} 場）`}
          </button>
        </div>
      </form>
    </div>
  );
}
