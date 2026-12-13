// Optional Achievement Share Card Modal (Strict Black + Purple, Privacy-First)
import {
  generateShareCardDataUrl,
  downloadPngDataUrl,
  shareAchievementNative
} from '../services/share.js';
import { openModal } from '../components/modal.js';
import { showToast } from '../components/toast.js';
import { escapeHtml } from '../utils/validators.js';
import { icon } from '../utils/icons.js';

export function openShareModal({ title, metric, subtitle, dateLabel, displayName = '', theme = 'dark' }) {
  let includeName = Boolean(displayName);
  let dataUrl = generateShareCardDataUrl({
    title,
    metric,
    subtitle,
    dateLabel,
    displayName: includeName ? displayName : '',
    theme
  });

  openModal({
    title: 'Share Achievement Card',
    maxWidth: '580px',
    bodyHtml: `
      <p class="text-secondary mb-3" style="font-size: var(--text-xs); line-height: 1.5;">
        Only the summary card below is included. Private journal entries, email address, reminders, and calendar events are never shared.
      </p>
      <div style="border: 1px solid var(--border-subtle); border-radius: var(--radius-md); overflow: hidden; margin-bottom: var(--space-3);">
        <img id="share-preview-img" src="${dataUrl}" alt="Achievement Share Card" style="width: 100%; height: auto;" />
      </div>
      ${displayName ? `
        <label class="checkbox-row mb-2">
          <input type="checkbox" id="share-include-name" checked />
          <span>Include my display name (${escapeHtml(displayName)})</span>
        </label>
      ` : ''}
    `,
    footerHtml: `
      <button type="button" class="btn btn-secondary btn-sm" id="share-copy-text">Copy Text</button>
      <button type="button" class="btn btn-secondary btn-sm" id="share-download-png">${icon('download', 14)} Download PNG</button>
      ${navigator.share ? `<button type="button" class="btn btn-primary btn-sm" id="share-native-btn">${icon('share-2', 14)} Share</button>` : ''}
    `,
    onMount: (el) => {
      const img = el.querySelector('#share-preview-img');
      const nameCb = el.querySelector('#share-include-name');
      nameCb?.addEventListener('change', () => {
        includeName = nameCb.checked;
        dataUrl = generateShareCardDataUrl({
          title,
          metric,
          subtitle,
          dateLabel,
          displayName: includeName ? displayName : '',
          theme
        });
        img.src = dataUrl;
      });

      el.querySelector('#share-download-png').addEventListener('click', () => {
        downloadPngDataUrl(dataUrl, `vyra-track-${Date.now()}.png`);
        showToast('Share card downloaded', 'success');
      });

      el.querySelector('#share-copy-text').addEventListener('click', async () => {
        const text = `${title}: ${metric} — ${subtitle} (${dateLabel}) | Tracked with VYRA TRACK`;
        try {
          await navigator.clipboard.writeText(text);
          showToast('Copied shareable text', 'success');
        } catch {
          showToast('Clipboard permission denied', 'warning');
        }
      });

      el.querySelector('#share-native-btn')?.addEventListener('click', async () => {
        const ok = await shareAchievementNative({
          title,
          text: `${title}: ${metric} — ${subtitle}`,
          dataUrl
        });
        if (!ok) showToast('Native share cancelled or unavailable', 'info');
      });
    }
  });
}
