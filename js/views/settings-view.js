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
    <div style="max-width: 760px; margin: 0 auto;">
      <div class="page-header">
        <div>
          <h2 class="page-heading">Settings</h2>
          <p class="page-subtitle">Customize appearance, notifications, regional preferences, and privacy.</p>
        </div>
      </div>

      <div class="flex-col gap-4">
        <section class="card vyra-premium-card" style="position: relative;">
          <div class="vyra-share-top-bar"></div>
          <div class="card-header" style="position: relative; z-index: 1;">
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
                <div class="text-muted" style="font-size: var(--text-xs);">Status: <strong class="mono" id="settings-notif-status">${escapeHtml(notifStatus)}</strong> · Used for focus timer, task reminders & daily IST alerts.</div>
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
            <h3 class="card-title">${icon('clock', 15)} Focus Timer & Floating Overlay</h3>
          </div>
          <div class="flex-col gap-3">
            <p class="text-muted" style="font-size: var(--text-xs); line-height: 1.55;">
              Optional Android special access used only if you enable floating focus timer overlays. Normal in-app focus sessions work without it.
            </p>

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
              <label class="form-label">Default Focus Sound</label>
              <select class="select" id="pref-timer-tone">
                ${['chime', 'bell', 'pulse', 'silent'].map((t) => `
                  <option value="${t}" ${(preferences?.defaultTimerTone || 'chime') === t ? 'selected' : ''}>${t}</option>
                `).join('')}
              </select>
            </div>
          </div>
        </section>

        <section class="card" style="border-color: rgba(165, 31, 53, 0.35); background: rgba(165, 31, 53, 0.04);">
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

  checkAndroidPermissionStatus(ANDROID_PERMISSIONS.OVERLAY).then((st) => {
    const el = container.querySelector('#settings-overlay-status');
    if (el) {
      el.textContent = st === 'android_apk_only' ? 'Android APK Only (In-App Floating Timer)' : st;
    }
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

  const saveTimerSettings = async () => {
    await updateUserPreferences(user.uid, {
      persistentTimerNotif: container.querySelector('#pref-persistent-timer')?.checked !== false,
      autoShowFloatingTimer: Boolean(container.querySelector('#pref-auto-floating')?.checked),
      defaultTimerTone: container.querySelector('#pref-timer-tone')?.value || 'chime'
    });
    showToast('Focus timer settings saved', 'success');
    await refreshPreferences();
  };

  container.querySelector('#pref-inapp-notif')?.addEventListener('change', saveNotifSettings);
  container.querySelector('#pref-browser-notif')?.addEventListener('change', saveNotifSettings);
  container.querySelector('#pref-daily-ist-notif')?.addEventListener('change', saveNotifSettings);
  container.querySelector('#pref-task-reminders')?.addEventListener('change', saveNotifSettings);
  container.querySelector('#pref-lead-mins')?.addEventListener('change', saveNotifSettings);

  container.querySelector('#pref-persistent-timer')?.addEventListener('change', saveTimerSettings);
  container.querySelector('#pref-auto-floating')?.addEventListener('change', saveTimerSettings);
  container.querySelector('#pref-timer-tone')?.addEventListener('change', saveTimerSettings);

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
