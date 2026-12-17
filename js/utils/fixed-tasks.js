// Daily Fixed Tasks — 12:30 AM Local Reset Cycle & Progress Engine
import { toLocalDateKey, addDays } from './dates.js';

/**
 * Returns the active Daily Fixed Tasks cycle date key (YYYY-MM-DD).
 * Automatic daily reset occurs at 12:30 AM (00:30) local time:
 * - 00:00 to 00:29 local time still belongs to yesterday's cycle.
 * - 00:30 onwards belongs to today's cycle.
 */
export function getFixedTaskCycleDateKey(now = new Date()) {
  const d = now instanceof Date ? now : new Date(now);
  if (Number.isNaN(d.getTime())) return '';
  const todayKey = toLocalDateKey(d);
  if (d.getHours() === 0 && d.getMinutes() < 30) {
    return addDays(todayKey, -1);
  }
  return todayKey;
}

export function toggleFixedTaskInList(completedIds = [], taskId, isCompleting) {
  const set = new Set(Array.isArray(completedIds) ? completedIds : []);
  if (isCompleting) {
    set.add(taskId);
  } else {
    set.delete(taskId);
  }
  return Array.from(set);
}

export function computeFixedTaskProgress({
  fixedTasks = [],
  fixedTaskLogs = [],
  cycleDateKey = getFixedTaskCycleDateKey()
} = {}) {
  const enabledTasks = fixedTasks.filter((t) => t && t.enabled !== false);
  const enabledIds = new Set(enabledTasks.map((t) => t.id));
  const log = fixedTaskLogs.find((l) => l && (l.id === cycleDateKey || l.date === cycleDateKey));
  const rawCompleted = Array.isArray(log?.completedIds) ? log.completedIds : [];
  const completedSet = new Set(rawCompleted.filter((id) => enabledIds.has(id)));
  const completedIds = Array.from(completedSet);
  const total = enabledTasks.length;
  const completedCount = completedSet.size;
  const pct = total > 0 ? Math.round((completedCount / total) * 100) : 0;

  return {
    cycleDateKey,
    total,
    completedCount,
    pct,
    completedIds,
    completedSet,
    isAllDone: total > 0 && completedCount === total
  };
}

/**
 * Computes progress for the Same Day Plan (one-time tasks for the active cycle date).
 */
export function computeSameDayPlanProgress({
  tasks = [],
  cycleDateKey = getFixedTaskCycleDateKey()
} = {}) {
  const planTasks = tasks.filter(
    (t) => t && t.dueDate === cycleDateKey && t.status !== 'cancelled' && t.status !== 'expired'
  );
  const completed = planTasks.filter((t) => t.status === 'completed');
  const pending = planTasks.filter((t) => t.status !== 'completed');
  const total = planTasks.length;
  const completedCount = completed.length;
  const pct = total > 0 ? Math.round((completedCount / total) * 100) : 0;

  return {
    cycleDateKey,
    tasks: planTasks,
    pending,
    completed,
    total,
    completedCount,
    pct,
    isAllDone: total > 0 && completedCount === total
  };
}

/**
 * Computes all three independent/combined task meters safely without division-by-zero.
 */
export function computeTaskMeters({
  fixedTasks = [],
  fixedTaskLogs = [],
  tasks = [],
  cycleDateKey = getFixedTaskCycleDateKey()
} = {}) {
  const fixed = computeFixedTaskProgress({ fixedTasks, fixedTaskLogs, cycleDateKey });
  const sameDay = computeSameDayPlanProgress({ tasks, cycleDateKey });
  const overallTotal = fixed.total + sameDay.total;
  const overallDone = fixed.completedCount + sameDay.completedCount;
  const overallPct = overallTotal > 0 ? Math.round((overallDone / overallTotal) * 100) : 0;

  return {
    cycleDateKey,
    fixed,
    sameDay,
    overall: {
      total: overallTotal,
      completedCount: overallDone,
      pct: overallPct,
      isPerfectDay: fixed.isAllDone && (sameDay.total === 0 || sameDay.isAllDone)
    }
  };
}

/**
 * Finds unfinished Same Day Plan tasks from previous cycle dates (before 12:30 AM reset)
 * that should be marked expired while preserving their historical record.
 */
export function findExpirableSameDayTasks(tasks = [], cycleDateKey = getFixedTaskCycleDateKey()) {
  if (!cycleDateKey) return [];
  return tasks.filter(
    (t) =>
      t &&
      t.dueDate &&
      t.dueDate < cycleDateKey &&
      (t.status === 'not_started' || t.status === 'in_progress')
  );
}
