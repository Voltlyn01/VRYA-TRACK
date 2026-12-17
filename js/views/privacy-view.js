// Privacy Policy View — User-Friendly Data Collection, Storage & Deletion Disclosure
import { CURRENT_TERMS_VERSION } from '../services/auth.js';
import { escapeHtml } from '../utils/validators.js';
import { icon } from '../utils/icons.js';

export const PRIVACY_SECTIONS = [
  {
    title: '1. Overview & Commitment',
    body: 'VYRA TRACK ("the Service", developed by Suvajit Saha) is a personal productivity tracker for daily tasks, calendar events, clock alarms, streaks, and daily records. We collect only the minimum data needed to authenticate your account and synchronize your personal workspace.'
  },
  {
    title: '2. Information We Collect',
    body: 'When you sign in with Google, we receive your Google email address, display name, and profile photo URL. Inside your workspace, we store the tasks, goals, calendar events, reminders/alarms, daily records, streak counts, notification items, and app preferences you create.'
  },
  {
    title: '3. How Your Data Is Stored & Protected',
    body: 'Your cloud data is stored securely in Google Cloud Firestore and isolated to your authenticated Google account. Offline caching may store your workspace locally in your browser so you can continue working when disconnected.'
  },
  {
    title: '4. Android App Permissions & Local Alarms',
    body: 'In the Android app, alarms and countdown timers are stored privately on your device so they can ring reliably offline and after a device restart. Notification, Exact Alarm, and optional Floating Overlay permissions are used only for alarms, timers, and your daily reminders.'
  },
  {
    title: '5. Data Sharing & Third-Party Services',
    body: 'We do not sell, rent, or trade your personal information. The Service uses Google Firebase for authentication and cloud storage, and Vercel for web hosting. VYRA TRACK never collects or stores your Google password.'
  },
  {
    title: '6. Data Export & Account Deletion',
    body: 'You can download a complete JSON copy of your data at any time from Profile (3-dot menu → Export Data) or Settings → Privacy & Data Control. You can permanently delete your account from Profile or Settings; after Google reauthentication, all cloud data and your account record are permanently removed.'
  },
  {
    title: '7. Policy Updates & Contact',
    body: 'This Privacy Policy may be updated when features or legal requirements change. For questions or data inquiries, please contact the application maintainer (Suvajit Saha) via the hosting repository or support channel.'
  }
];

export function renderPrivacyView(container) {
  container.innerHTML = `
    <div style="max-width: 780px; margin: 0 auto;">
      <div class="page-header">
        <div>
          <h1 class="page-heading">Privacy Policy</h1>
          <p class="page-subtitle">Effective Version ${escapeHtml(CURRENT_TERMS_VERSION)} · VYRA TRACK · Developed by Suvajit Saha</p>
        </div>
        <div class="toolbar-group">
          <a href="#/terms" class="btn btn-secondary btn-sm">${icon('file-text', 14)} Terms & Conditions</a>
          <a href="#/settings" class="btn btn-secondary btn-sm">${icon('settings', 14)} Settings</a>
        </div>
      </div>

      <div class="card vyra-premium-card" style="position: relative; padding: var(--space-6);">
        <div class="vyra-share-top-bar"></div>
        <div class="flex-col gap-4" style="position: relative; z-index: 1;">
          ${PRIVACY_SECTIONS.map((sec, idx) => `
            <section style="border-bottom: 1px solid var(--border-subtle); padding-bottom: var(--space-4);">
              <div class="flex items-center gap-2 mb-1">
                <span class="badge badge-gold mono" style="font-size: 10px;">${String(idx + 1).padStart(2, '0')}</span>
                <h2 style="font-size: var(--text-md); font-weight: 600; color: var(--text-primary);">
                  ${escapeHtml(sec.title.replace(/^\d+\.\s*/, ''))}
                </h2>
              </div>
              <p class="text-secondary" style="font-size: var(--text-sm); line-height: 1.65;">
                ${escapeHtml(sec.body)}
              </p>
            </section>
          `).join('')}
        </div>
      </div>
    </div>
  `;
}
