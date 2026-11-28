import { useCallback, useEffect, useState } from 'react';

const EMPTY_DASHBOARD = {
  today: '',
  overview: {
    pendingTasks: 0,
    completedTasks: 0,
    overdueTasks: 0,
    upcomingReminders: 0,
    overdueReminders: 0,
    pinnedNotes: 0,
  },
  todaysTasks: [],
  upcomingItems: [],
  pinnedNotes: [],
  tasks: [],
  reminders: [],
  notes: [],
};

export function useProductivity({ onOpenReminderTab } = {}) {
  const [dashboard, setDashboard] = useState(EMPTY_DASHBOARD);
  const [loading, setLoading] = useState(true);
  const [highlightedReminderId, setHighlightedReminderId] = useState(null);

  const refresh = useCallback(async () => {
    const api = window.assistantAPI?.productivity;
    if (!api) {
      setLoading(false);
      return null;
    }
    try {
      const data = await api.getDashboard();
      if (data) setDashboard(data);
      return data;
    } catch (error) {
      console.error('[useProductivity] Failed to load dashboard:', error);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const api = window.assistantAPI?.productivity;
    if (!api) {
      setLoading(false);
      return undefined;
    }

    void refresh();

    const unsubUpdated = api.onUpdated((nextData) => {
      if (nextData) {
        setDashboard(nextData);
      }
    });

    const unsubOpenReminder = api.onOpenReminder((payload) => {
      if (payload?.reminderId) {
        setHighlightedReminderId(payload.reminderId);
      }
      if (typeof onOpenReminderTab === 'function') {
        onOpenReminderTab();
      }
      void refresh();
    });

    return () => {
      unsubUpdated();
      unsubOpenReminder();
    };
  }, [refresh, onOpenReminderTab]);

  const callMutation = useCallback(
    async (fn, ...args) => {
      const api = window.assistantAPI?.productivity;
      if (!api || typeof api[fn] !== 'function') {
        return { ok: false, error: 'Productivity bridge unavailable.' };
      }
      const res = await api[fn](...args);
      if (res?.ok) {
        void refresh();
      }
      return res;
    },
    [refresh]
  );

  return {
    dashboard,
    loading,
    highlightedReminderId,
    clearHighlightedReminder: () => setHighlightedReminderId(null),
    refresh,
    createTask: (payload) => callMutation('createTask', payload),
    updateTask: (payload) => callMutation('updateTask', payload),
    completeTask: (id) => callMutation('completeTask', id),
    reopenTask: (id) => callMutation('reopenTask', id),
    deleteTask: (id) => callMutation('deleteTask', id),
    createReminder: (payload) => callMutation('createReminder', payload),
    updateReminder: (payload) => callMutation('updateReminder', payload),
    completeReminder: (id) => callMutation('completeReminder', id),
    cancelReminder: (id) => callMutation('cancelReminder', id),
    createNote: (payload) => callMutation('createNote', payload),
    updateNote: (payload) => callMutation('updateNote', payload),
    pinNote: (payload) => callMutation('pinNote', payload),
    deleteNote: (id) => callMutation('deleteNote', id),
  };
}
