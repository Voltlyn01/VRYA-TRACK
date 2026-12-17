// Daily Records View — Persistent Historical Activity Log for Any Date
import { toLocalDateKey, addDays, formatDisplayDate } from '../utils/dates.js';
import { getFixedTaskCycleDateKey } from '../utils/fixed-tasks.js';
import { escapeHtml } from '../utils/validators.js';
import { icon } from '../utils/icons.js';
import { renderEmptyState } from '../components/empty-state.js';

let selectedRecordDate = getFixedTaskCycleDateKey() || toLocalDateKey();
let filterActivityType = 'all';
let filterCategory = 'all';

export function renderRecordsView(container, ctx) {
  const { preferences, data } = ctx;
  const dateFmt = preferences?.dateFormat || 'DD/MM/YYYY';
  const todayKey = getFixedTaskCycleDateKey() || toLocalDateKey();
  const yesterdayKey = addDays(todayKey, -1);
  const tasks = data.tasks || [];
  const fixedTasks = data.fixedTasks || [];
  const fixedTaskLogs = data.fixedTaskLogs || [];

  const fixedMap = new Map(fixedTasks.map((ft) => [ft.id, ft]));
  const fixedLog = fixedTaskLogs.find((l) => l && (l.date === selectedRecordDate || l.id === selectedRecordDate));
  const completedFixedIds = Array.isArray(fixedLog?.completedIds) ? fixedLog.completedIds : [];
  const completedFixedItems = completedFixedIds.map((ftId) => {
    const ft = fixedMap.get(ftId);
    return {
      type: 'fixed_done',
      category: ft?.category || 'Personal',
      title: `Completed fixed task: ${ft?.title || 'Fixed Task'}`
    };
  });

  const completedTasks = tasks.filter(
    (t) => t.status === 'completed' && (t.completedDate || t.dueDate) === selectedRecordDate
  );
  const missedTasks = tasks.filter(
    (t) =>
      t.status !== 'completed' &&
      t.status !== 'cancelled' &&
      (t.originalDueDate || t.dueDate) === selectedRecordDate &&
      (t.status === 'expired' || selectedRecordDate < todayKey)
  );

  let activities = [
    ...completedFixedItems,
    ...completedTasks.map((t) => ({
      type: t.completedLate ? 'task_late' : 'task_done',
      category: t.category || 'Personal',
      title: t.completedLate ? `Completed late: ${t.title}` : `Completed task: ${t.title}`
    })),
    ...missedTasks.map((t) => ({
      type: 'task_missed',
      category: t.category || 'Personal',
      title: `Missed task: ${t.title}`
    }))
  ];

  const categories = Array.from(new Set(activities.map((a) => a.category)));

  if (filterActivityType !== 'all') {
    if (filterActivityType === 'task_done') {
      activities = activities.filter((a) => a.type === 'task_done' || a.type === 'task_late' || a.type === 'fixed_done');
    } else {
      activities = activities.filter((a) => a.type === filterActivityType);
    }
  }
  if (filterCategory !== 'all') activities = activities.filter((a) => a.category === filterCategory);

  const totalCompletedForDate = completedTasks.length + completedFixedItems.length;

  container.innerHTML = `
    <div class="page-header">
      <div>
        <h2 class="page-heading">Daily Records</h2>
        <p class="page-subtitle">Inspect any date’s completed Fixed Tasks, Same Day Tasks, late completions, and missed items.</p>
      </div>
      <div class="dash-quick-bar">
        <button type="button" class="btn ${selectedRecordDate === todayKey ? 'btn-gold' : 'btn-secondary'} btn-sm" id="rec-jump-today">Today</button>
        <button type="button" class="btn ${selectedRecordDate === yesterdayKey ? 'btn-gold' : 'btn-secondary'} btn-sm" id="rec-jump-yesterday">Yesterday</button>
      </div>
    </div>

    <div class="grid-3 mb-4">
      <div class="stat-card" style="padding: 12px 14px;">
        <div class="stat-label">Completed</div>
        <div class="stat-value" style="font-size: var(--text-xl); color: var(--gold-primary);">${totalCompletedForDate}</div>
      </div>
      <div class="stat-card" style="padding: 12px 14px;">
        <div class="stat-label">Missed</div>
        <div class="stat-value" style="font-size: var(--text-xl); color: ${missedTasks.length > 0 ? 'var(--red-light)' : 'var(--text-primary)'};">${missedTasks.length}</div>
      </div>
      <div class="stat-card" style="padding: 12px 14px;">
        <div class="stat-label">Total Logged</div>
        <div class="stat-value" style="font-size: var(--text-xl); color: var(--blue-soft);">${activities.length}</div>
      </div>
    </div>

    <div class="toolbar">
      <div class="toolbar-group">
        <label class="form-label" for="record-date-picker" style="margin: 0;">Date:</label>
        <input type="date" class="input" id="record-date-picker" value="${selectedRecordDate}" style="width: auto; height: 34px;" />
      </div>
      <div class="toolbar-group">
        <select class="select" id="record-type-filter" style="width: auto; height: 34px;">
          <option value="all" ${filterActivityType === 'all' ? 'selected' : ''}>All activity types</option>
          <option value="task_done" ${filterActivityType === 'task_done' ? 'selected' : ''}>All Completed</option>
          <option value="fixed_done" ${filterActivityType === 'fixed_done' ? 'selected' : ''}>Fixed Tasks Completed</option>
          <option value="task_missed" ${filterActivityType === 'task_missed' ? 'selected' : ''}>Missed Tasks</option>
        </select>
        <select class="select" id="record-cat-filter" style="width: auto; height: 34px;">
          <option value="all" ${filterCategory === 'all' ? 'selected' : ''}>All categories</option>
          ${categories.map((c) => `<option value="${escapeHtml(c)}" ${filterCategory === c ? 'selected' : ''}>${escapeHtml(c)}</option>`).join('')}
        </select>
      </div>
    </div>

    <section class="card vyra-premium-card" style="position: relative; padding: 0;">
      <div class="vyra-share-top-bar"></div>
      <div class="card-header" style="padding: var(--space-4) var(--space-5); margin-bottom: 0; border-bottom: 1px solid var(--border-subtle); position: relative; z-index: 1;">
        <h3 class="card-title">${icon('history', 15)} Activity on ${escapeHtml(formatDisplayDate(selectedRecordDate, dateFmt))}</h3>
        <span class="badge badge-gold mono">${activities.length} ${activities.length === 1 ? 'item' : 'items'}</span>
      </div>
      ${activities.length === 0
        ? renderEmptyState({
            iconName: 'history',
            title: 'No activity recorded',
            description: `No matching task activity was logged for ${formatDisplayDate(selectedRecordDate, dateFmt)}.`
          })
        : `<div class="list-stack">
            ${activities.map((a) => `
              <div class="list-row">
                <div class="list-row-main">
                  <span class="badge ${a.type === 'task_missed' ? 'badge-danger' : a.type === 'task_late' ? 'badge-warning' : a.type === 'fixed_done' ? 'badge-gold' : 'badge-success'}">
                    ${a.type === 'task_missed' ? 'Missed' : a.type === 'task_late' ? 'Late' : a.type === 'fixed_done' ? 'Fixed Done' : 'Completed'}
                  </span>
                  <span class="list-row-title">${escapeHtml(a.title)}</span>
                </div>
                <span class="badge">${escapeHtml(a.category)}</span>
              </div>
            `).join('')}
          </div>`
      }
    </section>
  `;

  container.querySelector('#rec-jump-today')?.addEventListener('click', () => {
    selectedRecordDate = todayKey;
    renderRecordsView(container, ctx);
  });

  container.querySelector('#rec-jump-yesterday')?.addEventListener('click', () => {
    selectedRecordDate = yesterdayKey;
    renderRecordsView(container, ctx);
  });

  container.querySelector('#record-date-picker')?.addEventListener('change', (e) => {
    if (e.target.value) {
      selectedRecordDate = e.target.value;
      renderRecordsView(container, ctx);
    }
  });

  container.querySelector('#record-type-filter')?.addEventListener('change', (e) => {
    filterActivityType = e.target.value;
    renderRecordsView(container, ctx);
  });

  container.querySelector('#record-cat-filter')?.addEventListener('change', (e) => {
    filterCategory = e.target.value;
    renderRecordsView(container, ctx);
  });
}
