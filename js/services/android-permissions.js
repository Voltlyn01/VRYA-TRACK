// Android Permission Management (Native VyraNative Bridge + Median.co + Web)
import { openModal } from '../components/modal.js';
import { showToast } from '../components/toast.js';
import { icon } from '../utils/icons.js';
import { getBrowserNotificationStatus, requestBrowserNotificationPermission } from './notifications.js';
import { getNativeBridge } from './native-bridge.js';

export const ANDROID_PERMISSIONS = {
  NOTIFICATIONS: 'android.permission.POST_NOTIFICATIONS',
  EXACT_ALARM: 'android.permission.SCHEDULE_EXACT_ALARM',
  OVERLAY: 'android.permission.SYSTEM_ALERT_WINDOW'
};

export function isMedianAndroid() {
  if (typeof window === 'undefined') return false;
  const hasBridge = Boolean(window.VyraNative || window.median || window.gonative);
  const ua = navigator.userAgent || '';
  return hasBridge || /gonative|median/i.test(ua);
}

function getMedianBridge() {
  if (typeof window === 'undefined') return null;
  return window.median || window.gonative || null;
}

/**
 * Checks real permission status via VyraNative -> Median -> Web Notification API.
 * Never returns a false 'granted' or misleading 'unavailable'.
 */
export async function checkAndroidPermissionStatus(permission) {
  const nativeBridge = getNativeBridge();
  if (nativeBridge) {
    try {
      if (permission === ANDROID_PERMISSIONS.NOTIFICATIONS && nativeBridge.hasNotificationPermission) {
        return nativeBridge.hasNotificationPermission() ? 'granted' : 'denied';
      }
      if (permission === ANDROID_PERMISSIONS.EXACT_ALARM && nativeBridge.hasExactAlarmPermission) {
        return nativeBridge.hasExactAlarmPermission() ? 'granted' : 'denied';
      }
      if (permission === ANDROID_PERMISSIONS.OVERLAY && nativeBridge.hasOverlayPermission) {
        return nativeBridge.hasOverlayPermission() ? 'granted' : 'denied';
      }
    } catch {
      // Fall through
    }
  }

  const bridge = getMedianBridge();
  if (bridge) {
    try {
      const permApi = bridge.android?.permissions || bridge.permissions;
      if (permApi?.status) {
        const res = await permApi.status([permission]);
        const entry = res?.permissions?.[permission] ?? res?.[permission] ?? res?.status;
        if (entry === true || entry === 'granted' || entry === 'GRANTED') return 'granted';
        if (entry === false || entry === 'denied' || entry === 'DENIED') return 'denied';
      }
      if (permission === ANDROID_PERMISSIONS.OVERLAY && bridge.android?.overlay?.canDrawOverlays) {
        const allowed = await bridge.android.overlay.canDrawOverlays();
        return allowed ? 'granted' : 'denied';
      }
    } catch {
      // Fall through
    }
  }

  if (permission === ANDROID_PERMISSIONS.NOTIFICATIONS) {
    const browserStatus = getBrowserNotificationStatus();
    if (browserStatus === 'granted') return 'granted';
    if (browserStatus === 'denied') return 'denied';
    if (browserStatus === 'default') return 'prompt';
    return 'browser_unsupported';
  }

  return isMedianAndroid() ? 'prompt' : 'android_apk_only';
}

export async function openAndroidNotificationSettings() {
  const nativeBridge = getNativeBridge();
  if (nativeBridge?.openNotificationSettings) {
    try { nativeBridge.openNotificationSettings(); return true; } catch { /* ignore */ }
  }
  const bridge = getMedianBridge();
  try {
    if (bridge?.android?.settings?.openNotifications) {
      await bridge.android.settings.openNotifications();
      return true;
    }
    if (bridge?.android?.permissions?.openAppSettings) {
      await bridge.android.permissions.openAppSettings();
      return true;
    }
    if (bridge?.app?.openAppSettings) {
      await bridge.app.openAppSettings();
      return true;
    }
    if (bridge?.onesignal?.openAppSettings) {
      await bridge.onesignal.openAppSettings();
      return true;
    }
  } catch {
    // Fall through
  }
  showToast('Open Android Settings → Apps → VYRA TRACK → Notifications.', 'info', 5000);
  return false;
}

export async function openAndroidExactAlarmSettings() {
  const nativeBridge = getNativeBridge();
  if (nativeBridge?.openExactAlarmSettings) {
    try { nativeBridge.openExactAlarmSettings(); return true; } catch { /* ignore */ }
  }
  const bridge = getMedianBridge();
  try {
    if (bridge?.android?.permissions?.openAppSettings) {
      await bridge.android.permissions.openAppSettings();
      return true;
    }
    if (bridge?.app?.openAppSettings) {
      await bridge.app.openAppSettings();
      return true;
    }
  } catch {
    // Fall through
  }
  showToast('Open Android Settings → Apps → Special app access → Alarms & reminders → VYRA TRACK.', 'info', 5000);
  return false;
}

export async function openAndroidOverlaySettings() {
  const nativeBridge = getNativeBridge();
  if (nativeBridge?.openOverlaySettings) {
    try { nativeBridge.openOverlaySettings(); return true; } catch { /* ignore */ }
  }
  const bridge = getMedianBridge();
  try {
    if (bridge?.android?.settings?.openOverlaySettings) {
      await bridge.android.settings.openOverlaySettings();
      return true;
    }
    if (bridge?.android?.permissions?.request) {
      await bridge.android.permissions.request([ANDROID_PERMISSIONS.OVERLAY]);
      return true;
    }
    if (bridge?.permissions?.request) {
      await bridge.permissions.request([ANDROID_PERMISSIONS.OVERLAY]);
      return true;
    }
    if (bridge?.android?.permissions?.openAppSettings) {
      await bridge.android.permissions.openAppSettings();
      return true;
    }
    if (bridge?.app?.openAppSettings) {
      await bridge.app.openAppSettings();
      return true;
    }
  } catch {
    // Fall through
  }
  showToast(
    isMedianAndroid()
      ? 'Open Android Settings → Apps → Special app access → Display over other apps → VYRA TRACK.'
      : 'System-wide overlay requires the Android APK; in-app floating mini-timer works in your browser.',
    'info',
    5000
  );
  return false;
}

async function performPostNotificationsRequest() {
  const nativeBridge = getNativeBridge();
  if (nativeBridge?.requestNotificationPermission) {
    try {
      nativeBridge.requestNotificationPermission();
      return nativeBridge.hasNotificationPermission?.() ? 'granted' : 'prompt';
    } catch {
      // Fall through
    }
  }
  const bridge = getMedianBridge();
  if (bridge) {
    try {
      const permApi = bridge.android?.permissions || bridge.permissions;
      if (permApi?.request) {
        const res = await permApi.request([ANDROID_PERMISSIONS.NOTIFICATIONS]);
        const granted = res?.permissions?.[ANDROID_PERMISSIONS.NOTIFICATIONS] === 'granted' || res?.granted === true;
        if (granted) return 'granted';
      }
      if (bridge.onesignal?.register) {
        await bridge.onesignal.register();
      }
    } catch {
      // Fall back to Web Notification API
    }
  }
  const webRes = await requestBrowserNotificationPermission();
  return webRes === 'granted' ? 'granted' : webRes === 'denied' ? 'denied' : 'prompt';
}

export function promptNotificationPermissionWithRationale(onComplete = () => {}) {
  openModal({
    title: 'Enable Alarm & Reminder Notifications',
    maxWidth: '440px',
    bodyHtml: `
      <div class="flex items-start gap-3 mb-3">
        <span class="stat-icon-pill" style="flex-shrink: 0;">${icon('bell', 18)}</span>
        <p class="text-secondary" style="font-size: var(--text-sm); line-height: 1.55;">
          VYRA TRACK uses <strong>Notifications</strong> (<code>POST_NOTIFICATIONS</code> on Android 13+) to alert you on time for:
        </p>
      </div>
      <ul class="text-secondary mb-3" style="font-size: var(--text-xs); line-height: 1.7; padding-left: 18px; list-style: disc;">
        <li>Scheduled clock alarms and calendar reminders</li>
        <li>Countdown timer completion alerts</li>
        <li>Daily IST check-in reminders (7 AM, 11 AM, 4 PM, 10 PM)</li>
      </ul>
      <p class="text-muted" style="font-size: var(--text-xs); line-height: 1.5;">
        If you decline, in-app alarms and the Notification Center will still work while the app is open.
      </p>
    `,
    footerHtml: `
      <button type="button" class="btn btn-secondary btn-sm" id="notif-rationale-cancel">Not Now</button>
      <button type="button" class="btn btn-primary btn-sm" id="notif-rationale-allow">${icon('check', 14)} Allow Notifications</button>
    `,
    onMount: (el, close) => {
      el.querySelector('#notif-rationale-cancel')?.addEventListener('click', () => {
        close();
        onComplete('dismissed');
      });
      el.querySelector('#notif-rationale-allow')?.addEventListener('click', async () => {
        const status = await performPostNotificationsRequest();
        close();
        if (status === 'granted') {
          showToast('Notifications enabled for alarms, timers, and reminders.', 'success');
        } else {
          showToast('Notification permission was not granted. You can enable it anytime in Android Settings.', 'warning', 4500);
        }
        onComplete(status);
      });
    }
  });
}

export function promptOverlayPermissionWithRationale(onComplete = () => {}) {
  openModal({
    title: 'Allow Display Over Other Apps',
    maxWidth: '460px',
    bodyHtml: `
      <div class="flex items-start gap-3 mb-3">
        <span class="stat-icon-pill" style="flex-shrink: 0; color: var(--gold-primary); border-color: var(--gold-border); background: var(--gold-soft-bg);">${icon('clock', 18)}</span>
        <p class="text-secondary" style="font-size: var(--text-sm); line-height: 1.55;">
          Enabling <strong>Floating Timer Overlays</strong> requires Android's <strong>Display over other apps</strong> (<code>SYSTEM_ALERT_WINDOW</code>) special access.
        </p>
      </div>
      <p class="text-muted" style="font-size: var(--text-xs); line-height: 1.55;">
        You will be redirected to Android's special-access settings to grant this permission. If you deny or skip it, normal in-app timers and alarms continue working normally.
      </p>
    `,
    footerHtml: `
      <button type="button" class="btn btn-secondary btn-sm" id="overlay-rationale-cancel">Keep In-App Only</button>
      <button type="button" class="btn btn-primary btn-sm" id="overlay-rationale-open">${icon('settings', 14)} Open Overlay Settings</button>
    `,
    onMount: (el, close) => {
      el.querySelector('#overlay-rationale-cancel')?.addEventListener('click', () => {
        close();
        onComplete('denied');
      });
      el.querySelector('#overlay-rationale-open')?.addEventListener('click', async () => {
        await openAndroidOverlaySettings();
        close();
        const status = await checkAndroidPermissionStatus(ANDROID_PERMISSIONS.OVERLAY);
        onComplete(status);
      });
    }
  });
}
