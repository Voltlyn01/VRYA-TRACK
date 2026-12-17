// User Profile View — Google Photo, Email, Display Name, Personal Bio & 3-Dot Settings Menu
import { escapeHtml, sanitizeText } from '../utils/validators.js';
import { formatDateTime } from '../utils/dates.js';
import { updateUserProfile } from '../services/db.js';
import { signOutUser } from '../services/auth.js';
import { exportAllUserData } from '../services/export-delete.js';
import { openDeleteAccountModal } from '../components/delete-account-modal.js';
import { showToast } from '../components/toast.js';
import { icon } from '../utils/icons.js';

let activeDocClickHandler = null;
let activeDocKeyHandler = null;

export function renderProfileView(container, ctx) {
  const { user, profile, refreshProfile } = ctx;
  const displayName = profile?.displayName || user?.displayName || '';
  const fullName = profile?.fullName || user?.displayName || '—';
  const email = user?.email || profile?.email || '—';
  const photoURL = profile?.photoURL || user?.photoURL || '';
  const createdAt = profile?.createdAt || user?.metadata?.creationTime;

  container.innerHTML = `
    <div style="max-width: 680px; margin: 0 auto;">
      <div class="page-header" style="flex-wrap: nowrap; align-items: flex-start;">
        <div style="min-width: 0; flex: 1;">
          <h2 class="page-heading">Profile</h2>
          <p class="page-subtitle">Manage your personal identity and account settings.</p>
        </div>

        <div class="menu-wrap" style="flex-shrink: 0;">
          <button type="button" class="icon-btn" id="profile-more-btn" aria-label="Profile Settings Menu" aria-haspopup="true" aria-expanded="false" style="background: var(--bg-elevated); border: 1px solid var(--border-subtle);">
            ${icon('more-vertical', 18)}
          </button>
          <div class="dropdown-menu" id="profile-more-menu" role="menu">
            <a href="#/settings" class="dropdown-item" role="menuitem">
              ${icon('settings', 15)} <span>Settings & Preferences</span>
            </a>
            <a href="#/privacy" class="dropdown-item" role="menuitem">
              ${icon('shield', 15)} <span>Privacy Policy</span>
            </a>
            <a href="#/terms" class="dropdown-item" role="menuitem">
              ${icon('file-text', 15)} <span>Terms & Conditions</span>
            </a>
            <button type="button" class="dropdown-item" id="profile-menu-export" role="menuitem">
              ${icon('download', 15)} <span>Export Data (JSON)</span>
            </button>
            <div class="dropdown-divider"></div>
            <button type="button" class="dropdown-item" id="profile-menu-signout" role="menuitem">
              ${icon('log-out', 15)} <span>Sign out</span>
            </button>
            <button type="button" class="dropdown-item text-danger" id="profile-menu-delete" role="menuitem">
              ${icon('trash-2', 15)} <span>Delete Account</span>
            </button>
          </div>
        </div>
      </div>

      <section class="card vyra-premium-card mb-4" style="position: relative; overflow: hidden;">
        <div class="vyra-share-top-bar"></div>
        <img src="/assets/logo.jpg" alt="" aria-hidden="true" style="position: absolute; right: 16px; top: 50%; transform: translateY(-50%); width: 88px; height: 88px; border-radius: 20px; object-fit: cover; opacity: 0.08; pointer-events: none; user-select: none;" />
        <div class="flex items-center gap-4" style="flex-wrap: wrap; position: relative; z-index: 1;">
          ${photoURL
            ? `<img src="${escapeHtml(photoURL)}" alt="" style="width: 68px; height: 68px; border-radius: 50%; object-fit: cover; border: 2px solid var(--gold-border); box-shadow: 0 4px 16px rgba(0, 0, 0, 0.45);" referrerpolicy="no-referrer" />`
            : `<div style="width: 68px; height: 68px; border-radius: 50%; background: var(--gold-soft-bg); border: 2px solid var(--gold-border); color: var(--gold-pale); display: flex; align-items: center; justify-content: center; font-weight: 700; font-size: var(--text-xl); box-shadow: 0 4px 16px rgba(0, 0, 0, 0.45);">${escapeHtml(displayName.slice(0, 2).toUpperCase())}</div>`
          }
          <div style="min-width: 0; flex: 1;">
            <div class="flex items-center gap-2 flex-wrap">
              <span style="font-size: var(--text-lg); font-weight: 700; overflow-wrap: anywhere;">${escapeHtml(displayName || fullName)}</span>
              <span class="badge badge-gold">VYRA TRACK Member</span>
            </div>
            <div class="text-secondary" style="font-size: var(--text-sm); overflow-wrap: anywhere;">${escapeHtml(email)}</div>
            <div class="text-muted mt-1" style="font-size: var(--text-xs);">
              Google Name: ${escapeHtml(fullName)} · Joined: ${escapeHtml(formatDateTime(createdAt))}
            </div>
          </div>
        </div>
      </section>

      <section class="card mb-4">
        <div class="card-header">
          <h3 class="card-title">${icon('user', 15)} Edit Profile</h3>
        </div>
        <form id="profile-form">
          <div class="form-group">
            <label class="form-label">Display Name</label>
            <input class="input" name="displayName" required maxlength="120" value="${escapeHtml(displayName)}" />
          </div>
          <div class="form-group">
            <label class="form-label">Linked Google Email (read-only)</label>
            <input class="input" value="${escapeHtml(email)}" disabled />
          </div>
          <button type="submit" class="btn btn-primary btn-sm">Save Profile</button>
        </form>
      </section>

      <section class="card" style="border-color: rgba(165, 31, 53, 0.35); background: rgba(165, 31, 53, 0.05);">
        <div class="card-header">
          <h3 class="card-title text-danger">${icon('shield', 15)} Delete Account Permanently</h3>
        </div>
        <div class="flex items-center justify-between" style="flex-wrap: wrap; gap: 12px;">
          <p class="text-muted" style="font-size: var(--text-xs); max-width: 440px; line-height: 1.5;">
            Permanently remove your profile, goals, tasks, calendar events, reminders, streaks, daily records, and Firebase Authentication account.
          </p>
          <button type="button" class="btn btn-danger btn-sm" id="profile-delete-account-btn">
            ${icon('trash-2', 14)} Delete Account
          </button>
        </div>
      </section>

      <div class="text-muted mt-4" style="font-size: 11px; text-align: center;">
        VYRA TRACK · Developed by Suvajit Saha
      </div>
    </div>
  `;

  const moreBtn = container.querySelector('#profile-more-btn');
  const moreMenu = container.querySelector('#profile-more-menu');

  const closeMenu = () => {
    moreMenu?.classList.remove('open');
    moreBtn?.setAttribute('aria-expanded', 'false');
  };

  const positionMenu = () => {
    if (!moreBtn || !moreMenu) return;
    const btnRect = moreBtn.getBoundingClientRect();
    const menuWidth = Math.min(232, window.innerWidth - 24);
    const fitsRightAnchored = btnRect.right >= menuWidth + 12;
    moreMenu.classList.toggle('align-left', !fitsRightAnchored);
  };

  moreBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    const willOpen = !moreMenu.classList.contains('open');
    if (willOpen) positionMenu();
    moreMenu.classList.toggle('open', willOpen);
    moreBtn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
  });

  moreMenu?.querySelectorAll('a.dropdown-item').forEach((item) => {
    item.addEventListener('click', closeMenu);
  });

  if (activeDocClickHandler) {
    document.removeEventListener('click', activeDocClickHandler);
  }
  activeDocClickHandler = (e) => {
    if (!document.body.contains(moreMenu)) {
      document.removeEventListener('click', activeDocClickHandler);
      activeDocClickHandler = null;
      return;
    }
    if (!e.target.closest('.menu-wrap')) closeMenu();
  };
  document.addEventListener('click', activeDocClickHandler);

  if (activeDocKeyHandler) {
    document.removeEventListener('keydown', activeDocKeyHandler);
  }
  activeDocKeyHandler = (e) => {
    if (!document.body.contains(moreMenu)) {
      document.removeEventListener('keydown', activeDocKeyHandler);
      activeDocKeyHandler = null;
      return;
    }
    if (e.key === 'Escape' && moreMenu.classList.contains('open')) {
      closeMenu();
      moreBtn?.focus();
    }
  };
  document.addEventListener('keydown', activeDocKeyHandler);

  container.querySelector('#profile-menu-export')?.addEventListener('click', async () => {
    closeMenu();
    try {
      await exportAllUserData(user.uid);
      showToast('Data exported as JSON', 'success');
    } catch (err) {
      showToast(err.message || 'Export failed', 'danger');
    }
  });

  container.querySelector('#profile-menu-signout')?.addEventListener('click', async () => {
    closeMenu();
    try {
      await signOutUser();
      showToast('Signed out', 'info');
    } catch (err) {
      showToast(err.message || 'Sign out failed', 'danger');
    }
  });

  container.querySelector('#profile-menu-delete')?.addEventListener('click', () => {
    closeMenu();
    openDeleteAccountModal();
  });

  container.querySelector('#profile-delete-account-btn')?.addEventListener('click', () => {
    openDeleteAccountModal();
  });

  container.querySelector('#profile-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const nextName = sanitizeText(fd.get('displayName'), 120);
    if (!nextName) return;
    await updateUserProfile(user.uid, {
      displayName: nextName
    });
    showToast('Profile updated', 'success');
    await refreshProfile();
  });
}
