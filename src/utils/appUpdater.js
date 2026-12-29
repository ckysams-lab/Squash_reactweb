// src/utils/appUpdater.js
// 解決 iOS / Android「加到主畫面」書籤長期停留在舊版快取的問題：
// 1. 註冊 Service Worker 時加上 updateViaCache: 'none'，避免 Safari 永遠快取舊 sw.js
// 2. 每次開啟或從背景切回主畫面 App（visibilitychange / pageshow / focus）時檢查 /version.json
// 3. 偵測到 Vercel 新版本或 Vite 懶載入 Chunk 失效（vite:preloadError）時自動清快取並重載

/* global __BUILD_ID__ */

const RELOAD_GUARD_KEY = 'squash_pro_reloaded_build_id';
const CHUNK_RELOAD_TS_KEY = 'squash_pro_chunk_reload_ts';
const CHECK_THROTTLE_MS = 30 * 1000;
const PERIODIC_CHECK_MS = 5 * 60 * 1000;

export function getCurrentBuildId() {
  try {
    return typeof __BUILD_ID__ !== 'undefined' ? String(__BUILD_ID__) : 'dev';
  } catch {
    return 'dev';
  }
}

export function shouldReloadForBuild(currentBuildId, remoteBuildId, lastReloadedBuildId) {
  const current = String(currentBuildId || '').trim();
  const remote = String(remoteBuildId || '').trim();
  if (!current || current === 'dev' || !remote) return false;
  if (current === remote) return false;
  if (lastReloadedBuildId && String(lastReloadedBuildId).trim() === remote) return false;
  return true;
}

export function isChunkLoadError(error) {
  const msg = String(error?.message || error || '').toLowerCase();
  return (
    msg.includes('failed to fetch dynamically imported module') ||
    msg.includes('importing a module script failed') ||
    msg.includes('chunkloaderror') ||
    msg.includes('loading chunk') ||
    msg.includes('error loading dynamically imported module')
  );
}

export async function clearAllAppCaches() {
  try {
    if (typeof window !== 'undefined' && 'caches' in window) {
      const keys = await window.caches.keys();
      await Promise.all(keys.map((key) => window.caches.delete(key)));
    }
  } catch {
    // 忽略部分私密瀏覽模式的 caches API 限制
  }
}

let lastCheckAt = 0;
let lastSwUpdateAt = 0;
let isReloading = false;
let swRegistration = null;

async function forceFreshReload(nextBuildId) {
  if (isReloading || typeof window === 'undefined') return;
  isReloading = true;

  try {
    if (nextBuildId) {
      window.sessionStorage?.setItem(RELOAD_GUARD_KEY, String(nextBuildId));
    }
  } catch {
    // ignore storage errors
  }

  await clearAllAppCaches();

  try {
    if (swRegistration) {
      swRegistration.active?.postMessage({ type: 'CLEAR_CACHES' });
      await swRegistration.update();
      swRegistration.waiting?.postMessage({ type: 'SKIP_WAITING' });
    }
  } catch {
    // ignore sw update errors
  }

  window.location.reload();
}

export async function checkForAppUpdate({ force = false } = {}) {
  if (typeof window === 'undefined' || typeof fetch === 'undefined') return false;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;

  const currentBuildId = getCurrentBuildId();
  if (!currentBuildId || currentBuildId === 'dev') return false;

  const now = Date.now();
  if (!force && now - lastCheckAt < CHECK_THROTTLE_MS) return false;
  lastCheckAt = now;

  try {
    const res = await fetch(`/version.json?t=${now}`, {
      cache: 'no-store',
      headers: { 'Cache-Control': 'no-cache' },
    });
    if (!res.ok) return false;
    const data = await res.json();
    const remoteBuildId = data?.buildId;

    let lastReloaded = '';
    try {
      lastReloaded = window.sessionStorage?.getItem(RELOAD_GUARD_KEY) || '';
    } catch {
      lastReloaded = '';
    }

    if (shouldReloadForBuild(currentBuildId, remoteBuildId, lastReloaded)) {
      await forceFreshReload(remoteBuildId);
      return true;
    }
  } catch {
    // 離線或網路波動時靜默略過，不影響離線點名使用
  }
  return false;
}

export function initAppUpdater() {
  if (typeof window === 'undefined') return;

  // 1. 註冊 Service Worker（updateViaCache: 'none' 確保 iOS Safari 每次都檢查新版 sw.js）
  if ('serviceWorker' in navigator) {
    const hadController = Boolean(navigator.serviceWorker.controller);

    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (hadController && !isReloading) {
        isReloading = true;
        window.location.reload();
      }
    });

    window.addEventListener('load', () => {
      navigator.serviceWorker
        .register('/sw.js', { updateViaCache: 'none' })
        .then((reg) => {
          swRegistration = reg;
          if (reg.waiting) {
            reg.waiting.postMessage({ type: 'SKIP_WAITING' });
          }
          reg.addEventListener('updatefound', () => {
            const installing = reg.installing;
            if (!installing) return;
            installing.addEventListener('statechange', () => {
              if (installing.state === 'installed' && navigator.serviceWorker.controller) {
                installing.postMessage({ type: 'SKIP_WAITING' });
              }
            });
          });
        })
        .catch(() => null);
    });
  }

  // 2. 攔截 Vite 動態載入舊 Chunk 失敗事件（部署新版本後點分頁必中）
  window.addEventListener('vite:preloadError', (event) => {
    event?.preventDefault?.();
    let lastTs = 0;
    try {
      lastTs = Number(window.sessionStorage?.getItem(CHUNK_RELOAD_TS_KEY) || 0);
    } catch {
      lastTs = 0;
    }
    if (Date.now() - lastTs < 15000) return;
    try {
      window.sessionStorage?.setItem(CHUNK_RELOAD_TS_KEY, String(Date.now()));
    } catch {
      // ignore
    }
    forceFreshReload('');
  });

  // 3. 主畫面書籤每次從背景喚醒 / 切回頁面 / 恢復連線時立即檢查新版本（統一納入 30 秒節流，避免 focus + visibilitychange 重複請求 /sw.js）
  const triggerCheck = () => {
    if (document.visibilityState === 'hidden') return;
    const now = Date.now();
    if (now - lastSwUpdateAt >= CHECK_THROTTLE_MS) {
      lastSwUpdateAt = now;
      swRegistration?.update?.().catch(() => null);
    }
    checkForAppUpdate();
  };

  window.addEventListener('load', () => {
    checkForAppUpdate({ force: true });
  });
  document.addEventListener('visibilitychange', triggerCheck);
  window.addEventListener('focus', triggerCheck);
  window.addEventListener('online', triggerCheck);
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) {
      checkForAppUpdate({ force: true });
    } else {
      triggerCheck();
    }
  });

  // 4. 長時間停留在 App 內時每 5 分鐘靜默檢查一次
  window.setInterval(() => {
    if (document.visibilityState === 'visible') {
      checkForAppUpdate();
    }
  }, PERIODIC_CHECK_MS);
}
