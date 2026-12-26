// src/components/SchoolYearPromotionModal.jsx — 小學年度升班與小六畢業升校友精靈
import React, { useState, useMemo } from 'react';
import {
  X, GraduationCap, ArrowRight, Upload, AlertTriangle, CheckCircle2, Loader2, Sparkles
} from 'lucide-react';
import { collection, doc, writeBatch, serverTimestamp } from 'firebase/firestore';
import TemplateDownloader from './TemplateDownloader';
import { useFeedback } from '../context/FeedbackContext';
import { readCSVFile } from '../utils/helpers';
import { buildPromotionPlan, parseReStreamingOverrides } from '../features/promotion/model';
import { buildLoginDirectoryKey } from '../features/accounts/utils';

export default function SchoolYearPromotionModal({
  students = [],
  importEncoding = 'AUTO',
  db,
  appId,
  onClose,
}) {
  const { toast, confirmDialog } = useFeedback();
  const [graduationYear, setGraduationYear] = useState(String(new Date().getFullYear()));
  const [overrides, setOverrides] = useState({});
  const [clearTrainingClasses, setClearTrainingClasses] = useState(false);
  const [isExecuting, setIsExecuting] = useState(false);

  const plan = useMemo(
    () => buildPromotionPlan(students, { graduationYear, overrides }),
    [students, graduationYear, overrides]
  );

  const updateOverride = (studentId, patch) => {
    setOverrides((prev) => ({
      ...prev,
      [studentId]: { ...(prev[studentId] || {}), ...patch },
    }));
  };

  const handleImportReStreamingCsv = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await readCSVFile(file, importEncoding);
      const { overrides: csvOverrides, matchedCount, unmatchedNames } = parseReStreamingOverrides(text, students);
      if (matchedCount === 0) {
        toast.warning('未能比對到任何隊員，請確認 CSV 格式為：姓名,舊班別,新班別,新班號');
        return;
      }
      setOverrides((prev) => ({ ...prev, ...csvOverrides }));
      toast.success(
        `已套用 ${matchedCount} 位隊員的分班對照！` +
          (unmatchedNames.length > 0 ? `（另有 ${unmatchedNames.length} 筆未比對到）` : '')
      );
    } catch (err) {
      console.error('Re-streaming CSV failed:', err);
      toast.error('讀取分班對照 CSV 失敗');
    } finally {
      e.target.value = '';
    }
  };

  const handleExecutePromotion = async () => {
    const { promotingCount, graduatingCount } = plan.summary;
    if (promotingCount === 0 && graduatingCount === 0) {
      toast.info('目前沒有需要升班或畢業的隊員。');
      return;
    }

    const confirmed = await confirmDialog({
      title: '確認執行年度升班與畢業結算',
      message:
        `即將執行：\n` +
        `• ${promotingCount} 位 P1–P5 隊員升班更新班別\n` +
        `• ${graduatingCount} 位小六畢業生移入「傳奇校友錄 (${graduationYear})」並自現役名單移除\n` +
        (clearTrainingClasses ? `• 清空所有隊員的舊訓練班編組，準備新學年重新編班\n` : '') +
        `\n此操作會直接寫入資料庫，建議先於「歷年賽季」封存上年度數據。確定繼續嗎？`,
      confirmText: '確認執行升班',
      danger: true,
    });
    if (!confirmed) return;

    setIsExecuting(true);
    try {
      const studentsCol = collection(db, 'artifacts', appId, 'public', 'data', 'students');
      const alumniCol = collection(db, 'artifacts', appId, 'public', 'data', 'alumni');
      const loginDirCol = collection(db, 'artifacts', appId, 'public', 'data', 'login_directory');
      const ops = [];

      plan.items.forEach((item) => {
        if (item.action === 'promote') {
          const updatePayload = {
            class: item.nextClass,
            classNo: item.nextClassNo,
            lastUpdated: serverTimestamp(),
          };
          if (clearTrainingClasses) {
            updatePayload.squashClass = '';
          }
          const dirKey = buildLoginDirectoryKey(item.nextClass, item.nextClassNo);
          const existingAuthEmail = String(item.student.authEmail || '').trim().toLowerCase();
          ops.push((batch) => {
            batch.update(doc(studentsCol, item.student.id), updatePayload);
            // 同步更新升班登入對照表，確保新學年輸入新班別學號仍可直接登入舊 Firebase Auth 帳號
            if (dirKey && existingAuthEmail) {
              batch.set(
                doc(loginDirCol, dirKey),
                {
                  authEmail: existingAuthEmail,
                  studentId: item.student.id,
                  updatedAt: serverTimestamp(),
                },
                { merge: true }
              );
            }
          });
        } else if (item.action === 'graduate') {
          ops.push((batch) => {
            batch.set(doc(alumniCol), {
              name: item.student.name,
              graduationYear: item.graduationYear,
              achievement: item.alumniAchievement,
              lastClass: item.currentClass,
              peakPoints: Number(item.student.totalPoints ?? item.student.points) || 0,
              createdAt: serverTimestamp(),
            });
            batch.delete(doc(studentsCol, item.student.id));
          });
        }
      });

      const CHUNK_SIZE = 350;
      for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
        const batch = writeBatch(db);
        ops.slice(i, i + CHUNK_SIZE).forEach((op) => op(batch));
        await batch.commit();
      }

      toast.success(`年度升班完成！已升班 ${promotingCount} 人、畢業轉入校友錄 ${graduatingCount} 人。`);
      onClose();
    } catch (err) {
      console.error('School year promotion failed:', err);
      toast.error('升班執行失敗，請檢查網路與權限設定。');
    } finally {
      setIsExecuting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[280] bg-slate-900/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-3xl w-full max-w-5xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden font-bold"
      >
        {/* Header */}
        <div className="p-5 sm:p-6 bg-gradient-to-r from-indigo-600 to-blue-600 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-white/15 rounded-2xl">
              <GraduationCap size={26} />
            </div>
            <div>
              <h3 className="text-xl sm:text-2xl font-black">小學年度升班與畢業精靈</h3>
              <p className="text-xs text-blue-100 mt-0.5">
                自動將 P1–P5 升班、P6 畢業生轉入「榮譽殿堂 — 傳奇校友」，並支援重新分班 CSV 對照
              </p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 rounded-full bg-white/15 hover:bg-white/25 transition-colors">
            <X size={20} />
          </button>
        </div>

        {/* Summary & Controls */}
        <div className="p-4 sm:p-5 bg-slate-50 border-b space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-white p-3.5 rounded-2xl border border-slate-200/70">
              <p className="text-[11px] text-slate-400">將升班 (P1–P5)</p>
              <p className="text-2xl font-black text-blue-600">{plan.summary.promotingCount}</p>
            </div>
            <div className="bg-white p-3.5 rounded-2xl border border-slate-200/70">
              <p className="text-[11px] text-slate-400">小六畢業 → 校友</p>
              <p className="text-2xl font-black text-amber-600">{plan.summary.graduatingCount}</p>
            </div>
            <div className="bg-white p-3.5 rounded-2xl border border-slate-200/70">
              <p className="text-[11px] text-slate-400">維持原班</p>
              <p className="text-2xl font-black text-slate-600">{plan.summary.retainingCount}</p>
            </div>
            <div className="bg-white p-3.5 rounded-2xl border border-slate-200/70">
              <p className="text-[11px] text-slate-400">畢業年份</p>
              <input
                type="text"
                value={graduationYear}
                onChange={(e) => setGraduationYear(e.target.value)}
                className="w-full text-xl font-black text-slate-800 bg-transparent outline-none border-b border-dashed border-slate-300 focus:border-blue-500"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={clearTrainingClasses}
                onChange={(e) => setClearTrainingClasses(e.target.checked)}
                className="rounded text-blue-600"
              />
              升班後一併清空舊「壁球訓練班」標籤（方便新學年重新編班）
            </label>

            <div className="flex flex-wrap items-center gap-2">
              <TemplateDownloader type="promotion" />
              <label className="px-4 py-2.5 bg-slate-800 text-white rounded-xl text-xs font-black hover:bg-slate-700 cursor-pointer flex items-center gap-1.5">
                <Upload size={15} /> 匯入重新分班 CSV
                <input type="file" accept=".csv" className="hidden" onChange={handleImportReStreamingCsv} />
              </label>
            </div>
          </div>

          {plan.summary.authAttentionCount > 0 && (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-2xl flex items-start gap-2.5 text-xs text-amber-800">
              <AlertTriangle size={16} className="shrink-0 mt-0.5 text-amber-600" />
              <span>
                有 <strong>{plan.summary.authAttentionCount}</strong> 位升班學生已綁定登入帳號（如 `3a05@bcklas.squash`）。升班只會更新班別顯示，原有的登入電郵會維持有效，確保學生不會被登出；如需更換新班別登入帳號，請於隊員資料重新建立。
              </span>
            </div>
          )}
        </div>

        {/* Preview Table */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5">
          <div className="overflow-x-auto rounded-2xl border border-slate-100">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="p-3">隊員姓名</th>
                  <th className="p-3">目前班別</th>
                  <th className="p-3">處理方式</th>
                  <th className="p-3">新班別 / 畢業去向</th>
                  <th className="p-3">新班號</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {plan.items.map((item) => (
                  <tr key={item.student.id} className="hover:bg-slate-50">
                    <td className="p-3 font-black text-slate-800">{item.student.name}</td>
                    <td className="p-3 font-mono text-slate-500">
                      {item.currentClass} ({item.currentClassNo || '-'})
                    </td>
                    <td className="p-3">
                      <select
                        value={item.action}
                        onChange={(e) => updateOverride(item.student.id, { action: e.target.value })}
                        className={`px-2.5 py-1.5 rounded-xl text-xs font-black border outline-none ${
                          item.action === 'graduate'
                            ? 'bg-amber-50 text-amber-700 border-amber-200'
                            : item.action === 'promote'
                            ? 'bg-blue-50 text-blue-700 border-blue-200'
                            : 'bg-slate-100 text-slate-600 border-slate-200'
                        }`}
                      >
                        <option value="promote">升班</option>
                        <option value="graduate">畢業 → 校友</option>
                        <option value="retain">維持原班</option>
                      </select>
                    </td>
                    <td className="p-3">
                      {item.action === 'graduate' ? (
                        <span className="inline-flex items-center gap-1 text-amber-700 font-black text-xs">
                          <Sparkles size={14} /> 轉入 {item.graduationYear} 校友錄
                        </span>
                      ) : (
                        <div className="flex items-center gap-1.5">
                          <ArrowRight size={13} className="text-slate-300" />
                          <input
                            type="text"
                            value={item.nextClass}
                            onChange={(e) => updateOverride(item.student.id, { nextClass: e.target.value })}
                            className="w-20 px-2.5 py-1 bg-slate-50 border border-slate-200 rounded-lg font-mono font-black text-slate-800"
                          />
                        </div>
                      )}
                    </td>
                    <td className="p-3">
                      {item.action === 'graduate' ? (
                        <span className="text-slate-300">-</span>
                      ) : (
                        <input
                          type="text"
                          value={item.nextClassNo}
                          onChange={(e) => updateOverride(item.student.id, { nextClassNo: e.target.value })}
                          className="w-16 px-2.5 py-1 bg-slate-50 border border-slate-200 rounded-lg font-mono font-bold text-slate-700"
                        />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 sm:p-5 border-t bg-slate-50 flex items-center justify-between gap-3">
          <span className="text-xs text-slate-400">所有欄位皆可於上方預覽表直接微調</span>
          <div className="flex gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-3 rounded-xl bg-white border border-slate-200 text-slate-600 text-sm font-black hover:bg-slate-100"
            >
              取消
            </button>
            <button
              type="button"
              onClick={handleExecutePromotion}
              disabled={isExecuting}
              className="px-6 py-3 rounded-xl bg-indigo-600 text-white text-sm font-black hover:bg-indigo-700 flex items-center gap-2 shadow-lg disabled:opacity-50"
            >
              {isExecuting ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}
              確認執行年度升班
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
