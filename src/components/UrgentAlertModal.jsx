// src/components/UrgentAlertModal.jsx — 教練一鍵暴雨／颱風／改期緊急推播中心

import React, { useState } from 'react';
import {
  X, Megaphone, CloudRain, Wind, CalendarClock, Trophy, Send,
  Loader2, Copy, Check, Trash2, CheckCircle2, Layers
} from 'lucide-react';
import { collection, addDoc, doc, updateDoc, deleteDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '../firebase';
import { useFeedback } from '../context/FeedbackContext';
import { ALERT_PRESETS, formatAlertWhatsAppText, isAlertActive } from '../features/alerts/model';

const PRESET_ICONS = {
  black_rain: CloudRain,
  typhoon_t8: Wind,
  reschedule: CalendarClock,
  match_call: Trophy,
};

export default function UrgentAlertModal({
  onClose,
  appId,
  availableClasses = [],
  allAlerts = [],
}) {
  const { toast } = useFeedback();

  const [selectedPresetId, setSelectedPresetId] = useState('black_rain');
  const [title, setTitle] = useState(ALERT_PRESETS[0].title);
  const [message, setMessage] = useState(ALERT_PRESETS[0].message);
  const [severity, setSeverity] = useState(ALERT_PRESETS[0].severity);
  const [targetClass, setTargetClass] = useState('ALL');
  const [durationHours, setDurationHours] = useState(ALERT_PRESETS[0].durationHours);
  const [targetUrl, setTargetUrl] = useState(ALERT_PRESETS[0].targetUrl);
  const [isSending, setIsSending] = useState(false);
  const [copiedId, setCopiedId] = useState(null);

  const applyPreset = (preset) => {
    setSelectedPresetId(preset.id);
    setTitle(preset.title);
    setMessage(preset.message);
    setSeverity(preset.severity);
    setDurationHours(preset.durationHours);
    setTargetUrl(preset.targetUrl);
  };

  const handleBroadcast = async (e) => {
    e.preventDefault();
    if (!title.trim() || !message.trim()) {
      toast.warning('請輸入通知標題與詳細內容！');
      return;
    }

    setIsSending(true);
    try {
      const nowMs = Date.now();
      const expiresAt = nowMs + Number(durationHours || 24) * 3600 * 1000;
      await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'urgent_alerts'), {
        title: title.trim(),
        message: message.trim(),
        severity,
        targetClass,
        targetUrl,
        active: true,
        createdAtMs: nowMs,
        expiresAt,
        createdAt: serverTimestamp(),
      });
      toast.success('緊急推播已立即發送至所有線上與已開啟通知的學員裝置！');
    } catch (err) {
      console.error('Broadcast alert failed:', err);
      toast.error(`發送失敗：${err?.message || '請檢查網絡連線'}`);
    } finally {
      setIsSending(false);
    }
  };

  const handleDeactivate = async (alertId) => {
    try {
      await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'urgent_alerts', alertId), {
        active: false,
      });
      toast.success('已解除該則緊急置頂警報。');
    } catch {
      toast.error('解除失敗，請稍後再試。');
    }
  };

  const handleDelete = async (alertId) => {
    try {
      await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'urgent_alerts', alertId));
      toast.success('已刪除推播紀錄。');
    } catch {
      toast.error('刪除失敗。');
    }
  };

  const handleCopyWhatsApp = async (alertObj, idKey) => {
    try {
      await navigator.clipboard.writeText(formatAlertWhatsAppText(alertObj));
      setCopiedId(idKey);
      toast.success('已複製 WhatsApp 群組通告文字！');
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      toast.error('複製失敗，請手動選取文字。');
    }
  };

  const activeList = allAlerts.filter((a) => isAlertActive(a));

  return (
    <div
      className="fixed inset-0 z-[400] bg-slate-900/75 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-3xl w-full max-w-2xl max-h-[90vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-5 border-b border-slate-100 bg-slate-50/80 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-rose-600 text-white flex items-center justify-center shadow-sm shrink-0">
              <Megaphone size={20} />
            </div>
            <div>
              <h3 className="text-lg font-black text-slate-900">暴雨／改期緊急推播中心</h3>
              <p className="text-xs font-medium text-slate-500">
                一鍵置頂全站緊急橫幅並觸發 PWA 手機系統通知，同步支援 WhatsApp 複製
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-800 hover:bg-slate-200 rounded-xl transition-colors"
          >
            <X size={20} />
          </button>
        </div>

        <div className="p-6 overflow-y-auto flex-1 space-y-6">
          {/* 4 大預設場景模板 */}
          <div>
            <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block mb-2">
              快速套用緊急模板
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {ALERT_PRESETS.map((preset) => {
                const Icon = PRESET_ICONS[preset.id] || Megaphone;
                const active = selectedPresetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyPreset(preset)}
                    className={`p-3 rounded-xl border text-left transition-all flex flex-col gap-1.5 ${
                      active
                        ? preset.severity === 'critical'
                          ? 'bg-rose-50 border-rose-400 text-rose-800 shadow-xs'
                          : preset.severity === 'warning'
                          ? 'bg-amber-50 border-amber-400 text-amber-800 shadow-xs'
                          : 'bg-blue-50 border-blue-400 text-blue-800 shadow-xs'
                        : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <Icon size={16} />
                    <span className="text-xs font-black leading-tight">{preset.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 編輯表單 */}
          <form onSubmit={handleBroadcast} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="text-[11px] font-bold text-slate-500 block mb-1">推播對象</label>
                <div className="relative">
                  <Layers size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <select
                    value={targetClass}
                    onChange={(e) => setTargetClass(e.target.value)}
                    className="w-full pl-8 pr-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 outline-none focus:border-blue-500"
                  >
                    <option value="ALL">全體隊員與家長</option>
                    {availableClasses.map((cls) => (
                      <option key={cls} value={cls}>{cls}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-500 block mb-1">緊急層級</label>
                <select
                  value={severity}
                  onChange={(e) => setSeverity(e.target.value)}
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 outline-none focus:border-blue-500"
                >
                  <option value="critical">緊急停課（紅色橫幅）</option>
                  <option value="warning">改期異動（琥珀橫幅）</option>
                  <option value="info">一般急報（藍色橫幅）</option>
                </select>
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-500 block mb-1">置頂有效時長</label>
                <select
                  value={durationHours}
                  onChange={(e) => setDurationHours(Number(e.target.value))}
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 outline-none focus:border-blue-500"
                >
                  <option value={6}>6 小時後自動解除</option>
                  <option value={12}>12 小時後自動解除</option>
                  <option value={24}>24 小時後自動解除</option>
                  <option value={48}>48 小時後自動解除</option>
                </select>
              </div>
            </div>

            <div>
              <label className="text-[11px] font-bold text-slate-500 block mb-1">通知標題 *</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold text-slate-900 outline-none focus:border-blue-500 focus:bg-white"
              />
            </div>

            <div>
              <label className="text-[11px] font-bold text-slate-500 block mb-1">詳細說明 *</label>
              <textarea
                rows={3}
                required
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium text-slate-800 outline-none focus:border-blue-500 focus:bg-white resize-none"
              />
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => handleCopyWhatsApp({ title, message, severity, targetClass }, 'draft')}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-black transition-colors"
              >
                {copiedId === 'draft' ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
                複製 WhatsApp 文字
              </button>
              <button
                type="submit"
                disabled={isSending}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black shadow-sm transition-colors disabled:opacity-50"
              >
                {isSending ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
                立即推播至全隊
              </button>
            </div>
          </form>

          {/* 目前生效中的緊急廣播 */}
          <div className="border-t border-slate-100 pt-5 space-y-3">
            <h4 className="text-xs font-black text-slate-700 uppercase tracking-wider">
              生效中的緊急廣播（{activeList.length}）
            </h4>
            {activeList.length === 0 ? (
              <p className="text-xs text-slate-400 font-medium bg-slate-50 rounded-xl p-4 text-center">
                目前沒有進行中的緊急廣播。
              </p>
            ) : (
              <div className="space-y-2.5">
                {activeList.map((a) => (
                  <div
                    key={a.id}
                    className={`p-3.5 rounded-2xl border flex items-start justify-between gap-3 ${
                      a.severity === 'critical'
                        ? 'bg-rose-50/70 border-rose-200'
                        : a.severity === 'warning'
                        ? 'bg-amber-50/70 border-amber-200'
                        : 'bg-blue-50/70 border-blue-200'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-black text-slate-900">{a.title}</span>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white/80 text-slate-600 border border-slate-200">
                          {a.targetClass === 'ALL' ? '全隊' : a.targetClass}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 mt-1 leading-relaxed">{a.message}</p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleCopyWhatsApp(a, a.id)}
                        className="p-2 rounded-lg bg-white/80 hover:bg-white text-slate-600 border border-slate-200"
                        title="複製 WhatsApp 文字"
                      >
                        {copiedId === a.id ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeactivate(a.id)}
                        className="p-2 rounded-lg bg-white/80 hover:bg-emerald-50 text-emerald-700 border border-slate-200"
                        title="解除置頂警報"
                      >
                        <CheckCircle2 size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(a.id)}
                        className="p-2 rounded-lg bg-white/80 hover:bg-rose-100 text-rose-600 border border-slate-200"
                        title="刪除紀錄"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
