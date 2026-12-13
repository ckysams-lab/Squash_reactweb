// src/features/alerts/model.js — 暴雨／颱風／改期緊急推播模板、過濾與訊息格式化（純函式）

import { isStudentInTrainingClass } from '../classes/model';

export const ALERT_PRESETS = [
  {
    id: 'black_rain',
    category: 'weather',
    severity: 'critical',
    label: '黑雨／紅雨停課',
    title: '暴雨警告：今日壁球訓練取消',
    message: '天文台已發出紅色／黑色暴雨警告信號，為保障學員安全，今日所有壁球訓練暫停一次。補課安排將於稍後公佈。',
    durationHours: 12,
    targetUrl: '/schedules',
  },
  {
    id: 'typhoon_t8',
    category: 'weather',
    severity: 'critical',
    label: '八號風球停課',
    title: '颱風警告：訓練暫停通知',
    message: '受熱帶氣旋影響，八號或以上烈風或暴風信號生效／即將懸掛，今日壁球訓練即時取消，請學員留於安全地方。',
    durationHours: 24,
    targetUrl: '/schedules',
  },
  {
    id: 'reschedule',
    category: 'reschedule',
    severity: 'warning',
    label: '訓練改期／轉場',
    title: '訓練時間／場地異動通知',
    message: '原定之壁球訓練因場地安排需調整時間或地點，請立即點入「訓練日程表」查看最新安排。',
    durationHours: 48,
    targetUrl: '/schedules',
  },
  {
    id: 'match_call',
    category: 'match',
    severity: 'info',
    label: '比賽集合／上場急報',
    title: '賽事集合提醒',
    message: '請參賽隊員提前 20 分鐘到達球場熱身及報到，並帶齊球拍、護目鏡與校隊球衣。',
    durationHours: 12,
    targetUrl: '/league',
  },
];

/**
 * 判斷一則緊急通知是否仍有效（未過期且 active !== false）
 */
export function isAlertActive(alert, nowMs = Date.now()) {
  if (!alert || alert.active === false) return false;
  if (alert.expiresAt) {
    const exp = typeof alert.expiresAt === 'number'
      ? alert.expiresAt
      : Date.parse(alert.expiresAt);
    if (!Number.isNaN(exp) && exp < nowMs) return false;
  }
  return true;
}

/**
 * 判斷一則緊急通知是否應顯示給目前登入者
 */
export function shouldShowAlertToUser(alert, { role, currentUserInfo } = {}, nowMs = Date.now()) {
  if (!isAlertActive(alert, nowMs)) return false;
  if (role === 'admin') return true;
  const target = (alert.targetClass || 'ALL').trim();
  if (!target || target === 'ALL') return true;
  if (!currentUserInfo) return true;
  return isStudentInTrainingClass(currentUserInfo, target);
}

/**
 * 格式化為可直接貼上 WhatsApp / 家長群組的緊急通告文字
 */
export function formatAlertWhatsAppText(alert = {}) {
  const prefix =
    alert.severity === 'critical'
      ? '🚨【緊急停課／天氣通知】'
      : alert.severity === 'warning'
      ? '⚠️【訓練改期／場地異動】'
      : '📢【壁球校隊重要通知】';
  const scope = alert.targetClass && alert.targetClass !== 'ALL'
    ? `對象：${alert.targetClass}`
    : '對象：全體壁球校隊隊員及家長';
  return [
    `${prefix} ${alert.title || ''}`.trim(),
    scope,
    '--------------------------------',
    alert.message || '',
    '--------------------------------',
    '請登入「正覺壁球管理系統」查看最新日程與詳情。',
  ].join('\n');
}
