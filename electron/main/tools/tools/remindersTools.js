import { PERMISSION_LEVELS } from '../toolPermissions.js';
import { validateDateString, validateTimeString } from '../../productivity/dateTimeValidation.js';

export function createRemindersTools(remindersStore, { reminderService, onChanged } = {}) {
  function notifyChanged() {
    if (reminderService) reminderService.reschedule();
    if (typeof onChanged === 'function') onChanged();
  }

  const createReminderTool = {
    id: 'create_reminder',
    name: 'Create Reminder',
    description:
      'Create a one-time desktop notification reminder with title, dueDate (YYYY-MM-DD), dueTime (HH:MM 24h), and optional description.',
    permission: PERMISSION_LEVELS.WRITE,
    inputSchema: {
      properties: {
        title: { type: 'string', minLength: 1, maxLength: 140 },
        description: { type: 'string', minLength: 0, maxLength: 2000 },
        dueDate: { type: 'string', minLength: 10, maxLength: 10 },
        dueTime: { type: 'string', minLength: 4, maxLength: 5 },
      },
      required: ['title', 'dueDate', 'dueTime'],
    },
    async prepareProposal(args) {
      const dateRes = validateDateString(args.dueDate);
      if (!dateRes.ok) return { ok: false, error: dateRes.error };

      const timeRes = validateTimeString(args.dueTime, { required: true });
      if (!timeRes.ok) return { ok: false, error: timeRes.error };

      const existing = remindersStore
        .listReminders({ status: 'Pending' })
        .find(
          (r) =>
            r.title.toLowerCase() === args.title.trim().toLowerCase() &&
            r.dueDate === dateRes.value &&
            r.dueTime === timeRes.value
        );
      if (existing) {
        return {
          ok: false,
          error: `A pending reminder "${existing.title}" already exists for ${dateRes.value} at ${timeRes.value}.`,
        };
      }

      return {
        ok: true,
        args: {
          title: args.title.trim(),
          description: typeof args.description === 'string' ? args.description.trim() : '',
          dueDate: dateRes.value,
          dueTime: timeRes.value,
        },
      };
    },
    async handler(args) {
      const res = remindersStore.createReminder(args);
      if (!res.ok) return { ok: false, error: res.error };
      notifyChanged();
      return { ok: true, data: res.reminder };
    },
  };

  const listRemindersTool = {
    id: 'list_reminders',
    name: 'List Reminders',
    description:
      'List reminders. Optional filter: "upcoming", "overdue", or "all", and optional status (Pending, Completed, Cancelled).',
    permission: PERMISSION_LEVELS.READ_ONLY,
    inputSchema: {
      properties: {
        status: { type: 'string', minLength: 1, maxLength: 20 },
        filter: { type: 'string', minLength: 1, maxLength: 20 },
      },
      required: [],
    },
    async handler(args) {
      const reminders = remindersStore.listReminders({
        status: args.status || null,
        filter: args.filter === 'upcoming' || args.filter === 'overdue' ? args.filter : null,
      });
      return {
        ok: true,
        data: {
          count: reminders.length,
          reminders,
        },
      };
    },
  };

  const updateReminderTool = {
    id: 'update_reminder',
    name: 'Update Reminder',
    description:
      'Update a reminder title, description, dueDate (YYYY-MM-DD), or dueTime (HH:MM 24h) identified by idOrTitle.',
    permission: PERMISSION_LEVELS.WRITE,
    inputSchema: {
      properties: {
        idOrTitle: { type: 'string', minLength: 1, maxLength: 140 },
        title: { type: 'string', minLength: 1, maxLength: 140 },
        description: { type: 'string', minLength: 0, maxLength: 2000 },
        dueDate: { type: 'string', minLength: 10, maxLength: 10 },
        dueTime: { type: 'string', minLength: 4, maxLength: 5 },
      },
      required: ['idOrTitle'],
    },
    async prepareProposal(args) {
      const existing = remindersStore.readReminder(args.idOrTitle);
      if (!existing.ok) return { ok: false, error: existing.error };

      const hasChanges =
        args.title !== undefined ||
        args.description !== undefined ||
        args.dueDate !== undefined ||
        args.dueTime !== undefined;
      if (!hasChanges) {
        return { ok: false, error: 'Specify at least one field to update on the reminder.' };
      }

      if (args.dueDate !== undefined) {
        const d = validateDateString(args.dueDate);
        if (!d.ok) return { ok: false, error: d.error };
      }
      if (args.dueTime !== undefined) {
        const t = validateTimeString(args.dueTime, { required: true });
        if (!t.ok) return { ok: false, error: t.error };
      }

      return {
        ok: true,
        args: {
          ...args,
          idOrTitle: existing.reminder.id,
          currentTitle: existing.reminder.title,
        },
      };
    },
    async handler(args) {
      const res = remindersStore.updateReminder(args);
      if (!res.ok) return { ok: false, error: res.error };
      notifyChanged();
      return { ok: true, data: res.reminder };
    },
  };

  const cancelReminderTool = {
    id: 'cancel_reminder',
    name: 'Cancel Reminder',
    description: 'Cancel a scheduled reminder by ID or title after explicit confirmation.',
    permission: PERMISSION_LEVELS.DESTRUCTIVE,
    inputSchema: {
      properties: {
        idOrTitle: { type: 'string', minLength: 1, maxLength: 140 },
      },
      required: ['idOrTitle'],
    },
    async prepareProposal(args) {
      const existing = remindersStore.readReminder(args.idOrTitle);
      if (!existing.ok) return { ok: false, error: existing.error };
      if (existing.reminder.status === 'Cancelled') {
        return { ok: false, error: `Reminder "${existing.reminder.title}" is already cancelled.` };
      }
      return {
        ok: true,
        args: {
          idOrTitle: existing.reminder.id,
          reminderTitle: existing.reminder.title,
        },
      };
    },
    async handler(args) {
      const res = remindersStore.cancelReminder(args.idOrTitle);
      if (!res.ok) return { ok: false, error: res.error };
      notifyChanged();
      return { ok: true, data: res.reminder };
    },
  };

  return [createReminderTool, listRemindersTool, updateReminderTool, cancelReminderTool];
}
