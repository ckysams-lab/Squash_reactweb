// src/pages/MonthlyStarsAdminPage.jsx — 每月之星內容管理與海報動態匯出
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Image as ImageIcon, Loader2, Printer, Save } from 'lucide-react';
import { doc, setDoc, serverTimestamp } from 'firebase/firestore';
import PosterGenerator from '../components/PosterGenerator';
import { compressImage, toDataURL, getHkTodayStr } from '../utils/helpers';
import { useFeedback } from '../context/FeedbackContext';

export default function MonthlyStarsAdminPage({
  students = [],
  monthlyStars = [],
  systemConfig,
  db,
  appId,
}) {
  const { toast } = useFeedback();
  const [selectedMonth, setSelectedMonth] = useState(getHkTodayStr().slice(0, 7));
  const [editData, setEditData] = useState({
    month: selectedMonth,
    maleWinner: { studentId: '', studentName: '', studentClass: '', reason: '', goals: '', fullBodyPhotoUrl: null },
    femaleWinner: { studentId: '', studentName: '', studentClass: '', reason: '', goals: '', fullBodyPhotoUrl: null },
  });
  const [malePhotoPreview, setMalePhotoPreview] = useState(null);
  const [femalePhotoPreview, setFemalePhotoPreview] = useState(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isGeneratingPoster, setIsGeneratingPoster] = useState(false);
  const [posterData, setPosterData] = useState(null);
  const posterRef = useRef(null);

  useEffect(() => {
    const dataForMonth = monthlyStars.find((ms) => ms.id === selectedMonth);
    const emptyData = {
      month: selectedMonth,
      maleWinner: { studentId: '', studentName: '', studentClass: '', reason: '', goals: '', fullBodyPhotoUrl: null },
      femaleWinner: { studentId: '', studentName: '', studentClass: '', reason: '', goals: '', fullBodyPhotoUrl: null },
    };
    setEditData(dataForMonth || emptyData);
    setMalePhotoPreview(dataForMonth?.maleWinner?.fullBodyPhotoUrl || null);
    setFemalePhotoPreview(dataForMonth?.femaleWinner?.fullBodyPhotoUrl || null);
  }, [selectedMonth, monthlyStars]);

  const handleFieldChange = useCallback((gender, field, value) => {
    setEditData((prev) => ({ ...prev, [gender]: { ...prev[gender], [field]: value } }));
  }, []);

  const handleStudentSelect = useCallback((gender, studentId) => {
    const student = students.find((s) => s.id === studentId);
    if (student) {
      setEditData((prev) => ({
        ...prev,
        [gender]: { ...prev[gender], studentId: student.id, studentName: student.name, studentClass: student.class },
      }));
    }
  }, [students]);

  const handlePhotoUpload = async (gender, file) => {
    if (!file) return;
    setIsSaving(true);
    try {
      const compressedUrl = await compressImage(file, 0.8);
      handleFieldChange(gender, 'fullBodyPhotoUrl', compressedUrl);
      if (gender === 'maleWinner') setMalePhotoPreview(compressedUrl);
      if (gender === 'femaleWinner') setFemalePhotoPreview(compressedUrl);
    } catch (err) {
      console.error('Photo upload failed:', err);
      toast.error('照片上傳失敗。');
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveMonthlyStar = async () => {
    if (!editData.maleWinner?.studentId || !editData.femaleWinner?.studentId) {
      toast.warning('請同時選擇一位男生和一位女生作為每月之星。');
      return;
    }
    setIsSaving(true);
    try {
      const docRef = doc(db, 'artifacts', appId, 'public', 'data', 'monthly_stars', selectedMonth);
      await setDoc(docRef, { ...editData, month: selectedMonth, publishedAt: serverTimestamp() });
      toast.success(`成功發佈/更新 ${selectedMonth} 的每月之星！`);
    } catch (err) {
      console.error('Failed to save monthly star:', err);
      toast.error('儲存失敗，請檢查網絡連線。');
    } finally {
      setIsSaving(false);
    }
  };

  const handleGeneratePoster = async () => {
    setIsGeneratingPoster(true);
    const dataToRender = JSON.parse(JSON.stringify(editData));

    try {
      const [malePhotoData, femalePhotoData, logoData] = await Promise.all([
        toDataURL(dataToRender.maleWinner.fullBodyPhotoUrl),
        toDataURL(dataToRender.femaleWinner.fullBodyPhotoUrl),
        toDataURL(systemConfig?.schoolLogo),
      ]);

      setPosterData({
        ...dataToRender,
        maleWinner: { ...dataToRender.maleWinner, fullBodyPhotoUrl: malePhotoData },
        femaleWinner: { ...dataToRender.femaleWinner, fullBodyPhotoUrl: femalePhotoData },
        schoolLogo: logoData,
      });

      setTimeout(async () => {
        const posterElement = posterRef.current;
        if (!posterElement) {
          toast.error('海報模板加載失敗。');
          setIsGeneratingPoster(false);
          return;
        }
        try {
          const { toPng } = await import('html-to-image');
          const image = await toPng(posterElement, {
            pixelRatio: 2,
            backgroundColor: '#ffffff',
            cacheBust: true,
          });
          const link = document.createElement('a');
          link.href = image;
          link.download = `Monthly_Star_Poster_${selectedMonth}.png`;
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
          toast.success('每月之星海報已下載！');
        } catch (canvasError) {
          console.error('海報生成失敗:', canvasError);
          toast.error('海報生成失敗，可能是由於網路或圖片格式問題。');
        } finally {
          setIsGeneratingPoster(false);
          setPosterData(null);
        }
      }, 450);
    } catch (preloadError) {
      console.error('海報圖片預加載失敗:', preloadError);
      toast.error('海報圖片處理失敗，請檢查網路連線。');
      setIsGeneratingPoster(false);
    }
  };

  const sortedStudents = [...students].sort((a, b) => (a.class || '').localeCompare(b.class || ''));

  return (
    <div className="animate-in fade-in duration-500 font-bold">
      <div style={{ position: 'fixed', left: '-9999px', top: 0, zIndex: -100 }}>
        <PosterGenerator ref={posterRef} data={posterData} schoolLogo={posterData?.schoolLogo} />
      </div>

      <div className="bg-white p-6 sm:p-10 rounded-3xl sm:rounded-[3rem] border border-slate-100 shadow-sm mb-6 sm:mb-8">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-6 sm:mb-8 gap-4">
          <h3 className="text-2xl sm:text-3xl font-black">每月之星內容管理</h3>
          <input
            type="month"
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="w-full md:w-auto bg-slate-50 border-2 border-transparent focus:border-blue-600 focus:bg-white transition-all rounded-2xl p-3.5 outline-none text-base sm:text-lg font-bold"
          />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 sm:gap-8">
          <div className="bg-slate-50/70 p-5 sm:p-8 rounded-3xl border border-slate-100 space-y-4">
            <h4 className="text-xl font-black text-blue-600">每月之星 (男)</h4>
            <div>
              <label className="text-xs font-bold text-slate-400 mb-2 block">選擇學員</label>
              <select
                value={editData.maleWinner?.studentId || ''}
                onChange={(e) => handleStudentSelect('maleWinner', e.target.value)}
                className="w-full bg-white p-3.5 rounded-xl shadow-sm outline-none"
              >
                <option value="" disabled>請選擇一位男同學...</option>
                {sortedStudents.map((s) => (
                  <option key={s.id} value={s.id}>{s.name} ({s.class})</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-bold text-slate-400 mb-2 block">獲選原因</label>
              <textarea
                value={editData.maleWinner?.reason || ''}
                onChange={(e) => handleFieldChange('maleWinner', 'reason', e.target.value)}
                className="w-full bg-white p-3.5 rounded-xl shadow-sm h-24 outline-none"
              />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-400 mb-2 block">本年度目標</label>
              <textarea
                value={editData.maleWinner?.goals || ''}
                onChange={(e) => handleFieldChange('maleWinner', 'goals', e.target.value)}
                className="w-full bg-white p-3.5 rounded-xl shadow-sm h-24 outline-none"
              />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-400 mb-2 block">上傳照片與人像顯示方式</label>
              <div className="w-full aspect-[4/3.6] bg-slate-100 rounded-xl shadow-sm flex items-center justify-center overflow-hidden relative border border-slate-200">
                {malePhotoPreview ? (
                  <>
                    {(editData.maleWinner?.photoFit || 'contain') === 'contain' && (
                      <img src={malePhotoPreview} alt="" aria-hidden="true" className="absolute inset-0 w-full h-full object-cover blur-2xl scale-110 opacity-35 pointer-events-none" />
                    )}
                    <img
                      src={malePhotoPreview}
                      alt="Preview"
                      className={`relative z-10 w-full h-full ${(editData.maleWinner?.photoFit || 'contain') === 'contain' ? 'object-contain' : 'object-cover'}`}
                      style={
                        (editData.maleWinner?.photoFit || 'contain') === 'cover'
                          ? { objectPosition: `${editData.maleWinner?.photoPosX ?? 50}% ${editData.maleWinner?.photoPosY ?? 22}%` }
                          : undefined
                      }
                    />
                  </>
                ) : (
                  <span className="text-slate-300"><ImageIcon size={48} /></span>
                )}
              </div>
              <input type="file" accept="image/*" onChange={(e) => handlePhotoUpload('maleWinner', e.target.files[0])} className="mt-2 text-xs w-full" />
              {malePhotoPreview && (
                <div className="mt-3 p-3 bg-white rounded-xl border border-slate-200 space-y-2.5">
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleFieldChange('maleWinner', 'photoFit', 'contain')}
                      className={`flex-1 py-1.5 rounded-lg text-[11px] font-black transition-colors ${
                        (editData.maleWinner?.photoFit || 'contain') === 'contain'
                          ? 'bg-blue-600 text-white'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      完整顯示（不裁切人臉）
                    </button>
                    <button
                      type="button"
                      onClick={() => handleFieldChange('maleWinner', 'photoFit', 'cover')}
                      className={`flex-1 py-1.5 rounded-lg text-[11px] font-black transition-colors ${
                        editData.maleWinner?.photoFit === 'cover'
                          ? 'bg-blue-600 text-white'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      滿版裁切（自訂人臉位置）
                    </button>
                  </div>
                  {editData.maleWinner?.photoFit === 'cover' && (
                    <div className="grid grid-cols-2 gap-3 text-[11px] font-bold text-slate-500">
                      <label className="space-y-1">
                        <span>上下焦點 ({editData.maleWinner?.photoPosY ?? 22}%)</span>
                        <input
                          type="range"
                          min="0"
                          max="100"
                          value={editData.maleWinner?.photoPosY ?? 22}
                          onChange={(e) => handleFieldChange('maleWinner', 'photoPosY', Number(e.target.value))}
                          className="w-full accent-blue-600"
                        />
                      </label>
                      <label className="space-y-1">
                        <span>左右焦點 ({editData.maleWinner?.photoPosX ?? 50}%)</span>
                        <input
                          type="range"
                          min="0"
                          max="100"
                          value={editData.maleWinner?.photoPosX ?? 50}
                          onChange={(e) => handleFieldChange('maleWinner', 'photoPosX', Number(e.target.value))}
                          className="w-full accent-blue-600"
                        />
                      </label>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="bg-slate-50/70 p-5 sm:p-8 rounded-3xl border border-slate-100 space-y-4">
            <h4 className="text-xl font-black text-pink-500">每月之星 (女)</h4>
            <div>
              <label className="text-xs font-bold text-slate-400 mb-2 block">選擇學員</label>
              <select
                value={editData.femaleWinner?.studentId || ''}
                onChange={(e) => handleStudentSelect('femaleWinner', e.target.value)}
                className="w-full bg-white p-3.5 rounded-xl shadow-sm outline-none"
              >
                <option value="" disabled>請選擇一位女同學...</option>
                {sortedStudents.map((s) => (
                  <option key={s.id} value={s.id}>{s.name} ({s.class})</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-bold text-slate-400 mb-2 block">獲選原因</label>
              <textarea
                value={editData.femaleWinner?.reason || ''}
                onChange={(e) => handleFieldChange('femaleWinner', 'reason', e.target.value)}
                className="w-full bg-white p-3.5 rounded-xl shadow-sm h-24 outline-none"
              />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-400 mb-2 block">本年度目標</label>
              <textarea
                value={editData.femaleWinner?.goals || ''}
                onChange={(e) => handleFieldChange('femaleWinner', 'goals', e.target.value)}
                className="w-full bg-white p-3.5 rounded-xl shadow-sm h-24 outline-none"
              />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-400 mb-2 block">上傳照片與人像顯示方式</label>
              <div className="w-full aspect-[4/3.6] bg-slate-100 rounded-xl shadow-sm flex items-center justify-center overflow-hidden relative border border-slate-200">
                {femalePhotoPreview ? (
                  <>
                    {(editData.femaleWinner?.photoFit || 'contain') === 'contain' && (
                      <img src={femalePhotoPreview} alt="" aria-hidden="true" className="absolute inset-0 w-full h-full object-cover blur-2xl scale-110 opacity-35 pointer-events-none" />
                    )}
                    <img
                      src={femalePhotoPreview}
                      alt="Preview"
                      className={`relative z-10 w-full h-full ${(editData.femaleWinner?.photoFit || 'contain') === 'contain' ? 'object-contain' : 'object-cover'}`}
                      style={
                        (editData.femaleWinner?.photoFit || 'contain') === 'cover'
                          ? { objectPosition: `${editData.femaleWinner?.photoPosX ?? 50}% ${editData.femaleWinner?.photoPosY ?? 22}%` }
                          : undefined
                      }
                    />
                  </>
                ) : (
                  <span className="text-slate-300"><ImageIcon size={48} /></span>
                )}
              </div>
              <input type="file" accept="image/*" onChange={(e) => handlePhotoUpload('femaleWinner', e.target.files[0])} className="mt-2 text-xs w-full" />
              {femalePhotoPreview && (
                <div className="mt-3 p-3 bg-white rounded-xl border border-slate-200 space-y-2.5">
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleFieldChange('femaleWinner', 'photoFit', 'contain')}
                      className={`flex-1 py-1.5 rounded-lg text-[11px] font-black transition-colors ${
                        (editData.femaleWinner?.photoFit || 'contain') === 'contain'
                          ? 'bg-pink-500 text-white'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      完整顯示（不裁切人臉）
                    </button>
                    <button
                      type="button"
                      onClick={() => handleFieldChange('femaleWinner', 'photoFit', 'cover')}
                      className={`flex-1 py-1.5 rounded-lg text-[11px] font-black transition-colors ${
                        editData.femaleWinner?.photoFit === 'cover'
                          ? 'bg-pink-500 text-white'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      滿版裁切（自訂人臉位置）
                    </button>
                  </div>
                  {editData.femaleWinner?.photoFit === 'cover' && (
                    <div className="grid grid-cols-2 gap-3 text-[11px] font-bold text-slate-500">
                      <label className="space-y-1">
                        <span>上下焦點 ({editData.femaleWinner?.photoPosY ?? 22}%)</span>
                        <input
                          type="range"
                          min="0"
                          max="100"
                          value={editData.femaleWinner?.photoPosY ?? 22}
                          onChange={(e) => handleFieldChange('femaleWinner', 'photoPosY', Number(e.target.value))}
                          className="w-full accent-pink-500"
                        />
                      </label>
                      <label className="space-y-1">
                        <span>左右焦點 ({editData.femaleWinner?.photoPosX ?? 50}%)</span>
                        <input
                          type="range"
                          min="0"
                          max="100"
                          value={editData.femaleWinner?.photoPosX ?? 50}
                          onChange={(e) => handleFieldChange('femaleWinner', 'photoPosX', Number(e.target.value))}
                          className="w-full accent-pink-500"
                        />
                      </label>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row justify-end gap-3 sm:gap-4">
        <button
          onClick={handleGeneratePoster}
          disabled={isGeneratingPoster || !editData.maleWinner?.studentId || !editData.femaleWinner?.studentId}
          className="flex items-center justify-center gap-3 px-8 py-4 bg-emerald-500 text-white rounded-2xl shadow-xl shadow-emerald-100 hover:bg-emerald-600 transition-all font-black disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {isGeneratingPoster ? <Loader2 className="animate-spin" /> : <Printer />} 下載本月海報
        </button>
        <button
          onClick={handleSaveMonthlyStar}
          disabled={isSaving}
          className="flex items-center justify-center gap-3 px-8 py-4 bg-blue-600 text-white rounded-2xl shadow-xl shadow-blue-100 hover:bg-blue-700 transition-all font-black disabled:opacity-50"
        >
          {isSaving ? <Loader2 className="animate-spin" /> : <Save />} 發佈 / 更新
        </button>
      </div>
    </div>
  );
}
