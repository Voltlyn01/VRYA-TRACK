// Dashboard Overview — Interactive Control Center (Tasks, Alarms, Events, Weekly Progress)
import {
  toLocalDateKey,
  toLocalTimeKey,
  getGreeting,
  formatDisplayDate,
  addDays,
  getNextRecurrenceDate
} from '../utils/dates.js';
import { escapeHtml, sanitizeText } from '../utils/validators.js';
import { icon } from '../utils/icons.js';
import { createItem, updateItem, deleteItem, completeTaskWithStreakTransaction } from '../services/db.js';
import { openModal, confirmDialog } from '../components/modal.js';
import { renderRecoveryPanel } from '../components/recovery-panel.js';
import { showToast } from '../components/toast.js';
import { renderEmptyState } from '../components/empty-state.js';
import {
  getMotivationalMessage,
  getTaskCompletionEncouragement,
  computeAchievements,
  computeTaskStreak
} from '../utils/motivation.js';

// Animation rate-limiting timestamps (prevents repetitive motion & DOM particle spam)
const DASH_ENTRANCE_COOLDOWN_MS = 30000;
const CELEBRATION_COOLDOWN_MS = 4000;
const TOGGLE_FEEDBACK_COOLDOWN_MS = 600;
let lastEntranceAnimAt = 0;
let lastCelebrationAt = 0;
let lastToggleFeedbackAt = 0;

function animateCounter(el, targetValue, suffix = '') {
  if (!el) return;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    el.textContent = `${targetValue}${suffix}`;
    return;
  }
  const duration = 360;
  const start = performance.now();
  const step = (now) => {
    const progress = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - progress, 3);
    el.textContent = `${Math.round(targetValue * eased)}${suffix}`;
    if (progress < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function triggerCompletionCelebration(anchorEl) {
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  const now = Date.now();
  if (now - lastCelebrationAt < CELEBRATION_COOLDOWN_MS) return;
  lastCelebrationAt = now;

  document.querySelectorAll('.vyra-particle-burst').forEach((node) => node.remove());

  const rect = anchorEl?.getBoundingClientRect() || {
    left: window.innerWidth / 2,
    top: window.innerHeight / 3,
    width: 0,
    height: 0
  };
  const burst = document.createElement('div');
  burst.className = 'vyra-particle-burst';
  burst.style.left = `${rect.left + rect.width / 2}px`;
  burst.style.top = `${rect.top + rect.height / 2}px`;

  const count = 12;
  for (let i = 0; i < count; i++) {
    const p = document.createElement('span');
    p.className = `vyra-particle ${i % 2 === 0 ? '' : 'soft'}`;
    const angle = (Math.PI * 2 * i) / count;
    const dist = 28 + (i % 3) * 14;
    p.style.setProperty('--tx', `${Math.round(Math.cos(angle) * dist)}px`);
    p.style.setProperty('--ty', `${Math.round(Math.sin(angle) * dist - 10)}px`);
    burst.appendChild(p);
  }
  document.body.appendChild(burst);
  setTimeout(() => burst.remove(), 680);
}

export function renderDashboardView(container, ctx) {
  const { user, profile, preferences, data, refreshData } = ctx;
  const todayKey = toLocalDateKey();
  const dateFmt = preferences?.dateFormat || 'DD/MM/YYYY';
  const displayName = profile?.displayName || user?.displayName || 'there';

  const tasks = data.tasks || [];
  const reminders = data.reminders || [];
  const events = data.events || [];

  const pendingTasks = tasks.filter((t) => t.status === 'not_started' || t.status === 'in_progress');
  const completedTasks = tasks.filter((t) => t.status === 'completed');
  const dailyTasks = tasks
    .filter((t) => t.dueDate === todayKey && t.status !== 'cancelled')
    .sort((a, b) => Number(a.status === 'completed') - Number(b.status === 'completed'));
  const dailyTasksDone = dailyTasks.filter((t) => t.status === 'completed');
  const dailyCompletionPct = dailyTasks.length > 0
    ? Math.round((dailyTasksDone.length / dailyTasks.length) * 100)
    : 0;

  const ringRadius = 26;
  const ringCirc = 2 * Math.PI * ringRadius;
  const ringOffset = ringCirc - (dailyCompletionPct / 100) * ringCirc;

  const upcomingReminders = reminders
    .filter((r) => r.status !== 'completed')
    .sort((a, b) => `${a.date} ${a.time || '09:00'}`.localeCompare(`${b.date} ${b.time || '09:00'}`))
    .slice(0, 6);

  const upcomingEvents = events
    .filter((ev) => ev.date >= todayKey)
    .sort((a, b) => `${a.date} ${a.startTime || '00:00'}`.localeCompare(`${b.date} ${b.startTime || '00:00'}`))
    .slice(0, 6);

  const weeklyBars = [];
  let maxBar = 1;
  for (let i = 6; i >= 0; i--) {
    const dk = addDays(todayKey, -i);
    const total = completedTasks.filter((t) => (t.completedDate || t.dueDate) === dk).length;
    if (total > maxBar) maxBar = total;
    weeklyBars.push({
      dateKey: dk,
      label: new Date(dk + 'T00:00:00').toLocaleDateString(undefined, { weekday: 'short' }),
      total
    });
  }

  const bestDayTotal = Math.max(0, ...weeklyBars.map((b) => b.total));
  const bestDay = bestDayTotal > 0 ? weeklyBars.find((b) => b.total === bestDayTotal) : null;
  const overdueCount = tasks.filter(
    (t) => t.dueDate && t.dueDate < todayKey && t.status !== 'completed' && t.status !== 'cancelled'
  ).length;
  const motivationText = getMotivationalMessage({
    dailyTotal: dailyTasks.length,
    dailyDone: dailyTasksDone.length,
    overdueCount
  });
  const achievements = computeAchievements({ tasks, todayKey });
  const unlockedCount = achievements.filter((a) => a.unlocked).length;
  const dailyRecords = data.dailyRecords || [];
  const streak = computeTaskStreak({
    tasks,
    todayKey,
    savedLongestStreak: profile?.longestStreak || 0
  });
  const recentActiveDays = dailyRecords
    .filter((r) => (r.date || r.id) && Number(r.completedTasksCount) > 0)
    .sort((a, b) => String(b.date || b.id).localeCompare(String(a.date || a.id)))
    .slice(0, 7);

  const shouldAnimateEntrance = Date.now() - lastEntranceAnimAt > DASH_ENTRANCE_COOLDOWN_MS;
  if (shouldAnimateEntrance) lastEntranceAnimAt = Date.now();

  container.innerHTML = `
    <div class="${shouldAnimateEntrance ? 'dash-animate-in' : ''}">
    <div class="royal-hero-card mb-4">
      <div class="flex items-center justify-between gap-4" style="flex-wrap: wrap;">
        <div class="flex items-center gap-4">
          <div class="royal-crown-emblem">${icon('flame', 28)}</div>
          <div>
            <div class="flex items-center gap-2 text-secondary" style="font-size: var(--text-xs);">
              <span>Daily Task Streak</span>
              <span class="text-muted">·</span>
              <span style="color: var(--gold-soft); font-weight: 600;">7:00 AM – 4:00 AM (+1/day)</span>
            </div>
            <div id="dash-streak-hero-val" style="font-size: 1.75rem; font-weight: 700; letter-spacing: -0.02em; line-height: 1.15; margin: 2px 0;">
              <span style="color: var(--red-light);">${streak.currentStreak}</span> ${streak.currentStreak === 1 ? 'Day' : 'Days'}
            </div>
            <div class="text-muted mono" id="dash-streak-hero-meta" style="font-size: var(--text-xs);">
              ${streak.currentStreak} / ${streak.nextMilestone} days to ${streak.nextMilestone}-Day Streak
            </div>
          </div>
        </div>

        <div class="flex items-center gap-2">
          <span class="badge badge-gold mono" style="padding: 6px 12px; font-size: var(--text-sm);" id="dash-best-streak-badge">
            ${icon('crown', 13)} Best: ${streak.longestStreak} Days
          </span>
        </div>
      </div>

      <div class="progress-track mt-4" style="height: 7px;">
        <div class="progress-fill" id="dash-streak-bar" style="width: ${streak.milestonePct}%"></div>
      </div>
    </div>

    <div class="dash-focus-banner">
      <div>
        <div class="flex items-center gap-2 flex-wrap mb-1" style="font-size: var(--text-xs);">
          <span class="badge badge-accent mono" id="dash-live-time">
            ${icon('clock', 12)} ${escapeHtml(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }))}
          </span>
          <span class="text-secondary mono">
            ${escapeHtml(new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric', year: 'numeric' }))}
          </span>
        </div>
        <h2 class="page-heading">${escapeHtml(getGreeting())}, ${escapeHtml(displayName)}</h2>
        <p class="page-subtitle" style="margin-top: 4px;">
          ${dailyTasks.length > 0 ? `${dailyTasksDone.length} of ${dailyTasks.length} daily tasks completed.` : 'Add a daily task, alarm, or event below.'}
        </p>
      </div>

      <div class="flex items-center gap-4 flex-wrap">
        <div class="dash-ring-wrap">
          <svg class="dash-ring-svg" width="64" height="64" viewBox="0 0 64 64" aria-hidden="true">
            <circle cx="32" cy="32" r="${ringRadius}" fill="none" stroke="var(--border-default)" stroke-width="5"></circle>
            <circle id="dash-ring-progress" class="dash-ring-progress" cx="32" cy="32" r="${ringRadius}" fill="none" stroke="var(--gold-primary)" stroke-width="5" stroke-linecap="round" stroke-dasharray="${ringCirc.toFixed(2)}" stroke-dashoffset="${ringOffset.toFixed(2)}"></circle>
          </svg>
          <div>
            <div class="mono" id="dash-ring-pct" style="font-size: var(--text-xl); font-weight: 700; line-height: 1.1;">${dailyCompletionPct}%</div>
            <div class="text-muted" style="font-size: var(--text-xs);">Daily Tasks</div>
          </div>
        </div>

        <div class="toolbar-group">
          <button type="button" class="btn btn-primary btn-sm" id="qa-task">${icon('plus', 14)} Task</button>
          <button type="button" class="btn btn-secondary btn-sm" id="qa-reminder">${icon('bell', 14)} Alarm</button>
          <button type="button" class="btn btn-secondary btn-sm" id="qa-event">${icon('calendar', 14)} Event</button>
        </div>
      </div>
    </div>

    <form class="card mb-4" id="inline-daily-task-form" style="padding: 10px 14px; display: flex; align-items: center; gap: 10px;">
      ${icon('plus', 16)}
      <input type="text" id="inline-daily-task-input" maxlength="240" placeholder="Add a daily task for today and press Enter..." autocomplete="off" style="flex: 1; background: transparent; border: none; outline: none; font-size: var(--text-sm); color: var(--text-primary); min-width: 0;" />
      <button type="submit" class="btn btn-primary btn-sm">Add Task</button>
    </form>

    <div class="motivation-pill mb-4">
      <div class="motivation-pill-text">
        ${icon('flame', 14)}
        <span id="dash-motivation-text">${escapeHtml(motivationText)}</span>
      </div>
    </div>

    <div id="dash-recovery-slot"></div>

    <section class="card mb-4">
      <div class="card-header">
        <div>
          <h3 class="card-title">${icon('bar-chart-2', 15)} Daily Progress</h3>
          <p class="text-muted" style="font-size: var(--text-xs); margin-top: 2px;">Complete daily tasks to build and keep your streak alive.</p>
        </div>
        <span class="badge mono">${icon('calendar', 12)} ${escapeHtml(formatDisplayDate(todayKey, dateFmt))}</span>
      </div>
      <div class="royal-daily-metrics">
        <div class="royal-metric-item">
          <span class="stat-icon-pill">${icon('check', 15)}</span>
          <div>
            <div class="text-muted" style="font-size: 11px;">Completed Tasks</div>
            <div class="mono" id="dash-daily-frac" style="font-size: var(--text-lg); font-weight: 700;">${dailyTasksDone.length} / ${dailyTasks.length}</div>
            <div class="text-muted" id="dash-meter-meta" style="font-size: 11px;">${dailyTasks.length ? `${dailyTasksDone.length} of ${dailyTasks.length} done` : 'No tasks completed today'}</div>
          </div>
        </div>
        <div class="royal-metric-item">
          <span class="stat-icon-pill" style="color: var(--gold-primary); border-color: var(--gold-border); background: var(--gold-soft-bg);">${icon('target', 15)}</span>
          <div>
            <div class="text-muted" style="font-size: 11px;">Weekly Consistency</div>
            <div class="mono" id="dash-consistency-val" style="font-size: var(--text-lg); font-weight: 700; color: var(--gold-pale);">${streak.weeklyConsistency}%</div>
            <div class="text-muted" id="dash-consistency-sub" style="font-size: 11px;">${streak.activeLast7} of 7 days active</div>
          </div>
        </div>
        <div class="royal-metric-item">
          <span class="stat-icon-pill">${icon('flame', 15)}</span>
          <div>
            <div class="text-muted" style="font-size: 11px;">Total Active Days</div>
            <div class="mono" id="dash-streak-val" style="font-size: var(--text-lg); font-weight: 700;">${streak.totalActiveDays} Days</div>
            <div class="text-muted" id="dash-streak-meta" style="font-size: 11px;">Best streak: ${streak.longestStreak} days</div>
          </div>
        </div>
      </div>
    </section>

    <section class="card mb-4">
      <div class="card-header">
        <h3 class="card-title" style="color: var(--gold-pale);">${icon('award', 15)} Streak Milestone</h3>
      </div>
      <div class="royal-level-split">
        <div>
          <div class="text-muted" style="font-size: var(--text-xs); margin-bottom: 4px;">Current Streak</div>
          <div class="mono" style="font-size: var(--text-xl); font-weight: 700; margin-bottom: 8px;">
            <span style="color: var(--red-light);" id="dash-cur-streak">${streak.currentStreak}</span> / ${streak.nextMilestone} Days
          </div>
          <div class="progress-track" style="height: 7px;">
            <div class="progress-fill" id="dash-streak-bar-2" style="width: ${streak.milestonePct}%"></div>
          </div>
        </div>
        <div class="royal-next-level-box">
          <div class="text-muted" style="font-size: 11px;">Next Milestone</div>
          <div class="flex items-center justify-center gap-1 mt-1" style="font-weight: 700; color: var(--gold-pale);" id="dash-next-milestone-label">
            ${icon('crown', 14)} ${streak.nextMilestone}-Day Streak
          </div>
          <div class="text-muted mono" style="font-size: 11px; margin-top: 2px;">Keep going daily</div>
        </div>
      </div>
    </section>

    <div class="grid-4 mb-4" style="display: none;">
      <div class="stat-card">
        <div class="stat-label"><span>Daily Task Meter</span></div>
        <div class="stat-value" id="dash-meter-pct">${dailyCompletionPct}%</div>
        <div class="progress-track"><div class="progress-fill" id="dash-meter-bar" style="width: ${dailyCompletionPct}%"></div></div>
      </div>
      <div class="stat-card"><div class="stat-value" id="dash-pending-val">${pendingTasks.length}</div></div>
      <div class="stat-card"><div class="stat-value" id="dash-completed-val">${completedTasks.length}</div></div>
    </div>

    <div class="dashboard-main-grid">
      <div class="flex-col gap-4">
        <section class="card">
          <div class="card-header">
            <h3 class="card-title">${icon('check-square', 15)} Daily Tasks</h3>
            <div class="flex items-center gap-2">
              <span class="badge badge-accent mono" id="dash-tasks-badge">${dailyTasksDone.length}/${dailyTasks.length}</span>
              <a href="#/tasks" class="btn btn-ghost btn-sm">All tasks</a>
            </div>
          </div>
          ${dailyTasks.length === 0
            ? renderEmptyState({
                iconName: 'check-square',
                title: 'No daily tasks yet',
                description: 'Add a task above to control and track your day.',
                actionId: 'empty-qa-task',
                actionLabel: 'Add Daily Task'
              })
            : `<div class="list-stack">
                ${dailyTasks.map((t) => {
                  const isDone = t.status === 'completed';
                  return `
                    <div class="list-row">
                      <label class="list-row-main checkbox-row" style="align-items: center;">
                        <input type="checkbox" class="dash-task-toggle" data-id="${escapeHtml(t.id)}" ${isDone ? 'checked' : ''} />
                        <div style="min-width: 0;">
                          <div class="list-row-title truncate ${isDone ? 'completed' : ''}">${escapeHtml(t.title)}</div>
                          <div class="list-row-sub">
                            <span class="badge badge-accent">${escapeHtml(t.priority || 'medium')}</span>
                            ${t.category ? `<span class="badge">${escapeHtml(t.category)}</span>` : ''}
                          </div>
                        </div>
                      </label>
                      <div class="list-row-actions">
                        <button type="button" class="icon-btn dash-task-edit" data-id="${escapeHtml(t.id)}" title="Edit task" aria-label="Edit task">${icon('edit-2', 14)}</button>
                        <button type="button" class="icon-btn dash-task-delete" data-id="${escapeHtml(t.id)}" title="Delete task" aria-label="Delete task">${icon('trash-2', 14)}</button>
                      </div>
                    </div>
                  `;
                }).join('')}
              </div>`
          }
        </section>

        <section class="card" id="dash-weekly-card">
          <div class="card-header">
            <h3 class="card-title">${icon('bar-chart-2', 15)} Weekly Progress</h3>
            <span class="text-muted" style="font-size: var(--text-xs);">
              ${bestDay ? `Best: ${escapeHtml(bestDay.label)} (${bestDay.total})` : 'Completed Tasks (7 days)'}
            </span>
          </div>
          <div style="display: grid; grid-template-columns: repeat(7, 1fr); gap: 8px; align-items: end; height: 124px; padding-top: 22px;">
            ${weeklyBars.map((b) => {
              const hPct = Math.max(8, Math.round((b.total / maxBar) * 100));
              const isBest = bestDayTotal > 0 && b.total === bestDayTotal;
              return `
                <div class="chart-bar-wrap ${isBest ? 'is-best' : ''}" tabindex="0" style="display: flex; flex-direction: column; align-items: center; gap: 6px; height: 100%; justify-content: flex-end;">
                  <div class="chart-tooltip mono">${escapeHtml(b.label)} (${escapeHtml(formatDisplayDate(b.dateKey, dateFmt))}): ${b.total} done</div>
                  <span class="mono text-muted" style="font-size: 11px;">${b.total}</span>
                  <div class="chart-bar-fill" style="width: 100%; max-width: 26px; height: ${hPct}%; background: ${b.dateKey === todayKey ? 'var(--accent-primary)' : 'var(--blue-primary)'}; border-radius: 4px;"></div>
                  <span class="text-muted" style="font-size: 11px; ${b.dateKey === todayKey ? 'color: var(--gold-soft); font-weight: 600;' : ''}">${escapeHtml(b.label)}</span>
                </div>
              `;
            }).join('')}
          </div>
        </section>

        <section class="card" id="dash-streak-history-card">
          <div class="card-header">
            <h3 class="card-title">${icon('history', 15)} Daily Streak History</h3>
            <a href="#/records" class="btn btn-ghost btn-sm">All records</a>
          </div>
          ${recentActiveDays.length === 0
            ? `<p class="text-muted" style="font-size: var(--text-xs);">No active streak days yet. Complete a task today to start your streak.</p>`
            : `<div class="list-stack">
                ${recentActiveDays.map((r) => {
                  const dk = r.date || r.id;
                  return `
                    <div class="list-row">
                      <div class="list-row-main">
                        <span class="mono" style="font-size: var(--text-xs); font-weight: 600;">${escapeHtml(formatDisplayDate(dk, dateFmt))}</span>
                        <span class="text-muted" style="font-size: var(--text-xs);">${Number(r.completedTasksCount || 0)} tasks completed</span>
                      </div>
                      <span class="badge badge-gold mono">${icon('flame', 11)} Active</span>
                    </div>
                  `;
                }).join('')}
              </div>`
          }
        </section>

        <section class="card" id="dash-achievements-card">
          <div class="card-header">
            <h3 class="card-title">${icon('award', 15)} Personal Achievements</h3>
            <span class="badge badge-accent mono">${unlockedCount}/${achievements.length} Unlocked</span>
          </div>
          <div class="achievement-grid">
            ${achievements.map((ach) => {
              const pct = Math.min(100, Math.round((ach.current / ach.target) * 100));
              return `
                <div class="achievement-card ${ach.unlocked ? 'unlocked' : ''}">
                  <div class="flex items-center gap-2">
                    <span class="achievement-badge-icon">${icon(ach.icon, 15)}</span>
                    <div style="min-width: 0;">
                      <div style="font-size: var(--text-xs); font-weight: 600; color: var(--text-primary);">${escapeHtml(ach.title)}</div>
                      <div class="text-muted" style="font-size: 11px;">${ach.unlocked ? 'Unlocked' : `${ach.current}/${ach.target}`}</div>
                    </div>
                  </div>
                  <div class="text-secondary" style="font-size: 11px; line-height: 1.4;">${escapeHtml(ach.description)}</div>
                  <div class="progress-track" style="height: 4px;">
                    <div class="progress-fill" style="width: ${pct}%;"></div>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </section>
      </div>

      <div class="flex-col gap-4">
        <section class="card">
          <div class="card-header">
            <h3 class="card-title">${icon('bell', 15)} Clock Alarms</h3>
            <div class="flex items-center gap-2">
              <button type="button" class="btn btn-ghost btn-sm" id="dash-add-alarm-btn">${icon('plus', 13)} Alarm</button>
              <a href="#/calendar" class="btn btn-ghost btn-sm">Open</a>
            </div>
          </div>
          ${upcomingReminders.length === 0
            ? `<p class="text-muted" style="font-size: var(--text-xs);">No active alarms scheduled.</p>`
            : `<div class="list-stack">
                ${upcomingReminders.map((r) => `
                  <div class="list-row">
                    <div class="list-row-main" style="flex-direction: column; gap: 2px;">
                      <div class="list-row-title">${escapeHtml(r.title)}</div>
                      <div class="list-row-sub">
                        <span class="mono">${escapeHtml(formatDisplayDate(r.date, dateFmt))} ${escapeHtml(r.time || '')}</span>
                        <span class="badge badge-accent">${escapeHtml(r.priority || 'medium')}</span>
                      </div>
                    </div>
                    <div class="list-row-actions">
                      <button type="button" class="icon-btn dash-rem-done" data-id="${escapeHtml(r.id)}" title="Complete alarm">${icon('check', 14)}</button>
                      <button type="button" class="icon-btn dash-rem-snooze" data-id="${escapeHtml(r.id)}" title="Snooze 10m">${icon('clock', 14)}</button>
                      <button type="button" class="icon-btn dash-rem-delete" data-id="${escapeHtml(r.id)}" title="Delete alarm">${icon('trash-2', 14)}</button>
                    </div>
                  </div>
                `).join('')}
              </div>`
          }
        </section>

        <section class="card">
          <div class="card-header">
            <h3 class="card-title">${icon('calendar', 15)} Upcoming Events</h3>
            <div class="flex items-center gap-2">
              <button type="button" class="btn btn-ghost btn-sm" id="dash-add-event-btn">${icon('plus', 13)} Event</button>
              <a href="#/calendar" class="btn btn-ghost btn-sm">Calendar</a>
            </div>
          </div>
          ${upcomingEvents.length === 0
            ? `<p class="text-muted" style="font-size: var(--text-xs);">No upcoming calendar events.</p>`
            : `<div class="list-stack">
                ${upcomingEvents.map((ev) => `
                  <div class="list-row">
                    <div class="list-row-main" style="flex-direction: column; gap: 2px;">
                      <div class="list-row-title">${escapeHtml(ev.title)}</div>
                      <div class="list-row-sub">
                        <span class="mono">${escapeHtml(formatDisplayDate(ev.date, dateFmt))}</span>
                        <span>${ev.allDay ? 'All day' : escapeHtml(`${ev.startTime || ''} – ${ev.endTime || ''}`)}</span>
                      </div>
                    </div>
                    <div class="list-row-actions">
                      <button type="button" class="icon-btn dash-ev-edit" data-id="${escapeHtml(ev.id)}" title="Edit event">${icon('edit-2', 14)}</button>
                      <button type="button" class="icon-btn dash-ev-delete" data-id="${escapeHtml(ev.id)}" title="Delete event">${icon('trash-2', 14)}</button>
                    </div>
                  </div>
                `).join('')}
              </div>`
          }
        </section>
      </div>
    </div>
    </div>
  `;

  // Rate-limited stat counters on initial/cooldown entrance
  if (shouldAnimateEntrance) {
    animateCounter(container.querySelector('#dash-ring-pct'), dailyCompletionPct, '%');
    animateCounter(container.querySelector('#dash-consistency-val'), streak.weeklyConsistency, '%');
  }

  const quoteEl = container.querySelector('#dash-motivation-text');
  const rotateMotivation = () => {
    if (!quoteEl || !document.body.contains(quoteEl)) return false;
    quoteEl.style.transition = 'opacity 180ms ease';
    quoteEl.style.opacity = '0';
    setTimeout(() => {
      if (!document.body.contains(quoteEl)) return;
      quoteEl.textContent = getMotivationalMessage({
        dailyTotal: dailyTasks.length,
        dailyDone: dailyTasksDone.length,
        overdueCount,
        rotate: true
      });
      quoteEl.style.opacity = '1';
    }, 180);
    return true;
  };

  const quoteTimerId = setInterval(() => {
    if (!rotateMotivation()) {
      clearInterval(quoteTimerId);
    }
  }, 10000);

  // Render Smart Task Recovery recommendations (if any)
  renderRecoveryPanel(container.querySelector('#dash-recovery-slot'), ctx, { compact: true });

  // Live Dashboard clock ticker (auto-cleans up on route change)
  const dashTimeEl = container.querySelector('#dash-live-time');
  if (dashTimeEl) {
    const tickId = setInterval(() => {
      if (!document.body.contains(dashTimeEl)) {
        clearInterval(tickId);
        return;
      }
      dashTimeEl.innerHTML = `${icon('clock', 12)} ${escapeHtml(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }))}`;
    }, 1000);
  }

  // Inline 1-click Daily Task creation
  container.querySelector('#inline-daily-task-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = container.querySelector('#inline-daily-task-input');
    const title = sanitizeText(input.value, 240);
    if (!title) return;
    input.disabled = true;
    try {
      await createItem(user.uid, 'tasks', {
        title,
        description: '',
        dueDate: todayKey,
        priority: 'medium',
        category: 'Personal',
        status: 'not_started'
      });
      showToast('Daily task added', 'success');
      await refreshData();
    } finally {
      input.disabled = false;
    }
  });

  // Daily Task controls — smooth in-place DOM update (zero page blink)
  container.querySelectorAll('.dash-task-toggle').forEach((cb) => {
    cb.addEventListener('change', async () => {
      const taskId = cb.dataset.id;
      const isChecked = cb.checked;
      const titleEl = cb.closest('.list-row')?.querySelector('.list-row-title');
      if (titleEl) titleEl.classList.toggle('completed', isChecked);

      const taskObj = tasks.find((t) => t.id === taskId);
      if (taskObj) {
        taskObj.status = isChecked ? 'completed' : 'not_started';
        taskObj.completedDate = isChecked ? todayKey : '';
      }

      const updatedDaily = tasks.filter((t) => t.dueDate === todayKey && t.status !== 'cancelled');
      const updatedDone = updatedDaily.filter((t) => t.status === 'completed');
      const pct = updatedDaily.length > 0 ? Math.round((updatedDone.length / updatedDaily.length) * 100) : 0;
      const pendingCnt = tasks.filter((t) => t.status === 'not_started' || t.status === 'in_progress').length;
      const completedCnt = tasks.filter((t) => t.status === 'completed').length;

      const ringEl = container.querySelector('#dash-ring-progress');
      const ringPctEl = container.querySelector('#dash-ring-pct');
      const meterPctEl = container.querySelector('#dash-meter-pct');
      const meterBarEl = container.querySelector('#dash-meter-bar');
      const meterMetaEl = container.querySelector('#dash-meter-meta');
      const badgeEl = container.querySelector('#dash-tasks-badge');
      const pendingEl = container.querySelector('#dash-pending-val');
      const completedEl = container.querySelector('#dash-completed-val');

      if (ringEl) ringEl.setAttribute('stroke-dashoffset', (ringCirc - (pct / 100) * ringCirc).toFixed(2));
      if (ringPctEl) ringPctEl.textContent = `${pct}%`;
      if (meterPctEl) meterPctEl.textContent = `${pct}%`;
      if (meterBarEl) meterBarEl.style.width = `${pct}%`;
      if (meterMetaEl) meterMetaEl.textContent = `${updatedDone.length} of ${updatedDaily.length} done today`;
      if (badgeEl) badgeEl.textContent = `${updatedDone.length}/${updatedDaily.length}`;
      if (pendingEl) pendingEl.textContent = String(pendingCnt);
      if (completedEl) completedEl.textContent = String(completedCnt);

      // Update Weekly Progress & Personal Achievements in place (zero page blink)
      const weeklyCard = container.querySelector('#dash-weekly-card');
      if (weeklyCard) {
        const doneList = tasks.filter((t) => t.status === 'completed');
        const bars = [];
        let maxB = 1;
        for (let i = 6; i >= 0; i--) {
          const dk = addDays(todayKey, -i);
          const total = doneList.filter((t) => (t.completedDate || t.dueDate) === dk).length;
          if (total > maxB) maxB = total;
          bars.push({
            dateKey: dk,
            label: new Date(dk + 'T00:00:00').toLocaleDateString(undefined, { weekday: 'short' }),
            total
          });
        }
        const bestTotal = Math.max(0, ...bars.map((b) => b.total));
        const best = bestTotal > 0 ? bars.find((b) => b.total === bestTotal) : null;
        weeklyCard.innerHTML = `
          <div class="card-header">
            <h3 class="card-title">${icon('bar-chart-2', 15)} Weekly Progress</h3>
            <span class="text-muted" style="font-size: var(--text-xs);">
              ${best ? `Best: ${escapeHtml(best.label)} (${best.total})` : 'Completed Tasks (7 days)'}
            </span>
          </div>
          <div style="display: grid; grid-template-columns: repeat(7, 1fr); gap: 8px; align-items: end; height: 124px; padding-top: 22px;">
            ${bars.map((b) => {
              const hPct = Math.max(8, Math.round((b.total / maxB) * 100));
              const isBest = bestTotal > 0 && b.total === bestTotal;
              return `
                <div class="chart-bar-wrap ${isBest ? 'is-best' : ''}" tabindex="0" style="display: flex; flex-direction: column; align-items: center; gap: 6px; height: 100%; justify-content: flex-end;">
                  <div class="chart-tooltip mono">${escapeHtml(b.label)} (${escapeHtml(formatDisplayDate(b.dateKey, dateFmt))}): ${b.total} done</div>
                  <span class="mono text-muted" style="font-size: 11px;">${b.total}</span>
                  <div class="chart-bar-fill" style="width: 100%; max-width: 26px; height: ${hPct}%; background: ${b.dateKey === todayKey ? 'var(--accent-primary)' : 'var(--blue-primary)'}; border-radius: 4px;"></div>
                  <span class="text-muted" style="font-size: 11px; ${b.dateKey === todayKey ? 'color: var(--gold-soft); font-weight: 600;' : ''}">${escapeHtml(b.label)}</span>
                </div>
              `;
            }).join('')}
          </div>
        `;
      }

      const achCard = container.querySelector('#dash-achievements-card');
      if (achCard) {
        const nextAch = computeAchievements({ tasks, todayKey });
        const unlocked = nextAch.filter((a) => a.unlocked).length;
        achCard.innerHTML = `
          <div class="card-header">
            <h3 class="card-title">${icon('award', 15)} Personal Achievements</h3>
            <span class="badge badge-accent mono">${unlocked}/${nextAch.length} Unlocked</span>
          </div>
          <div class="achievement-grid">
            ${nextAch.map((ach) => {
              const achPct = Math.min(100, Math.round((ach.current / ach.target) * 100));
              return `
                <div class="achievement-card ${ach.unlocked ? 'unlocked' : ''}">
                  <div class="flex items-center gap-2">
                    <span class="achievement-badge-icon">${icon(ach.icon, 15)}</span>
                    <div style="min-width: 0;">
                      <div style="font-size: var(--text-xs); font-weight: 600; color: var(--text-primary);">${escapeHtml(ach.title)}</div>
                      <div class="text-muted" style="font-size: 11px;">${ach.unlocked ? 'Unlocked' : `${ach.current}/${ach.target}`}</div>
                    </div>
                  </div>
                  <div class="text-secondary" style="font-size: 11px; line-height: 1.4;">${escapeHtml(ach.description)}</div>
                  <div class="progress-track" style="height: 4px;">
                    <div class="progress-fill" style="width: ${achPct}%;"></div>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        `;
      }

      cb.disabled = true;
      try {
        const txRes = await completeTaskWithStreakTransaction(user.uid, taskId, isChecked, todayKey);
        if (taskObj) {
          taskObj.completedAtIso = isChecked ? (taskObj.completedAtIso || new Date().toISOString()) : '';
        }
        const drIdx = dailyRecords.findIndex((r) => r.id === todayKey || r.date === todayKey);
        if (drIdx >= 0) {
          dailyRecords[drIdx] = {
            ...dailyRecords[drIdx],
            date: todayKey,
            completedTasksCount: txRes.completedTasksCount
          };
        } else {
          dailyRecords.unshift({
            id: todayKey,
            date: todayKey,
            completedTasksCount: txRes.completedTasksCount
          });
        }

        const nextStreak = computeTaskStreak({
          tasks,
          todayKey,
          savedLongestStreak: profile?.longestStreak || 0
        });
        if (profile) {
          profile.currentStreak = nextStreak.currentStreak;
          profile.longestStreak = nextStreak.longestStreak;
        }

        const heroValEl = container.querySelector('#dash-streak-hero-val');
        const heroMetaEl = container.querySelector('#dash-streak-hero-meta');
        const bestBadgeEl = container.querySelector('#dash-best-streak-badge');
        const streakBarEl = container.querySelector('#dash-streak-bar');
        const streakBar2El = container.querySelector('#dash-streak-bar-2');
        const streakValEl = container.querySelector('#dash-streak-val');
        const streakMetaEl = container.querySelector('#dash-streak-meta');
        const dailyFracEl = container.querySelector('#dash-daily-frac');
        const consValEl = container.querySelector('#dash-consistency-val');
        const consSubEl = container.querySelector('#dash-consistency-sub');
        const curStreakEl = container.querySelector('#dash-cur-streak');
        const nextMilestoneEl = container.querySelector('#dash-next-milestone-label');
        const histCard = container.querySelector('#dash-streak-history-card');

        if (heroValEl) heroValEl.innerHTML = `<span style="color: var(--red-light);">${nextStreak.currentStreak}</span> ${nextStreak.currentStreak === 1 ? 'Day' : 'Days'}`;
        if (heroMetaEl) heroMetaEl.textContent = `${nextStreak.currentStreak} / ${nextStreak.nextMilestone} days to ${nextStreak.nextMilestone}-Day Streak`;
        if (bestBadgeEl) bestBadgeEl.innerHTML = `${icon('crown', 13)} Best: ${nextStreak.longestStreak} Days`;
        if (streakBarEl) streakBarEl.style.width = `${nextStreak.milestonePct}%`;
        if (streakBar2El) streakBar2El.style.width = `${nextStreak.milestonePct}%`;
        if (streakValEl) streakValEl.textContent = `${nextStreak.totalActiveDays} Days`;
        if (streakMetaEl) streakMetaEl.textContent = `Best streak: ${nextStreak.longestStreak} days`;
        if (dailyFracEl) dailyFracEl.textContent = `${updatedDone.length} / ${updatedDaily.length}`;
        if (consValEl) consValEl.textContent = `${nextStreak.weeklyConsistency}%`;
        if (consSubEl) consSubEl.textContent = `${nextStreak.activeLast7} of 7 days active`;
        if (curStreakEl) curStreakEl.textContent = String(nextStreak.currentStreak);
        if (nextMilestoneEl) nextMilestoneEl.innerHTML = `${icon('crown', 14)} ${nextStreak.nextMilestone}-Day Streak`;

        if (histCard) {
          const histRows = dailyRecords
            .filter((r) => (r.date || r.id) && Number(r.completedTasksCount) > 0)
            .sort((a, b) => String(b.date || b.id).localeCompare(String(a.date || a.id)))
            .slice(0, 7);
          histCard.innerHTML = `
            <div class="card-header">
              <h3 class="card-title">${icon('history', 15)} Daily Streak History</h3>
              <a href="#/records" class="btn btn-ghost btn-sm">All records</a>
            </div>
            ${histRows.length === 0
              ? `<p class="text-muted" style="font-size: var(--text-xs);">No active streak days yet. Complete a task today to start your streak.</p>`
              : `<div class="list-stack">
                  ${histRows.map((r) => {
                    const dk = r.date || r.id;
                    return `
                      <div class="list-row">
                        <div class="list-row-main">
                          <span class="mono" style="font-size: var(--text-xs); font-weight: 600;">${escapeHtml(formatDisplayDate(dk, dateFmt))}</span>
                          <span class="text-muted" style="font-size: var(--text-xs);">${Number(r.completedTasksCount || 0)} tasks completed</span>
                        </div>
                        <span class="badge badge-gold mono">${icon('flame', 11)} Active</span>
                      </div>
                    `;
                  }).join('')}
                </div>`
            }
          `;
        }

        if (isChecked) {
          const nowMs = Date.now();
          if (nowMs - lastToggleFeedbackAt >= TOGGLE_FEEDBACK_COOLDOWN_MS) {
            lastToggleFeedbackAt = nowMs;
            cb.classList.remove('just-toggled');
            void cb.offsetWidth;
            cb.classList.add('just-toggled');
            if (navigator.vibrate) navigator.vibrate(18);
          }
          const allDailyDone = updatedDaily.length > 0 && updatedDone.length === updatedDaily.length;
          if (allDailyDone) {
            triggerCompletionCelebration(ringEl || cb);
          }
          const msg = getTaskCompletionEncouragement(taskObj, allDailyDone);
          if (msg) showToast(msg, 'success');
        }
      } catch (err) {
        showToast(err.message || 'Failed to save task state', 'danger');
        await refreshData();
      } finally {
        cb.disabled = false;
      }
    });
  });

  container.querySelectorAll('.dash-task-edit').forEach((btn) => {
    btn.addEventListener('click', () => {
      const task = tasks.find((t) => t.id === btn.dataset.id);
      if (task) openQuickTaskModal(user.uid, todayKey, refreshData, task);
    });
  });

  container.querySelectorAll('.dash-task-delete').forEach((btn) => {
    btn.addEventListener('click', () => {
      confirmDialog({
        title: 'Delete Task',
        message: 'Permanently delete this daily task?',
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

  // Alarm controls right from Dashboard
  container.querySelectorAll('.dash-rem-done').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const r = reminders.find((x) => x.id === btn.dataset.id);
      if (!r) return;
      const nextDate = getNextRecurrenceDate(r.date, r.recurrence, r.customIntervalDays, r.recurrenceEndDate);
      if (nextDate) {
        await updateItem(user.uid, 'reminders', r.id, {
          date: nextDate,
          scheduledAt: `${nextDate}T${r.time || '09:00'}`,
          snoozedUntil: ''
        });
        showToast(`Alarm advanced to ${nextDate}`, 'success');
      } else {
        await updateItem(user.uid, 'reminders', r.id, {
          status: 'completed',
          snoozedUntil: '',
          completedAt: new Date().toISOString()
        });
        showToast('Alarm completed', 'success');
      }
      await refreshData();
    });
  });

  container.querySelectorAll('.dash-rem-snooze').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const target = new Date(Date.now() + 10 * 60000);
      await updateItem(user.uid, 'reminders', btn.dataset.id, {
        date: toLocalDateKey(target),
        time: toLocalTimeKey(target),
        scheduledAt: `${toLocalDateKey(target)}T${toLocalTimeKey(target)}`,
        snoozedUntil: target.toISOString(),
        lastNotifiedOccurrence: ''
      });
      showToast('Alarm snoozed for 10 minutes', 'info');
      await refreshData();
    });
  });

  container.querySelectorAll('.dash-rem-delete').forEach((btn) => {
    btn.addEventListener('click', () => {
      confirmDialog({
        title: 'Delete Alarm',
        message: 'Permanently delete this alarm?',
        confirmLabel: 'Delete',
        danger: true,
        onConfirm: async () => {
          await deleteItem(user.uid, 'reminders', btn.dataset.id);
          showToast('Alarm deleted', 'info');
          await refreshData();
        }
      });
    });
  });

  // Event controls right from Dashboard
  container.querySelectorAll('.dash-ev-edit').forEach((btn) => {
    btn.addEventListener('click', () => {
      const ev = events.find((x) => x.id === btn.dataset.id);
      if (ev) openQuickEventModal(user.uid, todayKey, refreshData, ev);
    });
  });

  container.querySelectorAll('.dash-ev-delete').forEach((btn) => {
    btn.addEventListener('click', () => {
      confirmDialog({
        title: 'Delete Event',
        message: 'Permanently delete this calendar event?',
        confirmLabel: 'Delete',
        danger: true,
        onConfirm: async () => {
          await deleteItem(user.uid, 'events', btn.dataset.id);
          showToast('Event deleted', 'info');
          await refreshData();
        }
      });
    });
  });

  const openQuickTask = () => openQuickTaskModal(user.uid, todayKey, refreshData);
  const openQuickReminder = () => openQuickReminderModal(user.uid, todayKey, refreshData);
  const openQuickEvent = () => openQuickEventModal(user.uid, todayKey, refreshData);

  container.querySelector('#qa-task')?.addEventListener('click', openQuickTask);
  container.querySelector('#empty-qa-task')?.addEventListener('click', openQuickTask);
  container.querySelector('#qa-reminder')?.addEventListener('click', openQuickReminder);
  container.querySelector('#dash-add-alarm-btn')?.addEventListener('click', openQuickReminder);
  container.querySelector('#qa-event')?.addEventListener('click', openQuickEvent);
  container.querySelector('#dash-add-event-btn')?.addEventListener('click', openQuickEvent);
}

function openQuickTaskModal(uid, todayKey, refreshData, existing = null) {
  openModal({
    title: existing ? 'Edit Daily Task' : 'New Daily Task',
    bodyHtml: `
      <form id="qa-task-form">
        <div class="form-group">
          <label class="form-label">Title</label>
          <input class="input" name="title" required maxlength="240" value="${escapeHtml(existing?.title || '')}" placeholder="What needs to be done?" autofocus />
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
                <option value="${p}" ${(existing?.priority || 'medium') === p ? 'selected' : ''}>${p.charAt(0).toUpperCase() + p.slice(1)}</option>
              `).join('')}
            </select>
          </div>
        </div>
        <div class="form-group">
          <label class="form-label">Category</label>
          <input class="input" name="category" maxlength="40" value="${escapeHtml(existing?.category || 'Personal')}" />
        </div>
      </form>
    `,
    footerHtml: `
      <button type="button" class="btn btn-secondary" id="qa-cancel">Cancel</button>
      <button type="submit" form="qa-task-form" class="btn btn-primary">${existing ? 'Update Task' : 'Save Task'}</button>
    `,
    onMount: (el, close) => {
      el.querySelector('#qa-cancel').addEventListener('click', close);
      el.querySelector('#qa-task-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const title = sanitizeText(fd.get('title'), 240);
        if (!title) return;
        const payload = {
          title,
          dueDate: fd.get('dueDate') || todayKey,
          priority: fd.get('priority') || 'medium',
          category: sanitizeText(fd.get('category'), 40) || 'Personal'
        };
        if (existing) {
          await updateItem(uid, 'tasks', existing.id, payload);
          showToast('Task updated', 'success');
        } else {
          await createItem(uid, 'tasks', {
            ...payload,
            description: '',
            status: 'not_started'
          });
          showToast('Daily task added', 'success');
        }
        close();
        await refreshData();
      });
    }
  });
}

function openQuickReminderModal(uid, todayKey, refreshData) {
  openModal({
    title: 'Quick Add Clock Alarm',
    bodyHtml: `
      <form id="qa-rem-form">
        <div class="form-group">
          <label class="form-label">Alarm Title</label>
          <input class="input" name="title" required maxlength="200" placeholder="Remind me to..." autofocus />
        </div>
        <div class="form-row">
          <div class="form-group">
            <label class="form-label">Date</label>
            <input class="input" type="date" name="date" value="${todayKey}" required />
          </div>
          <div class="form-group">
            <label class="form-label">Time</label>
            <input class="input" type="time" name="time" value="09:00" required />
          </div>
        </div>
        <div class="form-group">
          <label class="form-label">Priority</label>
          <select class="select" name="priority">
            <option value="low">Low</option>
            <option value="medium" selected>Medium</option>
            <option value="high">High</option>
            <option value="urgent">Urgent</option>
          </select>
        </div>
      </form>
    `,
    footerHtml: `
      <button type="button" class="btn btn-secondary" id="qa-cancel">Cancel</button>
      <button type="submit" form="qa-rem-form" class="btn btn-primary">Save Alarm</button>
    `,
    onMount: (el, close) => {
      el.querySelector('#qa-cancel').addEventListener('click', close);
      el.querySelector('#qa-rem-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const title = sanitizeText(fd.get('title'), 200);
        if (!title) return;
        const date = fd.get('date');
        const time = fd.get('time');
        await createItem(uid, 'reminders', {
          title,
          description: '',
          date,
          time,
          scheduledAt: `${date}T${time}`,
          priority: fd.get('priority') || 'medium',
          category: 'Personal',
          recurrence: 'none',
          alarmTone: 'chime',
          alarmEnabled: true,
          status: 'active',
          notifyBrowser: true
        });
        close();
        showToast('Alarm scheduled', 'success');
        await refreshData();
      });
    }
  });
}

function openQuickEventModal(uid, todayKey, refreshData, existing = null) {
  openModal({
    title: existing ? 'Edit Calendar Event' : 'Quick Add Calendar Event',
    bodyHtml: `
      <form id="qa-ev-form">
        <div class="form-group">
          <label class="form-label">Event Title</label>
          <input class="input" name="title" required maxlength="200" value="${escapeHtml(existing?.title || '')}" placeholder="Meeting, study block, workout..." autofocus />
        </div>
        <div class="form-row">
          <div class="form-group">
            <label class="form-label">Date</label>
            <input class="input" type="date" name="date" value="${existing?.date || todayKey}" required />
          </div>
          <div class="form-group">
            <label class="form-label">Category</label>
            <select class="select" name="category">
              ${['Personal', 'Work', 'Study', 'Fitness'].map((c) => `
                <option value="${c}" ${(existing?.category || 'Personal') === c ? 'selected' : ''}>${c}</option>
              `).join('')}
            </select>
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label class="form-label">Start Time</label>
            <input class="input" type="time" name="startTime" value="${existing?.startTime || '10:00'}" />
          </div>
          <div class="form-group">
            <label class="form-label">End Time</label>
            <input class="input" type="time" name="endTime" value="${existing?.endTime || '11:00'}" />
          </div>
        </div>
      </form>
    `,
    footerHtml: `
      <button type="button" class="btn btn-secondary" id="qa-cancel">Cancel</button>
      <button type="submit" form="qa-ev-form" class="btn btn-primary">${existing ? 'Update Event' : 'Save Event'}</button>
    `,
    onMount: (el, close) => {
      el.querySelector('#qa-cancel').addEventListener('click', close);
      el.querySelector('#qa-ev-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const title = sanitizeText(fd.get('title'), 200);
        if (!title) return;
        const payload = {
          title,
          description: existing?.description || '',
          date: fd.get('date') || todayKey,
          startTime: fd.get('startTime') || '10:00',
          endTime: fd.get('endTime') || '11:00',
          allDay: existing?.allDay || false,
          category: fd.get('category') || 'Personal',
          color: existing?.color || '#A51F35',
          recurrence: existing?.recurrence || 'none'
        };
        if (existing) {
          await updateItem(uid, 'events', existing.id, payload);
          showToast('Event updated', 'success');
        } else {
          await createItem(uid, 'events', payload);
          showToast('Event added to calendar', 'success');
        }
        close();
        await refreshData();
      });
    }
  });
}
