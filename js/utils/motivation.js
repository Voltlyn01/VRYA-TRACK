// Motivational Messages & Real-Data Personal Achievements
import { toLocalDateKey, addDays } from './dates.js';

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

export function computeAchievements({ tasks = [], todayKey = toLocalDateKey() } = {}) {
  const completed = tasks.filter((t) => t.status === 'completed');
  const totalCompleted = completed.length;

  const dailyTasks = tasks.filter((t) => t.dueDate === todayKey && t.status !== 'cancelled');
  const dailyDone = dailyTasks.filter((t) => t.status === 'completed').length;
  const dailyComplete = dailyTasks.length > 0 && dailyDone === dailyTasks.length;

  // Count distinct active days in the last 7 days
  const last7Keys = new Set();
  for (let i = 0; i < 7; i++) {
    const dk = addDays(todayKey, -i);
    if (completed.some((t) => (t.completedDate || t.dueDate) === dk)) {
      last7Keys.add(dk);
    }
  }

  // Personal best single-day completions
  const dayCounts = {};
  for (const t of completed) {
    const dk = t.completedDate || t.dueDate;
    if (dk) dayCounts[dk] = (dayCounts[dk] || 0) + 1;
  }
  const bestDayCount = Object.values(dayCounts).reduce((m, v) => Math.max(m, v), 0);

  return [
    {
      id: 'first_task',
      title: 'First Step',
      description: 'Complete your first task',
      icon: 'check',
      unlocked: totalCompleted >= 1,
      current: Math.min(totalCompleted, 1),
      target: 1
    },
    {
      id: 'daily_finisher',
      title: 'Daily Finisher',
      description: 'Complete 100% of today’s tasks',
      icon: 'flame',
      unlocked: dailyComplete,
      current: dailyTasks.length > 0 ? dailyDone : 0,
      target: Math.max(dailyTasks.length, 1)
    },
    {
      id: 'momentum_10',
      title: 'Momentum Builder',
      description: 'Complete 10 tasks',
      icon: 'bar-chart-2',
      unlocked: totalCompleted >= 10,
      current: Math.min(totalCompleted, 10),
      target: 10
    },
    {
      id: 'weekly_consistency',
      title: 'Weekly Consistency',
      description: 'Complete tasks on 5 days this week',
      icon: 'calendar',
      unlocked: last7Keys.size >= 5,
      current: Math.min(last7Keys.size, 5),
      target: 5
    },
    {
      id: 'personal_best',
      title: 'Personal Best',
      description: 'Complete 5 tasks in a single day',
      icon: 'award',
      unlocked: bestDayCount >= 5,
      current: Math.min(bestDayCount, 5),
      target: 5
    },
    {
      id: 'century_club',
      title: 'Century Club',
      description: 'Complete 100 tasks',
      icon: 'target',
      unlocked: totalCompleted >= 100,
      current: Math.min(totalCompleted, 100),
      target: 100
    }
  ];
}
