// src/features/attendance/offlineSync.js — 將地下室離線暫存的點名批次同步至 Firestore

import { collection, doc, writeBatch, serverTimestamp } from 'firebase/firestore';
import { loadOfflineQueue, removeOfflineQueueBatch } from './offlineQueue';

/**
 * 嘗試將 localStorage 內所有待同步的點名批次寫入 Firestore。
 * 回傳 { syncedRecords, remainingBatches }。
 */
export async function flushOfflineAttendanceQueue({ db, fallbackAppId }) {
  if (!db) return { syncedRecords: 0, remainingBatches: loadOfflineQueue().length };
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { syncedRecords: 0, remainingBatches: loadOfflineQueue().length };
  }

  const queue = loadOfflineQueue();
  if (queue.length === 0) return { syncedRecords: 0, remainingBatches: 0 };

  let syncedRecords = 0;

  for (const item of queue) {
    const targetAppId = item.appId || fallbackAppId;
    if (!targetAppId || !Array.isArray(item.entries) || item.entries.length === 0) {
      removeOfflineQueueBatch(item.id);
      continue;
    }

    try {
      const batch = writeBatch(db);
      const colRef = collection(db, 'artifacts', targetAppId, 'public', 'data', 'attendance_logs');

      item.entries.forEach((entry) => {
        const targetRef = entry.existingLogId ? doc(colRef, entry.existingLogId) : doc(colRef);
        batch.set(targetRef, {
          studentId: entry.studentId,
          name: entry.name,
          class: entry.class || '',
          classNo: entry.classNo ?? '',
          status: entry.status,
          trainingClass: item.trainingClass,
          date: item.date,
          location: item.location || '學校壁球場',
          syncedFromOffline: true,
          timestamp: serverTimestamp(),
        });
      });

      await batch.commit();
      removeOfflineQueueBatch(item.id);
      syncedRecords += item.entries.length;
    } catch (err) {
      console.warn('Offline attendance batch sync deferred:', err?.message || err);
      break;
    }
  }

  return {
    syncedRecords,
    remainingBatches: loadOfflineQueue().length,
  };
}
