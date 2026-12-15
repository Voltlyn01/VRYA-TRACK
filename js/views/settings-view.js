// Settings View — Account, Appearance, Notifications, Preferences, Export & Account Deletion
import { escapeHtml } from '../utils/validators.js';
import { icon } from '../utils/icons.js';
import { updateUserPreferences } from '../services/db.js';
import { signOutUser } from '../services/auth.js';
import {
  getBrowserNotificationStatus
} from '../services/notifications.js';
import { syncDailyNotifsPreferenceToSw } from '../services/daily-notifications.js';
import {
  ANDROID_PERMISSIONS,
  checkAndroidPermissionStatus,
  promptNotificationPermissionWithRationale,
  promptOverlayPermissionWithRationale,
  openAndroidNotificationSettings,
  openAndroidExactAlarmSettings,
  openAndroidOverlaySettings
} from '../services/android-permissions.js';
import { nativeShowFloatingTimer, nativeHideFloatingTimer } from '../services/native-bridge.js';
import { exportAllUserData } from '../services/export-delete.js';
import { openDeleteAccountModal } from '../components/delete-account-modal.js';
import { showToast } from '../components/toast.js';

export function renderSettingsView(container, ctx) {
  const { user, preferences, refreshPreferences } = ctx;
  const notifStatus = getBrowserNotificationStatus();

  container.innerHTML = `
    <div style="max-width: 760px;">
      <div class="page-header">
        <div>
          <h2 class="page-heading">Settings</h2>
          <p class="page-subtitle">Customize appearance, notifications, regional preferences, and privacy.</p>
        </div>
      </div>

      <div class="flex-col gap-4">
        <section class="card">
          <div class="card-header">
            <h3 class="card-title">${icon('user', 15)} Account</h3>
            <a href="#/profile" class="btn btn-ghost btn-sm">Edit Profile</a>
          </div>
          <div class="flex items-center justify-between" style="flex-wrap: wrap; gap: 12px;">
            <div>
              <div style="font-size: var(--text-sm); font-weight: 500;">${escapeHtml(user?.email || '—')}</div>
              <div class="text-muted" style="font-size: var(--text-xs);">Signed in with Google</div>
            </div>
            <button type="button" class="btn btn-secondary btn-sm" id="settings-signout">
              ${icon('log-out', 14)} Sign out
            </button>
          </div>
        </section>

        <section class="card">
          <div class="card-header">
            <h3 class="card-title">${icon('bell', 15)} Notifications</h3>
          </div>
          <div class="flex-col gap-3">
            <div class="flex items-center justify-between" style="flex-wrap: wrap; gap: 8px;">
              <div>
                <div style="font-size: var(--text-sm); font-weight: 500;">Notification Permission</div>
                <div class="text-muted" style="font-size: var(--text-xs);">Status: <strong class="mono" id="settings-notif-status">${escapeHtml(notifStatus)}</strong> · Used for alarms, timers, reminders & streaks.</div>
              </div>
              <div class="toolbar-group">
                <button type="button" class="btn btn-secondary btn-sm" id="settings-req-notif" ${notifStatus === 'granted' ? 'disabled' : ''}>
                  ${notifStatus === 'granted' ? 'Permission Granted' : 'Request Permission'}
                </button>
                <button type="button" class="btn btn-secondary btn-sm" id="settings-open-notif-settings">
                  ${icon('settings', 13)} Notification Settings
                </button>
              </div>
            </div>

            <label class="checkbox-row">
              <input type="checkbox" id="pref-inapp-notif" ${preferences?.notificationsEnabled !== false ? 'checked' : ''} />
              <span>Enable in-app Notification Center alerts</span>
            </label>

            <label class="checkbox-row">
              <input type="checkbox" id="pref-browser-notif" ${preferences?.browserNotificationsEnabled ? 'checked' : ''} />
              <span>Send browser notifications for due reminders</span>
            </label>

            <label class="checkbox-row">
              <input type="checkbox" id="pref-daily-ist-notif" ${preferences?.dailyMotivationalNotifsEnabled !== false ? 'checked' : ''} />
              <span>Enable 4 Daily IST Notifications (7:00 AM, 11:00 AM, 4:00 PM, 10:00 PM IST)</span>
            </label>

            <label class="checkbox-row">
              <input type="checkbox" id="pref-task-reminders" ${preferences?.taskRemindersEnabled !== false ? 'checked' : ''} />
              <span>Enable Task Deadline Reminders</span>
            </label>

            ${notifStatus === 'denied' ? `
              <div class="alert" style="font-size: var(--text-xs); line-height: 1.5;">
                ${icon('alert-triangle', 15)}
                <span>Notifications are blocked. Open <strong>Notification Settings</strong> above (or Browser Site Settings → Notifications → Allow) to receive daily IST reminders.</span>
              </div>
            ` : ''}

            <div class="form-group" style="max-width: 240px; margin-bottom: 0;">
              <label class="form-label">Reminder Lead Time (minutes before)</label>
              <select class="select" id="pref-lead-mins">
                ${[0, 5, 10, 15, 30].map((m) => `
                  <option value="${m}" ${Number(preferences?.reminderLeadMinutes || 0) === m ? 'selected' : ''}>${m === 0 ? 'At exact time' : `${m} minutes before`}</option>
                `).join('')}
              </select>
            </div>
          </div>
        </section>

        <section class="card">
          <div class="card-header">
            <h3 class="card-title">${icon('clock', 15)} Floating Overlays (Display Over Other Apps)</h3>
          </div>
          <div class="flex-col gap-3">
            <p class="text-muted" style="font-size: var(--text-xs); line-height: 1.55;">
              Optional Android special access used only if you enable floating timer or reminder overlays. Normal in-app timers and alarms work without it.
            </p>
            <div class="flex items-center justify-between" style="flex-wrap: wrap; gap: 8px;">
              <div>
                <div style="font-size: var(--text-sm); font-weight: 500;">Exact Alarm Permission</div>
                <div class="text-muted" style="font-size: var(--text-xs);">Status: <strong class="mono" id="settings-exact-alarm-status">Checking...</strong> · Used for exact-time native Android alarms.</div>
              </div>
              <button type="button" class="btn btn-secondary btn-sm" id="settings-open-exact-alarm">
                ${icon('clock', 13)} Exact Alarm Settings
              </button>
            </div>

            <div class="flex items-center justify-between" style="flex-wrap: wrap; gap: 8px;">
              <div>
                <div style="font-size: var(--text-sm); font-weight: 500;">Overlay Access Status</div>
                <div class="text-muted" style="font-size: var(--text-xs);">Status: <strong class="mono" id="settings-overlay-status">Checking...</strong></div>
              </div>
              <button type="button" class="btn btn-secondary btn-sm" id="settings-open-overlay-settings">
                ${icon('settings', 13)} Overlay Settings
              </button>
            </div>
            <label class="checkbox-row">
              <input type="checkbox" id="pref-floating-overlay" ${preferences?.floatingOverlayEnabled ? 'checked' : ''} />
              <span>Enable Floating Timer & Reminder Overlays</span>
            </label>

            <label class="checkbox-row">
              <input type="checkbox" id="pref-persistent-timer" ${preferences?.persistentTimerNotif !== false ? 'checked' : ''} />
              <span>Show persistent background timer notification</span>
            </label>

            <label class="checkbox-row">
              <input type="checkbox" id="pref-auto-floating" ${preferences?.autoShowFloatingTimer ? 'checked' : ''} />
              <span>Auto-show floating timer window when timer starts</span>
            </label>

            <div class="form-group" style="max-width: 240px; margin-bottom: 0;">
              <label class="form-label">Default Timer Sound</label>
              <select class="select" id="pref-timer-tone">
                ${['chime', 'bell', 'pulse', 'silent'].map((t) => `
                  <option value="${t}" ${(preferences?.defaultTimerTone || 'chime') === t ? 'selected' : ''}>${t}</option>
                `).join('')}
              </select>
            </div>
          </div>
        </section>

        <section class="card">
          <div class="card-header">
            <h3 class="card-title">${icon('bell', 15)} Alarm Settings</h3>
          </div>
          <div class="flex-col gap-3">
            <label class="checkbox-row">
              <input type="checkbox" id="pref-alarms-enabled" ${preferences?.alarmsEnabled !== false ? 'checked' : ''} />
              <span>Enable scheduled native alarms</span>
            </label>

            <label class="checkbox-row">
              <input type="checkbox" id="pref-alarm-vibration" ${preferences?.alarmVibration !== false ? 'checked' : ''} />
              <span>Vibrate when alarm rings</span>
            </label>

            <label class="checkbox-row">
              <input type="checkbox" id="pref-fullscreen-alarm" ${preferences?.fullScreenAlarm !== false ? 'checked' : ''} />
              <span>Show full-screen alarm on lock screen (when permitted)</span>
            </label>

            <div class="form-row">
              <div class="form-group" style="margin-bottom: 0;">
                <label class="form-label">Default Alarm Sound</label>
                <select class="select" id="pref-alarm-tone">
                  ${['alarm', 'chime', 'bell', 'ringtone', 'silent'].map((t) => `
                    <option value="${t}" ${(preferences?.defaultAlarmTone || 'alarm') === t ? 'selected' : ''}>${t}</option>
                  `).join('')}
                </select>
              </div>
              <div class="form-group" style="margin-bottom: 0;">
                <label class="form-label">Default Snooze Duration</label>
                <select class="select" id="pref-snooze-mins">
                  ${[5, 10, 15].map((m) => `
                    <option value="${m}" ${Number(preferences?.snoozeMinutes || 5) === m ? 'selected' : ''}>${m} minutes</option>
                  `).join('')}
                </select>
              </div>
            </div>
          </div>
        </section>

        <section class="card">
          <div class="card-header">
            <h3 class="card-title text-danger">${icon('shield', 15)} Privacy & Data Control</h3>
          </div>
          <div class="flex-col gap-4">
            <div class="flex items-center justify-between" style="flex-wrap: wrap; gap: 12px;">
              <div>
                <div style="font-size: var(--text-sm); font-weight: 500;">Export Personal Data</div>
                <div class="text-muted" style="font-size: var(--text-xs);">Download a complete JSON copy of your profile, goals, tasks, reminders, and calendar events.</div>
              </div>
              <button type="button" class="btn btn-secondary btn-sm" id="export-data-btn">
                ${icon('download', 14)} Export JSON
              </button>
            </div>

            <hr style="border: none; border-top: 1px solid var(--border-subtle); margin: 0;" />

            <div class="flex items-center justify-between" style="flex-wrap: wrap; gap: 12px;">
              <div>
                <div class="text-danger" style="font-size: var(--text-sm); font-weight: 600;">Delete Account Permanently</div>
                <div class="text-muted" style="font-size: var(--text-xs);">Permanently deletes all Firestore data, history, and your Firebase Authentication account.</div>
              </div>
              <button type="button" class="btn btn-danger btn-sm" id="delete-account-btn">
                ${icon('trash-2', 14)} Delete Account
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>
  `;

  container.querySelector('#settings-signout')?.addEventListener('click', async () => {
    try {
      await signOutUser();
      showToast('Signed out', 'info');
    } catch (err) {
      showToast(err.message || 'Sign out failed', 'danger');
    }
  });

  checkAndroidPermissionStatus(ANDROID_PERMISSIONS.NOTIFICATIONS).then((st) => {
    const el = container.querySelector('#settings-notif-status');
    if (el) el.textContent = st;
  });

  checkAndroidPermissionStatus(ANDROID_PERMISSIONS.EXACT_ALARM).then((st) => {
    const el = container.querySelector('#settings-exact-alarm-status');
    if (el) {
      el.textContent = st === 'android_apk_only' ? 'Android APK Only' : st;
    }
  });

  checkAndroidPermissionStatus(ANDROID_PERMISSIONS.OVERLAY).then((st) => {
    const el = container.querySelector('#settings-overlay-status');
    if (el) {
      el.textContent = st === 'android_apk_only' ? 'Android APK Only (In-App Floating Timer)' : st;
    }
  });

  container.querySelector('#settings-open-exact-alarm')?.addEventListener('click', () => {
    openAndroidExactAlarmSettings();
  });

  container.querySelector('#settings-req-notif')?.addEventListener('click', () => {
    promptNotificationPermissionWithRationale(async (res) => {
      if (res === 'granted') {
        await updateUserPreferences(user.uid, { browserNotificationsEnabled: true });
        await refreshPreferences();
      } else {
        renderSettingsView(container, ctx);
      }
    });
  });

  container.querySelector('#settings-open-notif-settings')?.addEventListener('click', () => {
    openAndroidNotificationSettings();
  });

  container.querySelector('#settings-open-overlay-settings')?.addEventListener('click', () => {
    openAndroidOverlaySettings();
  });

  container.querySelector('#pref-floating-overlay')?.addEventListener('change', async (e) => {
    const cb = e.currentTarget;
    if (!cb.checked) {
      nativeHideFloatingTimer();
      await updateUserPreferences(user.uid, { floatingOverlayEnabled: false });
      showToast('Floating overlays disabled. In-app timers & alarms remain active.', 'info');
      await refreshPreferences();
      return;
    }

    const status = await checkAndroidPermissionStatus(ANDROID_PERMISSIONS.OVERLAY);
    if (status === 'granted' || status === 'android_apk_only') {
      if (status === 'granted') nativeShowFloatingTimer('Timer');
      await updateUserPreferences(user.uid, { floatingOverlayEnabled: true });
      showToast(
        status === 'granted'
          ? 'Floating overlays enabled.'
          : 'In-app floating mini-timer enabled (system-wide overlay activates in Android APK).',
        'success'
      );
      await refreshPreferences();
      return;
    }

    // Never grant overlay without SYSTEM_ALERT_WINDOW; explain and redirect to special-access settings
    cb.checked = false;
    promptOverlayPermissionWithRationale(async (nextStatus) => {
      if (nextStatus === 'granted') {
        await updateUserPreferences(user.uid, { floatingOverlayEnabled: true });
        showToast('Floating overlays enabled.', 'success');
        await refreshPreferences();
      } else {
        await updateUserPreferences(user.uid, { floatingOverlayEnabled: false });
        showToast('Display over other apps not granted. Normal in-app timers & alarms remain active.', 'info');
      }
    });
  });

  const saveNotifSettings = async () => {
    const dailyIstEnabled = container.querySelector('#pref-daily-ist-notif')?.checked !== false;
    await updateUserPreferences(user.uid, {
      notificationsEnabled: container.querySelector('#pref-inapp-notif').checked,
      browserNotificationsEnabled: container.querySelector('#pref-browser-notif').checked,
      dailyMotivationalNotifsEnabled: dailyIstEnabled,
      taskRemindersEnabled: container.querySelector('#pref-task-reminders')?.checked !== false,
      reminderLeadMinutes: Number(container.querySelector('#pref-lead-mins').value) || 0
    });
    syncDailyNotifsPreferenceToSw(dailyIstEnabled);
    showToast('Notification settings saved', 'success');
    await refreshPreferences();
  };

  const saveAlarmTimerSettings = async () => {
    await updateUserPreferences(user.uid, {
      alarmsEnabled: container.querySelector('#pref-alarms-enabled')?.checked !== false,
      alarmVibration: container.querySelector('#pref-alarm-vibration')?.checked !== false,
      fullScreenAlarm: container.querySelector('#pref-fullscreen-alarm')?.checked !== false,
      defaultAlarmTone: container.querySelector('#pref-alarm-tone')?.value || 'alarm',
      snoozeMinutes: Number(container.querySelector('#pref-snooze-mins')?.value) || 5,
      persistentTimerNotif: container.querySelector('#pref-persistent-timer')?.checked !== false,
      autoShowFloatingTimer: Boolean(container.querySelector('#pref-auto-floating')?.checked),
      defaultTimerTone: container.querySelector('#pref-timer-tone')?.value || 'chime'
    });
    showToast('Alarm & timer settings saved', 'success');
    await refreshPreferences();
  };

  container.querySelector('#pref-inapp-notif')?.addEventListener('change', saveNotifSettings);
  container.querySelector('#pref-browser-notif')?.addEventListener('change', saveNotifSettings);
  container.querySelector('#pref-daily-ist-notif')?.addEventListener('change', saveNotifSettings);
  container.querySelector('#pref-task-reminders')?.addEventListener('change', saveNotifSettings);
  container.querySelector('#pref-lead-mins')?.addEventListener('change', saveNotifSettings);

  container.querySelector('#pref-alarms-enabled')?.addEventListener('change', saveAlarmTimerSettings);
  container.querySelector('#pref-alarm-vibration')?.addEventListener('change', saveAlarmTimerSettings);
  container.querySelector('#pref-fullscreen-alarm')?.addEventListener('change', saveAlarmTimerSettings);
  container.querySelector('#pref-alarm-tone')?.addEventListener('change', saveAlarmTimerSettings);
  container.querySelector('#pref-snooze-mins')?.addEventListener('change', saveAlarmTimerSettings);
  container.querySelector('#pref-persistent-timer')?.addEventListener('change', saveAlarmTimerSettings);
  container.querySelector('#pref-auto-floating')?.addEventListener('change', saveAlarmTimerSettings);
  container.querySelector('#pref-timer-tone')?.addEventListener('change', saveAlarmTimerSettings);

  container.querySelector('#export-data-btn')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      await exportAllUserData(user.uid);
      showToast('Data exported as JSON', 'success');
    } catch (err) {
      showToast(err.message || 'Export failed', 'danger');
    } finally {
      btn.disabled = false;
    }
  });

  container.querySelector('#delete-account-btn')?.addEventListener('click', () => openDeleteAccountModal());
}
