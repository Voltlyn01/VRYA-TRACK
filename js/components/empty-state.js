// Reusable Empty State Component
import { escapeHtml } from '../utils/validators.js';
import { icon } from '../utils/icons.js';

export function renderEmptyState({ iconName = 'file-text', title, description, actionId = '', actionLabel = '' }) {
  return `
    <div class="empty-state">
      <div style="position: relative; width: 64px; height: 64px; margin: 0 auto 10px; display: flex; align-items: center; justify-content: center;">
        <svg width="64" height="64" viewBox="0 0 64 64" fill="none" aria-hidden="true" style="position: absolute; inset: 0;">
          <rect x="4" y="4" width="56" height="56" rx="18" fill="var(--bg-elevated)" stroke="var(--border-subtle)" stroke-width="1"/>
          <circle cx="32" cy="32" r="21" stroke="var(--gold-border)" stroke-width="1" stroke-dasharray="3 3"/>
        </svg>
        <div class="empty-state-icon" style="position: relative; margin: 0; background: var(--accent-soft); border-color: var(--accent-border); color: var(--gold-pale);">${icon(iconName, 18)}</div>
      </div>
      <div class="empty-state-title">${escapeHtml(title)}</div>
      <div class="empty-state-desc">${escapeHtml(description)}</div>
      ${actionLabel ? `<button type="button" class="btn btn-secondary btn-sm mt-2" id="${escapeHtml(actionId)}">${icon('plus', 14)} ${escapeHtml(actionLabel)}</button>` : ''}
    </div>
  `;
}
