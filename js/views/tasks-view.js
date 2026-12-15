// Tasks View — Full Task Manager with Views, Search, Filters, Sort & Reschedule
import { toLocalDateKey, addDays, formatDisplayDate } from '../utils/dates.js';
import { escapeHtml, sanitizeText } from '../utils/validators.js';
import { icon } from '../utils/icons.js';
import { createItem, updateItem, deleteItem, completeTaskWithStreakTransaction } from '../services/db.js';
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
  cancelled: 'Cancelled'
};

export function renderTasksView(container, ctx) {
  const { user, preferences, data, refreshData } = ctx;
  const tasks = data.tasks || [];
  const todayKey = toLocalDateKey();
  const dateFmt = preferences?.dateFormat || 'DD/MM/YYYY';

  const isUnfinished = (t) => t.status !== 'completed' && t.status !== 'cancelled';

  const counts = {
    today: tasks.filter((t) => isUnfinished(t) && t.dueDate === todayKey).length,
    upcoming: tasks.filter((t) => isUnfinished(t) && t.dueDate && t.dueDate > todayKey).length,
    overdue: tasks.filter((t) => isUnfinished(t) && t.dueDate && t.dueDate < todayKey).length,
    completed: tasks.filter((t) => t.status === 'completed').length,
    all: tasks.length
  };

  let visible = tasks.filter((t) => {
    if (taskTab === 'today') return isUnfinished(t) && t.dueDate === todayKey;
    if (taskTab === 'upcoming') return isUnfinished(t) && t.dueDate && t.dueDate > todayKey;
    if (taskTab === 'overdue') return isUnfinished(t) && t.dueDate && t.dueDate < todayKey;
    if (taskTab === 'completed') return t.status === 'completed';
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
        <h2 class="page-heading">Daily Tasks</h2>
        <p class="page-subtitle">Manage daily action items, deadlines, and priorities.</p>
      </div>
      <button type="button" class="btn btn-primary btn-sm" id="add-task-btn">
        ${icon('plus', 14)} New Task
      </button>
    </div>

    <div id="tasks-recovery-slot"></div>

    <div class="toolbar">
      <div class="tabs">
        <button type="button" class="tab-btn ${taskTab === 'today' ? 'active' : ''}" data-tab="today">Today (${counts.today})</button>
        <button type="button" class="tab-btn ${taskTab === 'upcoming' ? 'active' : ''}" data-tab="upcoming">Upcoming (${counts.upcoming})</button>
        <button type="button" class="tab-btn ${taskTab === 'overdue' ? 'active' : ''}" data-tab="overdue">Overdue (${counts.overdue})</button>
        <button type="button" class="tab-btn ${taskTab === 'completed' ? 'active' : ''}" data-tab="completed">Completed (${counts.completed})</button>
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

    <div class="card" style="padding: 0;">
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
              const isOverdue = isUnfinished(t) && t.dueDate && t.dueDate < todayKey;
              return `
                <div class="list-row">
                  <div class="list-row-main">
                    <input type="checkbox" class="task-toggle-cb" data-id="${escapeHtml(t.id)}" ${t.status === 'completed' ? 'checked' : ''} style="margin-top: 3px; width: 15px; height: 15px; accent-color: var(--accent-primary);" />
                    <div style="min-width: 0; flex: 1;">
                      <div class="list-row-title ${t.status === 'completed' ? 'completed' : ''}">${escapeHtml(t.title)}</div>
                      ${t.description ? `<div class="text-secondary" style="font-size: var(--text-xs); margin-top: 2px;">${escapeHtml(t.description)}</div>` : ''}
                      <div class="list-row-sub">
                        <span class="badge">${escapeHtml(STATUS_LABELS[t.status] || 'Not Started')}</span>
                        <span class="badge badge-accent">${escapeHtml(t.priority || 'medium')}</span>
                        ${t.category ? `<span class="badge">${escapeHtml(t.category)}</span>` : ''}
                        ${t.dueDate ? `<span class="mono ${isOverdue ? 'text-danger' : ''}">${isOverdue ? 'Overdue: ' : 'Due: '}${escapeHtml(formatDisplayDate(t.dueDate, dateFmt))}</span>` : ''}
                      </div>
                    </div>
                  </div>
                  <div class="list-row-actions">
                    ${isUnfinished(t) ? `
                      <button type="button" class="btn btn-ghost btn-sm task-reschedule" data-id="${escapeHtml(t.id)}" title="Reschedule">
                        ${icon('clock', 13)} Reschedule
                      </button>
                    ` : ''}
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
}
