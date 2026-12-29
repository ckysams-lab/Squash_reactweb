// src/features/friendly/components/InterSchoolFriendlyTab.jsx — 校際友誼賽管理、即時記分與免登入公開直播分享中心
import React, { useEffect, useState } from 'react';
import {
  collection, addDoc, doc, updateDoc, deleteDoc, onSnapshot, serverTimestamp
} from 'firebase/firestore';
import {
  Plus, Link2, Copy, ExternalLink, Trash2, Radio, Trophy, Calendar, MapPin, Loader2, Save, X, Handshake
} from 'lucide-react';
import {
  createEmptyFriendlyRubbers,
  computeFriendlyTieSummary,
  buildFriendlyPublicUrl,
  buildFriendlyWhatsAppMessage,
} from '../model';
import { getHkTodayStr } from '../../../utils/helpers';
import { useFeedback } from '../../../context/FeedbackContext';

export function InterSchoolFriendlyTab({
  db,
  appId,
  role,
  students = [],
  schoolLogo = null,
  homeSchoolName = '正覺壁球',
}) {
  const { toast, confirmDialog } = useFeedback();

  const [friendlies, setFriendlies] = useState([]);
  const [selectedId, setSelectedId] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const [form, setForm] = useState({
    title: '2026 校際壁球友誼賽',
    homeSchool: homeSchoolName || '正覺壁球',
    awaySchool: '',
    date: getHkTodayStr(),
    time: '15:30',
    venue: '學校壁球場',
    rubberCount: 5,
  });

  useEffect(() => {
    if (!db || !appId) return undefined;
    const colRef = collection(db, 'artifacts', appId, 'public', 'data', 'inter_school_friendlies');
    const unsub = onSnapshot(
      colRef,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
        setFriendlies(list);
        setSelectedId((prev) => (prev && list.some((m) => m.id === prev) ? prev : list[0]?.id || ''));
      },
      (err) => console.warn('inter_school_friendlies listener error:', err?.message || err)
    );
    return () => unsub();
  }, [db, appId]);

  const activeMatch = friendlies.find((m) => m.id === selectedId) || friendlies[0] || null;

  const handleCreateFriendly = async (e) => {
    e.preventDefault();
    if (!form.awaySchool.trim()) {
      toast.warning('請輸入友校名稱！');
      return;
    }
    setIsSaving(true);
    try {
      const ref = await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'inter_school_friendlies'), {
        title: form.title.trim() || '校際壁球友誼賽',
        homeSchool: form.homeSchool.trim() || '正覺壁球',
        awaySchool: form.awaySchool.trim(),
        homeLogo: schoolLogo || '',
        date: form.date || getHkTodayStr(),
        time: form.time || '15:30',
        venue: form.venue.trim() || '學校壁球場',
        rubbers: createEmptyFriendlyRubbers(form.rubberCount),
        createdAtMs: Date.now(),
        createdAt: serverTimestamp(),
      });
      setSelectedId(ref.id);
      setShowCreateModal(false);
      setForm((prev) => ({ ...prev, awaySchool: '' }));
      toast.success('🤝 校際友誼賽已建立！可即時複製「免登入公開直播連結」發給對手學校及家長。');
    } catch (err) {
      console.error('Create friendly match failed:', err);
      toast.error('建立失敗，請檢查網絡連線。');
    } finally {
      setIsSaving(false);
    }
  };

  const handleUpdateRubber = async (rubberIndex, patch) => {
    if (!activeMatch || role !== 'admin') return;
    const nextRubbers = (activeMatch.rubbers || []).map((r, idx) =>
      idx === rubberIndex ? { ...r, ...patch } : r
    );
    try {
      await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'inter_school_friendlies', activeMatch.id), {
        rubbers: nextRubbers,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      console.error('Update rubber failed:', err);
      toast.error('更新比數失敗，請稍後再試。');
    }
  };

  const handleDeleteFriendly = async (match) => {
    const ok = await confirmDialog({
      title: '刪除校際友誼賽',
      message: `確定要刪除「${match.homeSchool} vs ${match.awaySchool}」的賽果與公開直播頁嗎？`,
      confirmText: '確定刪除',
      danger: true,
    });
    if (!ok) return;
    try {
      await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'inter_school_friendlies', match.id));
      toast.success('已刪除該場校際友誼賽。');
    } catch {
      toast.error('刪除失敗。');
    }
  };

  const handleCopyText = async (text, msg) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(msg);
    } catch {
      toast.error('複製失敗，請檢查瀏覽器權限。');
    }
  };

  const sortedStudents = [...(students || [])].sort(
    (a, b) => (Number(b.totalPoints ?? b.points) || 0) - (Number(a.totalPoints ?? a.points) || 0)
  );

  return (
    <div className="space-y-6">
      {/* 頂部總覽與發起按鈕 */}
      <div className="bg-white rounded-3xl border border-slate-200/80 p-5 sm:p-6 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
            <Handshake size={22} />
          </div>
          <div>
            <h3 className="text-lg font-black text-slate-900">校際友誼賽 ＆ 免登入公開直播中心</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              發起校際對抗賽後產生專屬公開連結：對手學校領隊與雙方家長無需登入即可即時睇比分、下載官方雙校戰報海報！
            </p>
          </div>
        </div>
        {role === 'admin' && (
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="px-5 py-3 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black flex items-center justify-center gap-1.5 shadow-md shrink-0"
          >
            <Plus size={15} /> 發起校際友誼賽
          </button>
        )}
      </div>

      {friendlies.length === 0 ? (
        <div className="bg-white rounded-3xl border border-dashed border-slate-200 p-14 text-center space-y-3">
          <Trophy size={40} className="mx-auto text-slate-300" />
          <div className="text-sm font-black text-slate-500">暫未建立校際友誼賽</div>
          <p className="text-xs text-slate-400">
            按右上角「發起校際友誼賽」，30 秒即可建立 3 / 5 / 7 場單打對抗賽與免登入公開直播頁！
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {/* 場次選擇膠囊列 */}
          <div className="flex flex-wrap gap-2">
            {friendlies.map((m) => {
              const sum = computeFriendlyTieSummary(m.rubbers || []);
              const selected = activeMatch?.id === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setSelectedId(m.id)}
                  className={`px-4 py-2.5 rounded-2xl text-xs font-black border transition-all flex items-center gap-2 ${
                    selected
                      ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
                      : 'bg-white text-slate-600 border-slate-200 hover:border-indigo-300'
                  }`}
                >
                  {sum.overallStatus === 'live' && <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse" />}
                  <span>
                    {m.homeSchool} {sum.homeWins}-{sum.awayWins} {m.awaySchool}
                  </span>
                  <span className="text-[10px] opacity-60">{m.date}</span>
                </button>
              );
            })}
          </div>

          {/* 選中場次即時操作與記分台 */}
          {activeMatch && (() => {
            const summary = computeFriendlyTieSummary(activeMatch.rubbers || []);
            const publicUrl = buildFriendlyPublicUrl(activeMatch.id);
            return (
              <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden">
                {/* 雙校計分板橫幅 */}
                <div className="p-5 sm:p-6 bg-slate-950 text-white space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-bold text-slate-400">
                      <Calendar size={13} className="text-blue-400" /> {activeMatch.date} {activeMatch.time}
                      <span>·</span>
                      <MapPin size={13} className="text-amber-400" /> {activeMatch.venue}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleCopyText(publicUrl, '已複製免登入公開直播連結！可直接傳給對手學校與家長。')}
                        className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-black flex items-center gap-1"
                      >
                        <Link2 size={12} /> 複製公開直播連結
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleCopyText(
                            buildFriendlyWhatsAppMessage(activeMatch, publicUrl),
                            '已複製 WhatsApp 觀賽邀請與即時戰報！'
                          )
                        }
                        className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-black flex items-center gap-1"
                      >
                        <Copy size={12} /> WhatsApp 戰報
                      </button>
                      <a
                        href={`/friendly/${activeMatch.id}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-[11px] font-black flex items-center gap-1"
                      >
                        <ExternalLink size={12} /> 公開頁／海報
                      </a>
                      {role === 'admin' && (
                        <button
                          type="button"
                          onClick={() => handleDeleteFriendly(activeMatch)}
                          className="p-1.5 rounded-xl text-slate-400 hover:text-rose-400 hover:bg-rose-500/10"
                          title="刪除此校際友誼賽"
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-center gap-6 py-2">
                    <div className="text-right flex-1">
                      <div className="text-base sm:text-xl font-black text-blue-300">{activeMatch.homeSchool}</div>
                      <div className="text-[11px] text-slate-400">主隊</div>
                    </div>
                    <div className="text-3xl sm:text-5xl font-mono font-black tracking-tight tabular-nums">
                      {summary.homeWins} <span className="text-slate-600">:</span> {summary.awayWins}
                    </div>
                    <div className="text-left flex-1">
                      <div className="text-base sm:text-xl font-black text-rose-300">{activeMatch.awaySchool}</div>
                      <div className="text-[11px] text-slate-400">客隊</div>
                    </div>
                  </div>
                </div>

                {/* 逐場單打排陣與即時記分 */}
                <div className="p-5 sm:p-6 space-y-3">
                  {(activeMatch.rubbers || []).map((r, idx) => (
                    <div
                      key={idx}
                      className={`p-4 rounded-2xl border space-y-3 ${
                        r.status === 'live'
                          ? 'bg-rose-50/60 border-rose-200'
                          : r.status === 'completed'
                          ? 'bg-emerald-50/40 border-emerald-200'
                          : 'bg-slate-50 border-slate-200/80'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-black text-slate-800">{r.label || `第 ${idx + 1} 號單打`}</span>
                        {role === 'admin' && (
                          <div className="flex items-center gap-1">
                            {[
                              { id: 'scheduled', label: '待開賽' },
                              { id: 'live', label: '🔴 LIVE' },
                              { id: 'completed', label: '✅ 完賽' },
                            ].map((st) => (
                              <button
                                key={st.id}
                                type="button"
                                onClick={() => handleUpdateRubber(idx, { status: st.id })}
                                className={`px-2.5 py-1 rounded-lg text-[10px] font-black border transition-all ${
                                  r.status === st.id
                                    ? 'bg-slate-900 text-white border-slate-900'
                                    : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-100'
                                }`}
                              >
                                {st.label}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
                        {/* 主隊球員選擇 */}
                        <div className="md:col-span-4">
                          {role === 'admin' ? (
                            <select
                              value={r.homePlayerId || ''}
                              onChange={(e) => {
                                const stu = sortedStudents.find((s) => s.id === e.target.value);
                                handleUpdateRubber(idx, {
                                  homePlayerId: stu?.id || '',
                                  homePlayerName: stu?.name || '',
                                });
                              }}
                              className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold outline-none focus:border-blue-500"
                            >
                              <option value="">-- 選擇主隊出賽隊員 --</option>
                              {sortedStudents.map((s) => (
                                <option key={s.id} value={s.id}>
                                  {s.name} {s.class ? `(${s.class})` : ''}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <div className="text-sm font-black text-slate-800">{r.homePlayerName || '待定'}</div>
                          )}
                        </div>

                        {/* 大局比分即時 +/- */}
                        <div className="md:col-span-4 flex items-center justify-center gap-2">
                          {role === 'admin' && (
                            <button
                              type="button"
                              onClick={() => handleUpdateRubber(idx, { homeGames: Math.max(0, (Number(r.homeGames) || 0) - 1) })}
                              className="w-7 h-7 rounded-lg bg-white border border-slate-200 font-black text-slate-600 hover:bg-slate-100"
                            >
                              -
                            </button>
                          )}
                          <span className="text-xl font-mono font-black text-blue-700 w-7 text-center">{r.homeGames ?? 0}</span>
                          {role === 'admin' && (
                            <button
                              type="button"
                              onClick={() =>
                                handleUpdateRubber(idx, {
                                  homeGames: (Number(r.homeGames) || 0) + 1,
                                  status: r.status === 'scheduled' ? 'live' : r.status,
                                })
                              }
                              className="w-7 h-7 rounded-lg bg-blue-600 text-white font-black hover:bg-blue-700"
                            >
                              +
                            </button>
                          )}
                          <span className="text-slate-400 font-black mx-1">:</span>
                          {role === 'admin' && (
                            <button
                              type="button"
                              onClick={() =>
                                handleUpdateRubber(idx, {
                                  awayGames: (Number(r.awayGames) || 0) + 1,
                                  status: r.status === 'scheduled' ? 'live' : r.status,
                                })
                              }
                              className="w-7 h-7 rounded-lg bg-rose-600 text-white font-black hover:bg-rose-700"
                            >
                              +
                            </button>
                          )}
                          <span className="text-xl font-mono font-black text-rose-600 w-7 text-center">{r.awayGames ?? 0}</span>
                          {role === 'admin' && (
                            <button
                              type="button"
                              onClick={() => handleUpdateRubber(idx, { awayGames: Math.max(0, (Number(r.awayGames) || 0) - 1) })}
                              className="w-7 h-7 rounded-lg bg-white border border-slate-200 font-black text-slate-600 hover:bg-slate-100"
                            >
                              -
                            </button>
                          )}
                        </div>

                        {/* 客隊球員輸入 */}
                        <div className="md:col-span-4">
                          {role === 'admin' ? (
                            <input
                              type="text"
                              defaultValue={r.awayPlayerName || ''}
                              onBlur={(e) => {
                                if (e.target.value !== (r.awayPlayerName || '')) {
                                  handleUpdateRubber(idx, { awayPlayerName: e.target.value.trim() });
                                }
                              }}
                              placeholder="輸入友校選手姓名"
                              className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold outline-none focus:border-rose-500"
                            />
                          ) : (
                            <div className="text-sm font-black text-slate-800">{r.awayPlayerName || '待定'}</div>
                          )}
                        </div>
                      </div>

                      {role === 'admin' && (
                        <input
                          type="text"
                          defaultValue={r.gameScoresStr || ''}
                          onBlur={(e) => {
                            if (e.target.value !== (r.gameScoresStr || '')) {
                              handleUpdateRubber(idx, { gameScoresStr: e.target.value.trim() });
                            }
                          }}
                          placeholder="選填各局細分（例如：11-7, 9-11, 11-5, 11-8）"
                          className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-[11px] font-mono text-slate-600 outline-none focus:border-indigo-400"
                        />
                      )}
                    </div>
                  ))}
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {/* 發起校際友誼賽 Modal */}
      {showCreateModal && (
        <div
          className="fixed inset-0 z-[500] bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowCreateModal(false)}
        >
          <form
            onSubmit={handleCreateFriendly}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-3xl p-6 max-w-md w-full shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-lg font-black text-slate-900 flex items-center gap-2">
                <Handshake size={20} className="text-indigo-600" /> 發起校際友誼賽
              </h3>
              <button type="button" onClick={() => setShowCreateModal(false)} className="p-1.5 rounded-full bg-slate-100 text-slate-500">
                <X size={18} />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="text-xs font-black text-slate-500 block mb-1">賽事名稱</label>
                <input
                  type="text"
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold outline-none focus:border-indigo-500"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-black text-slate-500 block mb-1">我方學校</label>
                  <input
                    type="text"
                    value={form.homeSchool}
                    onChange={(e) => setForm({ ...form, homeSchool: e.target.value })}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold outline-none focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="text-xs font-black text-slate-500 block mb-1">受邀友校名稱 *</label>
                  <input
                    type="text"
                    required
                    value={form.awaySchool}
                    onChange={(e) => setForm({ ...form, awaySchool: e.target.value })}
                    placeholder="例如：拔萃男書院附小"
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold outline-none focus:border-indigo-500"
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="text-xs font-black text-slate-500 block mb-1">日期</label>
                  <input
                    type="date"
                    value={form.date}
                    onChange={(e) => setForm({ ...form, date: e.target.value })}
                    className="w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold outline-none"
                  />
                </div>
                <div>
                  <label className="text-xs font-black text-slate-500 block mb-1">時間</label>
                  <input
                    type="time"
                    value={form.time}
                    onChange={(e) => setForm({ ...form, time: e.target.value })}
                    className="w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold outline-none"
                  />
                </div>
                <div>
                  <label className="text-xs font-black text-slate-500 block mb-1">單打場數</label>
                  <select
                    value={form.rubberCount}
                    onChange={(e) => setForm({ ...form, rubberCount: Number(e.target.value) })}
                    className="w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold outline-none"
                  >
                    <option value={3}>3 場單打</option>
                    <option value={5}>5 場單打</option>
                    <option value={7}>7 場單打</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="text-xs font-black text-slate-500 block mb-1">比賽場地</label>
                <input
                  type="text"
                  value={form.venue}
                  onChange={(e) => setForm({ ...form, venue: e.target.value })}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="px-4 py-2.5 rounded-xl bg-slate-100 text-slate-600 text-xs font-bold"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black flex items-center gap-1.5 disabled:opacity-50"
              >
                {isSaving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                建立並產生直播頁
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
