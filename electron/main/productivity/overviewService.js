import { getLocalTodayDateString, toLocalTimestamp } from './dateTimeValidation.js';

export function createOverviewService({ tasksStore, remindersStore, notesStore }) {
  function getDashboardData() {
    const now = new Date();
    const nowMs = now.getTime();
    const today = getLocalTodayDateString(now);

    const allTasks = tasksStore.listTasks();
    const allReminders = remindersStore.listReminders();
    const allNotes = notesStore.listNotes();

    const pendingTasks = allTasks.filter((t) => t.status === 'Pending');
    const completedTasks = allTasks.filter((t) => t.status === 'Completed');
    const overdueTasks = pendingTasks.filter((t) => t.isOverdue);
    const todaysTasks = allTasks.filter((t) => t.dueDate === today);

    const pendingReminders = allReminders.filter((r) => r.status === 'Pending');
    const upcomingReminders = pendingReminders.filter((r) => r.remindAt > nowMs);
    const overdueReminders = pendingReminders.filter((r) => r.isOverdue);

    const pinnedNotes = allNotes.filter((n) => n.pinned);

    // Chronological upcoming tasks + reminders
    const upcomingTaskEntries = pendingTasks
      .filter((t) => !t.isOverdue)
      .map((t) => ({
        kind: 'task',
        id: t.id,
        title: t.title,
        dueDate: t.dueDate,
        dueTime: t.dueTime,
        priority: t.priority,
        sortAt: toLocalTimestamp(t.dueDate, t.dueTime || '23:59') || Number.MAX_SAFE_INTEGER,
      }));

    const upcomingReminderEntries = upcomingReminders.map((r) => ({
      kind: 'reminder',
      id: r.id,
      title: r.title,
      dueDate: r.dueDate,
      dueTime: r.dueTime,
      sortAt: r.remindAt,
    }));

    const upcomingItems = [...upcomingTaskEntries, ...upcomingReminderEntries]
      .sort((a, b) => a.sortAt - b.sortAt)
      .slice(0, 6);

    return {
      today,
      overview: {
        pendingTasks: pendingTasks.length,
        completedTasks: completedTasks.length,
        overdueTasks: overdueTasks.length,
        upcomingReminders: upcomingReminders.length,
        overdueReminders: overdueReminders.length,
        pinnedNotes: pinnedNotes.length,
      },
      todaysTasks,
      upcomingItems,
      pinnedNotes,
      tasks: allTasks,
      reminders: allReminders,
      notes: allNotes,
    };
  }

  return {
    getDashboardData,
  };
}
