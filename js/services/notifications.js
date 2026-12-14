// Notification & Idempotent Reminder Delivery Service
import {
  listCollection,
  createItem,
  updateItem,
  batchDeleteDocs
} from './db.js';
import { combineDateAndTime } from '../utils/dates.js';

const LOCAL_NOTIFIED_KEY = 'cadence_notified_occurrences';

function getLocalNotifiedSet() {
  try {
    const raw = localStorage.getItem(LOCAL_NOTIFIED_KEY);
    return new Set(raw ? JSON.parse(raw) : []);
  } catch {
    return new Set();
  }
}

function markLocalNotified(occKey) {
  try {
    const set = getLocalNotifiedSet();
    set.add(occKey);
    localStorage.setItem(LOCAL_NOTIFIED_KEY, JSON.stringify(Array.from(set).slice(-200)));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearNotifiedForReminder(remId) {
  if (!remId) return;
  try {
    const prefix = `${remId}_`;
    const filtered = Array.from(getLocalNotifiedSet()).filter((k) => !k.startsWith(prefix));
    localStorage.setItem(LOCAL_NOTIFIED_KEY, JSON.stringify(filtered));
  } catch {
    // Ignore storage errors
  }
}

export function getBrowserNotificationStatus() {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  return Notification.permission;
}

export async function requestBrowserNotificationPermission() {
  if (!('Notification' in window)) return 'unsupported';
  if (Notification.permission === 'granted') return 'granted';
  if (Notification.permission === 'denied') return 'denied';
  return Notification.requestPermission();
}

export function getNotificationCapabilities() {
  const browserSupported = typeof window !== 'undefined' && 'Notification' in window;
  const swSupported = typeof navigator !== 'undefined' && 'serviceWorker' in navigator;
  const isStandalone =
    typeof window !== 'undefined' &&
    (window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true);

  return {
    browserSupported,
    swSupported,
    isStandalone,
    permission: getBrowserNotificationStatus(),
    backgroundNote:
      'On the ₹0 Firebase Spark plan, in-app and browser notifications fire reliably while the app tab or installed PWA is active. True background push delivery when all browser windows are closed requires Firebase Cloud Messaging (FCM) with a server-side scheduler (e.g., Firebase Cloud Functions on the Blaze plan or an external scheduled cron).'
  };
}

export async function showBrowserNotification(title, body, route = '#/reminders') {
  try {
    const medianLocal = window.median?.localNotification || window.gonative?.localNotification;
    if (medianLocal?.send) {
      medianLocal.send({ title, message: body });
    }
  } catch {
    // Ignore Median local notification errors
  }

  if (!('Notification' in window) || Notification.permission !== 'granted') return false;

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && reg.showNotification) {
        await reg.showNotification(title, {
          body,
          tag: `cadence-${Date.now()}`,
          data: { route }
        });
        return true;
      }
    }
    const n = new Notification(title, { body });
    n.onclick = () => {
      window.focus();
      window.location.hash = route;
      n.close();
    };
    return true;
  } catch {
    return false;
  }
}

export async function fetchNotifications(uid) {
  return listCollection(uid, 'notifications', 'createdAt', 'desc', 100);
}

export async function addInAppNotification(uid, { title, body = '', category = 'reminder', route = '#/reminders' }) {
  return createItem(uid, 'notifications', {
    title,
    body,
    category,
    route,
    read: false,
    createdAtIso: new Date().toISOString()
  });
}

export async function markNotificationRead(uid, notificationId) {
  return updateItem(uid, 'notifications', notificationId, { read: true });
}

export async function markAllNotificationsRead(uid, notifications) {
  const unread = notifications.filter((n) => !n.read);
  await Promise.all(unread.map((n) => updateItem(uid, 'notifications', n.id, { read: true })));
}

export async function clearAllNotifications(uid, notifications) {
  await batchDeleteDocs(uid, 'notifications', notifications.map((n) => n.id));
}

export async function checkAndDeliverDueReminders(uid, reminders, preferences, onDelivered) {
  if (!uid || !Array.isArray(reminders)) return;
  const now = new Date();
  const leadMs = (Number(preferences?.reminderLeadMinutes) || 0) * 60 * 1000;
  const localNotified = getLocalNotifiedSet();

  for (const rem of reminders) {
    if (rem.status === 'completed') continue;

    let triggerDate = null;
    if (rem.snoozedUntil) {
      triggerDate = new Date(rem.snoozedUntil);
    } else if (rem.date) {
      triggerDate = combineDateAndTime(rem.date, rem.time || '09:00');
    }
    if (!triggerDate || Number.isNaN(triggerDate.getTime())) continue;

    const effectiveTriggerMs = triggerDate.getTime() - leadMs;
    if (now.getTime() < effectiveTriggerMs) continue;

    const occurrenceKey = `${rem.id}_${triggerDate.toISOString()}`;
    if (rem.lastNotifiedOccurrence === occurrenceKey || localNotified.has(occurrenceKey)) {
      continue;
    }

    markLocalNotified(occurrenceKey);
    rem.lastNotifiedOccurrence = occurrenceKey;
    rem.lastNotifiedAt = new Date().toISOString();

    try {
      await updateItem(uid, 'reminders', rem.id, {
        lastNotifiedOccurrence: occurrenceKey,
        lastNotifiedAt: rem.lastNotifiedAt
      });
    } catch {
      // Continue delivering alarm even if Firestore sync is temporarily offline
    }

    if (preferences?.notificationsEnabled !== false) {
      addInAppNotification(uid, {
        title: `Alarm: ${rem.title}`,
        body: rem.description || `${rem.date} at ${rem.time || '09:00'} (${rem.priority || 'medium'})`,
        category: rem.category || 'reminder',
        route: '#/calendar'
      }).catch(() => {});
    }

    if (preferences?.browserNotificationsEnabled !== false && rem.notifyBrowser !== false) {
      showBrowserNotification(
        `VYRA TRACK Alarm: ${rem.title}`,
        rem.description || `Scheduled for ${rem.date} ${rem.time || ''}`,
        '#/calendar'
      ).catch(() => {});
    }

    if (onDelivered) await onDelivered(rem);
  }
}
