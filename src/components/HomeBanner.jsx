// src/components/HomeBanner.jsx — 首頁 PDF／圖片橫額展示與教練即時上傳編輯元件
import React, { useState, useRef } from 'react';
import {
  FileText, Image as ImageIcon, Upload, Trash2, X, ExternalLink,
  Maximize2, Pencil, Loader2, Sparkles, ChevronLeft, ChevronRight, Check
} from 'lucide-react';
import { doc, setDoc } from 'firebase/firestore';
import {
  renderPdfPageToBanner,
  compressBannerImageFile,
  normalizeHomeBannerConfig,
  getBannerAspectClass,
} from '../utils/pdfBanner';
import { sanitizeHttpUrl } from '../utils/helpers';
import { uploadMediaDataUrl } from '../utils/mediaUpload';
import { useFeedback } from '../context/FeedbackContext';

export default function HomeBanner({
  systemConfig,
  role,
  db,
  appId,
  compactEmpty = true,
}) {
  const { toast, confirmDialog } = useFeedback();
  const banner = normalizeHomeBannerConfig(systemConfig?.homeBanner);
  const canEdit = role === 'admin' && Boolean(db && appId);

  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  // 編輯器狀態
  const fileInputRef = useRef(null);
  const activePdfFileRef = useRef(null);
  const [draft, setDraft] = useState({
    imageDataUrl: '',
    sourceType: 'pdf',
    fileName: '',
    pageNumber: 1,
    totalPages: 1,
    title: '',
    subtitle: '',
    linkUrl: '',
    aspectMode: 'auto',
  });

  const openEditor = () => {
    activePdfFileRef.current = null;
    setDraft(
      banner
        ? { ...banner }
        : {
            imageDataUrl: '',
            sourceType: 'pdf',
            fileName: '',
            pageNumber: 1,
            totalPages: 1,
            title: '',
            subtitle: '',
            linkUrl: '',
            aspectMode: 'auto',
          }
    );
    setEditorOpen(true);
  };

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';

    const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name || '');
    const isImage = file.type.startsWith('image/');
    if (!isPdf && !isImage) {
      toast.warning('請上傳 PDF（.pdf）或圖片檔（PNG / JPG / WebP）。');
      return;
    }

    setIsProcessing(true);
    try {
      if (isPdf) {
        activePdfFileRef.current = file;
        const result = await renderPdfPageToBanner(file, 1);
        setDraft((prev) => ({
          ...prev,
          imageDataUrl: result.dataUrl,
          sourceType: 'pdf',
          fileName: result.fileName,
          pageNumber: result.pageNumber,
          totalPages: result.totalPages,
        }));
        toast.success(
          result.totalPages > 1
            ? `已轉換 PDF 第 1 頁（共 ${result.totalPages} 頁，可於下方切換頁碼）`
            : '已將 PDF 轉換為高畫質首頁橫額！'
        );
      } else {
        activePdfFileRef.current = null;
        const result = await compressBannerImageFile(file);
        setDraft((prev) => ({
          ...prev,
          imageDataUrl: result.dataUrl,
          sourceType: 'image',
          fileName: result.fileName,
          pageNumber: 1,
          totalPages: 1,
        }));
        toast.success('已壓縮並載入圖片橫額預覽！');
      }
    } catch (err) {
      console.error('[HomeBanner] File conversion failed:', err);
      toast.error(`檔案處理失敗：${err?.message || '請確認 PDF 沒有加密或檔案過大'}`);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleSwitchPdfPage = async (nextPage) => {
    const file = activePdfFileRef.current;
    if (!file || isProcessing) return;
    setIsProcessing(true);
    try {
      const result = await renderPdfPageToBanner(file, nextPage);
      setDraft((prev) => ({
        ...prev,
        imageDataUrl: result.dataUrl,
        pageNumber: result.pageNumber,
        totalPages: result.totalPages,
      }));
    } catch (err) {
      console.error('[HomeBanner] Switch PDF page failed:', err);
      toast.error('切換 PDF 頁碼失敗，請重試。');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleSaveBanner = async () => {
    if (!draft.imageDataUrl) {
      toast.warning('請先上傳 PDF 或圖片檔案！');
      return;
    }
    if (draft.linkUrl.trim() && !sanitizeHttpUrl(draft.linkUrl.trim())) {
      toast.warning('點擊連結格式無效，請以 https:// 或 http:// 開頭。');
      return;
    }

    setIsSaving(true);
    try {
      const uploadResult = await uploadMediaDataUrl(draft.imageDataUrl, {
        folder: 'banners',
        fileName: draft.fileName || 'home-banner',
      });
      const payload = {
        imageDataUrl: uploadResult.url || draft.imageDataUrl,
        storageProvider: uploadResult.provider || 'inline',
        sourceType: draft.sourceType,
        fileName: draft.fileName || '',
        pageNumber: draft.pageNumber || 1,
        totalPages: draft.totalPages || 1,
        title: draft.title.trim(),
        subtitle: draft.subtitle.trim(),
        linkUrl: draft.linkUrl.trim(),
        aspectMode: draft.aspectMode || 'auto',
        updatedAt: new Date().toISOString(),
      };
      await setDoc(
        doc(db, 'artifacts', appId, 'public', 'data', 'config', 'system'),
        { homeBanner: payload },
        { merge: true }
      );
      toast.success(
        uploadResult.uploaded
          ? '首頁橫額已上傳至雲端 CDN 並發佈！全體學生及教練首頁即時極速同步。'
          : '首頁橫額已發佈！全體學生及教練首頁即時同步顯示。'
      );
      setEditorOpen(false);
    } catch (err) {
      console.error('[HomeBanner] Save failed:', err);
      toast.error('儲存首頁橫額失敗，請檢查教練權限或網絡連線。');
    } finally {
      setIsSaving(false);
    }
  };

  const handleRemoveBanner = async () => {
    const ok = await confirmDialog({
      title: '移除首頁橫額',
      message: '確定要移除目前顯示的首頁橫額嗎？移除後可隨時重新上傳新的 PDF 或圖片。',
      confirmText: '確定移除',
      tone: 'danger',
    });
    if (!ok) return;

    setIsSaving(true);
    try {
      await setDoc(
        doc(db, 'artifacts', appId, 'public', 'data', 'config', 'system'),
        { homeBanner: null },
        { merge: true }
      );
      toast.info('已移除首頁橫額。');
      setEditorOpen(false);
    } catch (err) {
      console.error('[HomeBanner] Remove failed:', err);
      toast.error('移除失敗，請稍後再試。');
    } finally {
      setIsSaving(false);
    }
  };

  const safeExternalUrl = banner?.linkUrl ? sanitizeHttpUrl(banner.linkUrl) : null;

  // 若未設定橫額：學生端完全隱藏；教練端顯示精巧的一鍵上傳提示列
  if (!banner && !canEdit) return null;

  return (
    <>
      {!banner && canEdit ? (
        <div
          className={`rounded-2xl border border-dashed border-slate-300 bg-gradient-to-r from-slate-50 via-white to-blue-50/50 ${
            compactEmpty ? 'px-4 py-3.5' : 'p-5'
          } flex flex-col sm:flex-row sm:items-center justify-between gap-3`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-blue-600/10 text-blue-700 flex items-center justify-center shrink-0">
              <FileText size={19} />
            </div>
            <div className="min-w-0">
              <h4 className="text-sm font-black text-slate-800 flex items-center gap-1.5">
                設定首頁宣傳橫額（支援 PDF ／ 圖片）
                <Sparkles size={14} className="text-amber-500 shrink-0" />
              </h4>
              <p className="text-xs font-medium text-slate-500 mt-0.5">
                直接上傳 Canva PDF 海報或學校通告橫額，學生與教練一打開首頁即可看到！
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={openEditor}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black shrink-0 transition-all active:scale-95 shadow-xs"
          >
            <Upload size={14} /> 上傳 PDF 橫額
          </button>
        </div>
      ) : banner ? (
        <div className="relative rounded-3xl overflow-hidden border border-slate-200/90 shadow-md bg-slate-950 group">
          {/* 橫額主視覺（非巢狀按鈕結構：圖片按鈕與右上角操作按鈕並列） */}
          <button
            type="button"
            className="relative block w-full text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF37]"
            onClick={() => setLightboxOpen(true)}
            aria-label="點擊放大檢視首頁橫額"
          >
            <img
              src={banner.imageDataUrl}
              alt={banner.title || banner.fileName || '首頁橫額'}
              fetchPriority="high"
              decoding="async"
              className={`w-full block ${getBannerAspectClass(banner.aspectMode)}`}
            />

            {/* 選填覆蓋標題與副標題（若有填寫才加上底部漸層，避免遮擋純設計海報） */}
            {(banner.title || banner.subtitle) && (
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/90 via-slate-950/55 to-transparent px-5 sm:px-7 pt-10 pb-5 text-white pointer-events-none">
                {banner.title && (
                  <h2 className="text-lg sm:text-2xl font-black tracking-tight drop-shadow-sm">
                    {banner.title}
                  </h2>
                )}
                {banner.subtitle && (
                  <p className="text-xs sm:text-sm font-medium text-slate-200 mt-1 max-w-2xl leading-relaxed">
                    {banner.subtitle}
                  </p>
                )}
              </div>
            )}

            {/* 左上角 PDF 徽章 */}
            {banner.sourceType === 'pdf' && (
              <div className="absolute top-3 left-3 pointer-events-none">
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-900/65 text-white/95 text-[10px] font-black tracking-wide backdrop-blur-md">
                  <FileText size={11} /> PDF 橫額
                </span>
              </div>
            )}
          </button>

          {/* 右上角快捷操作按鈕（獨立於外層，避免巢狀按鈕） */}
          <div className="absolute top-3 right-3 flex items-center gap-1.5 z-10">
            {safeExternalUrl && (
              <a
                href={safeExternalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-600/90 hover:bg-blue-600 text-white text-xs font-black backdrop-blur-md shadow-sm transition-all"
              >
                <ExternalLink size={13} />
                <span>{banner.sourceType === 'pdf' ? '完整 PDF' : '查看詳情'}</span>
              </a>
            )}
            <button
              type="button"
              onClick={() => setLightboxOpen(true)}
              className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl bg-slate-900/75 hover:bg-slate-900 text-white backdrop-blur-md shadow-sm transition-all"
              title="全螢幕放大檢視"
              aria-label="全螢幕放大檢視"
            >
              <Maximize2 size={14} />
            </button>
            {canEdit && (
              <button
                type="button"
                onClick={openEditor}
                className="min-h-[38px] inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white/95 hover:bg-white text-slate-800 text-xs font-black backdrop-blur-md shadow-sm border border-slate-200/80 transition-all"
                title="更換或編輯首頁橫額"
              >
                <Pencil size={12} />
                <span className="hidden sm:inline">更換橫額</span>
              </button>
            )}
          </div>
        </div>
      ) : null}

      {/* 全螢幕放大預覽 Lightbox（方便手機學生細閱 PDF 海報文字） */}
      {lightboxOpen && banner && (
        <div
          className="fixed inset-0 z-[400] bg-slate-950/90 backdrop-blur-sm flex flex-col items-center justify-center p-3 sm:p-6 animate-in fade-in duration-150"
          onClick={() => setLightboxOpen(false)}
        >
          <div className="w-full max-w-5xl flex items-center justify-between gap-3 mb-3 text-white" onClick={(e) => e.stopPropagation()}>
            <div className="min-w-0">
              <p className="text-sm font-black truncate">{banner.title || banner.fileName || '首頁橫額預覽'}</p>
              {banner.subtitle && <p className="text-xs text-slate-300 truncate">{banner.subtitle}</p>}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {safeExternalUrl && (
                <a
                  href={safeExternalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-black"
                >
                  <ExternalLink size={13} /> 開啟連結
                </a>
              )}
              <button
                type="button"
                onClick={() => setLightboxOpen(false)}
                className="p-2 rounded-xl bg-white/15 hover:bg-white/25 text-white"
                aria-label="關閉預覽"
              >
                <X size={18} />
              </button>
            </div>
          </div>
          <div
            className="w-full max-w-5xl max-h-[82vh] overflow-auto rounded-2xl bg-slate-900 border border-white/10 shadow-2xl flex items-center justify-center"
            onClick={(e) => e.stopPropagation()}
          >
            <img
              src={banner.imageDataUrl}
              alt={banner.title || '首頁橫額大圖'}
              className="w-full h-auto object-contain"
            />
          </div>
        </div>
      )}

      {/* 教練 PDF／圖片橫額上傳與設定彈窗 */}
      {editorOpen && canEdit && (
        <div
          className="fixed inset-0 z-[380] bg-slate-900/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-150"
          onClick={() => !isSaving && setEditorOpen(false)}
        >
          <div
            className="bg-white rounded-3xl w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-2xl border border-slate-200 p-5 sm:p-6 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center">
                  <FileText size={18} />
                </div>
                <div>
                  <h3 className="text-lg font-black text-slate-900">首頁橫額設定（PDF ／ 圖片）</h3>
                  <p className="text-xs font-medium text-slate-500">
                    上傳 PDF 會自動轉成高清手機友善橫額，學生與教練首頁即時同步顯示
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => !isSaving && setEditorOpen(false)}
                className="p-2 rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X size={18} />
              </button>
            </div>

            {/* 檔案上傳區 */}
            <div>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/pdf,.pdf,image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={handleFileChange}
              />
              <div
                onClick={() => !isProcessing && fileInputRef.current?.click()}
                className="border-2 border-dashed border-slate-300 hover:border-blue-400 rounded-2xl p-4 bg-slate-50 hover:bg-blue-50/40 transition-all cursor-pointer"
              >
                {isProcessing ? (
                  <div className="py-10 flex flex-col items-center justify-center gap-2 text-blue-600">
                    <Loader2 size={28} className="animate-spin" />
                    <span className="text-xs font-black">正在將 PDF 轉換為高畫質橫額...</span>
                  </div>
                ) : draft.imageDataUrl ? (
                  <div className="space-y-3">
                    <div className="rounded-xl overflow-hidden border border-slate-200 bg-slate-950">
                      <img
                        src={draft.imageDataUrl}
                        alt="橫額預覽"
                        className={`w-full block ${getBannerAspectClass(draft.aspectMode)}`}
                      />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-slate-600 flex items-center gap-1.5 truncate">
                        {draft.sourceType === 'pdf' ? <FileText size={14} className="text-rose-500 shrink-0" /> : <ImageIcon size={14} className="text-blue-500 shrink-0" />}
                        <span className="truncate">{draft.fileName || '已載入橫額'}</span>
                      </span>
                      <span className="text-blue-600 font-black">點擊此區重新選擇 PDF ／ 圖片</span>
                    </div>
                  </div>
                ) : (
                  <div className="py-8 flex flex-col items-center justify-center text-center gap-2 text-slate-500">
                    <div className="w-12 h-12 rounded-2xl bg-white border border-slate-200 shadow-xs flex items-center justify-center text-blue-600">
                      <Upload size={22} />
                    </div>
                    <p className="text-sm font-black text-slate-800">點擊上傳 PDF 檔案（或 PNG / JPG 圖片）</p>
                    <p className="text-xs font-medium text-slate-400">
                      支援 Canva 匯出橫額 PDF、A4 活動海報 PDF 或校隊宣傳圖
                    </p>
                  </div>
                )}
              </div>

              {/* 多頁 PDF 頁碼切換器 */}
              {activePdfFileRef.current && draft.totalPages > 1 && (
                <div className="mt-2.5 flex items-center justify-between bg-indigo-50 border border-indigo-200 rounded-xl px-3.5 py-2">
                  <span className="text-xs font-black text-indigo-800">
                    此 PDF 共 {draft.totalPages} 頁，目前選取第 {draft.pageNumber} 頁作橫額
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={isProcessing || draft.pageNumber <= 1}
                      onClick={() => handleSwitchPdfPage(draft.pageNumber - 1)}
                      className="p-1.5 rounded-lg bg-white border border-indigo-200 text-indigo-700 disabled:opacity-40"
                    >
                      <ChevronLeft size={14} />
                    </button>
                    <button
                      type="button"
                      disabled={isProcessing || draft.pageNumber >= draft.totalPages}
                      onClick={() => handleSwitchPdfPage(draft.pageNumber + 1)}
                      className="p-1.5 rounded-lg bg-white border border-indigo-200 text-indigo-700 disabled:opacity-40"
                    >
                      <ChevronRight size={14} />
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* 顯示比例選擇 */}
            <div>
              <label className="text-xs font-black text-slate-600 block mb-2">橫額顯示比例</label>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { id: 'auto', label: '完整原圖', desc: '不裁切（推薦 PDF）' },
                  { id: 'wide', label: '寬幅橫額', desc: '21:9 電影比例' },
                  { id: 'standard', label: '標準比例', desc: '16:9 簡報比例' },
                ].map((opt) => {
                  const selected = draft.aspectMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setDraft((prev) => ({ ...prev, aspectMode: opt.id }))}
                      className={`p-2.5 rounded-xl border text-left transition-all ${
                        selected
                          ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      <div className="text-xs font-black flex items-center justify-between">
                        <span>{opt.label}</span>
                        {selected && <Check size={13} />}
                      </div>
                      <div className={`text-[10px] mt-0.5 ${selected ? 'text-slate-300' : 'text-slate-400'}`}>
                        {opt.desc}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 選填標題、副標題與外部連結 */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-bold text-slate-500 block mb-1">覆蓋大標題（選填，留空顯示純海報）</label>
                <input
                  type="text"
                  value={draft.title}
                  onChange={(e) => setDraft((prev) => ({ ...prev, title: e.target.value }))}
                  placeholder="例如：2026 正覺壁球校隊迎新盃"
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-bold outline-none focus:bg-white focus:border-blue-500"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-slate-500 block mb-1">副標題／日期補充（選填）</label>
                <input
                  type="text"
                  value={draft.subtitle}
                  onChange={(e) => setDraft((prev) => ({ ...prev, subtitle: e.target.value }))}
                  placeholder="例如：逢星期三、五放學準時開波！"
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-bold outline-none focus:bg-white focus:border-blue-500"
                />
              </div>
            </div>

            <div>
              <label className="text-xs font-bold text-slate-500 block mb-1">
                完整 PDF ／ 活動連結（選填，例如 Google Drive 公開 PDF 網址）
              </label>
              <input
                type="url"
                value={draft.linkUrl}
                onChange={(e) => setDraft((prev) => ({ ...prev, linkUrl: e.target.value }))}
                placeholder="https://drive.google.com/..."
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-bold outline-none focus:bg-white focus:border-blue-500"
              />
            </div>

            {/* 底部動作列 */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100">
              {banner ? (
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={handleRemoveBanner}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 text-xs font-black transition-colors disabled:opacity-50"
                >
                  <Trash2 size={14} /> 移除目前橫額
                </button>
              ) : (
                <span />
              )}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => setEditorOpen(false)}
                  className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 text-xs font-black"
                >
                  取消
                </button>
                <button
                  type="button"
                  disabled={isSaving || isProcessing || !draft.imageDataUrl}
                  onClick={handleSaveBanner}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black shadow-sm disabled:opacity-50"
                >
                  {isSaving ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
                  儲存並發佈至首頁
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
