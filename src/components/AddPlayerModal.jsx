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
    <div className="fixed inset-0 z-[400] bg-slate-900/80 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in" onClick={onClose}>
      <div className="bg-white rounded-[2rem] p-8 max-w-lg w-full shadow-2xl relative max-h-[92vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <button onClick={onClose} className="absolute top-6 right-6 text-slate-400 hover:text-red-500"><X size={24} /></button>
        <h3 className="text-2xl font-black mb-6 text-slate-800 flex items-center gap-3"><UserPlus className="text-blue-500" /> 新增單一隊員</h3>

        <div className="space-y-4">
          <div className="flex items-center gap-4">
            <div className="w-24 h-24 bg-slate-100 rounded-2xl flex items-center justify-center border-2 border-dashed overflow-hidden shrink-0">
              {newPlayer.photo_url ? (
                <img src={newPlayer.photo_url} alt="preview" className="w-full h-full object-cover" />
              ) : (
                <span className="text-slate-400 text-xs text-center font-bold px-2">尚未上傳</span>
              )}
            </div>
            <div className="flex-1">
              <label className="text-sm font-bold text-slate-600 mb-2 block">上傳隊員頭像</label>
              <input id="photo-upload" type="file" accept="image/*" onChange={handleFileChange} className="hidden" />
              <button
                type="button"
                onClick={() => document.getElementById('photo-upload').click()}
                disabled={isUploading}
                className="w-full flex items-center justify-center gap-2 px-4 py-2 bg-slate-100 text-slate-600 rounded-lg font-bold hover:bg-slate-200 transition-all disabled:opacity-50"
              >
                {isUploading ? <Loader2 className="animate-spin" size={16} /> : <Upload size={16} />}
                {isUploading ? '處理中...' : '選擇圖片'}
              </button>
              <p className="text-xs text-slate-400 mt-2">（可選）建議使用正方形照片</p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4">
            <div>
              <label className="text-sm font-bold text-slate-600">姓名 <span className="text-red-500">*</span></label>
              <input value={newPlayer.name} onChange={(e) => setNewPlayer({ ...newPlayer, name: e.target.value })} className="w-full p-2.5 mt-1 rounded-xl border outline-none font-bold focus:border-blue-500" placeholder="例如: 陳大文" />
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="col-span-1 md:col-span-2">
              <label className="text-sm font-bold text-slate-600">班別 <span className="text-red-500">*</span></label>
              <input value={newPlayer.class} onChange={(e) => setNewPlayer({ ...newPlayer, class: e.target.value })} placeholder="例如: 6A" className="w-full p-2.5 mt-1 rounded-xl border outline-none font-bold uppercase focus:border-blue-500" />
            </div>
            <div className="col-span-1 md:col-span-2">
              <label className="text-sm font-bold text-slate-600">班號</label>
              <input type="number" value={newPlayer.classNo} onChange={(e) => setNewPlayer({ ...newPlayer, classNo: e.target.value })} placeholder="例如: 01" className="w-full p-2.5 mt-1 rounded-xl border outline-none font-bold focus:border-blue-500" />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-sm font-bold text-slate-600">性別</label>
              <select value={newPlayer.gender} onChange={(e) => setNewPlayer({ ...newPlayer, gender: e.target.value })} className="w-full p-2.5 mt-1 rounded-xl border outline-none font-bold bg-white focus:border-blue-500">
                <option value="M">男</option>
                <option value="F">女</option>
              </select>
            </div>
            <div>
              <label className="text-sm font-bold text-slate-600">出生日期 (可選)</label>
              <input type="date" value={newPlayer.dob} onChange={(e) => setNewPlayer({ ...newPlayer, dob: e.target.value })} className="w-full p-2.5 mt-1 rounded-xl border outline-none font-bold focus:border-blue-500" />
            </div>
          </div>

          <div>
            <label className="text-sm font-bold text-slate-600 flex items-center gap-1.5">
              <Layers size={14} className="text-blue-500" /> 報名訓練班別（支援多班，逗號分隔）
            </label>
            <input
              value={newPlayer.squashClass}
              onChange={(e) => setNewPlayer({ ...newPlayer, squashClass: e.target.value })}
              placeholder="例如: 校隊A班, 星期六加操班"
              className="w-full p-2.5 mt-1 rounded-xl border outline-none font-bold focus:border-blue-500"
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
                      className={`px-2.5 py-1 rounded-full text-xs font-black border transition-all ${
                        active
                          ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                          : 'bg-slate-50 text-slate-600 border-slate-200 hover:border-blue-400'
                      }`}
                    >
                      {active ? '✓ ' : '+ '}{cls}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="pt-4">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={handleAddPlayer}
              className="w-full bg-blue-600 text-white px-4 py-3 rounded-xl font-black hover:bg-blue-700 shadow-md transition-all active:scale-95 disabled:opacity-50"
            >
              {isSubmitting ? '處理中...' : '確認新增隊員'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default AddPlayerModal;
