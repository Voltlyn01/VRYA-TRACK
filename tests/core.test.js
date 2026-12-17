import test from 'node:test';
import assert from 'node:assert/strict';

import {
  addDays,
  formatDisplayDate,
  getNextRecurrenceDate,
  getWeekDates,
  getMonthGridDates
} from '../js/utils/dates.js';
import { classifyRecoveryTasks, generateTaskRecommendations } from '../js/utils/recovery-engine.js';
import { escapeHtml, sanitizeText, isValidDateKey, clampNumber } from '../js/utils/validators.js';
import { computeTaskStreak, computeFixedTaskStreak, getStreakDayKey, computeAchievements } from '../js/utils/motivation.js';
import {
  classifyTaskAccountability,
  getEscalationStepForMissedTask,
  isWithinDailyScheduleIst
} from '../js/utils/accountability.js';
import { getIstDateTimeParts, DAILY_IST_SCHEDULE } from '../js/utils/dates.js';
import {
  getFixedTaskCycleDateKey,
  toggleFixedTaskInList,
  computeFixedTaskProgress,
  computeTaskMeters,
  findExpirableSameDayTasks
} from '../js/utils/fixed-tasks.js';

test('date utilities format and advance local dates accurately', () => {
  assert.equal(addDays('2026-02-28', 1), '2026-03-01');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');

  const week = getWeekDates('2026-12-11', 1);
  assert.equal(week.length, 7);
  assert.equal(week[0], '2026-12-07');
  assert.equal(week[6], '2026-12-13');

  const grid = getMonthGridDates(2026, 11, 1);
  assert.equal(grid.length, 42);
});

test('recurrence engine computes next dates and respects endDate', () => {
  assert.equal(getNextRecurrenceDate('2026-12-11', 'daily'), '2026-12-12');
  assert.equal(getNextRecurrenceDate('2026-12-11', 'weekdays'), '2026-12-14');
  assert.equal(getNextRecurrenceDate('2026-12-11', 'weekly'), '2026-12-18');
  assert.equal(getNextRecurrenceDate('2026-12-11', 'custom', 3), '2026-12-14');
  assert.equal(getNextRecurrenceDate('2026-12-11', 'daily', 1, '2026-12-11'), null);
});

test('validators escape HTML and validate dates', () => {
  assert.equal(escapeHtml('<script>alert("x")</script>'), '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;');
  assert.equal(isValidDateKey('2026-02-29'), false);
  assert.equal(isValidDateKey('2024-02-29'), true);
  assert.equal(clampNumber(150, 0, 100), 100);
});

test('smart task recovery detects overdue, delayed, and at-risk tasks without mutating', () => {
  const now = new Date(2026, 11, 13, 18, 0, 0); // Dec 13, 2026 6:00 PM
  const tasks = [
    { id: 't1', title: 'Complete Physics Chapter 5', dueDate: '2026-12-12', status: 'not_started', priority: 'medium' },
    { id: 't2', title: 'Complete Assignment', dueDate: '2026-12-13', status: 'not_started', priority: 'high', postponeCount: 4 },
    { id: 't3', title: 'Today Task 1', dueDate: '2026-12-13', status: 'not_started', priority: 'low' },
    { id: 't4', title: 'Today Task 2', dueDate: '2026-12-13', status: 'not_started', priority: 'low' },
    { id: 't5', title: 'Done Task', dueDate: '2026-12-12', status: 'completed', priority: 'high' }
  ];

  const { classified } = classifyRecoveryTasks({ tasks, events: [], now });
  assert.ok(classified.find((c) => c.task.id === 't1' && c.tags.includes('overdue')));
  assert.ok(classified.find((c) => c.task.id === 't2' && c.tags.includes('delayed')));
  assert.equal(classified.find((c) => c.task.id === 't5'), undefined);

  const { recommendations, dailyPlan } = generateTaskRecommendations({ tasks, events: [], now });
  const recT2 = recommendations.find((r) => r.taskId === 't2');
  assert.equal(recT2.actionType, 'split_task');
  assert.ok(dailyPlan.shouldBeSplit.some((r) => r.taskId === 't2'));
  assert.equal(tasks[0].dueDate, '2026-12-12'); // never mutates automatically
});

test('task streak computes accurately from completed tasks without same-day inflation', () => {
  const emptyRes = computeTaskStreak({ tasks: [], todayKey: '2026-12-14' });
  assert.equal(emptyRes.currentStreak, 0);
  assert.equal(emptyRes.longestStreak, 0);
  assert.equal(emptyRes.nextMilestone, 3);

  const tasks = [
    { id: '1', dueDate: '2026-12-12', completedDate: '2026-12-12', priority: 'medium', status: 'completed' },
    { id: '2', dueDate: '2026-12-13', completedDate: '2026-12-13', priority: 'high', status: 'completed' },
    { id: '3', dueDate: '2026-12-14', completedDate: '2026-12-14', priority: 'urgent', status: 'completed' },
    { id: '4', dueDate: '2026-12-14', completedDate: '2026-12-14', priority: 'low', status: 'completed' }
  ];
  const res = computeTaskStreak({ tasks, todayKey: '2026-12-14' });
  assert.equal(res.currentStreak, 3);
  assert.equal(res.longestStreak, 3);
  assert.equal(res.totalActiveDays, 3);
  assert.equal(res.nextMilestone, 7);

  // 7:00 AM to 12:00 AM (midnight) IST window checks
  assert.equal(getStreakDayKey(new Date('2026-12-14T01:30:00.000Z')), '2026-12-14'); // 07:00 IST
  assert.equal(getStreakDayKey(new Date('2026-12-14T18:29:00.000Z')), '2026-12-14'); // 23:59 IST
  assert.equal(getStreakDayKey(new Date('2026-12-14T20:00:00.000Z')), null); // 01:30 IST (outside 7AM-12AM)
});

test('daily IST notifications convert UTC to Asia/Kolkata and define 4 exact slots', () => {
  assert.equal(DAILY_IST_SCHEDULE.length, 4);
  assert.deepEqual(DAILY_IST_SCHEDULE.map((s) => `${s.hour}:${String(s.minute).padStart(2, '0')}`), [
    '7:00',
    '11:00',
    '16:00',
    '22:00'
  ]);
  // 01:30 UTC == 07:00 IST (Asia/Kolkata, UTC+05:30)
  const ist7am = getIstDateTimeParts(new Date('2026-12-15T01:30:00.000Z'));
  assert.equal(ist7am.dateKey, '2026-12-15');
  assert.equal(ist7am.hour, 7);
  assert.equal(ist7am.minute, 0);
  // 16:30 UTC == 22:00 IST (10:00 PM)
  const ist10pm = getIstDateTimeParts(new Date('2026-12-15T16:30:00.000Z'));
  assert.equal(ist10pm.hour, 22);
  assert.equal(ist10pm.minute, 0);
});

test('DD/MM/YYYY formatting, text sanitization, achievements, and recovery plan work properly', () => {
  assert.equal(formatDisplayDate('2026-12-15', 'DD/MM/YYYY'), '15/12/2026');
  assert.equal(sanitizeText('  Hello World  ', 20), 'Hello World');

  const ach = computeAchievements({
    todayKey: '2026-12-15',
    fixedTasks: [{ id: 'f1', title: 'Workout', enabled: true }],
    fixedTaskLogs: [{ id: '2026-12-15', date: '2026-12-15', completedIds: ['f1'], totalEnabled: 1 }],
    tasks: [
      { id: '1', status: 'completed', dueDate: '2026-12-15', completedDate: '2026-12-15' }
    ]
  });
  const firstStep = ach.find((a) => a.id === 'first_step');
  const perfectDay = ach.find((a) => a.id === 'perfect_day');
  assert.equal(firstStep.unlocked, true);
  assert.equal(perfectDay.unlocked, true);

  const rec = generateTaskRecommendations({
    tasks: [
      { id: 't1', title: 'Overdue Task', dueDate: '2026-12-14', status: 'not_started', priority: 'high' },
      { id: 't2', title: 'Today Task', dueDate: '2026-12-15', status: 'not_started', priority: 'medium' }
    ],
    todayKey: '2026-12-15'
  });
  assert.ok(rec.recommendations.length >= 1);
  assert.ok(rec.dailyPlan.immediateAttention.length >= 1);
});

test('accountability engine classifies missed, late completion, and escalation steps within 7AM-12AM IST', () => {
  // 09:00 IST = 03:30 UTC
  const now9amIst = new Date('2026-12-15T03:30:00.000Z');
  assert.equal(isWithinDailyScheduleIst(now9amIst), true);
  // 02:00 IST = 20:30 UTC previous day
  assert.equal(isWithinDailyScheduleIst(new Date('2026-12-14T20:30:00.000Z')), false);

  const missedTask = { id: 'm1', title: 'Study', dueDate: '2026-12-15', reminderTime: '08:00', status: 'not_started' };
  const acc = classifyTaskAccountability(missedTask, now9amIst);
  assert.equal(acc.status, 'missed');
  assert.equal(acc.overdueMs, 60 * 60 * 1000);

  // 60m overdue -> step 2 (45m threshold)
  const esc = getEscalationStepForMissedTask(missedTask, now9amIst);
  assert.equal(esc.stepIndex, 2);

  // Dismissed reminders stop escalation without marking complete
  assert.equal(getEscalationStepForMissedTask({ ...missedTask, remindersDismissed: true }, now9amIst), null);

  // Late completion classification
  assert.equal(classifyTaskAccountability({ ...missedTask, status: 'completed', completedLate: true }, now9amIst).status, 'completed_late');
});

test('daily fixed tasks reset at 12:30 AM local time, deduplicate completions, and preserve history', () => {
  // 00:29 local time still belongs to previous day's cycle
  assert.equal(getFixedTaskCycleDateKey(new Date(2026, 11, 17, 0, 29, 59)), '2026-12-16');
  // 00:30 local time starts the new day's cycle
  assert.equal(getFixedTaskCycleDateKey(new Date(2026, 11, 17, 0, 30, 0)), '2026-12-17');
  assert.equal(getFixedTaskCycleDateKey(new Date(2026, 11, 17, 10, 0, 0)), '2026-12-17');

  // No duplicate task IDs in completion list
  let ids = toggleFixedTaskInList([], 'ft1', true);
  ids = toggleFixedTaskInList(ids, 'ft1', true);
  assert.deepEqual(ids, ['ft1']);
  ids = toggleFixedTaskInList(ids, 'ft2', true);
  assert.deepEqual(ids, ['ft1', 'ft2']);
  ids = toggleFixedTaskInList(ids, 'ft1', false);
  assert.deepEqual(ids, ['ft2']);

  // Progress calculation counts only enabled tasks and reads the active cycle log
  const fixedTasks = [
    { id: 'ft1', title: 'Workout', enabled: true },
    { id: 'ft2', title: 'Read', enabled: true },
    { id: 'ft3', title: 'Paused Habit', enabled: false }
  ];
  const fixedTaskLogs = [
    { id: '2026-12-16', date: '2026-12-16', completedIds: ['ft1', 'ft2'] },
    { id: '2026-12-17', date: '2026-12-17', completedIds: ['ft1', 'ft3'] }
  ];

  const todayProg = computeFixedTaskProgress({ fixedTasks, fixedTaskLogs, cycleDateKey: '2026-12-17' });
  assert.equal(todayProg.total, 2);
  assert.equal(todayProg.completedCount, 1);
  assert.equal(todayProg.pct, 50);

  // Yesterday's historical log remains intact
  const prevProg = computeFixedTaskProgress({ fixedTasks, fixedTaskLogs, cycleDateKey: '2026-12-16' });
  assert.equal(prevProg.completedCount, 2);
  assert.equal(prevProg.pct, 100);
});

test('fixed-task streak engine, task meters, same-day expiration, and permanent achievements work accurately', () => {
  // Zero tasks -> 0% meters without division-by-zero, 0 streak
  const emptyMeters = computeTaskMeters({ fixedTasks: [], fixedTaskLogs: [], tasks: [], cycleDateKey: '2026-12-17' });
  assert.equal(emptyMeters.fixed.pct, 0);
  assert.equal(emptyMeters.sameDay.pct, 0);
  assert.equal(emptyMeters.overall.pct, 0);
  assert.equal(computeFixedTaskStreak({ fixedTasks: [], fixedTaskLogs: [], cycleDateKey: '2026-12-17' }).currentStreak, 0);

  // Completing any 1 Fixed Task OR any 1 Same Day task counts +1 streak per day (no same-day inflation)
  const fixedTasks = [
    { id: 'ft1', title: 'Workout', enabled: true },
    { id: 'ft2', title: 'Read', enabled: true },
    { id: 'ft3', title: 'Paused', enabled: false }
  ];
  const fixedTaskLogs = [
    { id: '2026-12-15', date: '2026-12-15', completedIds: ['ft1'], totalEnabled: 2 },
    { id: '2026-12-17', date: '2026-12-17', completedIds: ['ft1', 'ft2'], totalEnabled: 2 }
  ];
  const sameDayTasks = [
    { id: 'sd1', title: 'Errand', dueDate: '2026-12-16', completedDate: '2026-12-16', status: 'completed' },
    { id: 'sd2', title: 'Notes', dueDate: '2026-12-17', completedDate: '2026-12-17', status: 'completed' }
  ];
  const streak = computeFixedTaskStreak({ tasks: sameDayTasks, fixedTasks, fixedTaskLogs, cycleDateKey: '2026-12-17' });
  assert.equal(streak.currentStreak, 3);
  assert.equal(streak.longestStreak, 3);

  // Consistency (3d streak) unlocks automatically and savedAchievements stay unlocked
  const ach = computeAchievements({
    fixedTasks,
    fixedTaskLogs,
    tasks: [],
    savedAchievements: [{ id: 'getting_started', unlocked: true, unlockedAt: '2026-12-10T00:00:00.000Z' }],
    streak,
    todayKey: '2026-12-17'
  });
  assert.equal(ach.find((a) => a.id === 'consistency_3').unlocked, true);
  assert.equal(ach.find((a) => a.id === 'getting_started').unlocked, true);

  // Expirable Same Day Plan tasks before cycleDateKey
  const exp = findExpirableSameDayTasks([
    { id: 't1', dueDate: '2026-12-16', status: 'not_started' },
    { id: 't2', dueDate: '2026-12-16', status: 'completed' },
    { id: 't3', dueDate: '2026-12-17', status: 'not_started' }
  ], '2026-12-17');
  assert.deepEqual(exp.map((t) => t.id), ['t1']);
});
