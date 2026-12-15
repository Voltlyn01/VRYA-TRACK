// Smart Task Recovery & Daily Recovery Plan UI Component (Black + Purple)
import { generateTaskRecommendations } from '../utils/recovery-engine.js';
import { formatDisplayDate, toLocalDateKey, addDays } from '../utils/dates.js';
import { escapeHtml, sanitizeText } from '../utils/validators.js';
import { icon } from '../utils/icons.js';
import { createItem, updateItem } from '../services/db.js';
import { openModal } from './modal.js';
import { showToast } from './toast.js';

const DISMISSED_KEY = 'cadence_dismissed_recovery';

export function getDismissedRecoveryMap() {
  try {
    return JSON.parse(localStorage.getItem(DISMISSED_KEY) || '{}');
  } catch {
    return {};
  }
}

function dismissRecovery(taskId, signature) {
  const map = getDismissedRecoveryMap();
  map[taskId] = signature;
  localStorage.setItem(DISMISSED_KEY, JSON.stringify(map));
}

export function isSmartRecoveryEnabled(preferences) {
  return preferences?.smartRecoveryEnabled !== false && localStorage.getItem('cadence_smart_recovery') !== '0';
}

export function renderRecoveryPanel(targetEl, ctx, { compact = false } = {}) {
  if (!targetEl) return;
  const { user, preferences, data, refreshData } = ctx;

  if (!isSmartRecoveryEnabled(preferences)) {
    targetEl.innerHTML = '';
    return;
  }

  const tasks = data.tasks || [];
  const events = data.events || [];
  const dateFmt = preferences?.dateFormat || 'DD/MM/YYYY';
  const workStartHour = 7;
  const workEndHour = 23 + 59 / 60;

  const { recommendations, dailyPlan } = generateTaskRecommendations({
    tasks,
    events,
    dismissedMap: getDismissedRecoveryMap(),
    workStartHour,
    workEndHour
  });

  if (recommendations.length === 0) {
    targetEl.innerHTML = '';
    return;
  }

  const visibleRecs = compact ? recommendations.slice(0, 3) : recommendations;

  targetEl.innerHTML = `
    <section class="card mb-4" style="border-color: var(--accent-border);">
      <div class="card-header">
        <div class="flex items-center gap-2">
          <span class="stat-icon-pill">${icon('alert-triangle', 14)}</span>
          <div>
            <h3 class="card-title">Smart Task Recovery</h3>
            <p class="text-muted" style="font-size: var(--text-xs);">
              ${recommendations.length} task(s) need attention · ${dailyPlan.availableMinutesToday}m open today
            </p>
          </div>
        </div>
        <div class="toolbar-group">
          <button type="button" class="btn btn-secondary btn-sm" id="open-recovery-plan-btn">
            ${icon('calendar', 13)} Daily Recovery Plan
          </button>
        </div>
      </div>

      <div class="flex-col gap-3">
        ${visibleRecs.map((rec) => {
          const t = rec.task;
          return `
            <div class="card" style="padding: 14px; background: var(--bg-elevated); border-color: var(--border-subtle);">
              <div class="flex items-start justify-between gap-3 flex-wrap">
                <div style="min-width: 0; flex: 1;">
                  <div class="flex items-center gap-2 flex-wrap mb-1">
                    <span style="font-weight: 600; font-size: var(--text-sm); color: var(--text-primary);">${escapeHtml(t.title)}</span>
                    <span class="badge badge-accent">${escapeHtml(t.priority || 'medium')}</span>
                    ${rec.daysOverdue > 0 ? `<span class="badge badge-danger">${rec.daysOverdue}d overdue</span>` : ''}
                    ${rec.postpones >= 2 ? `<span class="badge badge-warning">Postponed ${rec.postpones}×</span>` : ''}
                    ${rec.estMins > 0 ? `<span class="badge mono">${rec.estMins}m</span>` : ''}
                  </div>
                  <p class="text-secondary" style="font-size: var(--text-xs); line-height: 1.5; margin-bottom: 6px;">
                    ${escapeHtml(rec.reason)}
                  </p>
                  <div class="text-muted mono" style="font-size: 11px;">
                    Original deadline: ${escapeHtml(formatDisplayDate(rec.originalDeadline, dateFmt))} · Suggested: <strong class="text-accent">${escapeHtml(rec.actionLabel)}</strong>
                  </div>
                </div>
              </div>

              <div class="toolbar-group mt-3">
                <button type="button" class="btn btn-primary btn-sm rec-accept-btn" data-id="${escapeHtml(t.id)}" data-action="${escapeHtml(rec.actionType)}">
                  ${icon('check', 13)} ${escapeHtml(rec.actionLabel)}
                </button>
                <button type="button" class="btn btn-secondary btn-sm rec-custom-time-btn" data-id="${escapeHtml(t.id)}">
                  ${icon('clock', 13)} Choose Another Time
                </button>
                <a href="#/tasks" class="btn btn-ghost btn-sm">View Task</a>
                <button type="button" class="btn btn-ghost btn-sm rec-dismiss-btn" data-id="${escapeHtml(t.id)}" data-sig="${escapeHtml(rec.stateSignature)}">
                  Dismiss
                </button>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    </section>
  `;

  async function rescheduleWithHistory(task, newDate, reasonLabel) {
    const history = Array.isArray(task.rescheduleHistory) ? task.rescheduleHistory : [];
    const originalDueDate = task.originalDueDate || task.dueDate || '';
    await updateItem(user.uid, 'tasks', task.id, {
      dueDate: newDate,
      originalDueDate,
      postponeCount: (Number(task.postponeCount) || 0) + 1,
      rescheduleHistory: [
        ...history,
        { from: task.dueDate || '', to: newDate, reason: reasonLabel, at: new Date().toISOString() }
      ]
    });
  }

  targetEl.querySelectorAll('.rec-accept-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const task = tasks.find((x) => x.id === btn.dataset.id);
      if (!task) return;
      const action = btn.dataset.action;
      if (action === 'split_task') {
        openSplitTaskModal(user.uid, task, refreshData);
        return;
      }
      btn.disabled = true;
      try {
        if (action === 'reschedule_today') {
          await rescheduleWithHistory(task, toLocalDateKey(), 'Smart Recovery: Scheduled for today');
          showToast('Task scheduled for today', 'success');
          await refreshData();
        } else if (action === 'move_tomorrow') {
          await rescheduleWithHistory(task, addDays(toLocalDateKey(), 1), 'Smart Recovery: Moved to tomorrow');
          showToast('Task moved to tomorrow', 'success');
          await refreshData();
        } else if (action === 'increase_priority') {
          const nextPriority = task.priority === 'low' ? 'medium' : task.priority === 'medium' ? 'high' : 'urgent';
          await updateItem(user.uid, 'tasks', task.id, { priority: nextPriority });
          showToast(`Priority raised to ${nextPriority}`, 'success');
          await refreshData();
        } else if (action === 'archive_cancel') {
          await updateItem(user.uid, 'tasks', task.id, { status: 'cancelled' });
          showToast('Task marked cancelled', 'info');
          await refreshData();
        }
      } catch (err) {
        showToast(err.message || 'Action failed', 'danger');
      } finally {
        btn.disabled = false;
      }
    });
  });

  targetEl.querySelectorAll('.rec-custom-time-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const task = tasks.find((x) => x.id === btn.dataset.id);
      if (!task) return;
      const todayKey = toLocalDateKey();
      openModal({
        title: 'Choose Another Date',
        bodyHtml: `
          <p class="text-secondary mb-3" style="font-size: var(--text-sm);">
            Reschedule <strong>${escapeHtml(task.title)}</strong> (original deadline: <span class="mono">${escapeHtml(task.originalDueDate || task.dueDate || '—')}</span> is preserved):
          </p>
          <div class="form-group">
            <label class="form-label">New Target Date</label>
            <input type="date" class="input" id="rec-custom-date" value="${todayKey}" />
          </div>
        `,
        footerHtml: `
          <button type="button" class="btn btn-secondary" id="rec-c-cancel">Cancel</button>
          <button type="button" class="btn btn-primary" id="rec-c-save">Save New Date</button>
        `,
        onMount: (el, close) => {
          el.querySelector('#rec-c-cancel').addEventListener('click', close);
          const saveBtn = el.querySelector('#rec-c-save');
          saveBtn.addEventListener('click', async () => {
            const newDate = el.querySelector('#rec-custom-date').value;
            if (!newDate) return;
            saveBtn.disabled = true;
            try {
              await rescheduleWithHistory(task, newDate, 'Custom recovery reschedule');
              close();
              showToast('Task rescheduled', 'success');
              await refreshData();
            } catch (err) {
              showToast(err.message || 'Failed to reschedule task', 'danger');
              saveBtn.disabled = false;
            }
          });
        }
      });
    });
  });

  targetEl.querySelectorAll('.rec-dismiss-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      dismissRecovery(btn.dataset.id, btn.dataset.sig);
      showToast('Recommendation dismissed', 'info');
      renderRecoveryPanel(targetEl, ctx, { compact });
    });
  });

  targetEl.querySelector('#open-recovery-plan-btn')?.addEventListener('click', () => {
    openDailyRecoveryPlanModal(dailyPlan, dateFmt);
  });
}

function openSplitTaskModal(uid, task, refreshData) {
  const todayKey = toLocalDateKey();
  openModal({
    title: 'Break Task Into Smaller Steps',
    bodyHtml: `
      <p class="text-secondary mb-3" style="font-size: var(--text-xs);">
        Split <strong>${escapeHtml(task.title)}</strong> into smaller, manageable subtasks:
      </p>
      <form id="split-task-form">
        <div class="form-group">
          <label class="form-label">Step 1</label>
          <input class="input" name="step1" required maxlength="200" value="${escapeHtml(task.title)} — Part 1" />
        </div>
        <div class="form-group">
          <label class="form-label">Step 2</label>
          <input class="input" name="step2" required maxlength="200" value="${escapeHtml(task.title)} — Part 2" />
        </div>
        <div class="form-group">
          <label class="form-label">Step 3 (optional)</label>
          <input class="input" name="step3" maxlength="200" placeholder="Optional third step..." />
        </div>
        <label class="checkbox-row">
          <input type="checkbox" name="cancelParent" checked />
          <span>Mark original large task as cancelled after splitting</span>
        </label>
      </form>
    `,
    footerHtml: `
      <button type="button" class="btn btn-secondary" id="split-cancel">Cancel</button>
      <button type="submit" form="split-task-form" class="btn btn-primary">Create Subtasks</button>
    `,
    onMount: (el, close) => {
      el.querySelector('#split-cancel').addEventListener('click', close);
      el.querySelector('#split-task-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const steps = [fd.get('step1'), fd.get('step2'), fd.get('step3')]
          .map((s) => sanitizeText(s, 200))
          .filter(Boolean);
        for (let i = 0; i < steps.length; i++) {
          await createItem(uid, 'tasks', {
            title: steps[i],
            description: `Split from: ${task.title}`,
            dueDate: i === 0 ? todayKey : addDays(todayKey, 1),
            priority: task.priority || 'medium',
            category: task.category || 'Personal',
            estimatedMinutes: task.estimatedMinutes ? Math.max(15, Math.round(Number(task.estimatedMinutes) / steps.length)) : null,
            status: 'not_started'
          });
        }
        if (fd.get('cancelParent')) {
          await updateItem(uid, 'tasks', task.id, { status: 'cancelled' });
        }
        close();
        showToast(`Created ${steps.length} smaller subtasks`, 'success');
        await refreshData();
      });
    }
  });
}

function openDailyRecoveryPlanModal(plan, dateFmt) {
  const renderGroup = (title, items) => `
    <div class="mb-3">
      <div class="form-label mb-1">${escapeHtml(title)} (${items.length})</div>
      ${items.length === 0
        ? `<p class="text-muted" style="font-size: var(--text-xs);">None</p>`
        : `<ul style="display: flex; flex-direction: column; gap: 4px;">
            ${items.map((r) => `
              <li class="badge" style="justify-content: space-between; width: 100%; padding: 6px 10px;">
                <span class="truncate">${escapeHtml(r.task.title)}</span>
                <span class="mono text-accent">${escapeHtml(r.actionLabel)}</span>
              </li>
            `).join('')}
          </ul>`
      }
    </div>
  `;

  openModal({
    title: 'Smart Daily Recovery Plan',
    maxWidth: '560px',
    bodyHtml: `
      <p class="text-secondary mb-4" style="font-size: var(--text-xs);">
        Estimated open time today: <strong class="mono">${plan.availableMinutesToday} minutes</strong>. Suggested recovery breakdown:
      </p>
      ${renderGroup('1. Needs Immediate Attention', plan.immediateAttention)}
      ${renderGroup('2. Can Be Rescheduled', plan.canBeRescheduled)}
      ${renderGroup('3. Should Be Broken Into Smaller Steps', plan.shouldBeSplit)}
      ${renderGroup('4. Can Safely Move to Another Date', plan.canMoveSafely)}
      <div>
        <div class="form-label mb-1">5. Recommended Completion Order</div>
        ${plan.recommendedOrder.length === 0
          ? `<p class="text-muted" style="font-size: var(--text-xs);">No pending tasks for today.</p>`
          : `<ol style="display: flex; flex-direction: column; gap: 4px; padding-left: 18px; list-style: decimal;">
              ${plan.recommendedOrder.map((t) => `
                <li style="font-size: var(--text-xs); color: var(--text-primary);">
                  <strong>${escapeHtml(t.title)}</strong> <span class="text-muted">(${escapeHtml(t.priority || 'medium')}${t.dueDate ? ` · ${escapeHtml(formatDisplayDate(t.dueDate, dateFmt))}` : ''})</span>
                </li>
              `).join('')}
            </ol>`
        }
      </div>
    `
  });
}
