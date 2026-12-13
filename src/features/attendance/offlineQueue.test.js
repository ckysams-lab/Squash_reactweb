import { describe, it, expect } from 'vitest';
import {
  loadOfflineQueue,
  enqueueOfflineAttendanceBatch,
  removeOfflineQueueBatch,
  countQueuedRecords,
  buildQueuedLogLookup,
} from './offlineQueue';

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

describe('offlineQueue', () => {
  it('enqueues, deduplicates same student/date/class, counts, and removes batches', () => {
    const mem = createMemoryStorage();
    const q1 = enqueueOfflineAttendanceBatch(
      {
        appId: 'test-app',
        date: '2026-12-13',
        trainingClass: '校隊A班',
        location: '地下壁球場',
        entries: [
          { studentId: 's1', studentName: '陳小明', status: 'present', pointsAwarded: 5 },
          { studentId: 's2', studentName: '李大文', status: 'late', pointsAwarded: 3 },
        ],
      },
      mem
    );
    expect(countQueuedRecords(q1)).toBe(2);

    // 同一學生改為請假應自動覆蓋而非重複累計
    const q2 = enqueueOfflineAttendanceBatch(
      {
        appId: 'test-app',
        date: '2026-12-13',
        trainingClass: '校隊A班',
        location: '地下壁球場',
        entries: [{ studentId: 's2', studentName: '李大文', status: 'excused', pointsAwarded: 0 }],
      },
      mem
    );
    expect(countQueuedRecords(q2)).toBe(2);

    const lookup = buildQueuedLogLookup(q2, '2026-12-13', '校隊A班');
    expect(lookup.s1.status).toBe('present');
    expect(lookup.s2.status).toBe('excused');
    expect(lookup.s2.offlineQueued).toBe(true);

    const afterRemove = removeOfflineQueueBatch(q2[0].id, mem);
    expect(countQueuedRecords(afterRemove)).toBe(1);
    expect(loadOfflineQueue(mem).length).toBe(1);
  });
});
