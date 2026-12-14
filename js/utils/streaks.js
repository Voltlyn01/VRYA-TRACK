// Pure Streak & Consistency Calculation Engine
import { addDays, toLocalDateKey } from './dates.js';

export function calculateStreaks({
  habitLogs = [],
  goals = [],
  tasks = [],
  qualifyingHabitIds = null,
  includeDailyGoals = true,
  includeTasks = false,
  todayKey = toLocalDateKey()
}) {
  const activeDatesSet = new Set();

  for (const log of habitLogs) {
    if (!log || !log.date || log.completed === false) continue;
    if (Array.isArray(qualifyingHabitIds) && qualifyingHabitIds.length > 0) {
      if (!qualifyingHabitIds.includes(log.habitId)) continue;
    }
    activeDatesSet.add(log.date);
  }

  if (includeDailyGoals) {
    for (const g of goals) {
      if (g.level === 'daily' && g.completed && g.date) {
        activeDatesSet.add(g.date);
      }
    }
  }

  if (includeTasks) {
    for (const t of tasks) {
      if (t.status === 'completed') {
        const dk = t.completedDate || t.dueDate;
        if (dk) activeDatesSet.add(dk);
      }
    }
  }

  const sortedDates = Array.from(activeDatesSet).sort();
  const totalActiveDays = sortedDates.length;

  let longestStreak = 0;
  let running = 0;
  let prevDate = null;

  for (const dateKey of sortedDates) {
    if (prevDate && addDays(prevDate, 1) === dateKey) {
      running += 1;
    } else {
      running = 1;
    }
    if (running > longestStreak) longestStreak = running;
    prevDate = dateKey;
  }

  let currentStreak = 0;
  let cursor = activeDatesSet.has(todayKey) ? todayKey : addDays(todayKey, -1);
  if (activeDatesSet.has(cursor)) {
    while (activeDatesSet.has(cursor)) {
      currentStreak += 1;
      cursor = addDays(cursor, -1);
    }
  }

  let weeklyActive = 0;
  for (let i = 0; i < 7; i++) {
    if (activeDatesSet.has(addDays(todayKey, -i))) weeklyActive += 1;
  }
  const weeklyConsistency = Math.round((weeklyActive / 7) * 100);

  let monthlyActive = 0;
  for (let i = 0; i < 30; i++) {
    if (activeDatesSet.has(addDays(todayKey, -i))) monthlyActive += 1;
  }
  const monthlyConsistency = Math.round((monthlyActive / 30) * 100);

  const milestones = [
    { days: 3, label: '3-Day Spark', achieved: longestStreak >= 3 },
    { days: 7, label: '7-Day Rhythm', achieved: longestStreak >= 7 },
    { days: 14, label: '14-Day Momentum', achieved: longestStreak >= 14 },
    { days: 30, label: '30-Day Discipline', achieved: longestStreak >= 30 },
    { days: 60, label: '60-Day Mastery', achieved: longestStreak >= 60 },
    { days: 100, label: '100-Day Century', achieved: longestStreak >= 100 }
  ];

  return {
    currentStreak,
    longestStreak,
    totalActiveDays,
    weeklyConsistency,
    monthlyConsistency,
    activeDatesSet,
    sortedDates,
    milestones
  };
}
