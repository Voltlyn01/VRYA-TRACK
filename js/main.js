// Application Bootstrap, Router, Auth Gate, Theme Sync & Reminder Scheduler
import {
  subscribeToAuth,
  CURRENT_TERMS_VERSION
} from './services/auth.js';
import {
  ensureUserInitialized,
  getUserProfile,
  getUserPreferences,
  updateUserPreferences,
  listCollection
} from './services/db.js';
import {
  fetchNotifications,
  checkAndDeliverDueReminders,
  markNotificationRead,
  markAllNotificationsRead,
  clearAllNotifications,
  showBrowserNotification
} from './services/notifications.js';
import {
  checkAndDeliverDailyIstNotifications,
  syncDailyNotifsPreferenceToSw
} from './services/daily-notifications.js';
import { updateItem } from './services/db.js';
import { unlockAudio, startAlarmLoop, stopAlarmLoop } from './services/alarm.js';
import { onTimerComplete, startTimer, subscribeTimer, formatTimerMs } from './services/timer.js';
import {
  nativeScheduleAlarm,
  nativeCancelAlarm,
  nativeScheduleTaskReminder,
  nativeCancelTaskReminder,
  nativeScheduleDailyMotivation,
  nativeUpdateSettings
} from './services/native-bridge.js';
import { toLocalDateKey, toLocalTimeKey, combineDateAndTime, getNextRecurrenceDate } from './utils/dates.js';
import { escapeHtml } from './utils/validators.js';
import { icon } from './utils/icons.js';
import { openModal, closeModal } from './components/modal.js';
import { renderAppShell, NAV_SECTIONS } from './components/layout.js';
import { showToast } from './components/toast.js';

import { renderAuthView } from './views/auth-view.js';
import { renderTermsView } from './views/terms-view.js';
import { renderDashboardView } from './views/dashboard-view.js';
import { renderTasksView } from './views/tasks-view.js';
import { renderCalendarView } from './views/calendar-view.js';
import { renderRecordsView } from './views/records-view.js';
import { renderProfileView } from './views/profile-view.js';
import { renderSettingsView } from './views/settings-view.js';
import { renderPrivacyView } from './views/privacy-view.js';

const appRoot = document.getElementById('app');

const state = {
  user: null,
  profile: null,
  preferences: null,
  data: {
    tasks: [],
    events: [],
    reminders: [],
    dailyRecords: []
  },
  notifications: [],
  route: 'dashboard',
  sidebarCollapsed: localStorage.getItem('cadence_sidebar_collapsed') === '1',
  mobileMenuOpen: false,
  notifDrawerOpen: false,
  reminderTimerId: null,
  deferredInstallPrompt: null
};

const VALID_ROUTES = new Set(NAV_SECTIONS.flatMap((s) => s.items.map((i) => i.id)));

function getRouteFromHash() {
  const raw = window.location.hash.replace(/^#\/?/, '').split('?')[0].trim();
  if (raw === 'reminders') return 'calendar';
  return VALID_ROUTES.has(raw) ? raw : 'dashboard';
}

function applyTheme() {
  localStorage.setItem('cadence_theme', 'dark');
  document.documentElement.setAttribute('data-theme', 'dark');
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', '#080A0F');
}

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  state.deferredInstallPrompt = e;
  if (state.user) renderCurrentView();
});

window.addEventListener('appinstalled', () => {
  state.deferredInstallPrompt = null;
  showToast('VYRA TRACK installed as an app', 'success');
  if (state.user) renderCurrentView();
});

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
  navigator.serviceWorker.addEventListener('message', (e) => {
    if (e.data?.type === 'NAVIGATE' && e.data.route) window.location.hash = e.data.route;
  });
}

async function loadAllUserData(uid) {
  const [tasks, events, reminders, dailyRecords, notifications] =
    await Promise.all([
      listCollection(uid, 'tasks', 'createdAt', 'desc', 400),
      listCollection(uid, 'events', 'date', 'asc', 400),
      listCollection(uid, 'reminders', 'date', 'asc', 300),
      listCollection(uid, 'dailyRecords', 'date', 'desc', 200),
      fetchNotifications(uid)
    ]);

  state.data = { tasks, events, reminders, dailyRecords };
  state.notifications = notifications;

  for (const r of reminders) {
    if (r.status !== 'completed' && r.alarmEnabled !== false) {
      nativeScheduleAlarm(r);
    } else {
      nativeCancelAlarm(r.id);
    }
  }

  const leadMins = Number(state.preferences?.reminderLeadMinutes) || 0;
  for (const t of tasks) {
    if (t.status !== 'completed' && t.status !== 'cancelled' && t.dueDate && t.reminderTime) {
      nativeScheduleTaskReminder(t, leadMins);
    } else {
      nativeCancelTaskReminder(t.id);
    }
  }
}

async function refreshData() {
  if (!state.user) return;
  await loadAllUserData(state.user.uid);
  renderCurrentView();
}

async function refreshProfile() {
  if (!state.user) return;
  state.profile = await getUserProfile(state.user.uid);
  renderCurrentView();
}

async function refreshPreferences() {
  if (!state.user) return;
  state.preferences = await getUserPreferences(state.user.uid);
  applyTheme(state.preferences.theme);
  nativeUpdateSettings(state.preferences);
  nativeScheduleDailyMotivation({
    enabled: state.preferences.dailyMotivationalNotifsEnabled !== false && state.preferences.notificationsEnabled !== false,
    timezone: state.preferences.timezone || 'Asia/Kolkata'
  });
  renderCurrentView();
}

function getOverdueRemindersCount() {
  const now = new Date();
  return (state.data.reminders || []).filter((r) => {
    if (r.status === 'completed') return false;
    const target = r.snoozedUntil ? new Date(r.snoozedUntil) : combineDateAndTime(r.date, r.time || '09:00');
    return target && target < now;
  }).length;
}

function renderCurrentView() {
  if (!state.user) {
    renderAuthView(appRoot);
    return;
  }

  if (state.profile?.termsAcceptedVersion !== CURRENT_TERMS_VERSION) {
    renderTermsView(appRoot, {
      user: state.user,
      profile: state.profile,
      requireAcceptance: true,
      onAccepted: async () => {
        state.profile = await getUserProfile(state.user.uid);
        window.location.hash = '#/dashboard';
        renderCurrentView();
      }
    });
    return;
  }

  state.route = getRouteFromHash();
  const unreadCount = state.notifications.filter((n) => !n.read).length;
  const resolvedTheme = document.documentElement.getAttribute('data-theme') || 'dark';

  const existingPageEl = document.getElementById('page-content');
  const canUpdateInPlace = Boolean(existingPageEl && !state.notifDrawerOpen && !document.getElementById('notif-drawer'));

  if (!canUpdateInPlace) {
    appRoot.innerHTML = renderAppShell({
      route: state.route,
      profile: state.profile,
      user: state.user,
      notifications: state.notifications,
      unreadCount,
      overdueRemindersCount: getOverdueRemindersCount(),
      theme: resolvedTheme,
      sidebarCollapsed: state.sidebarCollapsed,
      mobileMenuOpen: state.mobileMenuOpen,
      notifDrawerOpen: state.notifDrawerOpen,
      canInstallPwa: Boolean(state.deferredInstallPrompt)
    });
    bindShellEvents();
  } else {
    // Update active nav & topbar title smoothly in-place without blinking sidebar/topbar
    document.querySelectorAll('.nav-item').forEach((el) => {
      el.classList.toggle('active', el.dataset.nav === state.route);
    });
    document.querySelectorAll('.mobile-nav-btn').forEach((el) => {
      const hrefRoute = (el.getAttribute('href') || '').replace('#/', '');
      el.classList.toggle('active', hrefRoute === state.route);
    });
    const currentItem = NAV_SECTIONS.flatMap((s) => s.items).find((i) => i.id === state.route);
    const titleEl = document.querySelector('.topbar-title');
    if (titleEl && currentItem) titleEl.textContent = currentItem.label;
  }

  const pageEl = document.getElementById('page-content');
  const ctx = {
    user: state.user,
    profile: state.profile,
    preferences: state.preferences,
    data: state.data,
    refreshData,
    refreshProfile,
    refreshPreferences,
    applyTheme
  };

  switch (state.route) {
    case 'dashboard': renderDashboardView(pageEl, ctx); break;
    case 'tasks': renderTasksView(pageEl, ctx); break;
    case 'calendar': renderCalendarView(pageEl, ctx); break;
    case 'records': renderRecordsView(pageEl, ctx); break;
    case 'profile': renderProfileView(pageEl, ctx); break;
    case 'settings': renderSettingsView(pageEl, ctx); break;
    case 'privacy': renderPrivacyView(pageEl, { user: state.user }); break;
    case 'terms': renderTermsView(pageEl, { user: state.user, profile: state.profile, requireAcceptance: false }); break;
    default: renderDashboardView(pageEl, ctx);
  }
}

function bindShellEvents() {
  document.getElementById('pwa-install-btn')?.addEventListener('click', async () => {
    const promptEvt = state.deferredInstallPrompt;
    if (!promptEvt) return;
    promptEvt.prompt();
    const choice = await promptEvt.userChoice;
    if (choice?.outcome === 'accepted') {
      state.deferredInstallPrompt = null;
      renderCurrentView();
    }
  });

  document.getElementById('toggle-sidebar-btn')?.addEventListener('click', () => {
    state.sidebarCollapsed = !state.sidebarCollapsed;
    localStorage.setItem('cadence_sidebar_collapsed', state.sidebarCollapsed ? '1' : '0');
    document.getElementById('app-shell')?.classList.toggle('sidebar-collapsed', state.sidebarCollapsed);
  });

  document.getElementById('mobile-menu-btn')?.addEventListener('click', () => {
    state.mobileMenuOpen = !state.mobileMenuOpen;
    document.getElementById('app-shell')?.classList.toggle('mobile-sidebar-open', state.mobileMenuOpen);
  });

  document.getElementById('sidebar-backdrop')?.addEventListener('click', () => {
    state.mobileMenuOpen = false;
    document.getElementById('app-shell')?.classList.remove('mobile-sidebar-open');
  });

  document.querySelectorAll('.nav-item').forEach((link) => {
    link.addEventListener('click', () => {
      state.mobileMenuOpen = false;
    });
  });

  document.getElementById('topbar-notif-btn')?.addEventListener('click', () => {
    state.notifDrawerOpen = !state.notifDrawerOpen;
    renderCurrentView();
  });

  document.getElementById('notif-close-btn')?.addEventListener('click', () => {
    state.notifDrawerOpen = false;
    renderCurrentView();
  });

  document.getElementById('notif-mark-all')?.addEventListener('click', async () => {
    await markAllNotificationsRead(state.user.uid, state.notifications);
    state.notifications = await fetchNotifications(state.user.uid);
    renderCurrentView();
  });

  document.getElementById('notif-clear-all')?.addEventListener('click', async () => {
    await clearAllNotifications(state.user.uid, state.notifications);
    state.notifications = [];
    renderCurrentView();
  });

  document.querySelectorAll('.notif-read-one').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await markNotificationRead(state.user.uid, btn.dataset.id);
      state.notifications = await fetchNotifications(state.user.uid);
      renderCurrentView();
    });
  });
}

// Unlock Web Audio on first user interaction for clock alarm playback
['click', 'keydown', 'touchstart'].forEach((evt) => {
  window.addEventListener(evt, () => unlockAudio(), { once: true, passive: true });
});

function openRingingAlarmModal(rem) {
  const tone = rem.alarmTone || 'chime';
  const durationMs = (Number(rem.alarmDurationSec) || 60) * 1000;
  if (rem.alarmEnabled !== false) {
    startAlarmLoop(tone, durationMs);
  }
  const linkedEvent = rem.eventId ? (state.data.events || []).find((e) => e.id === rem.eventId) : null;

  openModal({
    title: 'Alarm Ringing',
    maxWidth: '440px',
    bodyHtml: `
      <div style="text-align: center; padding: 8px 0 12px;">
        <div class="stat-icon-pill" style="width: 48px; height: 48px; margin: 0 auto 12px; border-radius: 50%;">
          ${icon('bell', 22)}
        </div>
        <div class="mono text-accent" style="font-size: var(--text-2xl); font-weight: 700; margin-bottom: 6px;">
          ${escapeHtml(rem.time || toLocalTimeKey())}
        </div>
        <h3 style="font-size: var(--text-lg); font-weight: 600; margin-bottom: 6px;">${escapeHtml(rem.title)}</h3>
        ${rem.description ? `<p class="text-secondary" style="font-size: var(--text-sm); margin-bottom: 8px;">${escapeHtml(rem.description)}</p>` : ''}
        ${linkedEvent ? `<div class="badge badge-accent" style="margin-top: 4px;">${icon('calendar', 12)} Event: ${escapeHtml(linkedEvent.title)}</div>` : ''}
      </div>
    `,
    footerHtml: `
      <button type="button" class="btn btn-secondary btn-sm" id="alarm-snooze-5">Snooze 5m</button>
      <button type="button" class="btn btn-secondary btn-sm" id="alarm-snooze-10">Snooze 10m</button>
      <button type="button" class="btn btn-secondary btn-sm" id="alarm-dismiss">Dismiss</button>
      <button type="button" class="btn btn-primary btn-sm" id="alarm-complete">${icon('check', 14)} Complete</button>
    `,
    onMount: (el) => {
      el.addEventListener('pointerdown', () => unlockAudio(), { once: true });
      const cleanupAndClose = () => {
        stopAlarmLoop();
        closeModal();
      };

      el.querySelector('#alarm-dismiss')?.addEventListener('click', cleanupAndClose);

      const snoozeMins = async (mins) => {
        stopAlarmLoop();
        try {
          const target = new Date(Date.now() + mins * 60000);
          await updateItem(state.user.uid, 'reminders', rem.id, {
            date: toLocalDateKey(target),
            time: toLocalTimeKey(target),
            scheduledAt: `${toLocalDateKey(target)}T${toLocalTimeKey(target)}`,
            snoozedUntil: target.toISOString(),
            lastNotifiedOccurrence: ''
          });
          closeModal();
          showToast(`Alarm snoozed for ${mins} minutes`, 'info');
          await refreshData();
        } catch (err) {
          showToast(err.message || 'Failed to snooze alarm', 'danger');
        }
      };

      el.querySelector('#alarm-snooze-5')?.addEventListener('click', () => snoozeMins(5));
      el.querySelector('#alarm-snooze-10')?.addEventListener('click', () => snoozeMins(10));

      el.querySelector('#alarm-complete')?.addEventListener('click', async () => {
        stopAlarmLoop();
        const nextDate = getNextRecurrenceDate(
          rem.date,
          rem.recurrence,
          rem.customIntervalDays,
          rem.recurrenceEndDate
        );
        if (nextDate) {
          await updateItem(state.user.uid, 'reminders', rem.id, {
            date: nextDate,
            scheduledAt: `${nextDate}T${rem.time || '09:00'}`,
            snoozedUntil: '',
            lastCompletedAt: new Date().toISOString()
          });
        } else {
          await updateItem(state.user.uid, 'reminders', rem.id, {
            status: 'completed',
            snoozedUntil: '',
            completedAt: new Date().toISOString()
          });
        }
        closeModal();
        showToast('Reminder completed', 'success');
        await refreshData();
      });
    }
  });
}

function openTimerCompleteModal(timer) {
  startAlarmLoop(timer.tone || 'chime', 60000);
  showToast(`Timer finished: ${timer.label || 'Timer'}`, 'info', 6000);
  showBrowserNotification(
    `VYRA TRACK Timer: ${timer.label || 'Timer'}`,
    'Your countdown timer has finished.',
    '#/calendar'
  );

  openModal({
    title: 'Timer Complete',
    maxWidth: '420px',
    bodyHtml: `
      <div style="text-align: center; padding: 10px 0 12px;">
        <div class="stat-icon-pill" style="width: 48px; height: 48px; margin: 0 auto 12px; border-radius: 50%;">
          ${icon('clock', 22)}
        </div>
        <div class="mono text-accent" style="font-size: var(--text-2xl); font-weight: 700; margin-bottom: 6px;">00:00</div>
        <h3 style="font-size: var(--text-lg); font-weight: 600;">${escapeHtml(timer.label || 'Timer')}</h3>
      </div>
    `,
    footerHtml: `
      <button type="button" class="btn btn-secondary btn-sm" id="timer-plus-5">+5 min</button>
      <button type="button" class="btn btn-primary btn-sm" id="timer-dismiss-btn">${icon('check', 14)} Dismiss</button>
    `,
    onMount: (el) => {
      el.querySelector('#timer-dismiss-btn')?.addEventListener('click', () => {
        stopAlarmLoop();
        closeModal();
      });
      el.querySelector('#timer-plus-5')?.addEventListener('click', () => {
        stopAlarmLoop();
        closeModal();
        startTimer({ minutes: 5, seconds: 0, label: timer.label, tone: timer.tone });
        showToast('Timer restarted for 5 minutes', 'info');
      });
    }
  });
}

onTimerComplete((timer) => {
  openTimerCompleteModal(timer);
});

subscribeTimer((ts) => {
  const existing = document.getElementById('vyra-floating-timer');
  const showOverlay = Boolean(state.user && state.preferences?.floatingOverlayEnabled && (ts.running || ts.paused));
  if (!showOverlay) {
    if (existing) existing.remove();
    return;
  }
  let pill = existing;
  if (!pill) {
    pill = document.createElement('a');
    pill.id = 'vyra-floating-timer';
    pill.href = '#/calendar';
    pill.className = 'badge badge-gold mono';
    pill.style.cssText = 'position: fixed; right: 16px; bottom: calc(var(--mobile-nav-height) + env(safe-area-inset-bottom, 0px) + 14px); z-index: 35; padding: 8px 14px; font-size: 13px; font-weight: 700; box-shadow: var(--shadow-md); text-decoration: none; gap: 8px;';
    document.body.appendChild(pill);
  }
  pill.innerHTML = `${icon('clock', 14)} <span>${escapeHtml(ts.label || 'Timer')}: ${escapeHtml(formatTimerMs(ts.remainingMs))}</span>`;
});

function startReminderScheduler() {
  if (state.reminderTimerId) clearInterval(state.reminderTimerId);
  let isChecking = false;
  let lastCheckedDateKey = toLocalDateKey();
  const runCheck = async () => {
    if (!state.user || isChecking) return;
    isChecking = true;
    try {
      const currentDateKey = toLocalDateKey();
      if (currentDateKey !== lastCheckedDateKey) {
        lastCheckedDateKey = currentDateKey;
        renderCurrentView();
      }
      if (state.data.reminders.length) {
        await checkAndDeliverDueReminders(
          state.user.uid,
          state.data.reminders,
          state.preferences,
          async (rem) => {
            showToast(`Alarm: ${rem.title}`, 'info', 5000);
            state.notifications = await fetchNotifications(state.user.uid);
            renderCurrentView();
            openRingingAlarmModal(rem);
          }
        );
      }
      await checkAndDeliverDailyIstNotifications(
        state.user.uid,
        state.preferences,
        async (slot) => {
          showToast(`${slot.title}: ${slot.body}`, 'info', 5000);
          state.notifications = await fetchNotifications(state.user.uid);
          renderCurrentView();
        }
      );
    } finally {
      isChecking = false;
    }
  };
  runCheck();
  state.reminderTimerId = setInterval(runCheck, 1000);
}

window.addEventListener('hashchange', () => {
  if (state.user) renderCurrentView();
});

subscribeToAuth(async (user) => {
  if (state.reminderTimerId) {
    clearInterval(state.reminderTimerId);
    state.reminderTimerId = null;
  }

  state.user = user;
  if (!user) {
    stopAlarmLoop();
    state.profile = null;
    state.preferences = null;
    state.data = { tasks: [], events: [], reminders: [], dailyRecords: [] };
    state.notifications = [];
    state.notifDrawerOpen = false;
    state.mobileMenuOpen = false;
    renderCurrentView();
    return;
  }

  try {
    await ensureUserInitialized(user);
    const [profile, prefs] = await Promise.all([
      getUserProfile(user.uid),
      getUserPreferences(user.uid)
    ]);
    state.profile = profile;
    state.preferences = prefs;
    applyTheme(prefs.theme);
    nativeUpdateSettings(prefs);
    nativeScheduleDailyMotivation({
      enabled: prefs.dailyMotivationalNotifsEnabled !== false && prefs.notificationsEnabled !== false,
      timezone: prefs.timezone || 'Asia/Kolkata'
    });
    syncDailyNotifsPreferenceToSw(prefs.dailyMotivationalNotifsEnabled !== false && prefs.notificationsEnabled !== false);
    await loadAllUserData(user.uid);
    renderCurrentView();
    startReminderScheduler();
  } catch (err) {
    showToast(err.message || 'Failed to load account data', 'danger');
    renderAuthView(appRoot);
  }
});
