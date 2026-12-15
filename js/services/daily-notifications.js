// Automatic Daily IST Notifications Service (Asia/Kolkata, UTC+05:30)
import { addInAppNotification, showBrowserNotification } from './notifications.js';
import { IST_TIMEZONE, DAILY_IST_SCHEDULE, getIstDateTimeParts } from '../utils/dates.js';

export { IST_TIMEZONE, DAILY_IST_SCHEDULE, getIstDateTimeParts };
const DAILY_SENT_KEY = 'vyra_daily_ist_sent';

function getSentSet() {
  try {
    const raw = localStorage.getItem(DAILY_SENT_KEY);
    return new Set(raw ? JSON.parse(raw) : []);
  } catch {
    return new Set();
  }
}

function markSent(key) {
  try {
    const set = getSentSet();
    set.add(key);
    localStorage.setItem(DAILY_SENT_KEY, JSON.stringify(Array.from(set).slice(-60)));
  } catch {
    // Ignore storage errors
  }
}

export async function syncDailyNotifsPreferenceToSw(enabled) {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  try {
    const reg = await navigator.serviceWorker.ready;
    if (reg?.active) {
      reg.active.postMessage({ type: 'DAILY_IST_PREF', enabled: Boolean(enabled) });
    }
    if (enabled && 'periodicSync' in reg) {
      const status = await navigator.permissions?.query?.({ name: 'periodic-background-sync' }).catch(() => null);
      if (!status || status.state === 'granted') {
        await reg.periodicSync.register('vyra-daily-ist-notifs', { minInterval: 30 * 60 * 1000 }).catch(() => {});
      }
    }
  } catch {
    // Ignore SW sync errors on unsupported browsers
  }
}

export async function checkAndDeliverDailyIstNotifications(uid, preferences, onDelivered) {
  if (!uid) return;
  if (preferences?.dailyMotivationalNotifsEnabled === false) return;
  if (preferences?.notificationsEnabled === false) return;

  const ist = getIstDateTimeParts(new Date());
  const sent = getSentSet();

  for (const slot of DAILY_IST_SCHEDULE) {
    const slotMinutes = slot.hour * 60 + slot.minute;
    // Deliver within a 59-minute window from scheduled IST time, at most once per IST date
    if (ist.totalMinutes < slotMinutes || ist.totalMinutes >= slotMinutes + 59) {
      continue;
    }

    const dedupeKey = `${slot.id}_${ist.dateKey}`;
    if (sent.has(dedupeKey)) continue;

    markSent(dedupeKey);

    addInAppNotification(uid, {
      title: slot.title,
      body: slot.body,
      category: 'daily_ist',
      route: '#/dashboard'
    }).catch(() => {});

    if (preferences?.browserNotificationsEnabled !== false) {
      showBrowserNotification(
        `VYRA TRACK — ${slot.title}`,
        slot.body,
        '#/dashboard'
      ).catch(() => {});
    }

    if (onDelivered) await onDelivered(slot);
  }
}
