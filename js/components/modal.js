// Accessible Modal & Confirmation Dialog System
import { escapeHtml } from '../utils/validators.js';
import { icon } from '../utils/icons.js';

let activeCleanup = null;

export function closeModal() {
  if (activeCleanup) {
    activeCleanup();
    activeCleanup = null;
  }
  const root = document.getElementById('modal-root');
  if (root) root.innerHTML = '';
}

export function openModal({ title, bodyHtml, footerHtml = '', onMount = null, maxWidth = '520px' }) {
  closeModal();
  const root = document.getElementById('modal-root');
  if (!root) return;

  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  backdrop.innerHTML = `
    <div class="modal-dialog" role="dialog" aria-modal="true" style="max-width: ${maxWidth}">
      <div class="modal-header">
        <h2 class="modal-title">${escapeHtml(title)}</h2>
        <button type="button" class="icon-btn" id="modal-close-btn" aria-label="Close modal">
          ${icon('x', 16)}
        </button>
      </div>
      <div class="modal-body">${bodyHtml}</div>
      ${footerHtml ? `<div class="modal-footer">${footerHtml}</div>` : ''}
    </div>
  `;

  root.appendChild(backdrop);

  const onKeyDown = (e) => {
    if (e.key === 'Escape') closeModal();
  };
  document.addEventListener('keydown', onKeyDown);

  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) closeModal();
  });

  backdrop.querySelector('#modal-close-btn')?.addEventListener('click', closeModal);

  activeCleanup = () => document.removeEventListener('keydown', onKeyDown);

  if (typeof onMount === 'function') onMount(backdrop, closeModal);
}

export function confirmDialog({ title, message, confirmLabel = 'Confirm', danger = false, onConfirm }) {
  openModal({
    title,
    bodyHtml: `<p class="text-secondary" style="font-size: var(--text-sm); line-height: 1.6;">${escapeHtml(message)}</p>`,
    footerHtml: `
      <button type="button" class="btn btn-secondary" id="confirm-cancel">Cancel</button>
      <button type="button" class="btn ${danger ? 'btn-danger' : 'btn-primary'}" id="confirm-ok">${escapeHtml(confirmLabel)}</button>
    `,
    onMount: (el, close) => {
      el.querySelector('#confirm-cancel').addEventListener('click', close);
      el.querySelector('#confirm-ok').addEventListener('click', async () => {
        const btn = el.querySelector('#confirm-ok');
        btn.disabled = true;
        try {
          await onConfirm();
          close();
        } finally {
          btn.disabled = false;
        }
      });
    }
  });
}
