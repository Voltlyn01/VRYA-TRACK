// Smart Task Recovery & Automatic Recommendation Engine (100% Deterministic, Zero External AI APIs)
import { toLocalDateKey, addDays, parseLocalDate } from './dates.js';

const PRIORITY_RANK = { urgent: 4, high: 3, medium: 2, low: 1 };

export function daysBetween(fromDateKey, toDateKey) {
  const a = parseLocalDate(fromDateKey);
  const b = parseLocalDate(toDateKey);
  if (!a || !b) return 0;
  return Math.round((b.getTime() - a.getTime()) / 86400000);
}

/**
 * Classifies tasks into Overdue, Missed, Delayed, At-Risk, and Carried-Forward.
 * Never classifies a task as missed merely because its start time passed; uses dueDate & status.
 */
export function classifyRecoveryTasks({
  tasks = [],
  events = [],
  now = new Date(),
  workStartHour = 7,
  workEndHour = 23 + 59 / 60
}) {
  const todayKey = toLocalDateKey(now);
  const tomorrowKey = addDays(todayKey, 1);
  const currentHour = now.getHours() + now.getMinutes() / 60;
  const remainingWorkHoursToday = Math.max(0, workEndHour - Math.max(workStartHour, currentHour));

  const todaysTasks = tasks.filter(
    (t) => t.dueDate === todayKey && t.status !== 'completed' && t.status !== 'cancelled'
  );
  const todaysEvents = events.filter((ev) => ev.date === todayKey && !ev.allDay);
  const eventBusyMinutesToday = todaysEvents.reduce((sum, ev) => {
    if (!ev.startTime || !ev.endTime) return sum + 60;
    const [sh, sm] = ev.startTime.split(':').map(Number);
    const [eh, em] = ev.endTime.split(':').map(Number);
    return sum + Math.max(15, (eh * 60 + em) - (sh * 60 + sm));
  }, 0);

  const availableMinutesToday = Math.max(0, Math.round(remainingWorkHoursToday * 60) - eventBusyMinutesToday);

  const classified = [];

  for (const t of tasks) {
    if (!t || t.status === 'completed' || t.status === 'cancelled') continue;
    const due = t.dueDate || '';
    const postpones = Number(t.postponeCount) || 0;
    const estMins = Number(t.estimatedMinutes) || 0;
    const daysOverdue = due && due < todayKey ? daysBetween(due, todayKey) : 0;

    const tags = [];
    if (daysOverdue > 0) {
      tags.push('overdue', 'missed', 'carried_forward');
    }
    if (postpones >= 2) {
      tags.push('delayed');
    }
    if (due === todayKey || due === tomorrowKey) {
      const needsMoreTimeThanLeft = estMins > 0 && due === todayKey && estMins > availableMinutesToday;
      const overloadedToday = todaysTasks.length >= 5 && (t.priority === 'high' || t.priority === 'urgent');
      if (needsMoreTimeThanLeft || overloadedToday) {
        tags.push('at_risk');
      }
    }

    if (tags.length > 0) {
      classified.push({
        task: t,
        tags,
        daysOverdue,
        postpones,
        estMins,
        originalDeadline: t.originalDueDate || t.dueDate || ''
      });
    }
  }

  return {
    todayKey,
    tomorrowKey,
    todaysTasksCount: todaysTasks.length,
    availableMinutesToday,
    classified
  };
}

/**
 * Generates context-aware, explainable recommendations for each detected task.
 */
export function generateTaskRecommendations({
  tasks = [],
  events = [],
  dismissedMap = {},
  now = new Date(),
  workStartHour = 7,
  workEndHour = 23 + 59 / 60
}) {
  const { todayKey, tomorrowKey, todaysTasksCount, availableMinutesToday, classified } =
    classifyRecoveryTasks({ tasks, events, now, workStartHour, workEndHour });

  const recommendations = [];

  for (const item of classified) {
    const { task: t, tags, daysOverdue, postpones, estMins, originalDeadline } = item;

    // Skip if user already dismissed this exact state
    const stateSignature = `${t.dueDate || ''}_${postpones}_${t.priority || 'medium'}`;
    if (dismissedMap[t.id] === stateSignature) continue;

    let actionType = 'move_tomorrow';
    let actionLabel = 'Move to Tomorrow';
    let reason = '';
    let category = 'reschedule'; // 'immediate' | 'reschedule' | 'split' | 'defer'

    if (postpones >= 3) {
      actionType = 'split_task';
      actionLabel = 'Break Into Smaller Tasks';
      category = 'split';
      reason = `You have postponed this task ${postpones} times. Breaking it into smaller steps or adjusting its scope can help you restart smoothly.`;
    } else if (daysOverdue > 0 && (t.priority === 'urgent' || t.priority === 'high')) {
      actionType = 'reschedule_today';
      actionLabel = 'Schedule for Today';
      category = 'immediate';
      reason = daysOverdue === 1
        ? `This ${t.priority}-priority task was due yesterday. Prioritize it today before lower-priority items.`
        : `This ${t.priority}-priority task is ${daysOverdue} days overdue. Consider completing it first today or adjusting the deadline.`;
    } else if (daysOverdue >= 7 && t.priority === 'low') {
      actionType = 'archive_cancel';
      actionLabel = 'Mark Cancelled';
      category = 'defer';
      reason = `This low-priority task is ${daysOverdue} days past its original deadline. If it is no longer relevant, you can cancel it to declutter your schedule.`;
    } else if (daysOverdue > 0) {
      if (todaysTasksCount >= 3 || (estMins > 0 && estMins > availableMinutesToday)) {
        actionType = 'move_tomorrow';
        actionLabel = 'Move to Tomorrow';
        category = 'reschedule';
        reason = `You missed this task ${daysOverdue === 1 ? 'yesterday' : `${daysOverdue} days ago`}. You already have ${todaysTasksCount} task(s) planned today — consider moving it to tomorrow or splitting it.`;
      } else {
        actionType = 'reschedule_today';
        actionLabel = 'Schedule for Today';
        category = 'immediate';
        reason = `You missed this task ${daysOverdue === 1 ? 'yesterday' : `${daysOverdue} days ago`}. Your schedule has room today to catch up.`;
      }
    } else if (tags.includes('at_risk')) {
      if (t.priority === 'low' || t.priority === 'medium') {
        actionType = 'increase_priority';
        actionLabel = 'Increase Priority';
        category = 'immediate';
        reason = `This task is due soon and today's schedule is busy (${todaysTasksCount} tasks). Raising its priority helps keep it on track.`;
      } else {
        actionType = 'move_tomorrow';
        actionLabel = 'Move to Tomorrow';
        category = 'defer';
        reason = `Based on your remaining working hours today (${availableMinutesToday}m free), moving or splitting this task avoids overloading today.`;
      }
    } else if (tags.includes('delayed')) {
      actionType = 'split_task';
      actionLabel = 'Break Into Smaller Tasks';
      category = 'split';
      reason = `This task has been rescheduled ${postpones} times. Splitting it into 2–3 concrete steps makes it easier to finish.`;
    }

    recommendations.push({
      taskId: t.id,
      task: t,
      tags,
      daysOverdue,
      postpones,
      estMins,
      originalDeadline,
      actionType,
      actionLabel,
      category,
      reason,
      stateSignature,
      todayKey,
      tomorrowKey
    });
  }

  // Sort by urgency: high/urgent & overdue first
  recommendations.sort((a, b) => {
    const pDiff = (PRIORITY_RANK[b.task.priority] || 2) - (PRIORITY_RANK[a.task.priority] || 2);
    if (pDiff !== 0) return pDiff;
    return b.daysOverdue - a.daysOverdue;
  });

  // Build Smart Daily Recovery Plan
  const todaysOpenTasks = tasks
    .filter((t) => t.dueDate === todayKey && t.status !== 'completed' && t.status !== 'cancelled')
    .sort((a, b) => (PRIORITY_RANK[b.priority] || 2) - (PRIORITY_RANK[a.priority] || 2));

  const dailyPlan = {
    immediateAttention: recommendations.filter((r) => r.category === 'immediate'),
    canBeRescheduled: recommendations.filter((r) => r.category === 'reschedule'),
    shouldBeSplit: recommendations.filter((r) => r.category === 'split'),
    canMoveSafely: recommendations.filter((r) => r.category === 'defer'),
    recommendedOrder: [
      ...recommendations.filter((r) => r.category === 'immediate').map((r) => r.task),
      ...todaysOpenTasks.filter((t) => !recommendations.some((r) => r.taskId === t.id && r.category === 'immediate'))
    ].slice(0, 6),
    availableMinutesToday
  };

  return { recommendations, dailyPlan };
}
