// Motivational Messages, Fixed-Task Streak Engine & Personal Achievements
import { toLocalDateKey, addDays, getIstDateTimeParts } from './dates.js';
import { getFixedTaskCycleDateKey, computeTaskMeters } from './fixed-tasks.js';

const DAILY_QUOTES = [
  'Discipline creates results.',
  'Your goals deserve your consistency.',
  'Progress is built one day at a time.',
  'Stay focused. Keep moving.',
  'Make today count.',
  'Small progress is still progress.',
  'Consistency beats perfection.',
  'Every completed task is a step forward.'
];

const LAST_QUOTE_IDX_KEY = 'vyra_last_quote_idx';

export function getMotivationalMessage({ dailyTotal = 0, dailyDone = 0, overdueCount = 0, rotate = false } = {}) {
  if (!rotate && dailyTotal > 0 && dailyDone === dailyTotal) {
    return 'All daily tasks complete — great focus and follow-through today.';
  }
  if (!rotate && overdueCount >= 3 && dailyDone === 0) {
    return 'Welcome back. Pick one small task to build momentum today.';
  }

  let lastIdx = -1;
  try {
    lastIdx = Number(localStorage.getItem(LAST_QUOTE_IDX_KEY) ?? -1);
  } catch {
    lastIdx = -1;
  }

  const nextIdx = (lastIdx + 1) % DAILY_QUOTES.length;
  try {
    localStorage.setItem(LAST_QUOTE_IDX_KEY, String(nextIdx));
  } catch {
    // ignore storage errors
  }
  return DAILY_QUOTES[nextIdx];
}

export function getTaskCompletionEncouragement(task, allDailyDone) {
  if (allDailyDone) {
    return 'Daily checklist complete. Take a moment to appreciate your consistency.';
  }
  if (task?.priority === 'high') {
    return 'High-priority task cleared. Strong momentum.';
  }
  return null;
}

export function computeFixedTaskStreak({
  tasks = [],
  fixedTasks = [],
  fixedTaskLogs = [],
  cycleDateKey = getFixedTaskCycleDateKey(),
  savedLongestStreak = 0
} = {}) {
  const enabledFixed = fixedTasks.filter((t) => t && t.enabled !== false);
  const enabledIds = new Set(enabledFixed.map((t) => t.id));
  const successfulDates = new Set();

  // Completing any one Fixed Task on a day counts +1 streak for that day
  for (const log of fixedTaskLogs) {
    if (!log) continue;
    const dk = log.date || log.id;
    if (!dk || !/^\d{4}-\d{2}-\d{2}$/.test(dk)) continue;
    if (dk === cycleDateKey) {
      const doneCount = (Array.isArray(log.completedIds) ? log.completedIds : [])
        .filter((id) => enabledIds.has(id)).length;
      if (doneCount >= 1) {
        successfulDates.add(dk);
      }
    } else {
      const doneCnt = Array.isArray(log.completedIds)
        ? log.completedIds.length
        : Number(log.completedCount || 0);
      if (doneCnt >= 1 || log.success === true) {
        successfulDates.add(dk);
      }
    }
  }

  // Completing any one Same Day / Daily Task on a day also counts +1 streak for that day
  for (const t of tasks) {
    if (!t || t.status !== 'completed') continue;
    const dk = t.completedDate || t.dueDate;
    if (dk && /^\d{4}-\d{2}-\d{2}$/.test(dk)) {
      successfulDates.add(dk);
    }
  }

  const sortedDates = Array.from(successfulDates).sort();
  let longestStreak = 0;
  let run = 0;
  for (let i = 0; i < sortedDates.length; i++) {
    if (i === 0) {
      run = 1;
    } else {
      run = sortedDates[i] === addDays(sortedDates[i - 1], 1) ? run + 1 : 1;
    }
    if (run > longestStreak) longestStreak = run;
  }
  longestStreak = Math.max(longestStreak, Number(savedLongestStreak) || 0);

  let currentStreak = 0;
  const prevDay = addDays(cycleDateKey, -1);
  let cursor = successfulDates.has(cycleDateKey)
    ? cycleDateKey
    : successfulDates.has(prevDay)
      ? prevDay
      : null;
  while (cursor && successfulDates.has(cursor)) {
    currentStreak++;
    cursor = addDays(cursor, -1);
  }

  let activeLast7 = 0;
  for (let i = 0; i < 7; i++) {
    if (successfulDates.has(addDays(cycleDateKey, -i))) activeLast7++;
  }
  let activeLast30 = 0;
  for (let i = 0; i < 30; i++) {
    if (successfulDates.has(addDays(cycleDateKey, -i))) activeLast30++;
  }

  const nextMilestone = STREAK_MILESTONES.find((m) => m > currentStreak) || 365;
  const milestonePct = Math.min(100, Math.round((currentStreak / nextMilestone) * 100));

  return {
    currentStreak,
    longestStreak,
    totalActiveDays: successfulDates.size,
    activeLast7,
    weeklyConsistency: Math.round((activeLast7 / 7) * 100),
    activeLast30,
    monthlyConsistency: Math.round((activeLast30 / 30) * 100),
    nextMilestone,
    milestonePct,
    hasActiveFixedTasks: enabledFixed.length > 0
  };
}

export function computeAchievements({
  tasks = [],
  fixedTasks = [],
  fixedTaskLogs = [],
  savedAchievements = [],
  streak = null,
  todayKey = getFixedTaskCycleDateKey()
} = {}) {
  const completedSameDay = tasks.filter((t) => t.status === 'completed');
  const fixedLogCompletions = fixedTaskLogs.reduce(
    (sum, log) => sum + (Array.isArray(log?.completedIds) ? log.completedIds.length : Number(log?.completedCount || 0)),
    0
  );
  const totalCompleted = completedSameDay.length + fixedLogCompletions;

  const computedStreak = streak || computeFixedTaskStreak({ tasks, fixedTasks, fixedTaskLogs, cycleDateKey: todayKey });
  const bestStreak = Math.max(computedStreak.currentStreak || 0, computedStreak.longestStreak || 0);

  const meters = computeTaskMeters({ fixedTasks, fixedTaskLogs, tasks, cycleDateKey: todayKey });
  const hasPerfectDay = meters.overall.isPerfectDay;

  const savedMap = new Map(
    (Array.isArray(savedAchievements) ? savedAchievements : []).map((a) => [a.id, a])
  );

  const defs = [
    {
      id: 'first_step',
      title: 'First Step',
      description: 'Complete your first task',
      icon: 'check',
      unlocked: totalCompleted >= 1,
      current: Math.min(totalCompleted, 1),
      target: 1
    },
    {
      id: 'getting_started',
      title: 'Getting Started',
      description: 'Complete 10 tasks',
      icon: 'bar-chart-2',
      unlocked: totalCompleted >= 10,
      current: Math.min(totalCompleted, 10),
      target: 10
    },
    {
      id: 'consistency_3',
      title: 'Consistency',
      description: 'Complete Fixed Tasks for 3 consecutive days',
      icon: 'flame',
      unlocked: bestStreak >= 3,
      current: Math.min(bestStreak, 3),
      target: 3
    },
    {
      id: 'one_week_strong',
      title: 'One Week Strong',
      description: 'Maintain a 7-day Fixed Task streak',
      icon: 'calendar',
      unlocked: bestStreak >= 7,
      current: Math.min(bestStreak, 7),
      target: 7
    },
    {
      id: 'two_weeks',
      title: 'Two Weeks',
      description: 'Maintain a 14-day Fixed Task streak',
      icon: 'award',
      unlocked: bestStreak >= 14,
      current: Math.min(bestStreak, 14),
      target: 14
    },
    {
      id: 'unstoppable',
      title: 'Unstoppable',
      description: 'Maintain a 30-day Fixed Task streak',
      icon: 'crown',
      unlocked: bestStreak >= 30,
      current: Math.min(bestStreak, 30),
      target: 30
    },
    {
      id: 'task_master',
      title: 'Task Master',
      description: 'Complete 100 tasks',
      icon: 'target',
      unlocked: totalCompleted >= 100,
      current: Math.min(totalCompleted, 100),
      target: 100
    },
    {
      id: 'century',
      title: 'Century',
      description: 'Complete 500 tasks',
      icon: 'crown',
      unlocked: totalCompleted >= 500,
      current: Math.min(totalCompleted, 500),
      target: 500
    },
    {
      id: 'perfect_day',
      title: 'Perfect Day',
      description: 'Complete all active Fixed Tasks and Same Day Plan tasks for one day',
      icon: 'flame',
      unlocked: hasPerfectDay,
      current: hasPerfectDay ? 1 : 0,
      target: 1
    }
  ];

  return defs.map((def) => {
    const saved = savedMap.get(def.id);
    const permanentlyUnlocked = Boolean(saved?.unlockedAt || saved?.unlocked);
    const unlocked = def.unlocked || permanentlyUnlocked;
    return {
      ...def,
      unlocked,
      current: unlocked ? def.target : def.current,
      unlockedAt: saved?.unlockedAt || null
    };
  });
}

const STREAK_MILESTONES = [3, 7, 14, 30, 60, 100, 365];

/**
 * Daily operating schedule: 7:00 AM to 12:00 AM (midnight) IST (Asia/Kolkata).
 * Completions between 00:00 AM and 06:59 AM IST return null (outside active window).
 */
export function getStreakDayKey(dateOrIso = new Date()) {
  const d = dateOrIso instanceof Date ? dateOrIso : new Date(dateOrIso);
  if (Number.isNaN(d.getTime())) return null;
  const ist = getIstDateTimeParts(d);
  if (ist.hour >= 7) return ist.dateKey;
  return null;
}

export function computeTaskStreak({
  tasks = [],
  now = null,
  todayKey = null,
  savedLongestStreak = 0
} = {}) {
  const completed = tasks.filter((t) => t.status === 'completed');
  const activeDates = new Set();

  for (const t of completed) {
    if (t.completedAtIso) {
      const sdk = getStreakDayKey(t.completedAtIso);
      if (sdk) activeDates.add(sdk);
    } else {
      const dk = t.completedDate || t.dueDate;
      if (dk && /^\d{4}-\d{2}-\d{2}$/.test(dk)) {
        activeDates.add(dk);
      }
    }
  }

  const sortedDates = Array.from(activeDates).sort();
  let longestStreak = 0;
  let run = 0;
  for (let i = 0; i < sortedDates.length; i++) {
    if (i === 0) {
      run = 1;
    } else {
      const prevNext = addDays(sortedDates[i - 1], 1);
      run = sortedDates[i] === prevNext ? run + 1 : 1;
    }
    if (run > longestStreak) longestStreak = run;
  }

  longestStreak = Math.max(longestStreak, Number(savedLongestStreak) || 0);

  const refDate = now || new Date();
  const istNow = getIstDateTimeParts(refDate);
  const resolvedTodayKey = todayKey || istNow.dateKey;
  const activeStreakDay = now
    ? (istNow.hour >= 7 ? istNow.dateKey : addDays(istNow.dateKey, -1))
    : (todayKey ? resolvedTodayKey : (istNow.hour >= 7 ? istNow.dateKey : addDays(istNow.dateKey, -1)));
  let currentStreak = 0;
  const prevStreakDay = addDays(activeStreakDay, -1);
  let cursor = activeDates.has(activeStreakDay)
    ? activeStreakDay
    : activeDates.has(prevStreakDay)
      ? prevStreakDay
      : null;

  while (cursor && activeDates.has(cursor)) {
    currentStreak++;
    cursor = addDays(cursor, -1);
  }

  let activeLast7 = 0;
  for (let i = 0; i < 7; i++) {
    if (activeDates.has(addDays(activeStreakDay, -i))) activeLast7++;
  }
  const weeklyConsistency = Math.round((activeLast7 / 7) * 100);

  const nextMilestone = STREAK_MILESTONES.find((m) => m > currentStreak) || 365;
  const milestonePct = Math.min(100, Math.round((currentStreak / nextMilestone) * 100));

  return {
    currentStreak,
    longestStreak,
    totalActiveDays: activeDates.size,
    activeLast7,
    weeklyConsistency,
    nextMilestone,
    milestonePct
  };
}
