// Focus Mode Timer View
import { escapeHtml } from '../utils/validators.js';
import { icon } from '../utils/icons.js';
import {
  FOCUS_PRESETS_MIN,
  BREAK_DURATIONS_MIN,
  getFocusTimerState,
  subscribeFocusTimer,
  setFocusConfig,
  startFocusSession,
  pauseFocusSession,
  resumeFocusSession,
  stopFocusSession,
  resetFocusSession,
  formatFocusSec
} from '../services/focus-timer.js';
import { confirmDialog } from '../components/modal.js';
import { showToast } from '../components/toast.js';

export function renderFocusView(container, ctx) {
  const { data } = ctx;
  const tasks = (data.tasks || []).filter((t) => t.status !== 'completed' && t.status !== 'cancelled');
  const snap = getFocusTimerState();
  const isLocked = snap.status !== 'idle';

  const statusBadge = snap.status === 'running'
    ? `<span class="badge" style="background: var(--blue-soft-bg); border-color: var(--blue-secondary); color: var(--blue-soft);">Focus Mode Active</span>`
    : snap.status === 'paused'
      ? `<span class="badge badge-warning">Paused</span>`
      : `<span class="badge">Ready</span>`;

  const pct = snap.plannedDurationSec > 0
    ? Math.max(0, Math.min(100, Math.round(((snap.plannedDurationSec - snap.remainingSec) / snap.plannedDurationSec) * 100)))
    : 0;

  const ringRadius = 92;
  const ringCirc = 2 * Math.PI * ringRadius;
  const ringOffset = ringCirc - (pct / 100) * ringCirc;
  const currentMins = Math.round(snap.plannedDurationSec / 60);

  container.innerHTML = `
    <div style="max-width: 680px; margin: 0 auto;">
      <div class="page-header">
        <div>
          <h2 class="page-heading">Focus Mode</h2>
          <p class="page-subtitle">Deep-work sessions with timestamp accuracy and short/long breaks.</p>
        </div>
      </div>

      <section class="card vyra-premium-card" style="position: relative; border-color: ${snap.status === 'running' ? 'var(--blue-secondary)' : 'rgba(214, 170, 66, 0.35)'};">
        <div class="vyra-share-top-bar"></div>
        <div class="card-header" style="position: relative; z-index: 1;">
          <div class="tabs" id="focus-mode-tabs">
            <button type="button" class="tab-btn ${snap.mode === 'focus' ? 'active' : ''}" data-mode="focus" ${isLocked ? 'disabled' : ''}>Focus</button>
            <button type="button" class="tab-btn ${snap.mode === 'short_break' ? 'active' : ''}" data-mode="short_break" ${isLocked ? 'disabled' : ''}>Short Break (5m)</button>
            <button type="button" class="tab-btn ${snap.mode === 'long_break' ? 'active' : ''}" data-mode="long_break" ${isLocked ? 'disabled' : ''}>Long Break (15m)</button>
          </div>
          <span id="focus-status-wrap">${statusBadge}</span>
        </div>

        <div style="position: relative; z-index: 1; text-align: center; padding: 14px 0 18px;">
          <div class="text-muted mb-3" style="font-size: var(--text-xs);" id="focus-active-task-label">
            ${snap.mode === 'focus' ? `Task: <strong class="text-primary">${escapeHtml(snap.taskTitle || 'General Focus')}</strong>` : snap.mode === 'short_break' ? 'Short Break (not counted as focus time)' : 'Long Break (not counted as focus time)'}
          </div>

          <div style="position: relative; width: 212px; height: 212px; margin: 0 auto 14px; display: flex; align-items: center; justify-content: center;">
            <svg width="212" height="212" viewBox="0 0 212 212" style="position: absolute; inset: 0; transform: rotate(-90deg);" aria-hidden="true">
              <circle cx="106" cy="106" r="${ringRadius}" fill="none" stroke="rgba(255,255,255,0.06)" stroke-width="7"></circle>
              <circle id="focus-ring-progress" cx="106" cy="106" r="${ringRadius}" fill="none" stroke="${snap.mode === 'focus' ? 'var(--blue-secondary)' : 'var(--gold-primary)'}" stroke-width="7" stroke-linecap="round" stroke-dasharray="${ringCirc.toFixed(2)}" stroke-dashoffset="${ringOffset.toFixed(2)}" style="transition: stroke-dashoffset 450ms cubic-bezier(0.16, 1, 0.3, 1);"></circle>
            </svg>
            <div style="position: relative; z-index: 1;">
              <div class="mono" id="focus-countdown-el" style="font-size: 2.35rem; font-weight: 700; letter-spacing: -0.02em; color: ${snap.status === 'running' ? 'var(--blue-soft)' : 'var(--gold-pale)'};">
                ${formatFocusSec(snap.remainingSec)}
              </div>
              <div class="text-muted mono" style="font-size: 11px; margin-top: 2px;">
                ${snap.mode === 'focus' ? 'FOCUS' : 'BREAK'} · <span id="focus-planned-el">${currentMins}m</span>
              </div>
            </div>
          </div>

          <div class="flex items-center justify-center gap-4 text-secondary" style="font-size: var(--text-xs);">
            <span>Elapsed Focus: <strong class="mono text-primary" id="focus-elapsed-el">${formatFocusSec(snap.elapsedFocusSec)}</strong></span>
          </div>
        </div>

        <div class="progress-track mb-4" style="height: 5px;">
          <div class="progress-fill" id="focus-progress-bar" style="width: ${pct}%; background: ${snap.mode === 'focus' ? 'var(--blue-secondary)' : 'var(--gold-primary)'};"></div>
        </div>

        <div class="form-row mb-3">
          <div class="form-group" style="margin-bottom: 0;">
            <label class="form-label">Select Task</label>
            <select class="select" id="focus-task-select" ${isLocked ? 'disabled' : ''}>
              <option value="">General Focus (No specific task)</option>
              ${tasks.map((t) => `
                <option value="${escapeHtml(t.id)}" ${snap.taskId === t.id ? 'selected' : ''}>${escapeHtml(t.title)}</option>
              `).join('')}
            </select>
          </div>
          <div class="form-group" style="margin-bottom: 0;">
            <label class="form-label">Custom Duration (minutes)</label>
            <div class="flex gap-2">
              <input type="number" min="1" max="240" class="input" id="focus-custom-mins" value="${currentMins}" ${isLocked ? 'disabled' : ''} />
              <button type="button" class="btn btn-secondary btn-sm" id="focus-apply-custom" ${isLocked ? 'disabled' : ''}>Set</button>
            </div>
          </div>
        </div>

        <div class="flex items-center justify-center gap-2 flex-wrap mb-4">
          ${FOCUS_PRESETS_MIN.map((m) => `
            <button type="button" class="btn ${currentMins === m && snap.mode === 'focus' ? 'btn-gold' : 'btn-secondary'} btn-sm focus-preset-btn" data-mins="${m}" ${isLocked ? 'disabled' : ''}>${m}m</button>
          `).join('')}
        </div>

        <div class="flex items-center justify-center gap-2 flex-wrap pt-2" style="border-top: 1px solid var(--border-subtle);">
          <button type="button" class="btn btn-primary" id="focus-start-btn" ${snap.status === 'running' ? 'disabled' : ''}>
            ${icon('play', 14)} ${snap.status === 'paused' ? 'Resume' : 'Start Focus'}
          </button>
          <button type="button" class="btn btn-secondary" id="focus-pause-btn" ${snap.status !== 'running' ? 'disabled' : ''}>
            ${icon('pause', 14)} Pause
          </button>
          <button type="button" class="btn btn-secondary" id="focus-stop-btn" ${snap.status === 'idle' ? 'disabled' : ''}>
            ${icon('square', 14)} Stop
          </button>
          <button type="button" class="btn btn-ghost btn-sm" id="focus-reset-btn">
            ${icon('rotate-ccw', 14)} Reset
          </button>
        </div>
      </section>
    </div>
  `;

  document.getElementById('app-shell')?.classList.remove('focus-minimal-active');

  const countdownEl = container.querySelector('#focus-countdown-el');
  const elapsedEl = container.querySelector('#focus-elapsed-el');
  const progressBarEl = container.querySelector('#focus-progress-bar');
  const ringEl = container.querySelector('#focus-ring-progress');

  const unsub = subscribeFocusTimer((live) => {
    if (!document.body.contains(countdownEl)) {
      unsub();
      return;
    }
    countdownEl.textContent = formatFocusSec(live.remainingSec);
    if (elapsedEl) elapsedEl.textContent = formatFocusSec(live.elapsedFocusSec);
    const p = live.plannedDurationSec > 0
      ? Math.max(0, Math.min(100, Math.round(((live.plannedDurationSec - live.remainingSec) / live.plannedDurationSec) * 100)))
      : 0;
    if (progressBarEl) progressBarEl.style.width = `${p}%`;
    if (ringEl) ringEl.style.strokeDashoffset = String((ringCirc - (p / 100) * ringCirc).toFixed(2));
  });

  container.querySelectorAll('#focus-mode-tabs .tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const m = btn.dataset.mode;
      const mins = m === 'short_break' ? BREAK_DURATIONS_MIN.short_break : m === 'long_break' ? BREAK_DURATIONS_MIN.long_break : 25;
      setFocusConfig({ mode: m, minutes: mins });
      renderFocusView(container, ctx);
    });
  });

  container.querySelector('#focus-task-select')?.addEventListener('change', (e) => {
    const tid = e.target.value;
    const found = tasks.find((t) => t.id === tid);
    setFocusConfig({ taskId: tid, taskTitle: found ? found.title : 'General Focus' });
    renderFocusView(container, ctx);
  });

  container.querySelectorAll('.focus-preset-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      setFocusConfig({ mode: 'focus', minutes: Number(btn.dataset.mins) || 25 });
      renderFocusView(container, ctx);
    });
  });

  container.querySelector('#focus-apply-custom')?.addEventListener('click', () => {
    const val = Number(container.querySelector('#focus-custom-mins')?.value);
    if (!val || val < 1 || val > 240) {
      showToast('Enter a duration between 1 and 240 minutes', 'warning');
      return;
    }
    setFocusConfig({ minutes: val });
    renderFocusView(container, ctx);
  });

  container.querySelector('#focus-start-btn')?.addEventListener('click', () => {
    const live = getFocusTimerState();
    if (live.status === 'paused') {
      resumeFocusSession();
    } else {
      startFocusSession();
    }
    renderFocusView(container, ctx);
  });

  container.querySelector('#focus-pause-btn')?.addEventListener('click', () => {
    pauseFocusSession();
    renderFocusView(container, ctx);
  });

  container.querySelector('#focus-stop-btn')?.addEventListener('click', () => {
    stopFocusSession('cancelled');
    showToast('Focus timer stopped', 'info');
    renderFocusView(container, ctx);
  });

  container.querySelector('#focus-reset-btn')?.addEventListener('click', () => {
    const live = getFocusTimerState();
    if (live.status === 'idle') {
      resetFocusSession();
      renderFocusView(container, ctx);
      return;
    }
    confirmDialog({
      title: 'Reset Focus Session?',
      message: 'This will reset the current timer without saving this session.',
      confirmLabel: 'Reset Timer',
      danger: true,
      onConfirm: () => {
        resetFocusSession();
        showToast('Focus timer reset', 'info');
        renderFocusView(container, ctx);
      }
    });
  });
}
