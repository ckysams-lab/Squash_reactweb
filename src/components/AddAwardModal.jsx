// src/components/AddAwardModal.jsx — 新增／編輯獎項（支援現役隊員勾選、個人/團體切換與榮譽殿堂/動態牆連動）
import React, { useState, useMemo } from 'react';
import { X, ImageIcon, Save, Loader2, Users, User, Trophy, Sparkles, Check } from 'lucide-react';
import { collection, addDoc, doc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { useFeedback } from '../context/FeedbackContext';
import { getHkTodayStr } from '../utils/helpers';
import { uploadMediaDataUrl } from '../utils/mediaUpload';
import { isTeamAwardRecord } from '../features/awards/model';

const QUICK_MAIN_RANKS = ['冠軍', '亞軍', '季軍', '殿軍', '優異獎'];
const QUICK_PLATE_GROUPS = [
  { label: '首圈負方', ranks: ['遺材賽冠軍', '遺材賽亞軍'] },
  { label: '次圈負方', ranks: ['優秀遺材賽冠軍', '優秀遺材賽亞軍'] },
  { label: '第三圈負方', ranks: ['特別遺材賽冠軍', '特別遺材賽亞軍'] },
  { label: '第四圈／八強負方', ranks: ['經典遺材賽冠軍', '經典遺材賽亞軍'] },
];

export default function AddAwardModal({
  onClose,
  db,
  appId,
  compressImage,
  students = [],
  editingAward = null,
}) {
  const { toast } = useFeedback();
  const isEditing = Boolean(editingAward?.id);

  const [isUpdating, setIsUpdating] = useState(false);
  const [awardPhotoPreview, setAwardPhotoPreview] = useState(editingAward?.photoUrl || null);
  const [playerSearch, setPlayerSearch] = useState('');

  const [formData, setFormData] = useState({
    title: editingAward?.title || '',
    studentName: editingAward?.studentName || '',
    date: editingAward?.date || getHkTodayStr(),
    rank: editingAward?.rank || '',
    description: editingAward?.description || '',
    photoUrl: editingAward?.photoUrl || null,
    isTeam: editingAward ? isTeamAwardRecord(editingAward) : false,
    roster: Array.isArray(editingAward?.roster) ? editingAward.roster : [],
  });

  // 新增模式專屬：一鍵連動榮譽殿堂與球隊動態牆
  const [syncToWallOfFame, setSyncToWallOfFame] = useState(!isEditing && false);
  const [syncToSocialFeed, setSyncToSocialFeed] = useState(!isEditing);

  const sortedStudents = useMemo(
    () =>
      [...(students || [])].sort(
        (a, b) => (a.class || '').localeCompare(b.class || '') || Number(a.classNo || 0) - Number(b.classNo || 0)
      ),
    [students]
  );

  const filteredStudents = useMemo(() => {
    const q = playerSearch.trim().toLowerCase();
    if (!q) return sortedStudents;
    return sortedStudents.filter(
      (s) =>
        (s.name || '').toLowerCase().includes(q) ||
        (s.class || '').toLowerCase().includes(q)
    );
  }, [sortedStudents, playerSearch]);

  const toggleRosterMember = (name) => {
    setFormData((prev) => {
      const exists = prev.roster.includes(name);
      const nextRoster = exists ? prev.roster.filter((n) => n !== name) : [...prev.roster, name];
      return { ...prev, roster: nextRoster };
    });
  };

  const handleAwardPhotoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUpdating(true);
    try {
      const compressedUrl = await compressImage(file, 0.72);
      const uploaded = await uploadMediaDataUrl(compressedUrl, {
        folder: 'awards',
        fileName: file.name || 'award-photo',
      });
      setFormData((prev) => ({ ...prev, photoUrl: uploaded.url }));
      setAwardPhotoPreview(uploaded.url);
      toast.success(uploaded.uploaded ? '頒獎相片已上傳至高速雲端 CDN！' : '照片已載入！');
    } catch (err) {
      console.error('Award photo upload failed:', err);
      toast.error('照片上傳或壓縮失敗。');
    } finally {
      setIsUpdating(false);
    }
  };

  const handleSaveAward = async () => {
    const title = formData.title.trim();
    const rank = formData.rank.trim();
    const date = formData.date;
    const studentName =
      formData.studentName.trim() || (formData.isTeam ? 'BCKLAS 壁球校隊' : '');

    if (!title || !studentName || !date || !rank) {
      toast.warning('請填寫所有必填欄位：賽事名稱、名次、獲獎學生／隊伍與日期。');
      return;
    }

    setIsUpdating(true);
    try {
      const payload = {
        title,
        studentName,
        date,
        rank,
        description: formData.description.trim(),
        photoUrl: formData.photoUrl || null,
        isTeam: Boolean(formData.isTeam),
        roster: formData.isTeam ? formData.roster : [],
      };

      if (isEditing) {
        await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'awards', editingAward.id), {
          ...payload,
          updatedAt: serverTimestamp(),
        });
        toast.success('獎項資料已更新！');
      } else {
        await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'awards'), {
          ...payload,
          timestamp: serverTimestamp(),
        });

        const extras = [];
        if (syncToWallOfFame) {
          const yearNum = parseInt(String(date).split('-')[0], 10) || new Date().getFullYear();
          await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'trophies'), {
            year: yearNum,
            tournamentName: title,
            award: rank,
            roster: formData.isTeam && formData.roster.length > 0 ? formData.roster : [studentName],
            createdAt: serverTimestamp(),
          });
          extras.push('榮譽殿堂獎盃櫃');
        }

        if (syncToSocialFeed) {
          const rosterNote =
            formData.isTeam && formData.roster.length > 0
              ? `\n出賽隊員：${formData.roster.join('、')}`
              : '';
          await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'feed_posts'), {
            authorId: 'admin',
            authorName: '校隊教練',
            authorRole: 'admin',
            content: `🏆 喜訊快報！恭喜 ${studentName} 於「${title}」勇奪【${rank}】！${rosterNote}${payload.description ? `\n${payload.description}` : ''}`,
            imageUrl: payload.photoUrl || null,
            likes: [],
            comments: [],
            timestamp: serverTimestamp(),
          });
          extras.push('球隊動態牆');
        }

        toast.success(
          extras.length > 0
            ? `獎項已儲存，並同步至：${extras.join('、')}！`
            : '獎項新增成功！'
        );
      }

      onClose();
    } catch (e) {
      console.error('Failed to save award:', e);
      toast.error('儲存失敗，請檢查網絡連線。');
    } finally {
      setIsUpdating(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[400] bg-slate-950/55 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={() => !isUpdating && onClose()}
    >
      <div
        className="bg-white rounded-2xl border border-slate-200/90 w-full max-w-2xl shadow-2xl relative animate-in fade-in zoom-in-95 flex flex-col max-h-[92vh] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4.5 border-b border-slate-200/80 flex items-center justify-between bg-[#0B1B3A] text-white">
          <div>
            <h3 className="text-lg sm:text-xl font-bold flex items-center gap-2 tracking-tight">
              <Trophy className="text-[#F3D98B]" size={20} />
              {isEditing ? '編輯獎項成就' : '新增輝煌成就'}
            </h3>
            <p className="text-xs text-slate-300 font-normal mt-0.5">
              支援主賽、各級遺材賽與校隊團體獎項，並可一鍵同步動態牆
            </p>
          </div>
          <button
            type="button"
            disabled={isUpdating}
            onClick={onClose}
            aria-label="關閉視窗"
            className="p-2 text-white/70 hover:text-white hover:bg-white/10 rounded-lg transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-5 sm:p-6 overflow-y-auto space-y-5">
          {/* 類型切換：個人單打 / 校隊團體 */}
          <div className="flex bg-slate-100 p-1 rounded-xl border border-slate-200/70">
            <button
              type="button"
              onClick={() => setFormData((prev) => ({ ...prev, isTeam: false }))}
              className={`flex-1 py-2 rounded-lg text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors ${
                !formData.isTeam ? 'bg-white text-[#0B1B3A] shadow-2xs' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <User size={15} /> 個人單打榮譽
            </button>
            <button
              type="button"
              onClick={() => {
                setFormData((prev) => ({
                  ...prev,
                  isTeam: true,
                  studentName: prev.studentName || 'BCKLAS 壁球校隊',
                }));
                if (!isEditing) setSyncToWallOfFame(true);
              }}
              className={`flex-1 py-2 rounded-lg text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors ${
                formData.isTeam ? 'bg-white text-[#0B1B3A] shadow-2xs' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <Users size={15} /> 校隊團體榮譽
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {/* 圖片上傳區 */}
            <div>
              <label className="text-xs font-black text-slate-500 mb-2 block uppercase tracking-wider">得獎照片（可選）</label>
              <div
                className="w-full aspect-[4/3] bg-slate-50 rounded-2xl border-2 border-dashed border-slate-200 flex items-center justify-center text-slate-400 hover:border-blue-500 hover:text-blue-500 transition-all cursor-pointer overflow-hidden relative"
                onClick={() => document.getElementById('awardPhotoInput').click()}
              >
                {awardPhotoPreview ? (
                  <img src={awardPhotoPreview} alt="Award Preview" className="w-full h-full object-cover" />
                ) : (
                  <div className="text-center p-4">
                    <ImageIcon size={36} className="mx-auto" />
                    <p className="text-xs font-bold mt-2">點擊上傳領獎合照</p>
                  </div>
                )}
              </div>
              <input id="awardPhotoInput" type="file" className="hidden" accept="image/*" onChange={handleAwardPhotoUpload} />
              {awardPhotoPreview && (
                <button
                  type="button"
                  onClick={() => {
                    setAwardPhotoPreview(null);
                    setFormData((prev) => ({ ...prev, photoUrl: null }));
                  }}
                  className="text-[11px] text-rose-500 hover:underline mt-1.5"
                >
                  移除照片
                </button>
              )}
            </div>

            {/* 基本欄位 */}
            <div className="space-y-3.5">
              <div>
                <label className="text-xs font-black text-slate-500 block mb-1">賽事／獎項名稱 *</label>
                <input
                  type="text"
                  placeholder="例如：全港學界精英壁球比賽"
                  value={formData.title}
                  onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                  className="w-full bg-slate-50 p-3 rounded-xl outline-none border border-slate-200 focus:border-blue-500 text-sm"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-600 block mb-1">名次 *</label>
                <input
                  type="text"
                  placeholder="例如：男子乙組 冠軍 或 優秀遺材賽冠軍"
                  value={formData.rank}
                  onChange={(e) => setFormData({ ...formData, rank: e.target.value })}
                  className="w-full bg-white px-3.5 py-2.5 rounded-xl outline-none border border-slate-300/90 focus:border-[#0B1B3A] focus:ring-2 focus:ring-[#0B1B3A]/15 text-sm font-medium transition-colors"
                />
                <div className="mt-2 space-y-2">
                  <div>
                    <p className="text-[10px] font-semibold text-slate-400 mb-1">主賽名次</p>
                    <div className="flex flex-wrap gap-1.5">
                      {QUICK_MAIN_RANKS.map((rk) => (
                        <button
                          key={rk}
                          type="button"
                          onClick={() => setFormData((prev) => ({ ...prev, rank: rk }))}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors ${
                            formData.rank === rk
                              ? 'bg-[#0B1B3A] text-white border-[#0B1B3A]'
                              : 'bg-white text-slate-600 border-slate-200 hover:border-[#0B1B3A]/40 hover:text-[#0B1B3A]'
                          }`}
                        >
                          {rk}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="p-2.5 rounded-xl bg-slate-50/90 border border-slate-200/80 space-y-1.5">
                    <p className="text-[10px] font-semibold text-slate-500">本地壁球賽遺材賽（只設冠／亞軍）</p>
                    <div className="space-y-1.5">
                      {QUICK_PLATE_GROUPS.map((group) => (
                        <div key={group.label} className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[10px] text-slate-400 font-medium w-[92px] shrink-0">{group.label}</span>
                          {group.ranks.map((rk) => (
                            <button
                              key={rk}
                              type="button"
                              onClick={() => setFormData((prev) => ({ ...prev, rank: rk }))}
                              className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border transition-colors ${
                                formData.rank === rk
                                  ? 'bg-[#0B1B3A] text-[#F3D98B] border-[#0B1B3A]'
                                  : 'bg-white text-slate-600 border-slate-200 hover:border-[#C9A227] hover:text-[#0B1B3A]'
                              }`}
                            >
                              {rk}
                            </button>
                          ))}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              <div>
                <label className="text-xs font-black text-slate-500 block mb-1">獲獎日期 *</label>
                <input
                  type="date"
                  value={formData.date}
                  onChange={(e) => setFormData({ ...formData, date: e.target.value })}
                  className="w-full bg-slate-50 p-3 rounded-xl outline-none border border-slate-200 focus:border-blue-500 text-sm"
                />
              </div>
            </div>
          </div>

          {/* 獲獎學生 / 隊伍與隊員名單 */}
          <div className="bg-slate-50 p-4 rounded-2xl border border-slate-100 space-y-3">
            <div>
              <label className="text-xs font-black text-slate-600 block mb-1">
                {formData.isTeam ? '獲獎隊伍名稱 *' : '獲獎學生姓名 *（可從下方點選或手動輸入）'}
              </label>
              <input
                type="text"
                placeholder={formData.isTeam ? '例如：BCKLAS 男子甲組校隊' : '選擇下方隊員或直接輸入姓名'}
                value={formData.studentName}
                onChange={(e) => setFormData({ ...formData, studentName: e.target.value })}
                className="w-full bg-white p-3 rounded-xl outline-none border border-slate-200 focus:border-blue-500 text-sm"
              />
            </div>

            {sortedStudents.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-black text-slate-500">
                    {formData.isTeam
                      ? `勾選出賽隊員名單（已選 ${formData.roster.length} 人）`
                      : '快速點選現役隊員'}
                  </span>
                  <input
                    type="text"
                    value={playerSearch}
                    onChange={(e) => setPlayerSearch(e.target.value)}
                    placeholder="篩選姓名或班別..."
                    className="px-3 py-1 bg-white border border-slate-200 rounded-lg text-xs outline-none focus:border-blue-500 w-36 sm:w-44"
                  />
                </div>
                <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto pr-1">
                  {filteredStudents.map((s) => {
                    const active = formData.isTeam
                      ? formData.roster.includes(s.name)
                      : formData.studentName === s.name;
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => {
                          if (formData.isTeam) {
                            toggleRosterMember(s.name);
                          } else {
                            setFormData((prev) => ({ ...prev, studentName: s.name }));
                          }
                        }}
                        className={`px-2.5 py-1 rounded-full text-xs font-black border flex items-center gap-1 transition-all ${
                          active
                            ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                            : 'bg-white text-slate-600 border-slate-200 hover:border-blue-400'
                        }`}
                      >
                        {active && <Check size={11} />}
                        <span className="opacity-70 text-[10px]">{s.class}</span>
                        {s.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* 備註 */}
          <div>
            <label className="text-xs font-black text-slate-500 block mb-1">備註（可選）</label>
            <textarea
              placeholder="可輸入主辦單位、比賽地點、得分亮點等資訊..."
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              className="w-full bg-slate-50 p-3 rounded-xl outline-none border border-slate-200 focus:border-blue-500 h-20 text-sm"
            />
          </div>

          {/* 一鍵雙向連動（僅新增模式） */}
          {!isEditing && (
            <div className="bg-indigo-50/60 border border-indigo-100 rounded-2xl p-4 space-y-2.5">
              <p className="text-xs font-black text-indigo-800 flex items-center gap-1.5">
                <Sparkles size={14} /> 一鍵同步連動（錄入一次、全站更新）
              </p>
              <label className="flex items-center gap-2.5 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={syncToWallOfFame}
                  onChange={(e) => setSyncToWallOfFame(e.target.checked)}
                  className="w-4 h-4 accent-amber-500 rounded"
                />
                <span>同時收藏進「🏆 榮譽殿堂」實體獎盃櫃（推薦校隊團體或重大獎項勾選）</span>
              </label>
              <label className="flex items-center gap-2.5 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={syncToSocialFeed}
                  onChange={(e) => setSyncToSocialFeed(e.target.checked)}
                  className="w-4 h-4 accent-blue-600 rounded"
                />
                <span>同時發佈喜訊貼文至「💬 球隊動態牆」讓全隊點讚祝賀</span>
              </label>
            </div>
          )}
        </div>

        <div className="px-6 py-4 border-t border-slate-200/80 bg-slate-50 flex justify-end gap-2.5">
          <button
            type="button"
            disabled={isUpdating}
            onClick={onClose}
            className="px-4 py-2.5 bg-white border border-slate-200 text-slate-700 rounded-xl font-medium text-sm hover:bg-slate-100 transition-colors"
          >
            取消
          </button>
          <button
            type="button"
            onClick={handleSaveAward}
            disabled={isUpdating}
            className="flex items-center gap-2 px-5 py-2.5 bg-[#0B1B3A] text-white rounded-xl shadow-xs hover:bg-[#132954] transition-colors font-semibold text-sm disabled:opacity-50"
          >
            {isUpdating ? <Loader2 size={15} className="animate-spin text-[#F3D98B]" /> : <Save size={15} className="text-[#F3D98B]" />}
            {isEditing ? '儲存修改' : '儲存獎項'}
          </button>
        </div>
      </div>
    </div>
  );
}
