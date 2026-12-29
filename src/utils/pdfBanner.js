// src/utils/pdfBanner.js
// 支援教練直接上傳 PDF（例如 Canva 匯出海報／學校橫額 PDF）或圖片，
// 在瀏覽器端將指定頁數渲染成高解析度 Retina 橫額圖檔並壓縮至 Firestore 安全體積內，
// 確保 iOS Safari / Android 主畫面 PWA 與電腦端 100% 清晰快速載入。

const PDFJS_VERSION = '4.8.69';
const PDFJS_MODULE_URL = `https://cdn.jsdelivr.net/npm/pdfjs-dist@${PDFJS_VERSION}/build/pdf.min.mjs`;
const PDFJS_WORKER_URL = `https://cdn.jsdelivr.net/npm/pdfjs-dist@${PDFJS_VERSION}/build/pdf.worker.min.mjs`;

const MAX_BANNER_WIDTH = 1600;
const MAX_DATA_URL_LENGTH = 480_000; // ~350KB 影像，遠低於 Firestore 單文件 1MB 上限

let cachedPdfJsPromise = null;

async function loadPdfJs() {
  if (cachedPdfJsPromise) return cachedPdfJsPromise;

  cachedPdfJsPromise = (async () => {
    const pdfjsLib = await import(/* @vite-ignore */ PDFJS_MODULE_URL);

    // 透過 fetch + Blob 建立同源 worker URL，完全符合 CSP worker-src 'self' blob:
    try {
      const workerRes = await fetch(PDFJS_WORKER_URL);
      if (workerRes.ok) {
        const workerText = await workerRes.text();
        const blob = new Blob([workerText], { type: 'text/javascript' });
        pdfjsLib.GlobalWorkerOptions.workerSrc = URL.createObjectURL(blob);
      }
    } catch {
      // 若 Worker 載入失敗，pdf.js 會自動回退主執行緒渲染
    }
    return pdfjsLib;
  })();

  try {
    return await cachedPdfJsPromise;
  } catch (err) {
    cachedPdfJsPromise = null;
    throw err;
  }
}

function encodeCanvasWithinBudget(canvas) {
  const qualities = [0.88, 0.78, 0.68, 0.56];
  for (const q of qualities) {
    const dataUrl = canvas.toDataURL('image/jpeg', q);
    if (dataUrl.length <= MAX_DATA_URL_LENGTH) {
      return dataUrl;
    }
  }
  // 若仍偏大，再等比縮放至 1200px 寬
  const ratio = Math.min(1, 1200 / Math.max(1, canvas.width));
  const scaled = document.createElement('canvas');
  scaled.width = Math.max(1, Math.round(canvas.width * ratio));
  scaled.height = Math.max(1, Math.round(canvas.height * ratio));
  const ctx = scaled.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, scaled.width, scaled.height);
  ctx.drawImage(canvas, 0, 0, scaled.width, scaled.height);
  return scaled.toDataURL('image/jpeg', 0.66);
}

export async function renderPdfPageToBanner(file, pageNumber = 1) {
  if (!file) throw new Error('請先選擇 PDF 檔案');
  const pdfjsLib = await loadPdfJs();
  const arrayBuffer = await file.arrayBuffer();

  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(arrayBuffer),
    useSystemFonts: true,
  });
  const pdf = await loadingTask.promise;
  const totalPages = pdf.numPages || 1;
  const safePageNum = Math.min(Math.max(1, Number(pageNumber) || 1), totalPages);
  const page = await pdf.getPage(safePageNum);

  const baseViewport = page.getViewport({ scale: 1 });
  const targetScale = Math.min(2.5, Math.max(1.2, MAX_BANNER_WIDTH / Math.max(1, baseViewport.width)));
  const viewport = page.getViewport({ scale: targetScale });

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(viewport.width));
  canvas.height = Math.max(1, Math.round(viewport.height));

  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  await page.render({ canvasContext: ctx, viewport }).promise;
  const dataUrl = encodeCanvasWithinBudget(canvas);

  try {
    await pdf.destroy();
  } catch {
    // ignore cleanup errors
  }

  return {
    dataUrl,
    sourceType: 'pdf',
    fileName: file.name || 'banner.pdf',
    pageNumber: safePageNum,
    totalPages,
    width: canvas.width,
    height: canvas.height,
  };
}

export function compressBannerImageFile(file) {
  return new Promise((resolve, reject) => {
    if (!file) {
      reject(new Error('請先選擇圖片檔案'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('讀取圖片失敗'));
    reader.onload = (ev) => {
      const img = new Image();
      img.onerror = () => reject(new Error('圖片格式不支援'));
      img.onload = () => {
        const ratio = Math.min(1, MAX_BANNER_WIDTH / Math.max(1, img.width));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * ratio));
        canvas.height = Math.max(1, Math.round(img.height * ratio));
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const dataUrl = encodeCanvasWithinBudget(canvas);
        resolve({
          dataUrl,
          sourceType: 'image',
          fileName: file.name || 'banner.jpg',
          pageNumber: 1,
          totalPages: 1,
          width: canvas.width,
          height: canvas.height,
        });
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  });
}

export function normalizeHomeBannerConfig(raw) {
  if (!raw || typeof raw !== 'object' || !raw.imageDataUrl) return null;
  const aspectMode = ['auto', 'wide', 'standard'].includes(raw.aspectMode) ? raw.aspectMode : 'auto';
  return {
    imageDataUrl: String(raw.imageDataUrl),
    sourceType: raw.sourceType === 'pdf' ? 'pdf' : 'image',
    fileName: String(raw.fileName || ''),
    pageNumber: Math.max(1, Number(raw.pageNumber) || 1),
    totalPages: Math.max(1, Number(raw.totalPages) || 1),
    title: String(raw.title || '').trim(),
    subtitle: String(raw.subtitle || '').trim(),
    linkUrl: String(raw.linkUrl || '').trim(),
    aspectMode,
    updatedAt: raw.updatedAt || '',
  };
}

export function getBannerAspectClass(aspectMode) {
  if (aspectMode === 'wide') return 'aspect-[21/9] sm:aspect-[24/8] object-cover';
  if (aspectMode === 'standard') return 'aspect-[16/9] object-cover';
  return 'w-full h-auto max-h-[420px] object-contain bg-slate-950/95';
}
