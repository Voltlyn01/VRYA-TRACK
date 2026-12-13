// Daily Records View — Persistent Historical Activity Log for Any Date
import { toLocalDateKey, formatDisplayDate } from '../utils/dates.js';
import { escapeHtml } from '../utils/validators.js';
import { icon } from '../utils/icons.js';

let selectedRecordDate = toLocalDateKey();
let filterActivityType = 'all';
let filterCategory = 'all';

export function renderRecordsView(container, ctx) {
  const { preferences, data } = ctx;
  const dateFmt = preferences?.dateFormat || 'MMM D, YYYY';
  const tasks = data.tasks || [];

  const completedTasks = tasks.filter(
    (t) => t.status === 'completed' && (t.completedDate || t.dueDate) === selectedRecordDate
  );
  const missedTasks = tasks.filter(
    (t) => t.status !== 'completed' && t.status !== 'cancelled' && t.dueDate === selectedRecordDate && selectedRecordDate < toLocalDateKey()
  );

  let activities = [
    ...completedTasks.map((t) => ({ type: 'task_done', category: t.category || 'Personal', title: `Completed task: ${t.title}` })),
    ...missedTasks.map((t) => ({ type: 'task_missed', category: t.category || 'Personal', title: `Missed task: ${t.title}` }))
  ];

  const categories = Array.from(new Set(activities.map((a) => a.category)));

  if (filterActivityType !== 'all') activities = activities.filter((a) => a.type === filterActivityType);
  if (filterCategory !== 'all') activities = activities.filter((a) => a.category === filterCategory);

  container.innerHTML = `
    <div class="page-header">
      <div>
        <h2 class="page-heading">Daily Records</h2>
        <p class="page-subtitle">Inspect any previous date’s completed tasks, achieved goals, and missed items.</p>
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
          <option value="task_done" ${filterActivityType === 'task_done' ? 'selected' : ''}>Completed Tasks</option>
          <option value="task_missed" ${filterActivityType === 'task_missed' ? 'selected' : ''}>Missed Tasks</option>
        </select>
        <select class="select" id="record-cat-filter" style="width: auto; height: 34px;">
          <option value="all" ${filterCategory === 'all' ? 'selected' : ''}>All categories</option>
          ${categories.map((c) => `<option value="${escapeHtml(c)}" ${filterCategory === c ? 'selected' : ''}>${escapeHtml(c)}</option>`).join('')}
        </select>
      </div>
    </div>

    <section class="card">
      <div class="card-header">
        <h3 class="card-title">${icon('history', 15)} Activity on ${escapeHtml(formatDisplayDate(selectedRecordDate, dateFmt))}</h3>
        <span class="badge">${activities.length} items</span>
      </div>
      ${activities.length === 0
        ? `<p class="text-muted" style="font-size: var(--text-sm);">No matching activity recorded for this date.</p>`
        : `<div class="list-stack">
            ${activities.map((a) => `
              <div class="list-row">
                <div class="list-row-main">
                  <span class="badge badge-${a.type === 'task_missed' ? 'danger' : 'accent'}">
                    ${a.type === 'task_missed' ? 'Missed' : 'Task'}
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
