// src/features/platform/tenants.js — 多租戶壁球 SaaS 平台核心規則與工具函式（純函式，可單元測試）
import { APP_ID } from '../../config';

export const DEFAULT_TENANT_ID = APP_ID || 'bcklas-squash-core-v1';
export const TENANT_STORAGE_KEY = 'squash_platform_active_tenant_v1';

// 平台總管（Super Admin）白名單：僅此名單可見「平台總管後台」管理全部 20+ 間球會
export const SUPER_ADMIN_EMAILS = [
  'ckysams@bcklas.edu.hk',
  'coach123456@bcklas.edu.hk',
];

export const RESERVED_SLUGS = new Set([
  'admin', 'platform', 'api', 'app', 'www', 'login', 'register', 'public', 'system', 'default', 'test',
]);

export const PLAN_META = {
  trial: { label: '免費試用', maxStudents: 25, badgeCls: 'bg-amber-100 text-amber-800 border-amber-200' },
  starter: { label: '基礎校隊版', maxStudents: 60, badgeCls: 'bg-blue-100 text-blue-800 border-blue-200' },
  pro: { label: '專業球會 Pro', maxStudents: 500, badgeCls: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
  suspended: { label: '已暫停', maxStudents: 0, badgeCls: 'bg-rose-100 text-rose-800 border-rose-200' },
};

export function isSuperAdminEmail(email = '') {
  return SUPER_ADMIN_EMAILS.includes(String(email || '').trim().toLowerCase());
}

/**
 * 將使用者輸入的球會代碼正規化為安全的租戶 ID（僅限小寫英文、數字與連字號，長度 3..32）
 */
export function normalizeClubSlug(raw = '') {
  const cleaned = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-');
  if (cleaned.length < 3 || cleaned.length > 32) return '';
  if (RESERVED_SLUGS.has(cleaned)) return '';
  return cleaned;
}

/**
 * 取得指定租戶的學員專用登入網域（預設校隊沿用 bcklas.squash，其餘新球會使用 <tenantId>.squash 確保跨校學號絕不撞號！）
 */
export function getTenantStudentDomain(tenantId = DEFAULT_TENANT_ID) {
  if (!tenantId || tenantId === DEFAULT_TENANT_ID) return 'bcklas.squash';
  return `${tenantId}.squash`;
}

/**
 * 解析啟動時的租戶 ID：優先讀取網址 ?club=<slug>，其次讀取本機記錄，最後回退預設校隊
 */
export function resolveInitialTenantId(searchStr = '') {
  try {
    const query = searchStr || (typeof window !== 'undefined' ? window.location.search : '');
    const params = new URLSearchParams(query);
    const fromUrl = normalizeClubSlug(params.get('club') || '');
    if (fromUrl) {
      if (typeof localStorage !== 'undefined') localStorage.setItem(TENANT_STORAGE_KEY, fromUrl);
      return fromUrl;
    }
    if (params.get('club') === DEFAULT_TENANT_ID) {
      if (typeof localStorage !== 'undefined') localStorage.setItem(TENANT_STORAGE_KEY, DEFAULT_TENANT_ID);
      return DEFAULT_TENANT_ID;
    }
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem(TENANT_STORAGE_KEY);
      if (saved) return saved;
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_TENANT_ID;
}

/**
 * 產生指定球會的專屬登入網址
 */
export function buildClubPortalUrl(tenantId) {
  if (typeof window === 'undefined') return `/?club=${tenantId}`;
  const origin = window.location.origin;
  if (!tenantId || tenantId === DEFAULT_TENANT_ID) return origin;
  return `${origin}/?club=${encodeURIComponent(tenantId)}`;
}
