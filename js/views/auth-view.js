// Authentication View — Google Sign-In
import { isFirebaseConfigured } from '../config/firebase-config.js';
import { signInWithGoogle, CURRENT_TERMS_VERSION } from '../services/auth.js';
import { TERMS_SECTIONS } from './terms-view.js';
import { PRIVACY_SECTIONS } from './privacy-view.js';
import { openModal } from '../components/modal.js';
import { showToast } from '../components/toast.js';
import { escapeHtml } from '../utils/validators.js';
import { icon } from '../utils/icons.js';

export function renderAuthView(container) {
  const configured = isFirebaseConfigured();
  const preAccepted = localStorage.getItem('cadence_preauth_terms_version') === CURRENT_TERMS_VERSION;
  let hasReadTerms = preAccepted || localStorage.getItem('cadence_preauth_terms_read') === CURRENT_TERMS_VERSION;

  container.innerHTML = `
    <div class="auth-screen">
      <div class="auth-card">
        <div class="vyra-share-top-bar"></div>
        <img src="/assets/logo.jpg" alt="" aria-hidden="true" style="position: absolute; right: -14px; top: -14px; width: 120px; height: 120px; border-radius: 28px; object-fit: cover; opacity: 0.05; pointer-events: none; user-select: none;" />
        <div class="flex items-center justify-between gap-2 mb-5" style="position: relative; z-index: 1;">
          <div class="flex items-center gap-3">
            <img src="/assets/logo.jpg" alt="VYRA TRACK" style="width: 48px; height: 48px; object-fit: cover; border-radius: 13px; border: 1px solid rgba(212, 168, 83, 0.45); box-shadow: 0 6px 18px rgba(165, 31, 53, 0.28);" />
            <div>
              <div style="font-weight: 700; font-size: 1.15rem; letter-spacing: 0.01em; line-height: 1.15;">VYRA TRACK</div>
              <div class="mono" style="font-size: 10px; letter-spacing: 0.1em; color: var(--gold-soft); text-transform: uppercase; margin-top: 2px;">Plan · Complete · Streak</div>
            </div>
          </div>
          <span class="badge badge-gold mono" style="font-size: 10px; padding: 4px 10px;">Private</span>
        </div>

        <h1 class="page-heading" style="font-size: 1.55rem; margin-bottom: 6px; position: relative; z-index: 1;">
          Personal Life Tracker
        </h1>
        <p class="text-secondary" style="font-size: var(--text-sm); margin-bottom: var(--space-4); line-height: 1.55; position: relative; z-index: 1;">
          Organize fixed commitments, same-day plans, focus sessions, and daily streaks in a private workspace synced across your devices.
        </p>

        <div class="auth-pillars" style="position: relative; z-index: 1;">
          <div class="auth-pillar">${icon('repeat', 16)}<span>Fixed &amp; Daily Tasks</span></div>
          <div class="auth-pillar">${icon('target', 16)}<span>Focus Mode</span></div>
          <div class="auth-pillar">${icon('flame', 16)}<span>Daily Streaks</span></div>
        </div>

        <div class="auth-terms-box ${preAccepted ? 'agreed' : ''}" id="auth-terms-box">
          <div class="flex items-center justify-between gap-2 mb-2">
            <span class="text-xs" style="font-weight: 600; color: var(--text-primary);">Terms & Conditions</span>
            <button type="button" class="btn btn-secondary btn-sm" id="auth-read-terms-btn" style="padding: 4px 10px; font-size: 11px; height: 26px;">
              ${hasReadTerms ? `${icon('check', 12)} Read Again` : `${icon('file-text', 12)} Read T&C (Required)`}
            </button>
          </div>
          <label class="checkbox-row" id="auth-terms-row" style="font-size: var(--text-xs); align-items: flex-start; cursor: pointer;">
            <input type="checkbox" id="auth-terms-cb" ${preAccepted ? 'checked' : ''} ${hasReadTerms ? '' : 'disabled'} style="margin-top: 2px;" />
            <span style="line-height: 1.45;">
              I have read and agree to the
              <strong style="color: var(--gold-soft);">Terms & Conditions (v${escapeHtml(CURRENT_TERMS_VERSION)})</strong>
              before signing in.
            </span>
          </label>
          <div id="auth-terms-hint" class="text-muted mt-2" style="font-size: 11px; ${hasReadTerms ? 'display: none;' : ''}">
            Open and scroll through the Terms & Conditions to enable sign-in.
          </div>
        </div>

        <button type="button" class="btn btn-primary btn-lg w-full auth-google-btn" id="google-signin-btn" ${(!configured || !preAccepted) ? 'disabled' : ''}>
          <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
            <path fill="currentColor" d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27c3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10c5.35 0 9.25-3.67 9.25-9.09c0-1.15-.15-1.81-.15-1.81Z"/>
          </svg>
          Continue with Google
        </button>

        <div class="mt-4 pt-3 flex items-center justify-between gap-2 text-muted" style="border-top: 1px solid var(--border-subtle); font-size: 11px; flex-wrap: wrap;">
          <span class="flex items-center gap-1">${icon('shield', 12)} Private cloud-synced workspace</span>
          <button type="button" class="btn btn-ghost btn-sm" id="auth-read-privacy-btn" style="height: 24px; padding: 0 6px; font-size: 11px; color: var(--gold-soft);">Privacy Policy</button>
          <span>Developed by Suvajit Saha</span>
        </div>
      </div>
    </div>
  `;

  const termsBox = container.querySelector('#auth-terms-box');
  const termsCb = container.querySelector('#auth-terms-cb');
  const termsRow = container.querySelector('#auth-terms-row');
  const termsHint = container.querySelector('#auth-terms-hint');
  const readTermsBtn = container.querySelector('#auth-read-terms-btn');
  const googleBtn = container.querySelector('#google-signin-btn');

  const syncButtons = () => {
    const agreed = hasReadTerms && Boolean(termsCb?.checked);
    if (termsCb) termsCb.disabled = !hasReadTerms;
    if (termsBox) termsBox.classList.toggle('agreed', agreed);
    if (termsHint) termsHint.style.display = hasReadTerms ? 'none' : '';
    if (readTermsBtn) {
      readTermsBtn.innerHTML = hasReadTerms
        ? `${icon('check', 12)} Read Again`
        : `${icon('file-text', 12)} Read T&C (Required)`;
    }
    if (agreed) {
      localStorage.setItem('cadence_preauth_terms_version', CURRENT_TERMS_VERSION);
    } else {
      localStorage.removeItem('cadence_preauth_terms_version');
    }
    if (googleBtn) googleBtn.disabled = !configured || !agreed;
  };

  const openTermsModal = () => {
    openModal({
      title: `Terms & Conditions (v${CURRENT_TERMS_VERSION})`,
      maxWidth: '640px',
      bodyHtml: `
        <div id="terms-scroll-status" class="text-xs mb-2" style="color: var(--gold-soft); font-weight: 500;">
          ${hasReadTerms ? 'You have read the Terms & Conditions.' : 'Please scroll to the bottom to read all Terms & Conditions.'}
        </div>
        <div id="terms-scroll-box" class="flex-col gap-3" style="max-height: 55vh; overflow-y: auto; padding-right: 8px; border: 1px solid var(--border-subtle); border-radius: var(--radius-md); padding: 12px;">
          ${TERMS_SECTIONS.map((sec) => `
            <section style="border-bottom: 1px solid var(--border-subtle); padding-bottom: 10px;">
              <h3 style="font-size: var(--text-sm); font-weight: 600; margin-bottom: 4px; color: var(--text-primary);">${escapeHtml(sec.title)}</h3>
              <p class="text-secondary" style="font-size: var(--text-xs); line-height: 1.6;">${escapeHtml(sec.body)}</p>
            </section>
          `).join('')}
        </div>
      `,
      footerHtml: `
        <button type="button" class="btn btn-secondary btn-sm" id="modal-terms-close">Close</button>
        <button type="button" class="btn btn-primary btn-sm" id="modal-terms-agree" ${hasReadTerms ? '' : 'disabled'}>${icon('check', 14)} Agree & Continue</button>
      `,
      onMount: (el, close) => {
        const scrollBox = el.querySelector('#terms-scroll-box');
        const scrollStatus = el.querySelector('#terms-scroll-status');
        const agreeBtn = el.querySelector('#modal-terms-agree');

        const checkScrolledToBottom = () => {
          if (hasReadTerms) return;
          const atBottom = scrollBox.scrollTop + scrollBox.clientHeight >= scrollBox.scrollHeight - 20;
          if (atBottom) {
            hasReadTerms = true;
            localStorage.setItem('cadence_preauth_terms_read', CURRENT_TERMS_VERSION);
            if (agreeBtn) agreeBtn.disabled = false;
            if (scrollStatus) scrollStatus.textContent = 'Finished reading — you may now agree and continue.';
            syncButtons();
          }
        };

        scrollBox?.addEventListener('scroll', checkScrolledToBottom);
        requestAnimationFrame(checkScrolledToBottom);

        el.querySelector('#modal-terms-close').addEventListener('click', close);
        agreeBtn.addEventListener('click', () => {
          if (!hasReadTerms) return;
          if (termsCb) {
            termsCb.disabled = false;
            termsCb.checked = true;
            syncButtons();
          }
          close();
        });
      }
    });
  };

  termsCb?.addEventListener('change', syncButtons);
  termsRow?.addEventListener('click', (e) => {
    if (!hasReadTerms) {
      e.preventDefault();
      openTermsModal();
    }
  });
  readTermsBtn?.addEventListener('click', openTermsModal);

  container.querySelector('#auth-read-privacy-btn')?.addEventListener('click', () => {
    openModal({
      title: `Privacy Policy (v${CURRENT_TERMS_VERSION})`,
      maxWidth: '640px',
      bodyHtml: `
        <div class="flex-col gap-3" style="max-height: 58vh; overflow-y: auto; padding: 12px; border: 1px solid var(--border-subtle); border-radius: var(--radius-md);">
          ${PRIVACY_SECTIONS.map((sec) => `
            <section style="border-bottom: 1px solid var(--border-subtle); padding-bottom: 10px;">
              <h3 style="font-size: var(--text-sm); font-weight: 600; margin-bottom: 4px; color: var(--text-primary);">${escapeHtml(sec.title)}</h3>
              <p class="text-secondary" style="font-size: var(--text-xs); line-height: 1.6;">${escapeHtml(sec.body)}</p>
            </section>
          `).join('')}
        </div>
      `,
      footerHtml: `<button type="button" class="btn btn-primary btn-sm" id="modal-privacy-close">Close</button>`,
      onMount: (el, close) => {
        el.querySelector('#modal-privacy-close')?.addEventListener('click', close);
      }
    });
  });

  googleBtn?.addEventListener('click', async (e) => {
    if (!termsCb?.checked) return;
    const btn = e.currentTarget;
    btn.disabled = true;
    btn.textContent = 'Signing in...';
    try {
      await signInWithGoogle();
      showToast('Signed in successfully', 'success');
    } catch (err) {
      showToast(err.message || 'Google sign-in failed', 'danger');
      syncButtons();
      btn.innerHTML = 'Continue with Google';
    }
  });
}
