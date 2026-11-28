import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '..', '..', '..');

const POLL_INTERVAL_MS = 15000;
const MAX_TIMEOUT_MS = 2147483000;

async function showNativeReminderNotification(reminder, { onClick } = {}) {
  try {
    const { Notification, nativeImage } = await import('electron');
    if (!Notification || !Notification.isSupported()) {
      return { shown: false, reason: 'notifications_unsupported' };
    }

    const iconPath = path.join(projectRoot, 'assets', 'app-icon.png');
    const icon = nativeImage.createFromPath(iconPath);

    const timeContext = `${reminder.dueDate} at ${reminder.dueTime}`;
    const bodyParts = [];
    if (reminder.description) {
      bodyParts.push(reminder.description);
    }
    bodyParts.push(
      reminder.isOverdue ? `Scheduled for ${timeContext} (overdue)` : `Scheduled for ${timeContext}`
    );

    const notification = new Notification({
      title: `Aether Reminder: ${reminder.title}`,
      body: bodyParts.join(' • '),
      icon: icon.isEmpty() ? undefined : icon,
      silent: false,
    });

    notification.on('click', () => {
      if (typeof onClick === 'function') {
        onClick(reminder);
      }
    });

    notification.show();
    return { shown: true };
  } catch (error) {
    console.warn('[reminderService] Notification failed:', error.message);
    return { shown: false, reason: error.message };
  }
}

export function createReminderService({
  remindersStore,
  notificationDispatcher = showNativeReminderNotification,
  onReminderTriggered,
  onNotificationClick,
} = {}) {
  let pollTimer = null;
  let nextTimer = null;
  let lastTimezoneOffset = new Date().getTimezoneOffset();
  let stopped = false;

  function clearNextTimer() {
    if (nextTimer) {
      clearTimeout(nextTimer);
      nextTimer = null;
    }
  }

  function checkTimezoneShift() {
    const currentOffset = new Date().getTimezoneOffset();
    if (currentOffset !== lastTimezoneOffset) {
      lastTimezoneOffset = currentOffset;
      remindersStore.recomputeTimestampsForLocalTimezone();
      return true;
    }
    return false;
  }

  function scheduleNext() {
    clearNextTimer();
    if (stopped) return;

    const nowMs = Date.now();
    const next = remindersStore.getNextScheduledReminder(nowMs);
    if (!next) return;

    const delayMs = Math.max(250, Math.min(next.remindAt - nowMs, MAX_TIMEOUT_MS));
    nextTimer = setTimeout(() => {
      nextTimer = null;
      void checkDueReminders();
    }, delayMs);
  }

  async function checkDueReminders({ nowMs = Date.now() } = {}) {
    if (stopped) return [];
    checkTimezoneShift();

    const dueList = remindersStore.getDueUnnotifiedReminders(nowMs);
    const triggered = [];

    for (const reminder of dueList) {
      // Atomic SQLite claim prevents duplicate notifications across timers/ticks
      const claimed = remindersStore.markNotified(reminder.id, nowMs);
      if (!claimed) continue;

      await notificationDispatcher(reminder, {
        onClick: (clicked) => {
          if (typeof onNotificationClick === 'function') {
            onNotificationClick(clicked);
          }
        },
      });

      const updatedRes = remindersStore.readReminder(reminder.id);
      const updatedReminder = updatedRes.ok ? updatedRes.reminder : reminder;
      triggered.push(updatedReminder);

      if (typeof onReminderTriggered === 'function') {
        onReminderTriggered(updatedReminder);
      }
    }

    scheduleNext();
    return triggered;
  }

  function start() {
    stopped = false;
    lastTimezoneOffset = new Date().getTimezoneOffset();
    remindersStore.recomputeTimestampsForLocalTimezone();

    if (pollTimer) {
      clearInterval(pollTimer);
    }
    pollTimer = setInterval(() => {
      void checkDueReminders();
    }, POLL_INTERVAL_MS);

    void checkDueReminders();
  }

  function reschedule() {
    if (stopped) return;
    remindersStore.recomputeTimestampsForLocalTimezone();
    scheduleNext();
    void checkDueReminders();
  }

  function stop() {
    stopped = true;
    clearNextTimer();
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
  }

  return {
    start,
    stop,
    reschedule,
    checkDueReminders,
    checkTimezoneShift,
  };
}
