import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createProductivityDatabase } from '../electron/main/db/database.js';
import { createDailyBriefingService } from '../electron/main/productivity/dailyBriefingService.js';
import { createRemindersStore } from '../electron/main/productivity/remindersStore.js';
import { createTasksStore } from '../electron/main/productivity/tasksStore.js';
import { getLocalTodayDateString } from '../electron/main/productivity/dateTimeValidation.js';

async function createFixture(t, initialNow = new Date(2026, 10, 28, 12, 0)) {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'aether-daily-briefing-'));
  const databasePath = path.join(directory, 'test.db');
  const database = await createProductivityDatabase({
    dbPath: databasePath,
    legacyNotesPath: path.join(directory, 'missing-notes.json'),
  });
  let now = new Date(initialNow);
  const tasksStore = createTasksStore(database.db);
  const remindersStore = createRemindersStore(database.db);
  const service = createDailyBriefingService({
    tasksStore,
    remindersStore,
    nowProvider: () => now,
    generateSummary: async () => ({ ok: true, summary: 'Start with the most urgent item.' }),
  });

  t.after(() => {
    database.close();
    rmSync(directory, { recursive: true, force: true });
  });

  return {
    database,
    databasePath,
    service,
    tasksStore,
    remindersStore,
    setNow(value) {
      now = new Date(value);
    },
  };
}

function localDateOffset(now, days) {
  return getLocalTodayDateString(
    new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, 12)
  );
}

function addTask(tasksStore, now, { title, dayOffset = 0, dueTime = '23:59', priority = 'Medium' }) {
  const result = tasksStore.createTask({
    title,
    dueDate: localDateOffset(now, dayOffset),
    dueTime,
    priority,
  });
  assert.equal(result.ok, true, result.error);
  return result.task;
}

function addReminder(remindersStore, now, { title, dayOffset = 0, dueTime = '09:00' }) {
  const result = remindersStore.createReminder({
    title,
    dueDate: localDateOffset(now, dayOffset),
    dueTime,
  });
  assert.equal(result.ok, true, result.error);
  return result.reminder;
}

test('returns a local-date empty briefing without calling Ollama', async (t) => {
  const fixture = await createFixture(t);
  let generated = false;
  const service = createDailyBriefingService({
    tasksStore: fixture.tasksStore,
    remindersStore: fixture.remindersStore,
    nowProvider: () => new Date(2026, 10, 28, 8, 30),
    generateSummary: async () => {
      generated = true;
      return { ok: true, summary: 'Unexpected summary' };
    },
  });

  const briefing = await service.getBriefing();
  assert.equal(briefing.date, '2026-11-28');
  assert.equal(briefing.greeting, 'Good morning');
  assert.equal(briefing.hasProductivityData, false);
  assert.equal(briefing.summarySource, 'empty');
  assert.match(briefing.summary, /no active tasks or reminders/i);
  assert.equal(generated, false);
});

test('counts pending tasks due today and overdue while excluding completed tasks', async (t) => {
  const now = new Date(2026, 10, 28, 12, 0);
  const { service, tasksStore } = await createFixture(t, now);
  const dueToday = addTask(tasksStore, now, { title: 'Prepare notes', dueTime: '23:59' });
  const overdue = addTask(tasksStore, now, {
    title: 'Send report',
    dayOffset: -1,
    dueTime: '10:00',
    priority: 'High',
  });
  const completed = addTask(tasksStore, now, { title: 'Finished task' });
  assert.equal(tasksStore.completeTask(completed.id).ok, true);

  const briefing = await service.getBriefing();
  assert.equal(briefing.dueTodayCount, 1);
  assert.equal(briefing.overdueTaskCount, 1);
  assert.deepEqual(briefing.dueTodayTasks.map((task) => task.id), [dueToday.id]);
  assert.deepEqual(briefing.overdueTasks.map((task) => task.id), [overdue.id]);
});

test('lists upcoming reminders and deadlines from the existing local stores', async (t) => {
  const now = new Date(2026, 10, 28, 12, 0);
  const { service, tasksStore, remindersStore } = await createFixture(t, now);
  const tomorrow = addTask(tasksStore, now, {
    title: 'Review proposal',
    dayOffset: 1,
    priority: 'Medium',
  });
  const highPriority = addTask(tasksStore, now, {
    title: 'Submit application',
    dayOffset: 6,
    priority: 'High',
  });
  addTask(tasksStore, now, {
    title: 'Long-range task',
    dayOffset: 8,
    priority: 'High',
  });
  const reminderA = addReminder(remindersStore, now, {
    title: 'Call the clinic',
    dayOffset: 1,
    dueTime: '09:00',
  });
  const reminderB = addReminder(remindersStore, now, {
    title: 'Team check-in',
    dayOffset: 2,
    dueTime: '10:30',
  });
  addReminder(remindersStore, now, {
    title: 'Past reminder',
    dayOffset: -1,
    dueTime: '09:00',
  });

  const briefing = await service.getBriefing();
  assert.deepEqual(
    briefing.upcomingDeadlines.map((task) => task.id),
    [tomorrow.id, highPriority.id]
  );
  assert.equal(briefing.upcomingReminderCount, 2);
  assert.deepEqual(briefing.upcomingReminders.map((reminder) => reminder.id), [
    reminderA.id,
    reminderB.id,
  ]);
  assert.equal(briefing.upcomingReminders.some((reminder) => reminder.title === 'Past reminder'), false);
});

test('uses a deterministic schedule summary when local Ollama is unavailable', async (t) => {
  const now = new Date(2026, 10, 28, 12, 0);
  const directory = mkdtempSync(path.join(os.tmpdir(), 'aether-daily-briefing-offline-'));
  const database = await createProductivityDatabase({
    dbPath: path.join(directory, 'test.db'),
    legacyNotesPath: path.join(directory, 'missing-notes.json'),
  });
  t.after(() => {
    database.close();
    rmSync(directory, { recursive: true, force: true });
  });
  const tasksStore = createTasksStore(database.db);
  const remindersStore = createRemindersStore(database.db);
  addTask(tasksStore, now, { title: 'Submit tax form', dayOffset: -1, priority: 'High' });
  const service = createDailyBriefingService({
    tasksStore,
    remindersStore,
    nowProvider: () => now,
    generateSummary: async () => ({ ok: false, error: 'Ollama is disconnected.' }),
  });

  const briefing = await service.getBriefing();
  assert.equal(briefing.summarySource, 'fallback');
  assert.equal(briefing.aiUnavailable, true);
  assert.match(briefing.summary, /1 overdue task: Submit tax form/i);
});

test('uses local calendar boundaries when a task crosses midnight', async (t) => {
  const beforeMidnight = new Date(2026, 2, 8, 23, 59, 59);
  const afterMidnight = new Date(2026, 2, 9, 0, 0, 30);
  const { service, tasksStore, setNow } = await createFixture(t, beforeMidnight);
  const tomorrowTask = addTask(tasksStore, afterMidnight, {
    title: 'Midnight deadline',
    dueTime: '00:01',
  });

  const before = await service.getBriefing();
  assert.equal(before.date, getLocalTodayDateString(beforeMidnight));
  assert.equal(before.dueTodayCount, 0);

  setNow(afterMidnight);
  const after = await service.getBriefing();
  assert.equal(after.date, getLocalTodayDateString(afterMidnight));
  assert.equal(after.dueTodayCount, 1);
  assert.equal(after.dueTodayTasks[0].id, tomorrowTask.id);
  assert.equal(after.overdueTaskCount, 0);
});

test('refresh reads newly changed productivity data and never returns database paths', async (t) => {
  const now = new Date(2026, 10, 28, 12, 0);
  const { service, tasksStore, databasePath } = await createFixture(t, now);
  const first = await service.getBriefing();
  assert.equal(first.dueTodayCount, 0);

  addTask(tasksStore, now, { title: 'New task' });
  const refreshed = await service.getBriefing();
  assert.equal(refreshed.dueTodayCount, 1);
  assert.equal(JSON.stringify(refreshed).includes(databasePath), false);
});
