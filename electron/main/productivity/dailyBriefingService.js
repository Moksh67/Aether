import { getLocalTodayDateString, isTaskOverdue } from './dateTimeValidation.js';

const MAX_VISIBLE_ITEMS = 4;
const DEADLINE_HORIZON_DAYS = 7;

function addLocalDays(date, days) {
  return getLocalTodayDateString(
    new Date(date.getFullYear(), date.getMonth(), date.getDate() + days, 12, 0, 0, 0)
  );
}

function comparePriority(a, b) {
  const rank = { High: 0, Medium: 1, Low: 2 };
  return (rank[a.priority] ?? 3) - (rank[b.priority] ?? 3);
}

function compareDueDate(a, b) {
  return (
    a.dueDate.localeCompare(b.dueDate) ||
    (a.dueTime || '23:59').localeCompare(b.dueTime || '23:59') ||
    comparePriority(a, b)
  );
}

function mapTask(task, now) {
  return {
    id: task.id,
    title: task.title,
    dueDate: task.dueDate,
    dueTime: task.dueTime || null,
    priority: task.priority,
    isOverdue: isTaskOverdue(task, now),
  };
}

function mapReminder(reminder) {
  return {
    id: reminder.id,
    title: reminder.title,
    dueDate: reminder.dueDate,
    dueTime: reminder.dueTime,
    remindAt: reminder.remindAt,
  };
}

function buildFallbackSummary(briefing, pendingTaskCount) {
  const parts = [];

  if (briefing.overdueTaskCount > 0) {
    const titles = briefing.overdueTasks.slice(0, 2).map((task) => task.title);
    parts.push(
      `${briefing.overdueTaskCount} overdue task${briefing.overdueTaskCount === 1 ? '' : 's'}${
        titles.length ? `: ${titles.join(', ')}` : ''
      }.`
    );
  }
  if (briefing.dueTodayCount > 0) {
    const titles = briefing.dueTodayTasks.slice(0, 2).map((task) => task.title);
    parts.push(
      `${briefing.dueTodayCount} task${briefing.dueTodayCount === 1 ? '' : 's'} due today${
        titles.length ? `: ${titles.join(', ')}` : ''
      }.`
    );
  }
  if (briefing.upcomingDeadlines.length > 0) {
    const next = briefing.upcomingDeadlines[0];
    parts.push(`Next important deadline: ${next.title} on ${next.dueDate}.`);
  } else if (pendingTaskCount > 0) {
    parts.push('No additional future task deadlines fall within the next seven days.');
  }
  if (briefing.upcomingReminders.length > 0) {
    const next = briefing.upcomingReminders[0];
    parts.push(`Next reminder: ${next.title} on ${next.dueDate} at ${next.dueTime}.`);
  }
  return parts.join(' ') || 'No upcoming priorities were found in your active schedule.';
}

function getGreeting(hour) {
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

export function createDailyBriefingService({
  tasksStore,
  remindersStore,
  generateSummary,
  nowProvider = () => new Date(),
} = {}) {
  if (!tasksStore || !remindersStore) {
    throw new TypeError('Task and reminder stores are required for the daily briefing.');
  }

  async function getBriefing() {
    const now = new Date(nowProvider());
    if (!Number.isFinite(now.getTime())) {
      throw new TypeError('The local date and time could not be determined.');
    }

    const today = getLocalTodayDateString(now);
    const deadlineHorizon = addLocalDays(now, DEADLINE_HORIZON_DAYS);
    const pendingTasks = tasksStore.listTasks({ status: 'Pending' });
    const pendingReminders = remindersStore.listReminders({ status: 'Pending' });
    const mappedTasks = pendingTasks.map((task) => mapTask(task, now));
    const overdueTasks = mappedTasks
      .filter((task) => task.isOverdue)
      .sort((a, b) => comparePriority(a, b) || compareDueDate(a, b));
    const dueTodayTasks = mappedTasks
      .filter((task) => task.dueDate === today)
      .sort(compareDueDate);
    const upcomingDeadlines = mappedTasks
      .filter(
        (task) =>
          task.dueDate > today &&
          task.dueDate <= deadlineHorizon
      )
      .sort(compareDueDate);
    const nowMs = now.getTime();
    const allUpcomingReminders = pendingReminders
      .filter((reminder) => reminder.remindAt > nowMs)
      .sort((a, b) => a.remindAt - b.remindAt);
    const upcomingReminders = allUpcomingReminders
      .slice(0, MAX_VISIBLE_ITEMS)
      .map(mapReminder);
    const hasProductivityData = pendingTasks.length > 0 || pendingReminders.length > 0;
    const dateLabel = new Intl.DateTimeFormat(undefined, {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    }).format(now);

    const briefing = {
      date: today,
      dateLabel,
      greeting: getGreeting(now.getHours()),
      dueTodayCount: dueTodayTasks.length,
      overdueTaskCount: overdueTasks.length,
      dueTodayTasks: dueTodayTasks.slice(0, MAX_VISIBLE_ITEMS),
      overdueTasks: overdueTasks.slice(0, MAX_VISIBLE_ITEMS),
      upcomingReminderCount: allUpcomingReminders.length,
      upcomingReminders,
      upcomingDeadlines: upcomingDeadlines.slice(0, MAX_VISIBLE_ITEMS),
      hasProductivityData,
      summary: '',
      summarySource: 'empty',
      aiUnavailable: false,
    };

    if (!hasProductivityData) {
      briefing.summary = 'No active tasks or reminders are on your schedule.';
      return briefing;
    }

    const summaryInput = {
      localDate: today,
      dueTodayCount: briefing.dueTodayCount,
      overdueTaskCount: briefing.overdueTaskCount,
      activeTaskCount: pendingTasks.length,
      dueTodayTasks: briefing.dueTodayTasks,
      overdueTasks: briefing.overdueTasks,
      upcomingDeadlines: briefing.upcomingDeadlines,
      upcomingReminders,
    };

    let generated;
    try {
      generated = await generateSummary?.(summaryInput);
    } catch {
      generated = null;
    }

    if (generated?.ok && typeof generated.summary === 'string' && generated.summary.trim()) {
      briefing.summary = generated.summary.trim().slice(0, 600);
      briefing.summarySource = 'local_ai';
      return briefing;
    }

    briefing.summary = buildFallbackSummary(briefing, pendingTasks.length);
    briefing.summarySource = 'fallback';
    briefing.aiUnavailable = true;
    return briefing;
  }

  return Object.freeze({ getBriefing });
}
