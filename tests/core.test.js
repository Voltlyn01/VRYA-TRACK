import test from 'node:test';
import assert from 'node:assert/strict';

import {
  addDays,
  formatDisplayDate,
  getNextRecurrenceDate,
  getWeekDates,
  getMonthGridDates
} from '../js/utils/dates.js';
import { calculateStreaks } from '../js/utils/streaks.js';
import { classifyRecoveryTasks, generateTaskRecommendations } from '../js/utils/recovery-engine.js';
import { escapeHtml, sanitizeText, isValidDateKey, clampNumber } from '../js/utils/validators.js';
import { computeTaskStreak, getStreakDayKey, computeAchievements } from '../js/utils/motivation.js';
import { getIstDateTimeParts, DAILY_IST_SCHEDULE } from '../js/utils/dates.js';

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

test('streak calculator prevents duplicate same-day inflation and tracks longest streak', () => {
  const logs = [
    { habitId: 'h1', date: '2026-12-09', completed: true },
    { habitId: 'h2', date: '2026-12-09', completed: true },
    { habitId: 'h1', date: '2026-12-10', completed: true },
    { habitId: 'h1', date: '2026-12-11', completed: true },
    { habitId: 'h1', date: '2026-11-01', completed: true },
    { habitId: 'h1', date: '2026-11-02', completed: true },
    { habitId: 'h1', date: '2026-11-03', completed: true },
    { habitId: 'h1', date: '2026-11-04', completed: true }
  ];

  const stats = calculateStreaks({
    habitLogs: logs,
    goals: [],
    todayKey: '2026-12-11'
  });

  assert.equal(stats.currentStreak, 3);
  assert.equal(stats.longestStreak, 4);
  assert.equal(stats.totalActiveDays, 7);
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

  // 7:00 AM to 3:59 AM window checks
  assert.equal(getStreakDayKey(new Date('2026-12-14T07:00:00')), '2026-12-14');
  assert.equal(getStreakDayKey(new Date('2026-12-15T03:59:00')), '2026-12-14');
  assert.equal(getStreakDayKey(new Date('2026-12-15T05:30:00')), null);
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
    tasks: [
      { id: '1', status: 'completed', dueDate: '2026-12-15', completedDate: '2026-12-15' }
    ]
  });
  const firstStep = ach.find((a) => a.id === 'first_task');
  const dailyFin = ach.find((a) => a.id === 'daily_finisher');
  assert.equal(firstStep.unlocked, true);
  assert.equal(dailyFin.unlocked, true);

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
