// Strict Missed-Task Reminder & Accountability Engine (7:00 AM – 12:00 AM IST)
import { getIstDateTimeParts } from './dates.js';

export const MISSED_WARNING_MESSAGES = [
  'Your task deadline has passed.',
  'This task is still incomplete.',
  'You have missed your scheduled task.',
  'Your daily productivity target is at risk.',
  'You still have pending tasks.'
];

export function isWithinDailyScheduleIst(date = new Date()) {
  const ist = getIstDateTimeParts(date);
  return ist.hour >= 7 && ist.hour <= 23;
}

/**
 * Parses task dueDate (YYYY-MM-DD) + reminderTime (HH:mm, default 23:59) in Asia/Kolkata (+05:30).
 */
export function getTaskDeadlineMs(task) {
  if (!task?.dueDate || !/^\d{4}-\d{2}-\d{2}$/.test(task.dueDate)) return null;
  const timeStr = task.reminderTime && /^\d{2}:\d{2}$/.test(task.reminderTime)
    ? task.reminderTime
    : '23:59';
  const iso = `${task.dueDate}T${timeStr}:00+05:30`;
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? null : ms;
}

export function formatOverdueDuration(overdueMs) {
  const totalMin = Math.max(1, Math.floor(overdueMs / 60000));
  if (totalMin < 60) return `${totalMin}m overdue`;
  const hrs = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  if (hrs < 24) return mins > 0 ? `${hrs}h ${mins}m overdue` : `${hrs}h overdue`;
  const days = Math.floor(hrs / 24);
  const remHrs = hrs % 24;
  return remHrs > 0 ? `${days}d ${remHrs}h overdue` : `${days}d overdue`;
}

export function classifyTaskAccountability(task, now = new Date()) {
  if (!task) return { status: 'pending', overdueMs: 0, deadlineMs: null };
  const nowMs = now instanceof Date ? now.getTime() : Number(now);
  const todayIst = getIstDateTimeParts(new Date(nowMs)).dateKey;

  if (task.status === 'completed') {
    return {
      status: task.completedLate ? 'completed_late' : 'completed',
      overdueMs: 0,
      deadlineMs: getTaskDeadlineMs(task)
    };
  }
  if (task.status === 'cancelled') {
    return { status: 'pending', overdueMs: 0, deadlineMs: null };
  }

  const deadlineMs = getTaskDeadlineMs(task);
  if (deadlineMs !== null && nowMs >= deadlineMs) {
    return {
      status: 'missed',
      overdueMs: nowMs - deadlineMs,
      deadlineMs
    };
  }

  if (task.dueDate && task.dueDate < todayIst) {
    const fallbackMs = deadlineMs || Date.parse(`${task.dueDate}T23:59:00+05:30`);
    return {
      status: 'overdue',
      overdueMs: Math.max(0, nowMs - fallbackMs),
      deadlineMs: fallbackMs
    };
  }

  if (deadlineMs !== null && deadlineMs - nowMs > 0 && deadlineMs - nowMs <= 60 * 60 * 1000) {
    return {
      status: 'approaching_deadline',
      overdueMs: 0,
      deadlineMs
    };
  }

  if ((Number(task.postponeCount) || 0) > 0 && task.dueDate >= todayIst) {
    return {
      status: 'rescheduled',
      overdueMs: 0,
      deadlineMs
    };
  }

  if (task.dueDate && task.dueDate > todayIst) {
    return { status: 'upcoming', overdueMs: 0, deadlineMs };
  }

  return { status: 'pending', overdueMs: 0, deadlineMs };
}

/**
 * Escalation schedule after missed deadline (only within 7:00 AM – 12:00 AM IST):
 * Step 0: 0m (immediately)
 * Step 1: +15m
 * Step 2: +45m (30m after step 1)
 * Step 3: +105m (60m after step 2)
 * Step k >= 4: +105m + (k - 3) * 60m until midnight IST
 * Returns only the latest due step (reconciling past steps without flooding).
 */
export function getEscalationStepForMissedTask(task, now = new Date()) {
  if (!task || task.status === 'completed' || task.status === 'cancelled') return null;
  if (task.remindersDismissed === true) return null;
  if (!isWithinDailyScheduleIst(now)) return null;

  const deadlineMs = getTaskDeadlineMs(task);
  if (deadlineMs === null) return null;

  const nowMs = now instanceof Date ? now.getTime() : Number(now);
  if (nowMs < deadlineMs) return null;

  const overdueMin = Math.floor((nowMs - deadlineMs) / 60000);
  const istToday = getIstDateTimeParts(new Date(nowMs)).dateKey;

  let stepIndex = 0;
  let offsetMinutes = 0;
  if (overdueMin >= 105) {
    const extraHours = Math.floor((overdueMin - 105) / 60);
    stepIndex = 3 + extraHours;
    offsetMinutes = 105 + extraHours * 60;
  } else if (overdueMin >= 45) {
    stepIndex = 2;
    offsetMinutes = 45;
  } else if (overdueMin >= 15) {
    stepIndex = 1;
    offsetMinutes = 15;
  }

  const key = `${task.id}_${istToday}_step${stepIndex}`;
  const sent = Array.isArray(task.sentEscalationKeys) ? task.sentEscalationKeys : [];
  if (sent.includes(key)) return null;

  return {
    stepIndex,
    offsetMinutes,
    overdueMs: nowMs - deadlineMs,
    key
  };
}
