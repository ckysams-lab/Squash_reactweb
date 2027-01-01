import React, { useState } from 'react';
import { X, UserPlus, Upload, Loader2, Layers } from 'lucide-react';
import { collection, addDoc, doc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { useFeedback } from '../context/FeedbackContext';
import {
  findMatchingStudent,
  parseSquashClasses,
  formatSquashClasses,
  normalizeClass,
  normalizeClassNo,
} from '../features/classes/model';

const AddPlayerModal = ({
  onClose,
  db,
  appId,
  compressImage,
  students = [],
  availableClasses = [],
}) => {
  const { toast, confirmDialog } = useFeedback();
  const [newPlayer, setNewPlayer] = useState({
    name: '',
    class: '',
    classNo: '',
    gender: 'M',
    dob: '',
    photo_url: null,
    squashClass: '',
    badge: '無',
    points: 100,
  });
  const [isUploading, setIsUploading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const selectedClasses = parseSquashClasses(newPlayer.squashClass);

  const toggleClassChip = (className) => {
    const next = selectedClasses.includes(className)
      ? selectedClasses.filter((c) => c !== className)
      : [...selectedClasses, className];
    setNewPlayer((prev) => ({ ...prev, squashClass: formatSquashClasses(next) }));
  };

  const handleFileChange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    setIsUploading(true);
    try {
      const compressedBase64 = await compressImage(file, 0.8);
      setNewPlayer((prev) => ({ ...prev, photo_url: compressedBase64 }));
      toast.success('頭像處理成功！');
    } catch (error) {
      console.error('Photo compression failed', error);
      toast.error('照片處理失敗，請重試。');
    } finally {
      setIsUploading(false);
    }
  };

  const handleAddPlayer = async () => {
    if (!newPlayer.name.trim() || !newPlayer.class.trim()) {
      toast.warning('姓名和班別為必填項！');
      return;
    }

    const normalizedName = newPlayer.name.trim();
    const normalizedClass = normalizeClass(newPlayer.class);
    const normalizedNo = normalizeClassNo(newPlayer.classNo) || '0';
    const normalizedSquashClass = formatSquashClasses(parseSquashClasses(newPlayer.squashClass));

    const existing = findMatchingStudent(students, {
      name: normalizedName,
      class: normalizedClass,
      classNo: normalizedNo,
    });

    if (existing) {
      const mergedClasses = formatSquashClasses([
        ...parseSquashClasses(existing.squashClass),
        ...parseSquashClasses(normalizedSquashClass),
      ]);
      const shouldMerge = await confirmDialog({
        title: '偵測到現有隊員（避免重複建立）',
        message:
          `系統中已存在「${existing.name}（${existing.class} ${existing.classNo}）」。\n` +
          `目前班別：${existing.squashClass || '無'}\n` +
          `合併後班別：${mergedClasses || '無'}\n\n` +
          `是否直接將新班別與資料合併至現有檔案（保留原積分與紀錄）？`,
        confirmText: '合併至現有隊員',
      });
      if (!shouldMerge) return;

      setIsSubmitting(true);
      try {
        const patch = {
          squashClass: mergedClasses,
          lastUpdated: serverTimestamp(),
        };
        if (newPlayer.dob && !existing.dob) patch.dob = newPlayer.dob;
        if (newPlayer.photo_url && !existing.photo_url) patch.photo_url = newPlayer.photo_url;
        await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'students', existing.id), patch);
        toast.success(`已將資料安全合併至現有隊員「${existing.name}」！`);
        onClose();
      } catch (e) {
        console.error('合併隊員失敗:', e);
        toast.error('合併失敗，請檢查網絡連線。');
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    setIsSubmitting(true);
    try {
      await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'students'), {
        name: normalizedName,
        class: normalizedClass,
        classNo: normalizedNo,
        gender: newPlayer.gender,
        dob: newPlayer.dob,
        squashClass: normalizedSquashClass,
        badge: newPlayer.badge,
        points: Number(newPlayer.points) || 100,
        photo_url: newPlayer.photo_url || '',
        createdAt: serverTimestamp(),
        lastUpdated: serverTimestamp(),
      });
      toast.success('成功新增隊員！');
      onClose();
    } catch (e) {
      console.error('新增隊員失敗: ', e);
      toast.error('新增失敗，請檢查網絡連線。');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-[400] bg-slate-950/55 backdrop-blur-[2px] flex items-center justify-center p-4 animate-in fade-in" onClick={onClose}>
      <div className="bg-white rounded-2xl border border-slate-200/90 max-w-lg w-full shadow-2xl relative max-h-[92vh] flex flex-col overflow-hidden" onClick={(e) => e.stopPropagation()}>
        <div className="px-6 py-4.5 bg-[#0B1B3A] text-white flex items-center justify-between gap-3">
          <h3 className="text-lg sm:text-xl font-bold flex items-center gap-2.5 tracking-tight">
            <UserPlus className="text-[#F3D98B]" size={20} /> 新增單一隊員
          </h3>
          <button type="button" onClick={onClose} aria-label="關閉視窗" className="p-1.5 text-white/70 hover:text-white hover:bg-white/10 rounded-lg transition-colors">
            <X size={18} />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-4">
          <div className="flex items-center gap-4">
            <div className="w-20 h-20 bg-slate-100 rounded-2xl flex items-center justify-center border border-slate-200 overflow-hidden shrink-0">
              {newPlayer.photo_url ? (
                <img src={newPlayer.photo_url} alt="preview" className="w-full h-full object-cover" />
              ) : (
                <span className="text-slate-400 text-xs text-center font-medium px-2">尚未上傳</span>
              )}
            </div>
            <div className="flex-1">
              <label className="text-xs font-semibold text-slate-600 mb-1.5 block">上傳隊員頭像（可選）</label>
              <input id="photo-upload" type="file" accept="image/*" onChange={handleFileChange} className="hidden" />
              <button
                type="button"
                onClick={() => document.getElementById('photo-upload').click()}
                disabled={isUploading}
                className="w-full flex items-center justify-center gap-2 px-4 py-2 bg-white border border-slate-200 text-slate-700 rounded-xl text-xs font-semibold hover:bg-slate-50 transition-colors disabled:opacity-50"
              >
                {isUploading ? <Loader2 className="animate-spin" size={14} /> : <Upload size={14} />}
                {isUploading ? '處理中...' : '選擇圖片'}
              </button>
              <p className="text-[11px] text-slate-400 mt-1.5">建議使用正方形清晰照片</p>
            </div>
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-600 block mb-1">姓名 <span className="text-rose-500">*</span></label>
            <input value={newPlayer.name} onChange={(e) => setNewPlayer({ ...newPlayer, name: e.target.value })} className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300/90 outline-none font-semibold text-sm focus:border-[#0B1B3A] focus:ring-2 focus:ring-[#0B1B3A]/15 transition-colors" placeholder="例如: 陳大文" />
          </div>

          <div className="grid grid-cols-2 gap-3.5">
            <div>
              <label className="text-xs font-semibold text-slate-600 block mb-1">班別 <span className="text-rose-500">*</span></label>
              <input value={newPlayer.class} onChange={(e) => setNewPlayer({ ...newPlayer, class: e.target.value })} placeholder="例如: 6A" className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300/90 outline-none font-semibold text-sm uppercase focus:border-[#0B1B3A] transition-colors" />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600 block mb-1">班號</label>
              <input type="number" value={newPlayer.classNo} onChange={(e) => setNewPlayer({ ...newPlayer, classNo: e.target.value })} placeholder="例如: 01" className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300/90 outline-none font-semibold text-sm tabular-nums focus:border-[#0B1B3A] transition-colors" />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="text-xs font-semibold text-slate-600 block mb-1">性別</label>
              <select value={newPlayer.gender} onChange={(e) => setNewPlayer({ ...newPlayer, gender: e.target.value })} className="w-full px-3 py-2.5 rounded-xl border border-slate-300/90 outline-none font-medium text-sm bg-white focus:border-[#0B1B3A]">
                <option value="M">男</option>
                <option value="F">女</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600 block mb-1">目前章別</label>
              <select value={newPlayer.badge || '無'} onChange={(e) => setNewPlayer({ ...newPlayer, badge: e.target.value })} className="w-full px-3 py-2.5 rounded-xl border border-slate-300/90 outline-none font-semibold text-sm bg-white focus:border-[#0B1B3A]">
                <option value="無">無</option>
                <option value="銅章">銅章</option>
                <option value="銀章">銀章</option>
                <option value="金章">金章</option>
                <option value="白金章">白金章</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600 block mb-1">出生日期</label>
              <input type="date" value={newPlayer.dob} onChange={(e) => setNewPlayer({ ...newPlayer, dob: e.target.value })} className="w-full px-2.5 py-2.5 rounded-xl border border-slate-300/90 outline-none font-medium text-xs bg-white focus:border-[#0B1B3A]" />
            </div>
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-600 flex items-center gap-1.5 mb-1">
              <Layers size={13} className="text-slate-400" /> 報名訓練班別（支援多班，逗號分隔）
            </label>
            <input
              value={newPlayer.squashClass}
              onChange={(e) => setNewPlayer({ ...newPlayer, squashClass: e.target.value })}
              placeholder="例如: 校隊A班, 星期六加操班"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300/90 outline-none font-medium text-sm focus:border-[#0B1B3A] transition-colors"
            />
            {availableClasses.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-2">
                {availableClasses.map((cls) => {
                  const active = selectedClasses.includes(cls);
                  return (
                    <button
                      key={cls}
                      type="button"
                      onClick={() => toggleClassChip(cls)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors ${
                        active
                          ? 'bg-[#0B1B3A] text-white border-[#0B1B3A]'
                          : 'bg-white text-slate-600 border-slate-200 hover:border-[#0B1B3A]/40'
                      }`}
                    >
                      {active ? '✓ ' : '+ '}{cls}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <div className="px-6 py-4 border-t border-slate-200/80 bg-slate-50 flex justify-end gap-2.5">
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            className="px-4 py-2.5 bg-white border border-slate-200 text-slate-700 rounded-xl text-sm font-medium hover:bg-slate-100 transition-colors"
          >
            取消
          </button>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={handleAddPlayer}
            className="px-5 py-2.5 bg-[#0B1B3A] text-white rounded-xl text-sm font-semibold hover:bg-[#132954] shadow-xs transition-colors disabled:opacity-50"
          >
            {isSubmitting ? '處理中...' : '確認新增隊員'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default AddPlayerModal;
