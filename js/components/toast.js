// Toast Notification Component
import { escapeHtml } from '../utils/validators.js';
import { icon } from '../utils/icons.js';

export function showToast(message, type = 'info', durationMs = 3500) {
  const root = document.getElementById('toast-root');
  if (!root) return;

  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.setAttribute('role', 'status');
  toast.innerHTML = `
    <span>${escapeHtml(message)}</span>
    <button type="button" class="icon-btn" aria-label="Dismiss">${icon('x', 14)}</button>
  `;

  const remove = () => {
    if (!toast.parentNode || toast.classList.contains('toast-leaving')) return;
    toast.classList.add('toast-leaving');
    setTimeout(() => {
      if (toast.parentNode) toast.remove();
    }, 180);
  };
  toast.querySelector('button').addEventListener('click', remove);
  root.appendChild(toast);

  if (durationMs > 0) setTimeout(remove, durationMs);
}
