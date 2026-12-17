// Application Bootstrap, Router, Auth Gate, Theme Sync & Reminder Scheduler
import {
  subscribeToAuth,
  CURRENT_TERMS_VERSION
} from './services/auth.js';
import {
  ensureUserInitialized,
  getUserProfile,
  getUserPreferences,
  listCollection,
  updateItem,
  setItemWithId,
  runTaskSystemMigration,
  expirePastSameDayTasksBatch,
  syncUnlockedAchievements
} from './services/db.js';
import {
  fetchNotifications,
  checkAndDeliverDueReminders,
  addInAppNotification,
  markNotificationRead,
  markAllNotificationsRead,
  clearAllNotifications,
  showBrowserNotification
} from './services/notifications.js';
import {
  checkAndDeliverDailyIstNotifications,
  syncDailyNotifsPreferenceToSw
} from './services/daily-notifications.js';
import {
  initFocusTimer,
  subscribeFocusTimer,
  startFocusSession,
  formatFocusSec
} from './services/focus-timer.js';
import {
  nativeScheduleTaskReminder,
  nativeCancelTaskReminder,
  nativeScheduleDailyMotivation,
  nativeUpdateSettings
} from './services/native-bridge.js';
import { combineDateAndTime, getIstDateTimeParts } from './utils/dates.js';
import { getFixedTaskCycleDateKey, computeFixedTaskProgress, findExpirableSameDayTasks } from './utils/fixed-tasks.js';
import { computeFixedTaskStreak, computeAchievements } from './utils/motivation.js';
import {
  getEscalationStepForMissedTask,
  formatOverdueDuration,
  MISSED_WARNING_MESSAGES
} from './utils/accountability.js';
import { escapeHtml } from './utils/validators.js';
import { icon } from './utils/icons.js';
import { openModal, closeModal } from './components/modal.js';
import { renderAppShell, NAV_SECTIONS } from './components/layout.js';
import { showToast } from './components/toast.js';

import { renderAuthView } from './views/auth-view.js';
import { renderTermsView } from './views/terms-view.js';
import { renderDashboardView } from './views/dashboard-view.js';
import { renderTasksView } from './views/tasks-view.js';
import { renderFocusView } from './views/focus-view.js';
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
    fixedTasks: [],
    fixedTaskLogs: [],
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
  const [tasks, fixedTasks, fixedTaskLogs, achievements, events, reminders, dailyRecords, notifications] =
    await Promise.all([
      listCollection(uid, 'tasks', 'createdAt', 'desc', 400),
      listCollection(uid, 'fixedTasks', 'createdAt', 'asc', 200),
      listCollection(uid, 'fixedTaskLogs', 'date', 'desc', 120),
      listCollection(uid, 'achievements', 'unlockedAt', 'desc', 50),
      listCollection(uid, 'events', 'date', 'asc', 400),
      listCollection(uid, 'reminders', 'date', 'asc', 300),
      listCollection(uid, 'dailyRecords', 'date', 'desc', 200),
      fetchNotifications(uid)
    ]);

  state.data = { tasks, fixedTasks, fixedTaskLogs, achievements, events, reminders, dailyRecords };
  state.notifications = notifications;

  // Non-destructive v2 task-system migration & 12:30 AM Same Day Plan expiration
  try {
    await runTaskSystemMigration(uid, state.profile, state.data);
    const cycleKey = getFixedTaskCycleDateKey();
    const expirable = findExpirableSameDayTasks(tasks, cycleKey);
    if (expirable.length > 0) {
      await expirePastSameDayTasksBatch(uid, expirable);
      const expIds = new Set(expirable.map((t) => t.id));
      for (const t of tasks) {
        if (expIds.has(t.id)) {
          t.originalDueDate = t.originalDueDate || t.dueDate || '';
          t.status = 'expired';
        }
      }
    }
    const streak = computeFixedTaskStreak({
      tasks,
      fixedTasks,
      fixedTaskLogs,
      cycleDateKey: cycleKey,
      savedLongestStreak: state.profile?.longestStreak || 0
    });
    const computedAch = computeAchievements({
      tasks,
      fixedTasks,
      fixedTaskLogs,
      savedAchievements: achievements,
      streak,
      todayKey: cycleKey
    });
    const newlyUnlocked = await syncUnlockedAchievements(uid, computedAch, achievements);
    if (newlyUnlocked.length > 0) {
      newlyUnlocked.forEach((a) => {
        achievements.unshift({ ...a, unlockedAt: new Date().toISOString() });
        showToast(`Achievement Unlocked: ${a.title}!`, 'success');
      });
    }
  } catch (err) {
    console.warn('Task cycle sync error:', err?.message || err);
  }

  const leadMins = Number(state.preferences?.reminderLeadMinutes) || 0;
  for (const t of tasks) {
    if (t.status !== 'completed' && t.status !== 'cancelled' && t.status !== 'expired' && t.dueDate && t.reminderTime) {
      nativeScheduleTaskReminder(t, leadMins);
    } else {
      nativeCancelTaskReminder(t.id);
    }
  }

  const fixedCycle = computeFixedTaskProgress({ fixedTasks, fixedTaskLogs });
  for (const ft of fixedTasks) {
    if (ft.enabled !== false && ft.reminderTime && !fixedCycle.completedSet.has(ft.id)) {
      nativeScheduleTaskReminder({
        id: `fixed_${ft.id}`,
        title: `Fixed Task: ${ft.title}`,
        description: ft.description || 'Daily Fixed Task reminder',
        dueDate: fixedCycle.cycleDateKey,
        reminderTime: ft.reminderTime,
        status: 'not_started'
      }, leadMins);
    } else {
      nativeCancelTaskReminder(`fixed_${ft.id}`);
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
    case 'focus': renderFocusView(pageEl, ctx); break;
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

function openFocusCompleteModal({ mode, record }) {
  const title = mode === 'focus' ? 'Focus Session Complete' : mode === 'short_break' ? 'Short Break Complete' : 'Long Break Complete';
  const sub = mode === 'focus'
    ? `Focused ${Math.round((record?.actualFocusedSec || 0) / 60)}m on ${record?.taskTitle || 'General Focus'}.`
    : 'Break finished. Ready for your next focus block.';
  showToast(title, 'success', 5000);
  showBrowserNotification(`VYRA TRACK — ${title}`, sub, '#/focus');

  openModal({
    title,
    maxWidth: '420px',
    bodyHtml: `
      <div style="text-align: center; padding: 10px 0 12px;">
        <div class="stat-icon-pill" style="width: 48px; height: 48px; margin: 0 auto 12px; border-radius: 50%; background: var(--blue-soft-bg); color: var(--blue-soft);">
          ${icon('target', 22)}
        </div>
        <h3 style="font-size: var(--text-lg); font-weight: 600; margin-bottom: 6px;">${escapeHtml(title)}</h3>
        <p class="text-secondary" style="font-size: var(--text-sm);">${escapeHtml(sub)}</p>
      </div>
    `,
    footerHtml: `
      ${mode === 'focus' ? `<button type="button" class="btn btn-secondary btn-sm" id="focus-take-break">Take 5m Break</button>` : ''}
      <button type="button" class="btn btn-primary btn-sm" id="focus-done-close">${icon('check', 14)} Done</button>
    `,
    onMount: (el) => {
      el.querySelector('#focus-done-close')?.addEventListener('click', closeModal);
      el.querySelector('#focus-take-break')?.addEventListener('click', () => {
        closeModal();
        startFocusSession({ mode: 'short_break', minutes: 5 });
      });
    }
  });
}

initFocusTimer(({ mode, record }) => {
  openFocusCompleteModal({ mode, record });
});

subscribeFocusTimer((fs) => {
  const existing = document.getElementById('vyra-floating-timer');
  const showOverlay = Boolean(state.user && (fs.status === 'running' || fs.status === 'paused'));
  if (!showOverlay) {
    if (existing) existing.remove();
    return;
  }
  let pill = existing;
  if (!pill) {
    pill = document.createElement('a');
    pill.id = 'vyra-floating-timer';
    pill.href = '#/focus';
    pill.className = 'badge mono';
    pill.style.cssText = 'position: fixed; right: 16px; bottom: calc(var(--mobile-nav-height) + env(safe-area-inset-bottom, 0px) + 14px); z-index: 35; padding: 8px 14px; font-size: 13px; font-weight: 700; box-shadow: var(--shadow-md); text-decoration: none; gap: 8px; background: var(--blue-soft-bg); border-color: var(--blue-secondary); color: var(--blue-soft);';
    document.body.appendChild(pill);
  }
  pill.innerHTML = `${icon('target', 14)} <span>${escapeHtml(fs.mode === 'focus' ? 'Focus' : 'Break')}: ${escapeHtml(formatFocusSec(fs.remainingSec))}</span>`;
});

async function closePreviousIstDayAccountability(prevDateKey) {
  if (!state.user || !prevDateKey) return;
  const tasks = state.data.tasks || [];
  const dayTasks = tasks.filter((t) => t.dueDate === prevDateKey && t.status !== 'cancelled');
  const completedCount = dayTasks.filter((t) => t.status === 'completed').length;
  const completedLateCount = dayTasks.filter((t) => t.status === 'completed' && t.completedLate).length;
  const incompleteCount = dayTasks.filter((t) => t.status !== 'completed').length;

  await setItemWithId(state.user.uid, 'dailyRecords', prevDateKey, {
    date: prevDateKey,
    completedTasksCount: completedCount,
    incompleteTasksCount: incompleteCount,
    missedTasksCount: incompleteCount,
    completedLateCount,
    closedAtIso: new Date().toISOString()
  }).catch(() => {});
}

function startReminderScheduler() {
  if (state.reminderTimerId) clearInterval(state.reminderTimerId);
  let isChecking = false;
  let lastIstDateKey = getIstDateTimeParts().dateKey;
  let lastFixedCycleKey = getFixedTaskCycleDateKey();

  const runCheck = async () => {
    if (!state.user || isChecking) return;
    isChecking = true;
    try {
      const currentIstDateKey = getIstDateTimeParts().dateKey;
      if (currentIstDateKey !== lastIstDateKey) {
        const prevKey = lastIstDateKey;
        lastIstDateKey = currentIstDateKey;
        await closePreviousIstDayAccountability(prevKey);
        await refreshData();
      }

      const currentFixedCycleKey = getFixedTaskCycleDateKey();
      if (currentFixedCycleKey !== lastFixedCycleKey) {
        lastFixedCycleKey = currentFixedCycleKey;
        await refreshData();
      }

      if (state.data.reminders.length) {
        await checkAndDeliverDueReminders(
          state.user.uid,
          state.data.reminders,
          state.preferences,
          async (rem) => {
            showToast(`Reminder: ${rem.title}`, 'info', 5000);
            state.notifications = await fetchNotifications(state.user.uid);
            renderCurrentView();
          }
        );
      }

      if (state.preferences?.taskRemindersEnabled !== false) {
        const now = new Date();
        for (const task of state.data.tasks || []) {
          const esc = getEscalationStepForMissedTask(task, now);
          if (!esc) continue;
          const sentKeys = Array.isArray(task.sentEscalationKeys) ? task.sentEscalationKeys : [];
          const nextKeys = [...sentKeys, esc.key].slice(-30);
          task.sentEscalationKeys = nextKeys;
          updateItem(state.user.uid, 'tasks', task.id, { sentEscalationKeys: nextKeys }).catch(() => {});

          const warnMsg = MISSED_WARNING_MESSAGES[esc.stepIndex % MISSED_WARNING_MESSAGES.length];
          const body = `${warnMsg} (${formatOverdueDuration(esc.overdueMs)})`;
          addInAppNotification(state.user.uid, {
            title: `TASK NOT COMPLETED: ${task.title}`,
            body,
            category: 'missed_task',
            route: '#/tasks'
          }).catch(() => {});
          if (state.preferences?.browserNotificationsEnabled !== false) {
            showBrowserNotification(`TASK NOT COMPLETED: ${task.title}`, body, '#/tasks').catch(() => {});
          }
          showToast(`Missed task: ${task.title} — ${warnMsg}`, 'danger', 5000);
        }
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
  state.reminderTimerId = setInterval(runCheck, 10000);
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
    state.profile = null;
    state.preferences = null;
    state.data = { tasks: [], fixedTasks: [], fixedTaskLogs: [], events: [], reminders: [], dailyRecords: [] };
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
