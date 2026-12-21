// src/features/rbac/model.js — 多教練權限分級（RBAC）與白牌品牌客製（White-Label）純函式引擎

export const OWNER_EMAIL_WHITELIST = [
  'ckysams@bcklas.edu.hk',
  'coach123456@bcklas.edu.hk',
];

export const DEFAULT_BRANDING = {
  clubName: '正覺壁球',
  clubSubtitle: 'BCKLAS SQUASH',
  systemTitle: '正覺壁球管理系統',
  accentColor: '#2563eb',
};

export const BRAND_COLOR_PRESETS = [
  { id: 'blue', label: '專業藍', hex: '#2563eb' },
  { id: 'indigo', label: '皇家靛', hex: '#4f46e5' },
  { id: 'emerald', label: '賽場綠', hex: '#059669' },
  { id: 'amber', label: '冠軍金', hex: '#d97706' },
  { id: 'rose', label: '競技紅', hex: '#e11d48' },
  { id: 'slate', label: '極致黑', hex: '#0f172a' },
];

export const NEUTRAL_BRANDING = {
  clubName: '壁球管理系統',
  clubSubtitle: 'SQUASH MANAGEMENT SYSTEM',
  systemTitle: '壁球管理系統',
  accentColor: '#2563eb',
};

/**
 * 解析白牌品牌設定（任何缺漏欄位自動安全回退：預設主校隊沿用正覺壁球，其他新註冊球會一律中性白牌）
 */
export function resolveBranding(systemConfig = {}) {
  const cfg = systemConfig || {};
  const isOtherClub = Boolean(cfg.tenantId && cfg.tenantId !== 'bcklas-squash-core-v1');
  const fallback = isOtherClub ? NEUTRAL_BRANDING : DEFAULT_BRANDING;
  const clubName = (cfg.clubName || '').trim() || fallback.clubName;
  const clubSubtitle = (cfg.clubSubtitle || '').trim() || fallback.clubSubtitle;
  const systemTitle = (cfg.systemTitle || '').trim() || `${clubName}管理系統`;
  const rawColor = (cfg.accentColor || '').trim();
  const accentColor = /^#[0-9a-fA-F]{6}$/.test(rawColor) ? rawColor : fallback.accentColor;

  return {
    clubName,
    clubSubtitle,
    systemTitle,
    accentColor,
    schoolLogo: cfg.schoolLogo || null,
  };
}

/**
 * 依角色回傳完整權限矩陣
 */
export function getPermissionsForRole(coachRole) {
  if (coachRole === 'owner') {
    return {
      isOwner: true,
      isAssistant: false,
      isStaff: true,
      canViewFinance: true,
      canManageSettings: true,
      canManageStaff: true,
      canDeleteStudents: true,
      canManageAccounts: true,
      canManageAttendance: true,
      canManageUmpire: true,
      canManageAssessments: true,
      canBroadcastAlerts: true,
      roleLabel: '總教練',
      roleBadge: 'Owner 完整權限',
    };
  }
  if (coachRole === 'assistant') {
    return {
      isOwner: false,
      isAssistant: true,
      isStaff: true,
      canViewFinance: false,
      canManageSettings: false,
      canManageStaff: false,
      canDeleteStudents: false,
      canManageAccounts: false,
      canManageAttendance: true,
      canManageUmpire: true,
      canManageAssessments: true,
      canBroadcastAlerts: true,
      roleLabel: '駐場助教',
      roleBadge: 'Assistant 教學權限',
    };
  }
  return {
    isOwner: false,
    isAssistant: false,
    isStaff: false,
    canViewFinance: false,
    canManageSettings: false,
    canManageStaff: false,
    canDeleteStudents: false,
    canManageAccounts: false,
    canManageAttendance: false,
    canManageUmpire: false,
    canManageAssessments: false,
    canBroadcastAlerts: false,
    roleLabel: '學員',
    roleBadge: '現役隊員',
  };
}

/**
 * 解析目前登入者的 RBAC 角色（owner | assistant | student）與權限
 */
export function resolveCoachAccess({ role, userEmail = '', staffDirectory = [] } = {}) {
  const email = String(userEmail || '').trim().toLowerCase();

  if (role === 'student' || email.endsWith('@bcklas.squash')) {
    return {
      coachRole: 'student',
      staffProfile: null,
      permissions: getPermissionsForRole('student'),
    };
  }

  // 1. 總教練白名單永遠擁有 owner 權限，絕不鎖死
  if (OWNER_EMAIL_WHITELIST.includes(email)) {
    const matched = (staffDirectory || []).find((m) => String(m.email || '').toLowerCase() === email) || null;
    return {
      coachRole: 'owner',
      staffProfile: matched,
      permissions: getPermissionsForRole('owner'),
    };
  }

  // 2. 比對 staffDirectory 內的教練／助教名冊
  const staffEntry = (staffDirectory || []).find(
    (m) => String(m.email || '').trim().toLowerCase() === email && m.active !== false
  );

  if (staffEntry) {
    const resolved = staffEntry.role === 'assistant' ? 'assistant' : 'owner';
    return {
      coachRole: resolved,
      staffProfile: staffEntry,
      permissions: getPermissionsForRole(resolved),
    };
  }

  // 3. 其他既有教練帳號（尚未加入 staffDirectory）預設維持 owner 相容性
  if (role === 'admin') {
    return {
      coachRole: 'owner',
      staffProfile: null,
      permissions: getPermissionsForRole('owner'),
    };
  }

  return {
    coachRole: 'student',
    staffProfile: null,
    permissions: getPermissionsForRole('student'),
  };
}
