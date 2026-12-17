// Terms & Conditions View + Versioned Acceptance Gate
import { CURRENT_TERMS_VERSION, signOutUser } from '../services/auth.js';
import { updateUserProfile } from '../services/db.js';
import { showToast } from '../components/toast.js';
import { formatDateTime } from '../utils/dates.js';
import { escapeHtml } from '../utils/validators.js';
import { icon } from '../utils/icons.js';

export const TERMS_SECTIONS = [
  { title: '1. Acceptance of Terms', body: 'By accessing or using VYRA TRACK ("the Service"), you agree to be bound by these Terms & Conditions. If you do not agree, you must not access the dashboard and may sign out or delete your account at any time.' },
  { title: '2. Account Registration', body: 'Access to the Service requires an active Google account. Each account is provisioned with an isolated personal workspace tied to your unique Firebase Authentication UID.' },
  { title: '3. Google Authentication', body: 'Authentication is handled exclusively via Google Sign-In through Firebase Authentication. The Service does not collect or store your Google password.' },
  { title: '4. User Responsibilities', body: 'You are responsible for maintaining the security of your Google account and device sessions, and for all goals, tasks, journal entries, and other content you create within your workspace.' },
  { title: '5. Personal Data Handling', body: 'Your goals, tasks, calendar events, reminders, habits, streaks, daily records, journal entries, and settings are private to your account. We do not sell, rent, or publicly share your private account information.' },
  { title: '6. Cloud Storage', body: 'Data is stored in Google Cloud Firestore under strict per-UID security rules and synchronized across your signed-in devices. Offline persistence may cache data locally in your browser.' },
  { title: '7. User-Generated Content', body: 'You retain full ownership of all personal records, journal entries, and planning data you enter into the Service. Optional achievement share cards only include the summary metrics you explicitly choose to export or share.' },
  { title: '8. Reminder and Notification Limitations', body: 'In-app and browser notifications depend on browser permissions, device power-saving settings, and active app or Progressive Web App (PWA) sessions. On the zero-cost Firebase Spark tier without a paid server-side push scheduler, background delivery when all browser windows are closed is not guaranteed.' },
  { title: '9. Free-Tier Limitations', body: 'This application is configured to operate within free-tier quotas (such as Firebase Spark plan daily read/write limits and static hosting limits). Heavy usage exceeding free-tier quotas may temporarily pause synchronization until quotas reset.' },
  { title: '10. Service Availability', body: 'The Service is provided on an "as-is" and "as-available" basis without uptime guarantees. Scheduled maintenance, third-party outages, or browser updates may temporarily affect availability.' },
  { title: '11. Account Suspension', body: 'Accounts used to abuse infrastructure, attempt unauthorized access to other users’ data, or violate applicable law may be restricted or terminated.' },
  { title: '12. Account Deletion', body: 'You may permanently delete your account at any time from Settings → Privacy → Delete Account or from your Profile page. Deletion requires recent Google reauthentication and permanently removes your profile, goals, tasks, reminders, events, habits, streaks, records, journal entries, notifications, and authentication record.' },
  { title: '13. Third-Party Services', body: 'The Service relies on Google Firebase (Authentication and Cloud Firestore) and static web hosting providers. Your use of Google Sign-In is also subject to Google’s applicable terms and privacy policies.' },
  { title: '14. Intellectual Property', body: 'The application source code, interface design, and branding belong to the application maintainer, while your personal data and content remain yours.' },
  { title: '15. Changes to Terms', body: 'These Terms may be updated when features or legal requirements materially change. When the Terms version changes, you will be asked to review and accept the updated version before continuing to the dashboard.' },
  { title: '16. Contact Information', body: 'For questions, data inquiries, or support, please contact the instance administrator or repository maintainer where this application is hosted.' }
];

export function renderTermsView(container, { user, profile, requireAcceptance = false, onAccepted = null }) {
  const acceptedVersion = profile?.termsAcceptedVersion;
  const acceptedAt = profile?.termsAcceptedAt;

  const contentHtml = `
    <div style="max-width: 780px; margin: 0 auto;">
      <div class="page-header">
        <div>
          <h1 class="page-heading">Terms & Conditions</h1>
          <p class="page-subtitle">
            Version ${escapeHtml(CURRENT_TERMS_VERSION)}
            ${acceptedVersion === CURRENT_TERMS_VERSION && acceptedAt
              ? ` · Accepted on ${escapeHtml(formatDateTime(acceptedAt))}`
              : ''}
          </p>
        </div>
        ${requireAcceptance ? `
          <button type="button" class="btn btn-secondary btn-sm" id="terms-signout-btn">
            ${icon('log-out', 14)} Sign out
          </button>
        ` : ''}
      </div>

      ${requireAcceptance ? `
        <div class="alert mb-4">
          ${icon('file-text', 16)}
          <div>
            <strong>Action required:</strong> Please review and accept the current Terms & Conditions (v${escapeHtml(CURRENT_TERMS_VERSION)}) to access your dashboard.
          </div>
        </div>
      ` : ''}

      <div class="card vyra-premium-card" style="position: relative; padding: var(--space-6);">
        <div class="vyra-share-top-bar"></div>
        <div class="flex-col gap-4" style="position: relative; z-index: 1;">
          ${TERMS_SECTIONS.map((sec, idx) => `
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

        ${requireAcceptance ? `
          <div class="mt-4" style="padding-top: var(--space-4); display: flex; flex-direction: column; gap: var(--space-3);">
            <label class="checkbox-row">
              <input type="checkbox" id="terms-agree-checkbox" />
              <span>I have read and agree to the Terms & Conditions (Version ${escapeHtml(CURRENT_TERMS_VERSION)}).</span>
            </label>
            <div class="flex items-center gap-3">
              <button type="button" class="btn btn-primary" id="terms-accept-btn" disabled>
                ${icon('check', 15)} Accept & Continue to Dashboard
              </button>
            </div>
          </div>
        ` : `
          <div class="mt-4 text-muted" style="font-size: var(--text-xs);">
            Accepted Version: <span class="mono">${escapeHtml(acceptedVersion || '—')}</span>
          </div>
        `}
      </div>
    </div>
  `;

  if (requireAcceptance) {
    container.innerHTML = `<div style="min-height: 100vh; padding: var(--space-6) var(--space-4); background: var(--bg-app);">${contentHtml}</div>`;
  } else {
    container.innerHTML = contentHtml;
  }

  if (requireAcceptance) {
    const checkbox = container.querySelector('#terms-agree-checkbox');
    const acceptBtn = container.querySelector('#terms-accept-btn');
    checkbox?.addEventListener('change', () => {
      acceptBtn.disabled = !checkbox.checked;
    });

    acceptBtn?.addEventListener('click', async () => {
      acceptBtn.disabled = true;
      acceptBtn.textContent = 'Saving...';
      try {
        await updateUserProfile(user.uid, {
          termsAcceptedVersion: CURRENT_TERMS_VERSION,
          termsAcceptedAt: new Date().toISOString()
        });
        showToast('Terms accepted. Welcome to VYRA TRACK.', 'success');
        if (onAccepted) await onAccepted();
      } catch (err) {
        showToast(err.message || 'Failed to record acceptance', 'danger');
        acceptBtn.disabled = false;
        acceptBtn.textContent = 'Accept & Continue to Dashboard';
      }
    });

    container.querySelector('#terms-signout-btn')?.addEventListener('click', async () => {
      await signOutUser();
    });
  }
}
