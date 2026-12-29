// src/hooks/useUrgentAlerts.js — 即時暴雨／颱風／改期推播訂閱與 PWA OS 通知觸發

import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { collection, onSnapshot, query, orderBy, limit } from 'firebase/firestore';
import { db } from '../firebase';
import { shouldShowAlertToUser } from '../features/alerts/model';

const SEEN_STORAGE_KEY = 'squash_pro_notified_alerts_v1';

function loadSeenIds() {
  try {
    const raw = localStorage.getItem(SEEN_STORAGE_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(arr) ? arr : []);
  } catch {
    return new Set();
  }
}

function persistSeenIds(set) {
  try {
    localStorage.setItem(SEEN_STORAGE_KEY, JSON.stringify([...set].slice(-80)));
  } catch {
    // ignore storage errors
  }
}

/**
 * 透過 Service Worker（支援 Android / iOS PWA）或原生 Notification API 彈出系統推播
 */
export async function dispatchOsNotification({ title, body, tag, url = '/schedules' }) {
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (Notification.permission !== 'granted') return false;

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.ready;
      if (reg?.showNotification) {
        await reg.showNotification(title, {
          body: body || '',
          tag: tag || 'squash-pro-alert',
          renotify: true,
          vibrate: [200, 100, 200],
          data: { url },
        });
        return true;
      }
    }
    // 桌面瀏覽器後備
    new Notification(title, { body: body || '', tag: tag || 'squash-pro-alert' });
    return true;
  } catch {
    return false;
  }
}

export function useUrgentAlerts({ user, role, currentUserInfo, appId, toast }) {
  const [rawAlerts, setRawAlerts] = useState([]);
  const [dismissedIds, setDismissedIds] = useState(() => new Set());
  const [notifPermission, setNotifPermission] = useState(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
    return Notification.permission;
  });

  const seenRef = useRef(loadSeenIds());
  const initialLoadedRef = useRef(false);

  useEffect(() => {
    if (!user || !appId) {
      setRawAlerts([]);
      return undefined;
    }

    const colRef = query(
      collection(db, 'artifacts', appId, 'public', 'data', 'urgent_alerts'),
      orderBy('createdAtMs', 'desc'),
      limit(30)
    );
    const unsub = onSnapshot(
      colRef,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));

        setRawAlerts(list);

        // 針對新抵達的有效緊急通知，觸發系統推播
        const now = Date.now();
        list.forEach((alert) => {
          if (!shouldShowAlertToUser(alert, { role, currentUserInfo }, now)) return;
          if (seenRef.current.has(alert.id)) return;

          seenRef.current.add(alert.id);
          persistSeenIds(seenRef.current);

          // 剛登入載入既有未過期通知時，若距離發布 < 30 分鐘也補發系統通知；或即時收到新推播立刻觸發
          const ageMs = now - (alert.createdAtMs || 0);
          if (initialLoadedRef.current || ageMs < 30 * 60 * 1000) {
            dispatchOsNotification({
              title: alert.title || '壁球校隊緊急通知',
              body: alert.message || '',
              tag: `alert-${alert.id}`,
              url: alert.targetUrl || '/schedules',
            });
          }
        });
        initialLoadedRef.current = true;
      },
      (err) => {
        console.warn('urgent_alerts listener error:', err?.message || err);
      }
    );

    return () => unsub();
  }, [user, appId, role, currentUserInfo]);

  const activeAlerts = useMemo(() => {
    const now = Date.now();
    return rawAlerts.filter((a) => shouldShowAlertToUser(a, { role, currentUserInfo }, now));
  }, [rawAlerts, role, currentUserInfo]);

  const visibleBannerAlerts = useMemo(
    () => activeAlerts.filter((a) => !dismissedIds.has(a.id)),
    [activeAlerts, dismissedIds]
  );

  const dismissBannerAlert = useCallback((id) => {
    setDismissedIds((prev) => {
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  }, []);

  const requestNotificationPermission = useCallback(async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      toast?.warning('目前瀏覽器不支援系統推播；iPhone 請先「加入主畫面」開啟 App 後再啟用。');
      return 'unsupported';
    }
    try {
      const perm = await Notification.requestPermission();
      setNotifPermission(perm);
      if (perm === 'granted') {
        toast?.success('已開啟暴雨／改期系統推播通知！');
        await dispatchOsNotification({
          title: '正覺壁球通知已啟用',
          body: '日後如有暴雨停課、訓練改期或比賽集合通知，將即時推送至此裝置。',
          tag: 'squash-pro-welcome',
          url: '/schedules',
        });
      } else if (perm === 'denied') {
        toast?.warning('推播通知已被瀏覽器封鎖，請於手機／瀏覽器網站設定中重新允許通知。');
      }
      return perm;
    } catch {
      return notifPermission;
    }
  }, [notifPermission, toast]);

  return {
    allAlerts: rawAlerts,
    activeAlerts,
    visibleBannerAlerts,
    dismissBannerAlert,
    notifPermission,
    requestNotificationPermission,
  };
}
