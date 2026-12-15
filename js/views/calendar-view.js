// Unified Calendar & Clock Alarms View — Events, Task Deadlines, Reminders & Alarms
import {
  toLocalDateKey,
  toLocalTimeKey,
  parseLocalDate,
  addDays,
  combineDateAndTime,
  getWeekDates,
  getMonthGridDates,
  formatDisplayDate,
  getNextRecurrenceDate
} from '../utils/dates.js';
import { escapeHtml, sanitizeText } from '../utils/validators.js';
import { icon } from '../utils/icons.js';
import { createItem, updateItem, deleteItem } from '../services/db.js';
import {
  getBrowserNotificationStatus,
  clearNotifiedForReminder
} from '../services/notifications.js';
import {
  promptNotificationPermissionWithRationale,
  openAndroidNotificationSettings
} from '../services/android-permissions.js';
import { unlockAudio } from '../services/alarm.js';
import { nativeScheduleAlarm } from '../services/native-bridge.js';
import {
  getTimerState,
  subscribeTimer,
  startTimer,
  pauseTimer,
  resumeTimer,
  resetTimer,
  formatTimerMs
} from '../services/timer.js';
import { openModal, confirmDialog } from '../components/modal.js';
import { showToast } from '../components/toast.js';
import { renderEmptyState } from '../components/empty-state.js';

let mainSection = 'calendar'; // 'calendar' | 'alarms'
let remTab = 'today';
let anchorDateKey = toLocalDateKey();

const EVENT_COLORS = [
  { name: 'Royal Red', hex: '#A51F35' },
  { name: 'Royal Gold', hex: '#D6AA42' },
  { name: 'Royal Blue', hex: '#245A91' },
  { name: 'Secondary Blue', hex: '#367DB8' },
  { name: 'Deep Red', hex: '#781629' }
];

const CATEGORIES = ['Personal', 'Study', 'Work', 'Business', 'Fitness', 'Finance', 'Important', 'Other'];
const RECURRENCES = [
  { id: 'none', label: 'No repetition' },
  { id: 'daily', label: 'Daily' },
  { id: 'weekdays', label: 'Weekdays (Mon–Fri)' },
  { id: 'weekly', label: 'Weekly' },
  { id: 'monthly', label: 'Monthly' },
  { id: 'yearly', label: 'Yearly' },
  { id: 'custom', label: 'Custom recurrence (days)' }
];

export function renderCalendarView(container, ctx) {
  const { user, preferences, data, refreshData } = ctx;

  if (window.location.hash.includes('reminders')) {
    mainSection = 'alarms';
  }

  const weekStartsOn = preferences?.weekStartsOn ?? 1;
  const dateFmt = preferences?.dateFormat || 'DD/MM/YYYY';
  const todayKey = toLocalDateKey();
  const now = new Date();

  const events = data.events || [];
  const tasks = data.tasks || [];
  const reminders = data.reminders || [];

  function isOverdue(r) {
    if (r.status === 'completed') return false;
    const target = r.snoozedUntil ? new Date(r.snoozedUntil) : combineDateAndTime(r.date, r.time || '09:00');
    return target && target < now;
  }

  const overdueCount = reminders.filter((r) => isOverdue(r)).length;
  const nextActiveAlarm = reminders
    .filter((r) => r.status !== 'completed' && !isOverdue(r))
    .sort((a, b) => `${a.date} ${a.time || '09:00'}`.localeCompare(`${b.date} ${b.time || '09:00'}`))[0];

  const anchorDate = parseLocalDate(anchorDateKey) || new Date();
  const year = anchorDate.getFullYear();
  const monthIdx = anchorDate.getMonth();

  const headerLabel = anchorDate.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });

  function getItemsForDate(dateKey) {
    const dayEvents = events
      .filter((e) => e.date === dateKey)
      .sort((a, b) => (a.startTime || '00:00').localeCompare(b.startTime || '00:00'));
    const dayTasks = tasks.filter((t) => t.dueDate === dateKey && t.status !== 'cancelled');
    const dayAlarms = reminders
      .filter((r) => r.date === dateKey && r.status !== 'completed')
      .sort((a, b) => (a.time || '09:00').localeCompare(b.time || '09:00'));
    return { dayEvents, dayTasks, dayAlarms };
  }

  function renderCalendarBody() {
    const weekdayNames = weekStartsOn === 0
      ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
      : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const cells = getMonthGridDates(year, monthIdx, weekStartsOn);

    return `
      <div class="calendar-grid">
        ${weekdayNames.map((w) => `<div class="calendar-weekday">${w}</div>`).join('')}
        ${cells.map((cell) => {
          const { dayEvents, dayTasks, dayAlarms } = getItemsForDate(cell.dateKey);
          const pills = [
            ...dayEvents.map((ev) => `
              <div class="calendar-pill cal-open-event" data-id="${escapeHtml(ev.id)}" style="border-left-color: ${escapeHtml(ev.color || '#A51F35')};">
                ${ev.allDay ? '' : escapeHtml(ev.startTime || '') + ' '}${escapeHtml(ev.title)}
              </div>
            `),
            ...dayAlarms.map((r) => `
              <div class="calendar-pill cal-open-alarm" data-id="${escapeHtml(r.id)}" style="border-left-color: var(--gold-primary);">
                ${escapeHtml(r.time || '09:00')} ${escapeHtml(r.title)}
              </div>
            `),
            ...dayTasks.map((t) => `
              <div class="calendar-pill" style="border-left-color: var(--blue-secondary); opacity: ${t.status === 'completed' ? '0.55' : '1'};">
                Task: ${escapeHtml(t.title)}
              </div>
            `)
          ];

          return `
            <div class="calendar-cell ${cell.isCurrentMonth ? '' : 'other-month'} ${cell.dateKey === todayKey ? 'today' : ''}" data-date="${cell.dateKey}">
              <div class="calendar-day-num">${cell.dayNumber}</div>
              ${pills.slice(0, 3).join('')}
              ${pills.length > 3 ? `<div class="text-muted" style="font-size: 10px;">+${pills.length - 3} more</div>` : ''}
            </div>
          `;
        }).join('')}
      </div>
    `;
  }

  function renderAlarmsBody() {
    const counts = {
      upcoming: reminders.filter((r) => r.status !== 'completed' && !isOverdue(r) && r.date > todayKey).length,
      today: reminders.filter((r) => r.status !== 'completed' && r.date === todayKey).length,
      overdue: overdueCount,
      completed: reminders.filter((r) => r.status === 'completed').length,
      recurring: reminders.filter((r) => r.recurrence && r.recurrence !== 'none').length
    };

    let visible = reminders.filter((r) => {
      if (remTab === 'upcoming') return r.status !== 'completed' && r.date > todayKey && !isOverdue(r);
      if (remTab === 'today') return r.status !== 'completed' && r.date === todayKey;
      if (remTab === 'overdue') return isOverdue(r);
      if (remTab === 'completed') return r.status === 'completed';
      if (remTab === 'recurring') return r.recurrence && r.recurrence !== 'none';
      return true;
    });

    visible.sort((a, b) => `${a.date} ${a.time || '09:00'}`.localeCompare(`${b.date} ${b.time || '09:00'}`));

    const notifStatus = getBrowserNotificationStatus();

    return `
      ${notifStatus === 'default' ? `
        <div class="alert mb-4 items-center justify-between" style="flex-wrap: wrap;">
          <div class="flex items-center gap-2">
            ${icon('bell', 16)}
            <span>Enable notifications for scheduled alarms, countdown timers, and streak alerts.</span>
          </div>
          <button type="button" class="btn btn-primary btn-sm" id="enable-browser-notif">Enable Notifications</button>
        </div>
      ` : notifStatus === 'denied' ? `
        <div class="alert mb-4 items-center justify-between" style="flex-wrap: wrap;">
          <div class="flex items-center gap-2">
            ${icon('alert-triangle', 16)}
            <span>Notifications are disabled. In-app clock alarms & Notification Center still work.</span>
          </div>
          <button type="button" class="btn btn-secondary btn-sm" id="open-notif-settings-cal">${icon('settings', 13)} Notification Settings</button>
        </div>
      ` : ''}

      <div class="toolbar">
        <div class="tabs">
          <button type="button" class="tab-btn rem-tab-btn ${remTab === 'today' ? 'active' : ''}" data-tab="today">Today (${counts.today})</button>
          <button type="button" class="tab-btn rem-tab-btn ${remTab === 'upcoming' ? 'active' : ''}" data-tab="upcoming">Upcoming (${counts.upcoming})</button>
          <button type="button" class="tab-btn rem-tab-btn ${remTab === 'overdue' ? 'active' : ''}" data-tab="overdue">Overdue (${counts.overdue})</button>
          <button type="button" class="tab-btn rem-tab-btn ${remTab === 'recurring' ? 'active' : ''}" data-tab="recurring">Recurring (${counts.recurring})</button>
          <button type="button" class="tab-btn rem-tab-btn ${remTab === 'completed' ? 'active' : ''}" data-tab="completed">Completed (${counts.completed})</button>
        </div>
      </div>

      <div class="card mb-4" style="padding: 0;">
        ${visible.length === 0
          ? renderEmptyState({
              iconName: 'bell',
              title: `No ${remTab} alarms`,
              description: 'Schedule a clock alarm with exact time, tone, and optional linked event.',
              actionId: 'empty-add-rem',
              actionLabel: 'New Alarm'
            })
          : `<div class="list-stack">
              ${visible.map((r) => {
                const overdue = isOverdue(r);
                const linkedEv = r.eventId ? events.find((ev) => ev.id === r.eventId) : null;
                return `
                  <div class="list-row" style="align-items: flex-start;">
                    <div class="list-row-main">
                      <button type="button" class="icon-btn rem-complete" data-id="${escapeHtml(r.id)}" title="${r.status === 'completed' ? 'Completed' : 'Mark complete'}" style="border: 1px solid var(--border-default); margin-top: 2px;">
                        ${r.status === 'completed' ? icon('check', 14) : ''}
                      </button>
                      <div style="min-width: 0; flex: 1;">
                        <div class="list-row-title ${r.status === 'completed' ? 'completed' : ''}">${escapeHtml(r.title)}</div>
                        ${r.description ? `<div class="text-secondary" style="font-size: var(--text-xs); margin-top: 2px;">${escapeHtml(r.description)}</div>` : ''}
                        <div class="list-row-sub">
                          <span class="mono ${overdue ? 'text-danger' : ''}">${escapeHtml(formatDisplayDate(r.date, dateFmt))} ${escapeHtml(r.time || '09:00')}</span>
                          <span class="badge badge-accent">${escapeHtml(r.priority || 'medium')}</span>
                          <span class="badge">${escapeHtml(r.category || 'Personal')}</span>
                          ${r.alarmEnabled !== false ? `<span class="badge badge-accent">${icon('clock', 11)} ${escapeHtml(r.alarmTone || 'chime')}</span>` : ''}
                          ${linkedEv ? `<span class="badge badge-info">${icon('calendar', 11)} ${escapeHtml(linkedEv.title)}</span>` : ''}
                          ${r.recurrence && r.recurrence !== 'none' ? `<span class="badge badge-info">${icon('repeat', 11)} ${escapeHtml(r.recurrence)}</span>` : ''}
                          ${r.snoozedUntil ? `<span class="badge badge-warning">Snoozed until ${escapeHtml(new Date(r.snoozedUntil).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }))}</span>` : ''}
                        </div>
                      </div>
                    </div>
                    <div class="list-row-actions">
                      ${r.status !== 'completed' ? `
                        <button type="button" class="btn btn-ghost btn-sm rem-snooze" data-id="${escapeHtml(r.id)}">${icon('clock', 13)} Snooze</button>
                      ` : ''}
                      <button type="button" class="icon-btn rem-edit" data-id="${escapeHtml(r.id)}" title="Edit">${icon('edit-2', 14)}</button>
                      <button type="button" class="icon-btn rem-delete" data-id="${escapeHtml(r.id)}" title="Delete">${icon('trash-2', 14)}</button>
                    </div>
                  </div>
                `;
              }).join('')}
            </div>`
        }
      </div>
    `;
  }

  container.innerHTML = `
    <div class="page-header">
      <div>
        <h2 class="page-heading">Calendar & Clock Alarms</h2>
        <p class="page-subtitle">Manage your schedule, task deadlines, and event clock alarms in one place.</p>
      </div>
      <div class="toolbar-group">
        <button type="button" class="btn btn-secondary btn-sm" id="add-rem-btn">${icon('plus', 14)} New Alarm</button>
        <button type="button" class="btn btn-primary btn-sm" id="add-event-btn">${icon('plus', 14)} New Event</button>
      </div>
    </div>

    <div class="card mb-4" style="display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 12px;">
      <div class="flex items-center gap-3">
        <span class="stat-icon-pill" style="width: 36px; height: 36px;">${icon('clock', 18)}</span>
        <div>
          <div class="mono" id="rem-live-clock" style="font-size: var(--text-xl); font-weight: 700; letter-spacing: -0.02em;">
            ${escapeHtml(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }))}
          </div>
          <div class="text-muted" style="font-size: var(--text-xs);">Local Time · ${escapeHtml(new Date().toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }))}</div>
        </div>
      </div>

      <div class="tabs">
        <button type="button" class="tab-btn main-sec-btn ${mainSection === 'calendar' ? 'active' : ''}" data-sec="calendar">${icon('calendar', 13)} Calendar</button>
        <button type="button" class="tab-btn main-sec-btn ${mainSection === 'alarms' ? 'active' : ''}" data-sec="alarms">${icon('bell', 13)} Alarms (${reminders.filter((r) => r.status !== 'completed').length})</button>
        <button type="button" class="tab-btn main-sec-btn ${mainSection === 'timer' ? 'active' : ''}" data-sec="timer">${icon('clock', 13)} Timer</button>
      </div>

      <div style="text-align: right;">
        <div class="text-muted" style="font-size: var(--text-xs);">Next Scheduled Alarm</div>
        <div class="mono" style="font-size: var(--text-sm); font-weight: 600;">
          ${nextActiveAlarm ? `${escapeHtml(nextActiveAlarm.title)} · ${escapeHtml(nextActiveAlarm.time || '09:00')}` : 'No upcoming alarms'}
        </div>
      </div>
    </div>

    ${mainSection === 'calendar' ? `
      <div class="toolbar">
        <div class="toolbar-group">
          <button type="button" class="btn btn-secondary btn-sm" id="cal-prev" aria-label="Previous">${icon('chevron-left', 14)}</button>
          <button type="button" class="btn btn-secondary btn-sm" id="cal-today">Today</button>
          <button type="button" class="btn btn-secondary btn-sm" id="cal-next" aria-label="Next">${icon('chevron-right', 14)}</button>
          <span style="font-weight: 600; font-size: var(--text-md); margin-left: 6px;">${escapeHtml(headerLabel)}</span>
        </div>
      </div>
      ${renderCalendarBody()}
    ` : mainSection === 'timer' ? (() => {
      const ts = getTimerState();
      const pct = ts.totalMs > 0 ? Math.max(0, Math.min(100, Math.round((ts.remainingMs / ts.totalMs) * 100))) : 0;
      const defaultMins = Math.floor(ts.totalMs / 60000);
      const defaultSecs = Math.floor((ts.totalMs % 60000) / 1000);
      return `
        <section class="card" style="max-width: 540px; margin: 0 auto; text-align: center;">
          <div class="card-header">
            <h3 class="card-title">${icon('clock', 15)} Countdown Timer</h3>
            <span class="badge badge-gold mono" id="timer-status-badge">${ts.running ? 'Running' : ts.paused ? 'Paused' : 'Ready'}</span>
          </div>

          <div class="mono" id="timer-display" style="font-size: 3rem; font-weight: 700; letter-spacing: 0.02em; color: var(--gold-pale); margin: 12px 0;">
            ${escapeHtml(formatTimerMs(ts.remainingMs))}
          </div>

          <div class="progress-track mb-4" style="height: 6px;">
            <div class="progress-fill" id="timer-progress" style="width: ${pct}%;"></div>
          </div>

          <div class="toolbar-group mb-4" style="justify-content: center;">
            ${[5, 10, 15, 25, 45, 60].map((m) => `
              <button type="button" class="btn btn-secondary btn-sm timer-preset-btn" data-mins="${m}">${m}m</button>
            `).join('')}
          </div>

          <div class="form-row mb-3" style="text-align: left;">
            <div class="form-group" style="margin-bottom: 0;">
              <label class="form-label">Minutes</label>
              <input class="input" type="number" id="timer-mins-input" min="0" max="600" value="${defaultMins}" />
            </div>
            <div class="form-group" style="margin-bottom: 0;">
              <label class="form-label">Seconds</label>
              <input class="input" type="number" id="timer-secs-input" min="0" max="59" value="${defaultSecs}" />
            </div>
          </div>

          <div class="form-row mb-4" style="text-align: left;">
            <div class="form-group" style="margin-bottom: 0;">
              <label class="form-label">Label</label>
              <input class="input" type="text" id="timer-label-input" maxlength="80" value="${escapeHtml(ts.label || 'Timer')}" placeholder="e.g. Deep Work" />
            </div>
            <div class="form-group" style="margin-bottom: 0;">
              <label class="form-label">Alarm Sound</label>
              <select class="select" id="timer-tone-select">
                <option value="chime" ${ts.tone === 'chime' ? 'selected' : ''}>Chime</option>
                <option value="pulse" ${ts.tone === 'pulse' ? 'selected' : ''}>Digital Pulse</option>
                <option value="bell" ${ts.tone === 'bell' ? 'selected' : ''}>Soft Bell</option>
              </select>
            </div>
          </div>

          <div class="toolbar-group" style="justify-content: center;">
            <button type="button" class="btn btn-primary" id="timer-start-btn">${icon('play', 14)} ${ts.paused ? 'Resume' : 'Start'}</button>
            <button type="button" class="btn btn-secondary" id="timer-pause-btn" ${ts.running ? '' : 'disabled'}>${icon('pause', 14)} Pause</button>
            <button type="button" class="btn btn-secondary" id="timer-reset-btn">${icon('rotate-ccw', 14)} Reset</button>
          </div>
        </section>
      `;
    })() : renderAlarmsBody()}
  `;

  // Live clock ticker
  const clockEl = container.querySelector('#rem-live-clock');
  if (clockEl) {
    const tickId = setInterval(() => {
      if (!document.body.contains(clockEl)) {
        clearInterval(tickId);
        return;
      }
      clockEl.textContent = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    }, 1000);
  }

  // Countdown Timer controls & live subscription
  const timerDisplayEl = container.querySelector('#timer-display');
  if (timerDisplayEl) {
    const timerProgressEl = container.querySelector('#timer-progress');
    const timerBadgeEl = container.querySelector('#timer-status-badge');
    const timerStartBtn = container.querySelector('#timer-start-btn');
    const timerPauseBtn = container.querySelector('#timer-pause-btn');
    const minsInput = container.querySelector('#timer-mins-input');
    const secsInput = container.querySelector('#timer-secs-input');
    const labelInput = container.querySelector('#timer-label-input');
    const toneSelect = container.querySelector('#timer-tone-select');

    const unsubTimer = subscribeTimer((ts) => {
      if (!document.body.contains(timerDisplayEl)) {
        unsubTimer();
        return;
      }
      timerDisplayEl.textContent = formatTimerMs(ts.remainingMs);
      const pct = ts.totalMs > 0 ? Math.max(0, Math.min(100, Math.round((ts.remainingMs / ts.totalMs) * 100))) : 0;
      if (timerProgressEl) timerProgressEl.style.width = `${pct}%`;
      if (timerBadgeEl) timerBadgeEl.textContent = ts.running ? 'Running' : ts.paused ? 'Paused' : 'Ready';
      if (timerStartBtn) {
        timerStartBtn.disabled = ts.running;
        timerStartBtn.innerHTML = `${icon('play', 14)} ${ts.paused ? 'Resume' : 'Start'}`;
      }
      if (timerPauseBtn) timerPauseBtn.disabled = !ts.running;
    });

    container.querySelectorAll('.timer-preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const m = Number(btn.dataset.mins) || 15;
        if (minsInput) minsInput.value = String(m);
        if (secsInput) secsInput.value = '0';
        resetTimer(m, 0);
      });
    });

    timerStartBtn?.addEventListener('click', () => {
      unlockAudio();
      const ts = getTimerState();
      if (ts.paused) {
        resumeTimer();
      } else {
        const m = Math.max(0, Number(minsInput?.value) || 0);
        const s = Math.max(0, Math.min(59, Number(secsInput?.value) || 0));
        if (m === 0 && s === 0) {
          showToast('Enter at least 1 second', 'warning');
          return;
        }
        startTimer({
          minutes: m,
          seconds: s,
          label: sanitizeText(labelInput?.value || 'Timer', 80),
          tone: toneSelect?.value || 'chime'
        });
      }
    });

    timerPauseBtn?.addEventListener('click', () => pauseTimer());
    container.querySelector('#timer-reset-btn')?.addEventListener('click', () => {
      const m = Math.max(0, Number(minsInput?.value) || 0);
      const s = Math.max(0, Math.min(59, Number(secsInput?.value) || 0));
      resetTimer(m || 15, m || s ? s : 0);
    });
  }

  container.querySelectorAll('.main-sec-btn').forEach((b) => {
    b.addEventListener('click', () => {
      mainSection = b.dataset.sec;
      renderCalendarView(container, ctx);
    });
  });

  container.querySelector('#cal-today')?.addEventListener('click', () => {
    anchorDateKey = todayKey;
    renderCalendarView(container, ctx);
  });

  container.querySelector('#cal-prev')?.addEventListener('click', () => {
    anchorDateKey = toLocalDateKey(new Date(year, monthIdx - 1, 1));
    renderCalendarView(container, ctx);
  });

  container.querySelector('#cal-next')?.addEventListener('click', () => {
    anchorDateKey = toLocalDateKey(new Date(year, monthIdx + 1, 1));
    renderCalendarView(container, ctx);
  });

  container.querySelectorAll('.rem-tab-btn').forEach((b) => {
    b.addEventListener('click', () => {
      remTab = b.dataset.tab;
      renderCalendarView(container, ctx);
    });
  });

  container.querySelector('#enable-browser-notif')?.addEventListener('click', () => {
    promptNotificationPermissionWithRationale(() => {
      renderCalendarView(container, ctx);
    });
  });

  container.querySelector('#open-notif-settings-cal')?.addEventListener('click', () => {
    openAndroidNotificationSettings();
  });

  function checkOverlap(date, startTime, endTime, allDay, excludeId = null) {
    if (allDay || !startTime || !endTime) return [];
    return events.filter((ev) => {
      if (ev.id === excludeId || ev.date !== date || ev.allDay) return false;
      if (!ev.startTime || !ev.endTime) return false;
      return startTime < ev.endTime && endTime > ev.startTime;
    });
  }

  function openEventModal(existing = null, defaultDate = anchorDateKey) {
    openModal({
      title: existing ? 'Edit Event' : 'New Calendar Event',
      bodyHtml: `
        <form id="cal-event-form">
          <div id="cal-conflict-warning" class="alert mb-3" style="display: none;"></div>
          <div class="form-group">
            <label class="form-label">Event Title</label>
            <input class="input" name="title" required maxlength="200" value="${escapeHtml(existing?.title || '')}" />
          </div>
          <div class="form-group">
            <label class="form-label">Description</label>
            <textarea class="textarea" name="description" maxlength="1000">${escapeHtml(existing?.description || '')}</textarea>
          </div>
          <div class="form-row">
            <div class="form-group">
              <label class="form-label">Date</label>
              <input class="input" type="date" name="date" id="ev-date" value="${existing?.date || defaultDate}" required />
            </div>
            <div class="form-group">
              <label class="form-label">Category</label>
              <select class="select" name="category">
                ${['Personal', 'Work', 'Study', 'Fitness', 'Finance', 'Other'].map((c) => `
                  <option value="${c}" ${existing?.category === c ? 'selected' : ''}>${c}</option>
                `).join('')}
              </select>
            </div>
          </div>
          <label class="checkbox-row mb-3">
            <input type="checkbox" name="allDay" id="ev-allday" ${existing?.allDay ? 'checked' : ''} />
            <span>All-day event</span>
          </label>
          <div class="form-row" id="ev-time-row" style="${existing?.allDay ? 'display:none;' : ''}">
            <div class="form-group">
              <label class="form-label">Start Time</label>
              <input class="input" type="time" name="startTime" id="ev-start" value="${existing?.startTime || '09:00'}" />
            </div>
            <div class="form-group">
              <label class="form-label">End Time</label>
              <input class="input" type="time" name="endTime" id="ev-end" value="${existing?.endTime || '10:00'}" />
            </div>
          </div>
          <div class="form-row">
            <div class="form-group">
              <label class="form-label">Event Colour</label>
              <select class="select" name="color">
                ${EVENT_COLORS.map((c) => `
                  <option value="${c.hex}" ${(existing?.color || '#A51F35') === c.hex ? 'selected' : ''}>${c.name}</option>
                `).join('')}
              </select>
            </div>
            <div class="form-group">
              <label class="form-label">Recurrence</label>
              <select class="select" name="recurrence">
                ${['none', 'daily', 'weekly', 'monthly', 'yearly'].map((r) => `
                  <option value="${r}" ${(existing?.recurrence || 'none') === r ? 'selected' : ''}>${r === 'none' ? 'Does not repeat' : r}</option>
                `).join('')}
              </select>
            </div>
          </div>
          <div class="form-group">
            <label class="form-label">Link to Alarm (optional)</label>
            <select class="select" name="reminderId">
              <option value="">None</option>
              ${reminders.map((r) => `<option value="${escapeHtml(r.id)}" ${existing?.reminderId === r.id ? 'selected' : ''}>${escapeHtml(r.title)}</option>`).join('')}
            </select>
          </div>
          ${!existing ? `
            <label class="checkbox-row mt-1">
              <input type="checkbox" name="createAlarm" checked />
              <span>Set clock alarm for this event</span>
            </label>
          ` : ''}
        </form>
      `,
      footerHtml: `
        ${existing ? `<button type="button" class="btn btn-danger" id="ev-delete" style="margin-right: auto;">Delete</button>` : ''}
        <button type="button" class="btn btn-secondary" id="ev-cancel">Cancel</button>
        <button type="submit" form="cal-event-form" class="btn btn-primary">${existing ? 'Update' : 'Save Event'}</button>
      `,
      onMount: (el, close) => {
        const allDayCb = el.querySelector('#ev-allday');
        const timeRow = el.querySelector('#ev-time-row');
        const warnBox = el.querySelector('#cal-conflict-warning');

        const updateConflictBanner = () => {
          const d = el.querySelector('#ev-date').value;
          const s = el.querySelector('#ev-start').value;
          const en = el.querySelector('#ev-end').value;
          const conflicts = checkOverlap(d, s, en, allDayCb.checked, existing?.id);
          if (conflicts.length > 0) {
            warnBox.style.display = 'flex';
            warnBox.innerHTML = `${icon('alert-triangle', 15)} <span>Time conflict with: <strong>${escapeHtml(conflicts.map((c) => c.title).join(', '))}</strong></span>`;
          } else {
            warnBox.style.display = 'none';
          }
        };

        allDayCb.addEventListener('change', () => {
          timeRow.style.display = allDayCb.checked ? 'none' : 'grid';
          updateConflictBanner();
        });
        el.querySelector('#ev-date').addEventListener('change', updateConflictBanner);
        el.querySelector('#ev-start').addEventListener('change', updateConflictBanner);
        el.querySelector('#ev-end').addEventListener('change', updateConflictBanner);
        updateConflictBanner();

        el.querySelector('#ev-cancel').addEventListener('click', close);
        el.querySelector('#ev-delete')?.addEventListener('click', () => {
          close();
          confirmDialog({
            title: 'Delete Event',
            message: 'Permanently delete this calendar event?',
            confirmLabel: 'Delete',
            danger: true,
            onConfirm: async () => {
              await deleteItem(user.uid, 'events', existing.id);
              showToast('Event deleted', 'info');
              await refreshData();
            }
          });
        });

        el.querySelector('#cal-event-form').addEventListener('submit', async (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          const title = sanitizeText(fd.get('title'), 200);
          if (!title) return;
          const payload = {
            title,
            description: sanitizeText(fd.get('description'), 1000),
            date: fd.get('date'),
            allDay: allDayCb.checked,
            startTime: allDayCb.checked ? '' : fd.get('startTime'),
            endTime: allDayCb.checked ? '' : fd.get('endTime'),
            category: fd.get('category') || 'Personal',
            color: fd.get('color') || '#A51F35',
            recurrence: fd.get('recurrence') || 'none',
            reminderId: fd.get('reminderId') || ''
          };
          if (existing) {
            await updateItem(user.uid, 'events', existing.id, payload);
            showToast('Event updated', 'success');
          } else {
            const createdEv = await createItem(user.uid, 'events', payload);
            if (fd.get('createAlarm')) {
              const alarmTime = payload.allDay ? '09:00' : (payload.startTime || '09:00');
              await createItem(user.uid, 'reminders', {
                title: `Event: ${payload.title}`,
                description: payload.description,
                date: payload.date,
                time: alarmTime,
                scheduledAt: `${payload.date}T${alarmTime}`,
                priority: 'high',
                category: payload.category,
                recurrence: payload.recurrence || 'none',
                eventId: createdEv.id,
                alarmTone: 'chime',
                alarmEnabled: true,
                status: 'active',
                notifyBrowser: true
              });
            }
            showToast(fd.get('createAlarm') ? 'Event & clock alarm created' : 'Event created', 'success');
          }
          close();
          await refreshData();
        });
      }
    });
  }

  function openReminderModal(existing = null, defaultDate = anchorDateKey) {
    openModal({
      title: existing ? 'Edit Alarm / Reminder' : 'New Clock Alarm / Reminder',
      bodyHtml: `
        <form id="rem-form">
          <div class="form-group">
            <label class="form-label">Title</label>
            <input class="input" name="title" required maxlength="200" value="${escapeHtml(existing?.title || '')}" placeholder="Alarm label or reminder..." />
          </div>
          <div class="form-group">
            <label class="form-label">Description</label>
            <textarea class="textarea" name="description" maxlength="1000" placeholder="Optional notes...">${escapeHtml(existing?.description || '')}</textarea>
          </div>
          <div class="form-row">
            <div class="form-group">
              <label class="form-label">Date</label>
              <input class="input" type="date" name="date" value="${existing?.date || defaultDate}" required />
            </div>
            <div class="form-group">
              <label class="form-label">Exact Time</label>
              <input class="input" type="time" name="time" value="${existing?.time || toLocalTimeKey(new Date(Date.now() + 60000))}" required />
            </div>
          </div>
          <div class="form-row">
            <div class="form-group">
              <label class="form-label">Priority</label>
              <select class="select" name="priority">
                ${['low', 'medium', 'high', 'urgent'].map((p) => `<option value="${p}" ${(existing?.priority || 'medium') === p ? 'selected' : ''}>${p}</option>`).join('')}
              </select>
            </div>
            <div class="form-group">
              <label class="form-label">Category</label>
              <select class="select" name="category">
                ${CATEGORIES.map((c) => `<option value="${c}" ${(existing?.category || 'Personal') === c ? 'selected' : ''}>${c}</option>`).join('')}
              </select>
            </div>
          </div>
          <div class="form-row">
            <div class="form-group">
              <label class="form-label">Recurrence</label>
              <select class="select" name="recurrence" id="rem-rec-select">
                ${RECURRENCES.map((r) => `<option value="${r.id}" ${(existing?.recurrence || 'none') === r.id ? 'selected' : ''}>${r.label}</option>`).join('')}
              </select>
            </div>
            <div class="form-group" id="rem-end-group" style="${(existing?.recurrence || 'none') === 'none' ? 'display:none;' : ''}">
              <label class="form-label">Recurrence End Date (optional)</label>
              <input class="input" type="date" name="recurrenceEndDate" value="${existing?.recurrenceEndDate || ''}" />
            </div>
          </div>
          <div class="form-group" id="rem-custom-days-group" style="${existing?.recurrence === 'custom' ? '' : 'display:none;'}">
            <label class="form-label">Repeat every N days</label>
            <input class="input" type="number" min="1" max="365" name="customIntervalDays" value="${existing?.customIntervalDays || 2}" />
          </div>
          <div class="form-group">
            <label class="form-label">Link Task (optional)</label>
            <select class="select" name="taskId">
              <option value="">None</option>
              ${tasks.map((t) => `<option value="${escapeHtml(t.id)}" ${existing?.taskId === t.id ? 'selected' : ''}>${escapeHtml(t.title)}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Link Calendar Event (Alarm for Event)</label>
            <select class="select" name="eventId">
              <option value="">None</option>
              ${events.map((ev) => `<option value="${escapeHtml(ev.id)}" ${existing?.eventId === ev.id ? 'selected' : ''}>${escapeHtml(ev.title)} (${escapeHtml(ev.date)} ${escapeHtml(ev.startTime || '')})</option>`).join('')}
            </select>
          </div>
          <div class="form-row">
            <div class="form-group">
              <label class="form-label">Alarm Tone</label>
              <select class="select" name="alarmTone">
                <option value="chime" ${(existing?.alarmTone || 'chime') === 'chime' ? 'selected' : ''}>Chime</option>
                <option value="pulse" ${existing?.alarmTone === 'pulse' ? 'selected' : ''}>Digital Pulse</option>
                <option value="bell" ${existing?.alarmTone === 'bell' ? 'selected' : ''}>Gentle Bell</option>
                <option value="silent" ${existing?.alarmTone === 'silent' ? 'selected' : ''}>Silent (Visual only)</option>
              </select>
            </div>
            <div class="form-group" style="justify-content: flex-end;">
              <label class="checkbox-row" style="height: 38px;">
                <input type="checkbox" name="alarmEnabled" ${existing?.alarmEnabled !== false ? 'checked' : ''} />
                <span>Ring clock alarm</span>
              </label>
            </div>
          </div>
          <label class="checkbox-row">
            <input type="checkbox" name="notifyBrowser" ${existing?.notifyBrowser !== false ? 'checked' : ''} />
            <span>Send browser notification when due</span>
          </label>
        </form>
      `,
      footerHtml: `
        <button type="button" class="btn btn-secondary" id="rem-cancel">Cancel</button>
        <button type="submit" form="rem-form" class="btn btn-primary">${existing ? 'Update' : 'Save Alarm'}</button>
      `,
      onMount: (el, close) => {
        const recSel = el.querySelector('#rem-rec-select');
        const endGrp = el.querySelector('#rem-end-group');
        const customGrp = el.querySelector('#rem-custom-days-group');
        recSel.addEventListener('change', () => {
          endGrp.style.display = recSel.value === 'none' ? 'none' : 'flex';
          customGrp.style.display = recSel.value === 'custom' ? 'flex' : 'none';
        });
        el.querySelector('#rem-cancel').addEventListener('click', close);
        el.querySelector('#rem-form').addEventListener('submit', async (e) => {
          e.preventDefault();
          unlockAudio();
          const fd = new FormData(e.target);
          const title = sanitizeText(fd.get('title'), 200);
          if (!title) return;
          const date = fd.get('date');
          const time = fd.get('time') || '09:00';
          const payload = {
            title,
            description: sanitizeText(fd.get('description'), 1000),
            date,
            time,
            scheduledAt: `${date}T${time}`,
            priority: fd.get('priority') || 'medium',
            category: fd.get('category') || 'Personal',
            recurrence: fd.get('recurrence') || 'none',
            recurrenceEndDate: fd.get('recurrenceEndDate') || '',
            customIntervalDays: Number(fd.get('customIntervalDays')) || 1,
            taskId: fd.get('taskId') || '',
            eventId: fd.get('eventId') || '',
            alarmTone: fd.get('alarmTone') || 'chime',
            alarmEnabled: Boolean(fd.get('alarmEnabled')),
            notifyBrowser: Boolean(fd.get('notifyBrowser')),
            status: existing?.status === 'completed' ? 'active' : (existing?.status || 'active'),
            snoozedUntil: '',
            lastNotifiedOccurrence: ''
          };
          if (existing) {
            clearNotifiedForReminder(existing.id);
            await updateItem(user.uid, 'reminders', existing.id, payload);
            nativeScheduleAlarm({ id: existing.id, ...payload });
            showToast('Alarm updated', 'success');
          } else {
            const created = await createItem(user.uid, 'reminders', payload);
            nativeScheduleAlarm({ id: created.id, ...payload });
            showToast('Alarm scheduled', 'success');
          }
          close();
          await refreshData();
        });
      }
    });
  }

  container.querySelector('#add-event-btn')?.addEventListener('click', () => openEventModal(null, anchorDateKey));
  container.querySelector('#add-rem-btn')?.addEventListener('click', () => openReminderModal(null, anchorDateKey));
  container.querySelector('#empty-add-rem')?.addEventListener('click', () => openReminderModal(null, anchorDateKey));

  container.querySelectorAll('.cal-add-on-date').forEach((b) => {
    b.addEventListener('click', () => openEventModal(null, b.dataset.date));
  });
  container.querySelectorAll('.cal-add-alarm-on-date').forEach((b) => {
    b.addEventListener('click', () => openReminderModal(null, b.dataset.date));
  });
  container.querySelectorAll('.calendar-cell').forEach((cell) => {
    cell.addEventListener('click', (e) => {
      if (e.target.closest('.cal-open-event') || e.target.closest('.cal-open-alarm')) return;
      openEventModal(null, cell.dataset.date);
    });
  });
  container.querySelectorAll('.cal-open-event').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      const ev = events.find((item) => item.id === el.dataset.id);
      if (ev) openEventModal(ev);
    });
  });
  container.querySelectorAll('.cal-open-alarm').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      const r = reminders.find((item) => item.id === el.dataset.id);
      if (r) openReminderModal(r);
    });
  });

  container.querySelectorAll('.rem-edit').forEach((b) => {
    b.addEventListener('click', () => {
      const r = reminders.find((x) => x.id === b.dataset.id);
      if (r) openReminderModal(r);
    });
  });

  container.querySelectorAll('.rem-complete').forEach((b) => {
    b.addEventListener('click', async () => {
      const r = reminders.find((x) => x.id === b.dataset.id);
      if (!r || r.status === 'completed') return;
      const nextDate = getNextRecurrenceDate(r.date, r.recurrence, r.customIntervalDays, r.recurrenceEndDate);
      if (nextDate) {
        await updateItem(user.uid, 'reminders', r.id, {
          date: nextDate,
          scheduledAt: `${nextDate}T${r.time || '09:00'}`,
          snoozedUntil: '',
          lastCompletedAt: new Date().toISOString()
        });
        showToast(`Completed! Next occurrence: ${nextDate}`, 'success');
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

  container.querySelectorAll('.rem-snooze').forEach((b) => {
    b.addEventListener('click', () => {
      const r = reminders.find((x) => x.id === b.dataset.id);
      if (!r) return;
      openModal({
        title: 'Snooze Alarm',
        bodyHtml: `
          <p class="text-secondary mb-3" style="font-size: var(--text-sm);">Snooze <strong>${escapeHtml(r.title)}</strong>:</p>
          <div class="flex gap-2 flex-wrap mb-4">
            <button type="button" class="btn btn-secondary btn-sm snooze-opt" data-mins="5">5 minutes</button>
            <button type="button" class="btn btn-secondary btn-sm snooze-opt" data-mins="10">10 minutes</button>
            <button type="button" class="btn btn-secondary btn-sm snooze-opt" data-mins="30">30 minutes</button>
            <button type="button" class="btn btn-secondary btn-sm snooze-opt" data-mins="60">1 hour</button>
            <button type="button" class="btn btn-secondary btn-sm" id="snooze-tomorrow">Tomorrow 9:00 AM</button>
          </div>
          <div class="form-row">
            <div class="form-group">
              <label class="form-label">Custom Date</label>
              <input type="date" class="input" id="snooze-date" value="${todayKey}" />
            </div>
            <div class="form-group">
              <label class="form-label">Custom Time</label>
              <input type="time" class="input" id="snooze-time" value="${toLocalTimeKey(new Date(Date.now() + 3600000))}" />
            </div>
          </div>
        `,
        footerHtml: `
          <button type="button" class="btn btn-secondary" id="snooze-cancel">Cancel</button>
          <button type="button" class="btn btn-primary" id="snooze-custom-save">Save Custom Snooze</button>
        `,
        onMount: (el, close) => {
          el.querySelector('#snooze-cancel').addEventListener('click', close);
          el.querySelectorAll('.snooze-opt').forEach((opt) => {
            opt.addEventListener('click', async () => {
              const target = new Date(Date.now() + Number(opt.dataset.mins) * 60000);
              await updateItem(user.uid, 'reminders', r.id, {
                date: toLocalDateKey(target),
                time: toLocalTimeKey(target),
                scheduledAt: `${toLocalDateKey(target)}T${toLocalTimeKey(target)}`,
                snoozedUntil: target.toISOString(),
                lastNotifiedOccurrence: ''
              });
              close();
              showToast(`Snoozed for ${opt.dataset.mins} minutes`, 'info');
              await refreshData();
            });
          });

          el.querySelector('#snooze-tomorrow').addEventListener('click', async () => {
            const tmr = addDays(todayKey, 1);
            const target = combineDateAndTime(tmr, '09:00');
            await updateItem(user.uid, 'reminders', r.id, {
              date: tmr,
              time: '09:00',
              scheduledAt: `${tmr}T09:00`,
              snoozedUntil: target.toISOString(),
              lastNotifiedOccurrence: ''
            });
            close();
            showToast('Snoozed until tomorrow 9:00 AM', 'info');
            await refreshData();
          });

          el.querySelector('#snooze-custom-save').addEventListener('click', async () => {
            const d = el.querySelector('#snooze-date').value;
            const t = el.querySelector('#snooze-time').value;
            const target = combineDateAndTime(d, t);
            if (!target) return;
            await updateItem(user.uid, 'reminders', r.id, {
              date: d,
              time: t,
              scheduledAt: `${d}T${t}`,
              snoozedUntil: target.toISOString(),
              lastNotifiedOccurrence: ''
            });
            close();
            showToast('Alarm rescheduled', 'info');
            await refreshData();
          });
        }
      });
    });
  });

  container.querySelectorAll('.rem-delete').forEach((b) => {
    b.addEventListener('click', () => {
      confirmDialog({
        title: 'Delete Alarm',
        message: 'Permanently delete this alarm / reminder?',
        confirmLabel: 'Delete',
        danger: true,
        onConfirm: async () => {
          await deleteItem(user.uid, 'reminders', b.dataset.id);
          showToast('Alarm deleted', 'info');
          await refreshData();
        }
      });
    });
  });
}
