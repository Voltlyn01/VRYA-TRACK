// Tasks View — Full Task Manager with Views, Search, Filters, Sort & Reschedule
import { toLocalDateKey, addDays, formatDisplayDate } from '../utils/dates.js';
import { classifyTaskAccountability, formatOverdueDuration } from '../utils/accountability.js';
import { escapeHtml, sanitizeText } from '../utils/validators.js';
import { icon } from '../utils/icons.js';
import { createItem, updateItem, deleteItem, completeTaskWithStreakTransaction, toggleFixedTaskCompletion, convertTaskToFixedTask } from '../services/db.js';
import { getFixedTaskCycleDateKey, computeFixedTaskProgress } from '../utils/fixed-tasks.js';
import { openFixedTaskModal } from './dashboard-view.js';
import { openModal, confirmDialog } from '../components/modal.js';
import { renderRecoveryPanel } from '../components/recovery-panel.js';
import { showToast } from '../components/toast.js';
import { renderEmptyState } from '../components/empty-state.js';

let taskTab = 'today';
let searchQuery = '';
let filterPriority = 'all';
let sortBy = 'dueDate';

const PRIORITY_WEIGHT = { urgent: 4, high: 3, medium: 2, low: 1 };
const STATUS_LABELS = {
  not_started: 'Not Started',
  in_progress: 'In Progress',
  completed: 'Completed',
  expired: 'Expired',
  cancelled: 'Cancelled'
};

export function renderTasksView(container, ctx) {
  const { user, preferences, data, refreshData } = ctx;
  const tasks = data.tasks || [];
  const fixedTasks = [...(data.fixedTasks || [])].sort((a, b) => Number(b.enabled !== false) - Number(a.enabled !== false));
  const fixedTaskLogs = data.fixedTaskLogs || [];
  const todayKey = getFixedTaskCycleDateKey() || toLocalDateKey();
  const fixedProgress = computeFixedTaskProgress({ fixedTasks, fixedTaskLogs, cycleDateKey: todayKey });
  const fixedDoneSet = new Set(fixedProgress.completedIds);
  const dateFmt = preferences?.dateFormat || 'DD/MM/YYYY';

  const isUnfinished = (t) => t.status !== 'completed' && t.status !== 'cancelled' && t.status !== 'expired';

  const counts = {
    today: tasks.filter((t) => isUnfinished(t) && t.dueDate === todayKey).length,
    upcoming: tasks.filter((t) => isUnfinished(t) && t.dueDate && t.dueDate > todayKey).length,
    overdue: tasks.filter((t) => isUnfinished(t) && t.dueDate && t.dueDate < todayKey).length,
    completed: tasks.filter((t) => t.status === 'completed').length,
    expired: tasks.filter((t) => t.status === 'expired').length,
    all: tasks.length
  };

  let visible = tasks.filter((t) => {
    if (taskTab === 'today') return isUnfinished(t) && t.dueDate === todayKey;
    if (taskTab === 'upcoming') return isUnfinished(t) && t.dueDate && t.dueDate > todayKey;
    if (taskTab === 'overdue') return isUnfinished(t) && t.dueDate && t.dueDate < todayKey;
    if (taskTab === 'completed') return t.status === 'completed';
    if (taskTab === 'expired') return t.status === 'expired';
    return true;
  });

  if (filterPriority !== 'all') {
    visible = visible.filter((t) => (t.priority || 'medium') === filterPriority);
  }

  if (searchQuery.trim()) {
    const q = searchQuery.trim().toLowerCase();
    visible = visible.filter(
      (t) =>
        (t.title || '').toLowerCase().includes(q) ||
        (t.description || '').toLowerCase().includes(q) ||
        (t.category || '').toLowerCase().includes(q)
    );
  }

  visible.sort((a, b) => {
    if (sortBy === 'priority') return (PRIORITY_WEIGHT[b.priority] || 2) - (PRIORITY_WEIGHT[a.priority] || 2);
    if (sortBy === 'title') return (a.title || '').localeCompare(b.title || '');
    return (a.dueDate || '9999-12-31').localeCompare(b.dueDate || '9999-12-31');
  });

  container.innerHTML = `
    <div class="page-header">
      <div>
        <h2 class="page-heading">Tasks</h2>
        <p class="page-subtitle">Manage your recurring Fixed Tasks and one-time Same Day Tasks.</p>
      </div>
      <div class="flex items-center gap-2">
        <button type="button" class="btn btn-primary btn-sm" id="tasks-add-fixed-btn">
          ${icon('plus', 14)} New Fixed Task
        </button>
        <button type="button" class="btn btn-primary btn-sm" id="add-task-btn">
          ${icon('plus', 14)} New Same Day Task
        </button>
      </div>
    </div>

    <div class="flex items-center gap-2 mb-3 flex-wrap">
      <button type="button" class="badge badge-gold mono" id="jump-fixed-section" style="padding: 6px 12px; font-size: var(--text-xs); cursor: pointer;">
        ${icon('repeat', 12)} FIXED TASKS (${fixedProgress.completedCount}/${fixedProgress.total})
      </button>
    </div>

    <section class="card vyra-premium-card mb-5" id="tasks-fixed-section" style="border-color: rgba(212, 168, 83, 0.35);">
      <div class="vyra-share-top-bar"></div>
      <div class="card-header" style="position: relative; z-index: 1; align-items: flex-start;">
        <div>
          <div class="flex items-center gap-2 flex-wrap">
            <span class="badge badge-gold mono" style="font-size: 10px; letter-spacing: 0.06em;">FIXED TASKS</span>
            <span class="badge badge-accent mono" style="font-size: 10px;">MAIN PRIORITY</span>
          </div>
          <h3 class="card-title" style="color: var(--gold-pale); font-size: var(--text-lg); margin-top: 6px;">${icon('repeat', 16)} Fixed Tasks</h3>
          <p class="text-muted" style="font-size: var(--text-xs); margin-top: 3px;">Recurring daily commitments · Reset automatically at 12:30 AM</p>
        </div>
        <div class="flex items-center gap-2">
          <button type="button" class="btn btn-primary btn-sm" id="tasks-section-add-fixed">${icon('plus', 14)} Fixed Task</button>
        </div>
      </div>
      ${fixedTasks.length === 0
        ? renderEmptyState({
            iconName: 'repeat',
            title: 'No fixed tasks yet',
            description: 'Create a recurring daily commitment once and it will appear automatically every day.',
            actionId: 'tasks-empty-add-fixed',
            actionLabel: 'Add Fixed Task'
          })
        : `<div class="list-stack">
            ${fixedTasks.map((ft) => {
              const isEnabled = ft.enabled !== false;
              const isDone = isEnabled && fixedDoneSet.has(ft.id);
              return `
                <div class="list-row" style="${isEnabled ? '' : 'opacity: 0.58;'}">
                  <label class="list-row-main checkbox-row" style="align-items: center;">
                    <input type="checkbox" class="tasks-fixed-toggle-cb" data-id="${escapeHtml(ft.id)}" ${isDone ? 'checked' : ''} ${isEnabled ? '' : 'disabled'} />
                    <div style="min-width: 0;">
                      <div class="list-row-title truncate ${isDone ? 'completed' : ''}">${escapeHtml(ft.title)}</div>
                      <div class="list-row-sub">
                        ${ft.category ? `<span class="badge">${escapeHtml(ft.category)}</span>` : ''}
                        ${ft.reminderTime ? `<span class="badge mono">${icon('clock', 11)} ${escapeHtml(ft.reminderTime)}</span>` : ''}
                        ${!isEnabled ? '<span class="badge">Paused</span>' : ''}
                        ${ft.description ? `<span class="text-muted truncate">${escapeHtml(ft.description)}</span>` : ''}
                      </div>
                    </div>
                  </label>
                  <div class="list-row-actions">
                    <button type="button" class="btn btn-ghost btn-sm tasks-fixed-enable" data-id="${escapeHtml(ft.id)}">${isEnabled ? 'Pause' : 'Enable'}</button>
                    <button type="button" class="icon-btn tasks-fixed-edit" data-id="${escapeHtml(ft.id)}" title="Edit fixed task">${icon('edit-2', 14)}</button>
                    <button type="button" class="icon-btn tasks-fixed-delete" data-id="${escapeHtml(ft.id)}" title="Delete fixed task">${icon('trash-2', 14)}</button>
                  </div>
                </div>
              `;
            }).join('')}
          </div>`
      }
    </section>

    <div class="flex items-center gap-2 mb-3 flex-wrap">
      <button type="button" class="badge badge-accent mono" id="jump-sameday-section" style="padding: 6px 12px; font-size: var(--text-xs); cursor: pointer;">
        ${icon('check-square', 12)} SAME DAY TASK (${counts.today} active)
      </button>
    </div>

    <section class="card mb-4" id="tasks-sameday-section" style="border-color: rgba(165, 31, 53, 0.28);">
      <div class="card-header" style="align-items: flex-start;">
        <div>
          <div class="flex items-center gap-2 flex-wrap">
            <span class="badge badge-accent mono" style="font-size: 10px; letter-spacing: 0.06em;">SAME DAY TASK</span>
            <span class="badge mono" style="font-size: 10px;">ONE-TIME PLAN</span>
          </div>
          <h3 class="card-title" style="font-size: var(--text-lg); margin-top: 6px;">${icon('check-square', 16)} Same Day Tasks</h3>
          <p class="text-muted" style="font-size: var(--text-xs); margin-top: 3px;">One-time tasks for a specific day · Unfinished tasks expire at 12:30 AM</p>
        </div>
      </div>

    <form class="dash-inline-task-bar mb-4" id="tasks-inline-add-form">
      ${icon('plus', 16)}
      <input type="text" id="tasks-inline-input" maxlength="240" placeholder="Quick-add a task for today and press Enter..." autocomplete="off" style="flex: 1; background: transparent; border: none; outline: none; font-size: var(--text-sm); color: var(--text-primary); min-width: 0;" />
      <button type="submit" class="btn btn-primary btn-sm">Add Task</button>
    </form>

    <div id="tasks-recovery-slot"></div>
    </section>

    <div class="toolbar">
      <div class="tabs">
        <button type="button" class="tab-btn ${taskTab === 'today' ? 'active' : ''}" data-tab="today">Today (${counts.today})</button>
        <button type="button" class="tab-btn ${taskTab === 'upcoming' ? 'active' : ''}" data-tab="upcoming">Upcoming (${counts.upcoming})</button>
        <button type="button" class="tab-btn ${taskTab === 'overdue' ? 'active' : ''}" data-tab="overdue">Overdue (${counts.overdue})</button>
        <button type="button" class="tab-btn ${taskTab === 'completed' ? 'active' : ''}" data-tab="completed">Completed (${counts.completed})</button>
        <button type="button" class="tab-btn ${taskTab === 'expired' ? 'active' : ''}" data-tab="expired">Expired (${counts.expired})</button>
        <button type="button" class="tab-btn ${taskTab === 'all' ? 'active' : ''}" data-tab="all">All (${counts.all})</button>
      </div>

      <div class="toolbar-group">
        <input type="search" class="input" id="task-search" value="${escapeHtml(searchQuery)}" placeholder="Search tasks..." style="flex: 1 1 160px; min-width: 140px; max-width: 240px; height: 34px;" />
        <select class="select" id="task-filter-priority" style="width: auto; height: 34px;">
          <option value="all" ${filterPriority === 'all' ? 'selected' : ''}>All priorities</option>
          <option value="urgent" ${filterPriority === 'urgent' ? 'selected' : ''}>Urgent</option>
          <option value="high" ${filterPriority === 'high' ? 'selected' : ''}>High</option>
          <option value="medium" ${filterPriority === 'medium' ? 'selected' : ''}>Medium</option>
          <option value="low" ${filterPriority === 'low' ? 'selected' : ''}>Low</option>
        </select>
        <select class="select" id="task-sort" style="width: auto; height: 34px;">
          <option value="dueDate" ${sortBy === 'dueDate' ? 'selected' : ''}>Sort: Due date</option>
          <option value="priority" ${sortBy === 'priority' ? 'selected' : ''}>Sort: Priority</option>
          <option value="title" ${sortBy === 'title' ? 'selected' : ''}>Sort: Title</option>
        </select>
      </div>
    </div>

    <div class="card vyra-premium-card" style="padding: 0; position: relative;">
      <div class="vyra-share-top-bar"></div>
      ${visible.length === 0
        ? renderEmptyState({
            iconName: 'check-square',
            title: `No tasks in ${taskTab}`,
            description: 'Create a task or adjust your search and filters.',
            actionId: 'empty-add-task',
            actionLabel: 'Add Task'
          })
        : `<div class="list-stack">
            ${visible.map((t) => {
              const acc = classifyTaskAccountability(t);
              const isMissedOrOverdue = acc.status === 'missed' || acc.status === 'overdue';
              const isApproaching = acc.status === 'approaching_deadline';
              const statusBadgeClass = acc.status === 'completed'
                ? 'badge-success'
                : acc.status === 'completed_late'
                  ? 'badge-warning'
                  : isMissedOrOverdue
                    ? 'badge-danger'
                    : isApproaching
                      ? 'badge-warning'
                      : '';
              const statusText = acc.status === 'completed_late'
                ? 'Completed Late'
                : acc.status === 'missed'
                  ? 'TASK NOT COMPLETED · Missed'
                  : acc.status === 'overdue'
                    ? 'Overdue'
                    : acc.status === 'approaching_deadline'
                      ? 'Approaching Deadline'
                      : acc.status === 'rescheduled'
                        ? 'Rescheduled'
                        : (STATUS_LABELS[t.status] || 'Not Started');
              return `
                <div class="list-row" style="${isMissedOrOverdue ? 'border-left: 3px solid var(--accent-primary); background: rgba(165, 31, 53, 0.08);' : ''}">
                  <div class="list-row-main">
                    <input type="checkbox" class="task-toggle-cb" data-id="${escapeHtml(t.id)}" ${t.status === 'completed' ? 'checked' : ''} style="margin-top: 3px; width: 15px; height: 15px; accent-color: var(--accent-primary);" />
                    <div style="min-width: 0; flex: 1;">
                      <div class="list-row-title ${t.status === 'completed' ? 'completed' : ''}">${escapeHtml(t.title)}</div>
                      ${t.description ? `<div class="text-secondary" style="font-size: var(--text-xs); margin-top: 2px;">${escapeHtml(t.description)}</div>` : ''}
                      <div class="list-row-sub">
                        <span class="badge ${statusBadgeClass}">${escapeHtml(statusText)}</span>
                        <span class="badge badge-accent">${escapeHtml(t.priority || 'medium')}</span>
                        ${t.category ? `<span class="badge">${escapeHtml(t.category)}</span>` : ''}
                        ${t.dueDate ? `<span class="mono ${isMissedOrOverdue ? 'text-danger' : ''}">${isMissedOrOverdue ? `Deadline: ${escapeHtml(formatDisplayDate(t.originalDueDate || t.dueDate, dateFmt))}` : `Due: ${escapeHtml(formatDisplayDate(t.dueDate, dateFmt))}`}${t.reminderTime ? ` ${escapeHtml(t.reminderTime)}` : ''}</span>` : ''}
                        ${isMissedOrOverdue && acc.overdueMs > 0 ? `<span class="badge badge-danger mono">${escapeHtml(formatOverdueDuration(acc.overdueMs))}</span>` : ''}
                      </div>
                    </div>
                  </div>
                  <div class="list-row-actions">
                    ${isMissedOrOverdue && t.remindersDismissed !== true ? `
                      <button type="button" class="btn btn-ghost btn-sm task-dismiss-rem" data-id="${escapeHtml(t.id)}" title="Stop reminder alerts for this missed task">
                        Silence
                      </button>
                    ` : ''}
                    ${isUnfinished(t) ? `
                      <button type="button" class="btn btn-ghost btn-sm task-reschedule" data-id="${escapeHtml(t.id)}" title="Reschedule">
                        ${icon('clock', 13)} Reschedule
                      </button>
                    ` : ''}
                    <button type="button" class="icon-btn task-make-fixed" data-id="${escapeHtml(t.id)}" title="Change to Daily Fixed Task" aria-label="Change to Daily Fixed Task">${icon('repeat', 14)}</button>
                    <button type="button" class="icon-btn task-edit" data-id="${escapeHtml(t.id)}" title="Edit">${icon('edit-2', 14)}</button>
                    <button type="button" class="icon-btn task-delete" data-id="${escapeHtml(t.id)}" title="Delete">${icon('trash-2', 14)}</button>
                  </div>
                </div>
              `;
            }).join('')}
          </div>`
      }
    </div>
  `;

  container.querySelectorAll('.tab-btn[data-tab]').forEach((b) => {
    b.addEventListener('click', () => {
      taskTab = b.dataset.tab;
      renderTasksView(container, ctx);
    });
  });

  container.querySelector('#task-search')?.addEventListener('input', (e) => {
    searchQuery = e.target.value;
    renderTasksView(container, ctx);
  });

  container.querySelector('#task-filter-priority')?.addEventListener('change', (e) => {
    filterPriority = e.target.value;
    renderTasksView(container, ctx);
  });

  container.querySelector('#task-sort')?.addEventListener('change', (e) => {
    sortBy = e.target.value;
    renderTasksView(container, ctx);
  });

  const openTaskModal = (existing = null) => {
    openModal({
      title: existing ? 'Edit Task' : 'New Task',
      bodyHtml: `
        <form id="task-form">
          <div class="form-group">
            <label class="form-label">Title</label>
            <input class="input" name="title" required maxlength="240" value="${escapeHtml(existing?.title || '')}" placeholder="Task title" />
          </div>
          <div class="form-group">
            <label class="form-label">Description</label>
            <textarea class="textarea" name="description" maxlength="1000" placeholder="Optional details...">${escapeHtml(existing?.description || '')}</textarea>
          </div>
          <div class="form-row">
            <div class="form-group">
              <label class="form-label">Due Date</label>
              <input class="input" type="date" name="dueDate" value="${existing?.dueDate || todayKey}" />
            </div>
            <div class="form-group">
              <label class="form-label">Priority</label>
              <select class="select" name="priority">
                ${['low', 'medium', 'high', 'urgent'].map((p) => `
                  <option value="${p}" ${(existing?.priority || 'medium') === p ? 'selected' : ''}>${p}</option>
                `).join('')}
              </select>
            </div>
          </div>
          <div class="form-row">
            <div class="form-group">
              <label class="form-label">Status</label>
              <select class="select" name="status">
                ${Object.entries(STATUS_LABELS).map(([k, lbl]) => `
                  <option value="${k}" ${(existing?.status || 'not_started') === k ? 'selected' : ''}>${lbl}</option>
                `).join('')}
              </select>
            </div>
            <div class="form-group">
              <label class="form-label">Category</label>
              <input class="input" name="category" maxlength="40" value="${escapeHtml(existing?.category || 'Personal')}" />
            </div>
          </div>
          <div class="form-row">
            <div class="form-group">
              <label class="form-label">Estimated Duration (minutes, optional)</label>
              <input class="input" type="number" min="5" max="720" name="estimatedMinutes" value="${existing?.estimatedMinutes || ''}" placeholder="e.g. 30" />
            </div>
            <div class="form-group">
              <label class="form-label">Reminder Time (optional)</label>
              <input class="input" type="time" name="reminderTime" value="${escapeHtml(existing?.reminderTime || '')}" />
            </div>
          </div>
        </form>
      `,
      footerHtml: `
        <button type="button" class="btn btn-secondary" id="task-cancel">Cancel</button>
        <button type="submit" form="task-form" class="btn btn-primary">${existing ? 'Update Task' : 'Save Task'}</button>
      `,
      onMount: (el, close) => {
        el.querySelector('#task-cancel').addEventListener('click', close);
        el.querySelector('#task-form').addEventListener('submit', async (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          const title = sanitizeText(fd.get('title'), 240);
          if (!title) return;
          const status = fd.get('status') || 'not_started';
          const payload = {
            title,
            description: sanitizeText(fd.get('description'), 1000),
            dueDate: fd.get('dueDate') || '',
            priority: fd.get('priority') || 'medium',
            status,
            category: sanitizeText(fd.get('category'), 40) || 'Personal',
            estimatedMinutes: fd.get('estimatedMinutes') ? Number(fd.get('estimatedMinutes')) : null,
            reminderTime: fd.get('reminderTime') || '',
            completedDate: status === 'completed' ? (existing?.completedDate || todayKey) : ''
          };

          if (existing) {
            await updateItem(user.uid, 'tasks', existing.id, payload);
            showToast('Task updated', 'success');
          } else {
            await createItem(user.uid, 'tasks', payload);
            showToast('Task created', 'success');
          }
          close();
          await refreshData();
        });
      }
    });
  };

  renderRecoveryPanel(container.querySelector('#tasks-recovery-slot'), ctx, { compact: false });

  container.querySelector('#add-task-btn')?.addEventListener('click', () => openTaskModal(null));
  container.querySelector('#empty-add-task')?.addEventListener('click', () => openTaskModal(null));

  container.querySelector('#tasks-inline-add-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = container.querySelector('#tasks-inline-input');
    const title = sanitizeText(input?.value, 240);
    if (!title) return;
    input.disabled = true;
    try {
      await createItem(user.uid, 'tasks', {
        title,
        description: '',
        dueDate: todayKey,
        priority: 'medium',
        status: 'not_started',
        category: 'Personal',
        estimatedMinutes: null,
        reminderTime: '',
        completedDate: ''
      });
      input.value = '';
      showToast('Task added for today', 'success');
      await refreshData();
    } catch (err) {
      showToast(err.message || 'Failed to add task', 'danger');
    } finally {
      input.disabled = false;
    }
  });

  container.querySelectorAll('.task-toggle-cb').forEach((cb) => {
    cb.addEventListener('change', async () => {
      cb.disabled = true;
      try {
        await completeTaskWithStreakTransaction(user.uid, cb.dataset.id, cb.checked, todayKey);
      } catch (err) {
        showToast(err.message || 'Failed to update task', 'danger');
      } finally {
        cb.disabled = false;
        await refreshData();
      }
    });
  });

  container.querySelectorAll('.task-dismiss-rem').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        await updateItem(user.uid, 'tasks', btn.dataset.id, { remindersDismissed: true });
        showToast('Reminders dismissed (task remains marked missed)', 'info');
        await refreshData();
      } catch (err) {
        showToast(err.message || 'Failed to dismiss reminders', 'danger');
      }
    });
  });

  container.querySelectorAll('.task-edit').forEach((btn) => {
    btn.addEventListener('click', () => {
      const t = tasks.find((x) => x.id === btn.dataset.id);
      if (t) openTaskModal(t);
    });
  });

  container.querySelectorAll('.task-reschedule').forEach((btn) => {
    btn.addEventListener('click', () => {
      const t = tasks.find((x) => x.id === btn.dataset.id);
      if (!t) return;
      openModal({
        title: 'Reschedule Task',
        bodyHtml: `
          <p class="text-secondary mb-3" style="font-size: var(--text-sm);">Move <strong>${escapeHtml(t.title)}</strong> to a new date:</p>
          <div class="flex gap-2 mb-4 flex-wrap">
            <button type="button" class="btn btn-secondary btn-sm resched-quick" data-date="${todayKey}">Today</button>
            <button type="button" class="btn btn-secondary btn-sm resched-quick" data-date="${addDays(todayKey, 1)}">Tomorrow</button>
            <button type="button" class="btn btn-secondary btn-sm resched-quick" data-date="${addDays(todayKey, 7)}">Next week</button>
          </div>
          <div class="form-group">
            <label class="form-label">Custom Date</label>
            <input type="date" class="input" id="resched-custom-date" value="${t.dueDate || todayKey}" />
          </div>
        `,
        footerHtml: `
          <button type="button" class="btn btn-secondary" id="resched-cancel">Cancel</button>
          <button type="button" class="btn btn-primary" id="resched-save">Save Date</button>
        `,
        onMount: (el, close) => {
          el.querySelector('#resched-cancel').addEventListener('click', close);
          el.querySelectorAll('.resched-quick').forEach((qb) => {
            qb.addEventListener('click', async () => {
              const history = Array.isArray(t.rescheduleHistory) ? t.rescheduleHistory : [];
              await updateItem(user.uid, 'tasks', t.id, {
                dueDate: qb.dataset.date,
                originalDueDate: t.originalDueDate || t.dueDate || '',
                postponeCount: (Number(t.postponeCount) || 0) + 1,
                rescheduleHistory: [...history, { from: t.dueDate || '', to: qb.dataset.date, reason: 'Manual reschedule', at: new Date().toISOString() }]
              });
              close();
              showToast('Task rescheduled', 'success');
              await refreshData();
            });
          });
          el.querySelector('#resched-save').addEventListener('click', async () => {
            const newDate = el.querySelector('#resched-custom-date').value;
            if (!newDate) return;
            const history = Array.isArray(t.rescheduleHistory) ? t.rescheduleHistory : [];
            await updateItem(user.uid, 'tasks', t.id, {
              dueDate: newDate,
              originalDueDate: t.originalDueDate || t.dueDate || '',
              postponeCount: (Number(t.postponeCount) || 0) + 1,
              rescheduleHistory: [...history, { from: t.dueDate || '', to: newDate, reason: 'Manual reschedule', at: new Date().toISOString() }]
            });
            close();
            showToast('Task rescheduled', 'success');
            await refreshData();
          });
        }
      });
    });
  });

  container.querySelectorAll('.task-make-fixed').forEach((btn) => {
    btn.addEventListener('click', () => {
      const task = tasks.find((t) => t.id === btn.dataset.id);
      if (!task) return;
      const enabledCount = (data.fixedTasks || []).filter((ft) => ft.enabled !== false).length;
      confirmDialog({
        title: 'Change to Daily Fixed Task',
        message: `Move "${task.title}" to Daily Fixed Tasks? It will repeat every day and reset automatically at 12:30 AM.`,
        confirmLabel: 'Move to Fixed',
        onConfirm: async () => {
          await convertTaskToFixedTask(user.uid, task, getFixedTaskCycleDateKey(), enabledCount);
          showToast('Moved to Daily Fixed Tasks', 'success');
          await refreshData();
        }
      });
    });
  });

  container.querySelectorAll('.task-delete').forEach((btn) => {
    btn.addEventListener('click', () => {
      confirmDialog({
        title: 'Delete Task',
        message: 'Permanently delete this task?',
        confirmLabel: 'Delete',
        danger: true,
        onConfirm: async () => {
          await deleteItem(user.uid, 'tasks', btn.dataset.id);
          showToast('Task deleted', 'info');
          await refreshData();
        }
      });
    });
  });

  // Quick-jump section pills
  const jumpFixed = container.querySelector('#jump-fixed-section');
  if (jumpFixed) {
    jumpFixed.addEventListener('click', () => {
      container.querySelector('#tasks-fixed-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }
  const jumpSameDay = container.querySelector('#jump-sameday-section');
  if (jumpSameDay) {
    jumpSameDay.addEventListener('click', () => {
      container.querySelector('#tasks-sameday-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

  // Fixed Tasks section controls
  ['#tasks-add-fixed-btn', '#tasks-section-add-fixed', '#tasks-empty-add-fixed'].forEach((sel) => {
    const btn = container.querySelector(sel);
    if (btn) btn.addEventListener('click', () => openFixedTaskModal(user.uid, refreshData));
  });

  container.querySelectorAll('.tasks-fixed-toggle-cb').forEach((cb) => {
    cb.addEventListener('change', async () => {
      const ftId = cb.dataset.id;
      const isCompleting = cb.checked;
      const titleEl = cb.closest('.list-row')?.querySelector('.list-row-title');
      if (titleEl) titleEl.classList.toggle('completed', isCompleting);
      if (isCompleting) fixedDoneSet.add(ftId);
      else fixedDoneSet.delete(ftId);

      const total = fixedTasks.filter((ft) => ft.enabled !== false).length;

      try {
        await toggleFixedTaskCompletion(user.uid, fixedProgress.cycleDateKey, ftId, isCompleting, total);
        if (isCompleting) showToast('Fixed task completed', 'success');
      } catch (err) {
        cb.checked = !isCompleting;
        if (titleEl) titleEl.classList.toggle('completed', !isCompleting);
        showToast(err.message || 'Failed to update fixed task', 'error');
      }
    });
  });

  container.querySelectorAll('.tasks-fixed-enable').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const ft = fixedTasks.find((x) => x.id === btn.dataset.id);
      if (!ft) return;
      const nextEnabled = ft.enabled === false;
      await updateItem(user.uid, 'fixedTasks', ft.id, { enabled: nextEnabled });
      showToast(nextEnabled ? 'Fixed task enabled' : 'Fixed task paused', 'info');
      await refreshData();
    });
  });

  container.querySelectorAll('.tasks-fixed-edit').forEach((btn) => {
    btn.addEventListener('click', () => {
      const ft = fixedTasks.find((x) => x.id === btn.dataset.id);
      if (ft) openFixedTaskModal(user.uid, refreshData, ft);
    });
  });

  container.querySelectorAll('.tasks-fixed-delete').forEach((btn) => {
    btn.addEventListener('click', () => {
      confirmDialog({
        title: 'Delete Fixed Task',
        message: 'Permanently delete this fixed task? Historical completion logs will be preserved.',
        confirmLabel: 'Delete',
        danger: true,
        onConfirm: async () => {
          await deleteItem(user.uid, 'fixedTasks', btn.dataset.id);
          showToast('Fixed task deleted', 'info');
          await refreshData();
        }
      });
    });
  });
}
