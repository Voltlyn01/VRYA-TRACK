// Settings View — Account, Appearance, Notifications, Preferences, Export & Account Deletion
import { escapeHtml } from '../utils/validators.js';
import { icon } from '../utils/icons.js';
import { updateUserPreferences } from '../services/db.js';
import { signOutUser } from '../services/auth.js';
import {
  getBrowserNotificationStatus,
  requestBrowserNotificationPermission,
  getNotificationCapabilities
} from '../services/notifications.js';
import { exportAllUserData } from '../services/export-delete.js';
import { openDeleteAccountModal } from '../components/delete-account-modal.js';
import { showToast } from '../components/toast.js';

export function renderSettingsView(container, ctx) {
  const { user, preferences, refreshPreferences } = ctx;
  const notifStatus = getBrowserNotificationStatus();
  const caps = getNotificationCapabilities();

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
              <div class="text-muted mono" style="font-size: var(--text-xs);">UID: ${escapeHtml(user?.uid || '—')}</div>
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
                <div style="font-size: var(--text-sm); font-weight: 500;">Browser Notification Permission</div>
                <div class="text-muted" style="font-size: var(--text-xs);">Current status: <strong class="mono">${escapeHtml(notifStatus)}</strong></div>
              </div>
              <button type="button" class="btn btn-secondary btn-sm" id="settings-req-notif" ${notifStatus === 'granted' || notifStatus === 'unsupported' ? 'disabled' : ''}>
                ${notifStatus === 'granted' ? 'Permission Granted' : 'Request Permission'}
              </button>
            </div>

            <label class="checkbox-row">
              <input type="checkbox" id="pref-inapp-notif" ${preferences?.notificationsEnabled !== false ? 'checked' : ''} />
              <span>Enable in-app Notification Center alerts</span>
            </label>

            <label class="checkbox-row">
              <input type="checkbox" id="pref-browser-notif" ${preferences?.browserNotificationsEnabled ? 'checked' : ''} />
              <span>Send browser notifications for due reminders</span>
            </label>

            <div class="form-group" style="max-width: 240px; margin-bottom: 0;">
              <label class="form-label">Reminder Lead Time (minutes before)</label>
              <select class="select" id="pref-lead-mins">
                ${[0, 5, 10, 15, 30].map((m) => `
                  <option value="${m}" ${Number(preferences?.reminderLeadMinutes || 0) === m ? 'selected' : ''}>${m === 0 ? 'At exact time' : `${m} minutes before`}</option>
                `).join('')}
              </select>
            </div>

            <p class="text-muted" style="font-size: var(--text-xs); line-height: 1.5;">
              ${escapeHtml(caps.backgroundNote)}
            </p>
          </div>
        </section>

        <section class="card">
          <div class="card-header">
            <h3 class="card-title">${icon('settings', 15)} Regional & App Preferences</h3>
          </div>
          <form id="prefs-form">
            <div class="form-row">
              <div class="form-group">
                <label class="form-label">Timezone</label>
                <input class="input" name="timezone" value="${escapeHtml(preferences?.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone)}" />
              </div>
              <div class="form-group">
                <label class="form-label">Date Format</label>
                <select class="select" name="dateFormat">
                  ${['MMM D, YYYY', 'YYYY-MM-DD', 'DD/MM/YYYY', 'MM/DD/YYYY'].map((fmt) => `
                    <option value="${fmt}" ${(preferences?.dateFormat || 'MMM D, YYYY') === fmt ? 'selected' : ''}>${fmt}</option>
                  `).join('')}
                </select>
              </div>
            </div>
            <div class="form-row">
              <div class="form-group">
                <label class="form-label">Week Starts On</label>
                <select class="select" name="weekStartsOn">
                  <option value="1" ${(preferences?.weekStartsOn ?? 1) === 1 ? 'selected' : ''}>Monday</option>
                  <option value="0" ${preferences?.weekStartsOn === 0 ? 'selected' : ''}>Sunday</option>
                </select>
              </div>
              <div class="form-group">
                <label class="form-label">Default Calendar View</label>
                <select class="select" name="defaultCalendarView">
                  ${['month', 'week', 'day', 'agenda'].map((v) => `
                    <option value="${v}" ${(preferences?.defaultCalendarView || 'month') === v ? 'selected' : ''}>${v.charAt(0).toUpperCase() + v.slice(1)}</option>
                  `).join('')}
                </select>
              </div>
            </div>
            <button type="submit" class="btn btn-primary btn-sm">Save Preferences</button>
          </form>
        </section>

        <section class="card">
          <div class="card-header">
            <h3 class="card-title">${icon('alert-triangle', 15)} Smart Task Recovery</h3>
          </div>
          <div class="flex-col gap-3">
            <label class="checkbox-row">
              <input type="checkbox" id="pref-smart-recovery" ${preferences?.smartRecoveryEnabled !== false && localStorage.getItem('cadence_smart_recovery') !== '0' ? 'checked' : ''} />
              <span>Enable automatic recommendations for overdue, delayed, and at-risk tasks</span>
            </label>
            <div class="form-row" style="max-width: 360px;">
              <div class="form-group" style="margin-bottom: 0;">
                <label class="form-label">Workday Start Hour (0–23)</label>
                <input class="input" type="number" min="0" max="23" id="pref-work-start" value="${preferences?.workStartHour ?? 9}" />
              </div>
              <div class="form-group" style="margin-bottom: 0;">
                <label class="form-label">Workday End Hour (0–23)</label>
                <input class="input" type="number" min="1" max="23" id="pref-work-end" value="${preferences?.workEndHour ?? 21}" />
              </div>
            </div>
            <div>
              <button type="button" class="btn btn-secondary btn-sm" id="save-recovery-prefs">Save Recovery Settings</button>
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

  container.querySelector('#settings-signout')?.addEventListener('click', () => signOutUser());

  container.querySelector('#settings-req-notif')?.addEventListener('click', async () => {
    const res = await requestBrowserNotificationPermission();
    if (res === 'granted') {
      await updateUserPreferences(user.uid, { browserNotificationsEnabled: true });
      showToast('Browser notifications enabled', 'success');
      await refreshPreferences();
    } else {
      showToast('Permission not granted', 'warning');
      renderSettingsView(container, ctx);
    }
  });

  const saveNotifSettings = async () => {
    await updateUserPreferences(user.uid, {
      notificationsEnabled: container.querySelector('#pref-inapp-notif').checked,
      browserNotificationsEnabled: container.querySelector('#pref-browser-notif').checked,
      reminderLeadMinutes: Number(container.querySelector('#pref-lead-mins').value) || 0
    });
    showToast('Notification settings saved', 'success');
    await refreshPreferences();
  };

  container.querySelector('#pref-inapp-notif')?.addEventListener('change', saveNotifSettings);
  container.querySelector('#pref-browser-notif')?.addEventListener('change', saveNotifSettings);
  container.querySelector('#pref-lead-mins')?.addEventListener('change', saveNotifSettings);

  container.querySelector('#prefs-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    await updateUserPreferences(user.uid, {
      timezone: fd.get('timezone'),
      dateFormat: fd.get('dateFormat'),
      weekStartsOn: Number(fd.get('weekStartsOn')),
      defaultCalendarView: fd.get('defaultCalendarView')
    });
    showToast('Preferences saved', 'success');
    await refreshPreferences();
  });

  container.querySelector('#save-recovery-prefs')?.addEventListener('click', async () => {
    const enabled = container.querySelector('#pref-smart-recovery').checked;
    const workStartHour = Math.min(23, Math.max(0, Number(container.querySelector('#pref-work-start').value) || 9));
    const workEndHour = Math.min(23, Math.max(workStartHour + 1, Number(container.querySelector('#pref-work-end').value) || 21));
    localStorage.setItem('cadence_smart_recovery', enabled ? '1' : '0');
    await updateUserPreferences(user.uid, {
      smartRecoveryEnabled: enabled,
      workStartHour,
      workEndHour
    });
    showToast('Smart Task Recovery settings saved', 'success');
    await refreshPreferences();
  });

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
