// api/upload-media.js — Vercel Serverless Function：驗證 Firebase 教練身份並上傳圖片／PDF 橫額至香港區 Vercel Blob CDN

const ALLOWED_FOLDERS = new Set(['banners', 'awards', 'avatars', 'logos', 'general']);
const ALLOWED_MIMES = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};
const MAX_BINARY_BYTES = 4 * 1024 * 1024; // 4 MB 上限

function getFirebaseApiKey() {
  try {
    if (process.env.VITE_FIREBASE_CONFIG) {
      const parsed = JSON.parse(process.env.VITE_FIREBASE_CONFIG);
      if (parsed?.apiKey) return String(parsed.apiKey);
    }
  } catch {
    // ignore malformed env
  }
  return process.env.FIREBASE_API_KEY || '';
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 10000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function verifyFirebaseUser(idToken) {
  const apiKey = getFirebaseApiKey();
  if (!apiKey || !idToken) return null;

  const res = await fetchWithTimeout(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken }),
    },
    8000
  );
  if (!res.ok) return null;
  const json = await res.json();
  const user = json?.users?.[0];
  if (!user?.localId) return null;
  return {
    uid: user.localId,
    email: String(user.email || '').toLowerCase(),
  };
}

function sanitizeBaseName(name = 'media') {
  return (
    String(name)
      .replace(/\.[^.]+$/, '')
      .replace(/[^a-zA-Z0-9_-]/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 40) || 'media'
  );
}

export default async function handler(req, res) {
  const startedAt = Date.now();
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const blobToken = process.env.BLOB_READ_WRITE_TOKEN;
  if (!blobToken) {
    return res.status(503).json({ error: 'Vercel Blob storage not configured' });
  }

  try {
    // 1. 驗證呼叫者 Firebase ID Token
    const authHeader = String(req.headers?.authorization || '');
    const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const user = await verifyFirebaseUser(idToken);
    if (!user) {
      return res.status(401).json({ error: '未授權的存取請求，請重新登入。' });
    }

    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
    const folder = ALLOWED_FOLDERS.has(body.folder) ? body.folder : 'general';

    // 2. 防止學員帳號直接呼叫 API 上傳校隊橫額／獎項／校徽
    const isStudentAccount = user.email.endsWith('@bcklas.squash');
    if (isStudentAccount && (folder === 'banners' || folder === 'awards' || folder === 'logos')) {
      return res.status(403).json({ error: '僅限教練管理員上傳此類媒體檔案。' });
    }

    const dataUrl = String(body.dataUrl || '');
    const match = dataUrl.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
    if (!match) {
      return res.status(400).json({ error: '不支援的圖片格式，僅接受 JPEG、PNG 或 WebP。' });
    }

    const contentType = match[1];
    const ext = ALLOWED_MIMES[contentType];
    const buffer = Buffer.from(match[2], 'base64');

    if (buffer.length === 0 || buffer.length > MAX_BINARY_BYTES) {
      return res.status(413).json({ error: '檔案超過 4 MB 上限，請壓縮後再上傳。' });
    }

    const safeName = sanitizeBaseName(body.fileName || folder);
    const pathname = `bcklas/${folder}/${safeName}-${Date.now()}.${ext}`;

    // 3. 上傳至香港區 Vercel Blob CDN（加入逾時保護避免函式長掛）
    const uploadRes = await fetchWithTimeout(
      `https://blob.vercel-storage.com/${pathname}`,
      {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${blobToken}`,
          'x-api-version': '7',
          'x-content-type': contentType,
          'x-add-random-suffix': '1',
          'x-cache-control-max-age': '31536000',
        },
        body: buffer,
      },
      15000
    );

    if (!uploadRes.ok) {
      const errText = await uploadRes.text().catch(() => '');
      console.error('[api/upload-media] Vercel Blob upload failed:', uploadRes.status, errText);
      return res.status(502).json({ error: '雲端 CDN 上傳失敗，請稍後再試。' });
    }

    const blob = await uploadRes.json();
    const latencyMs = Date.now() - startedAt;
    console.info(
      `[api/upload-media] ok folder=${folder} bytes=${buffer.length} latencyMs=${latencyMs} user=${user.email}`
    );

    return res.status(200).json({
      url: blob.url,
      pathname: blob.pathname || pathname,
      contentType,
      size: buffer.length,
      provider: 'vercel-blob',
      latencyMs,
    });
  } catch (err) {
    console.error('[api/upload-media] unexpected error:', err);
    return res.status(500).json({ error: '伺服器處理媒體上傳時發生錯誤。' });
  }
}
