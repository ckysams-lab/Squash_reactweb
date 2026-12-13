// src/features/attendance/offlineQueue.js — 地下室無訊號離線點名佇列（localStorage 持久化）

export const OFFLINE_ATTENDANCE_STORAGE_KEY = 'squash_pro_offline_attendance_queue_v1';
export const OFFLINE_QUEUE_CHANGED_EVENT = 'squash-offline-queue-changed';

function getStorage(storageOverride) {
  if (storageOverride) return storageOverride;
  if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
  return null;
}

function notifyQueueChanged() {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent(OFFLINE_QUEUE_CHANGED_EVENT));
  }
}

export function loadOfflineQueue(storageOverride = null) {
  const storage = getStorage(storageOverride);
  if (!storage) return [];
  try {
    const raw = storage.getItem(OFFLINE_ATTENDANCE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveOfflineQueue(queue, storageOverride = null) {
  const storage = getStorage(storageOverride);
  if (!storage) return;
  try {
    storage.setItem(OFFLINE_ATTENDANCE_STORAGE_KEY, JSON.stringify(queue));
    notifyQueueChanged();
  } catch {
    // storage quota exceeded or private mode
  }
}

/**
 * 將一批離線點名紀錄存入佇列，同日期+同班別+同學員自動去重覆蓋
 */
export function enqueueOfflineAttendanceBatch(
  { appId, date, trainingClass, location, entries = [] },
  storageOverride = null
) {
  if (!entries.length) return loadOfflineQueue(storageOverride);
  const current = loadOfflineQueue(storageOverride);
  const incomingKeys = new Set(entries.map((e) => `${date}|${trainingClass}|${e.studentId}`));

  // 移除舊批次中重複的學員紀錄，避免離線多次修改產生重複資料
  const cleaned = current
    .map((batch) => ({
      ...batch,
      entries: (batch.entries || []).filter(
        (e) => !incomingKeys.has(`${batch.date}|${batch.trainingClass}|${e.studentId}`)
      ),
    }))
    .filter((batch) => batch.entries.length > 0);

  const newBatch = {
    id: `offline_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    appId,
    date,
    trainingClass,
    location,
    queuedAt: new Date().toISOString(),
    entries,
  };

  const next = [...cleaned, newBatch];
  saveOfflineQueue(next, storageOverride);
  return next;
}

export function removeOfflineQueueBatch(batchId, storageOverride = null) {
  const current = loadOfflineQueue(storageOverride);
  const next = current.filter((b) => b.id !== batchId);
  saveOfflineQueue(next, storageOverride);
  return next;
}

export function countQueuedRecords(queue = []) {
  return queue.reduce((sum, batch) => sum + (Array.isArray(batch.entries) ? batch.entries.length : 0), 0);
}

/**
 * 依指定日期與班別，整理目前尚在離線佇列中的學員點名狀態（{ [studentId]: entry }）
 */
export function buildQueuedLogLookup(queue = [], date, trainingClass) {
  const map = {};
  queue.forEach((batch) => {
    if (batch.date === date && batch.trainingClass === trainingClass) {
      (batch.entries || []).forEach((entry) => {
        map[entry.studentId] = { ...entry, offlineQueued: true, batchId: batch.id };
      });
    }
  });
  return map;
}
