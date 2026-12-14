// Shared Permanent Account Deletion Confirmation Modal
import { deleteAccountPermanently } from '../services/export-delete.js';
import { openModal } from './modal.js';
import { showToast } from './toast.js';
import { icon } from '../utils/icons.js';

export function openDeleteAccountModal() {
  openModal({
    title: 'Permanent Account Deletion',
    bodyHtml: `
      <div class="alert mb-4">
        ${icon('alert-triangle', 16)}
        <div>
          <strong>Warning:</strong> This permanently deletes your Firebase profile, goals, tasks, calendar events, reminders, streaks, notifications, and authentication account. This cannot be undone.
        </div>
      </div>
      <div class="form-group">
        <label class="form-label">Type <span class="mono">DELETE</span> to confirm</label>
        <input class="input" id="delete-confirm-input" placeholder="DELETE" autocomplete="off" />
      </div>
      <div id="delete-status-msg" class="text-secondary" style="font-size: var(--text-xs); min-height: 18px;"></div>
    `,
    footerHtml: `
      <button type="button" class="btn btn-secondary" id="del-cancel">Cancel</button>
      <button type="button" class="btn btn-danger" id="del-confirm" disabled>Reauthenticate & Delete Forever</button>
    `,
    onMount: (el, close) => {
      const input = el.querySelector('#delete-confirm-input');
      const confirmBtn = el.querySelector('#del-confirm');
      const statusEl = el.querySelector('#delete-status-msg');
      const cancelBtn = el.querySelector('#del-cancel');

      cancelBtn.addEventListener('click', close);
      input.addEventListener('input', () => {
        confirmBtn.disabled = input.value.trim() !== 'DELETE';
      });

      confirmBtn.addEventListener('click', async () => {
        confirmBtn.disabled = true;
        cancelBtn.disabled = true;
        try {
          await deleteAccountPermanently((msg) => {
            statusEl.textContent = msg;
          });
          close();
          showToast('Your account and all data have been permanently deleted.', 'info');
        } catch (err) {
          statusEl.textContent = err.message || 'Deletion failed. Please try again.';
          confirmBtn.disabled = false;
          cancelBtn.disabled = false;
        }
      });
    }
  });
}
