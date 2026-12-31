// src/utils/mediaUpload.js
// 前端統一媒體上傳工具：優先上傳至香港區 Vercel Blob CDN，離線或本機開發時自動安全回退至壓縮 Data URL

const VALID_FOLDERS = ['banners', 'awards', 'avatars', 'logos', 'general'];

export function isRemoteMediaUrl(url) {
  return typeof url === 'string' && /^https?:\/\//i.test(url.trim());
}

export function sanitizeUploadFolder(folder) {
  const clean = String(folder || '').trim().toLowerCase();
  return VALID_FOLDERS.includes(clean) ? clean : 'general';
}

export function parseImageDataUrl(dataUrl) {
  if (typeof dataUrl !== 'string') return null;
  const match = dataUrl.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!match) return null;
  return {
    contentType: match[1],
    base64Length: match[2].length,
    approxBytes: Math.floor((match[2].length * 3) / 4),
  };
}

export async function uploadMediaDataUrl(dataUrl, { folder = 'general', fileName = 'media' } = {}) {
  if (!dataUrl) return { url: '', uploaded: false, provider: 'none' };
  if (isRemoteMediaUrl(dataUrl)) {
    return { url: dataUrl.trim(), uploaded: false, provider: 'existing-url' };
  }

  const parsed = parseImageDataUrl(dataUrl);
  if (!parsed) {
    return { url: dataUrl, uploaded: false, provider: 'inline-fallback' };
  }

  try {
    const { auth } = await import('../firebase');
    const idToken = await auth.currentUser?.getIdToken?.();
    if (!idToken) {
      return { url: dataUrl, uploaded: false, provider: 'inline-fallback' };
    }

    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timeoutId = controller ? setTimeout(() => controller.abort(), 12000) : null;
    let res;
    try {
      res = await fetch('/api/upload-media', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          dataUrl,
          folder: sanitizeUploadFolder(folder),
          fileName,
        }),
        ...(controller ? { signal: controller.signal } : {}),
      });
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
    }

    if (!res.ok) {
      return { url: dataUrl, uploaded: false, provider: 'inline-fallback' };
    }

    const json = await res.json();
    if (json?.url && isRemoteMediaUrl(json.url)) {
      return {
        url: json.url,
        uploaded: true,
        provider: json.provider || 'vercel-blob',
        size: json.size || parsed.approxBytes,
      };
    }
  } catch {
    // 離線或本機未配置 Blob Token 時安全回退至壓縮 Data URL，不中斷教練操作
  }

  return { url: dataUrl, uploaded: false, provider: 'inline-fallback' };
}
