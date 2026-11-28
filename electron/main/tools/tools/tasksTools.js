import { PERMISSION_LEVELS } from '../toolPermissions.js';
import { normalizePriority, validateDateString, validateTimeString } from '../../productivity/dateTimeValidation.js';

export function createTasksTools(tasksStore, { onChanged } = {}) {
  function notifyChanged() {
    if (typeof onChanged === 'function') onChanged();
  }

  const createTaskTool = {
    id: 'create_task',
    name: 'Create Task',
    description:
      'Create a new persistent task with title, dueDate (YYYY-MM-DD), optional description, optional dueTime (HH:MM 24h), and optional priority (Low, Medium, High).',
    permission: PERMISSION_LEVELS.WRITE,
    inputSchema: {
      properties: {
        title: { type: 'string', minLength: 1, maxLength: 140 },
        description: { type: 'string', minLength: 0, maxLength: 4000 },
        dueDate: { type: 'string', minLength: 10, maxLength: 10 },
        dueTime: { type: 'string', minLength: 4, maxLength: 5 },
        priority: { type: 'string', minLength: 3, maxLength: 6 },
      },
      required: ['title', 'dueDate'],
    },
    async prepareProposal(args) {
      const dateRes = validateDateString(args.dueDate);
      if (!dateRes.ok) return { ok: false, error: dateRes.error };

      const timeRes = validateTimeString(args.dueTime, { required: false });
      if (!timeRes.ok) return { ok: false, error: timeRes.error };

      const prioRes = normalizePriority(args.priority);
      if (!prioRes.ok) return { ok: false, error: prioRes.error };

      const existing = tasksStore
        .listTasks({ dueDate: dateRes.value })
        .find((t) => t.title.toLowerCase() === args.title.trim().toLowerCase());
      if (existing) {
        return {
          ok: false,
          error: `A task titled "${existing.title}" already exists for ${dateRes.value}.`,
        };
      }

      return {
        ok: true,
        args: {
          title: args.title.trim(),
          description: typeof args.description === 'string' ? args.description.trim() : '',
          dueDate: dateRes.value,
          ...(timeRes.value ? { dueTime: timeRes.value } : {}),
          priority: prioRes.value,
        },
      };
    },
    async handler(args) {
      const res = tasksStore.createTask(args);
      if (!res.ok) return { ok: false, error: res.error };
      notifyChanged();
      return { ok: true, data: res.task };
    },
  };

  const listTasksTool = {
    id: 'list_tasks',
    name: 'List Tasks',
    description:
      'List or search saved tasks. Optional filters: status (Pending or Completed), priority (Low, Medium, High), dueDate (YYYY-MM-DD), or search query.',
    permission: PERMISSION_LEVELS.READ_ONLY,
    inputSchema: {
      properties: {
        status: { type: 'string', minLength: 1, maxLength: 20 },
        priority: { type: 'string', minLength: 1, maxLength: 10 },
        dueDate: { type: 'string', minLength: 10, maxLength: 10 },
        search: { type: 'string', minLength: 1, maxLength: 120 },
      },
      required: [],
    },
    async handler(args) {
      const tasks = tasksStore.listTasks(args);
      return {
        ok: true,
        data: {
          count: tasks.length,
          tasks,
        },
      };
    },
  };

  const readTaskTool = {
    id: 'read_task',
    name: 'Read Task',
    description: 'Read full details of a saved task by task ID or title.',
    permission: PERMISSION_LEVELS.READ_ONLY,
    inputSchema: {
      properties: {
        idOrTitle: { type: 'string', minLength: 1, maxLength: 140 },
      },
      required: ['idOrTitle'],
    },
    async handler(args) {
      const res = tasksStore.readTask(args.idOrTitle);
      if (!res.ok) return { ok: false, error: res.error };
      return { ok: true, data: res.task };
    },
  };

  const updateTaskTool = {
    id: 'update_task',
    name: 'Update Task',
    description:
      'Update fields of an existing task (title, description, dueDate, dueTime, or priority) identified by idOrTitle.',
    permission: PERMISSION_LEVELS.WRITE,
    inputSchema: {
      properties: {
        idOrTitle: { type: 'string', minLength: 1, maxLength: 140 },
        title: { type: 'string', minLength: 1, maxLength: 140 },
        description: { type: 'string', minLength: 0, maxLength: 4000 },
        dueDate: { type: 'string', minLength: 10, maxLength: 10 },
        dueTime: { type: 'string', minLength: 4, maxLength: 5 },
        priority: { type: 'string', minLength: 3, maxLength: 6 },
      },
      required: ['idOrTitle'],
    },
    async prepareProposal(args) {
      const existing = tasksStore.readTask(args.idOrTitle);
      if (!existing.ok) return { ok: false, error: existing.error };

      const hasChanges =
        args.title !== undefined ||
        args.description !== undefined ||
        args.dueDate !== undefined ||
        args.dueTime !== undefined ||
        args.priority !== undefined;
      if (!hasChanges) {
        return { ok: false, error: 'Specify at least one field to update on the task.' };
      }

      if (args.dueDate !== undefined) {
        const d = validateDateString(args.dueDate);
        if (!d.ok) return { ok: false, error: d.error };
      }
      if (args.dueTime !== undefined) {
        const t = validateTimeString(args.dueTime, { required: false });
        if (!t.ok) return { ok: false, error: t.error };
      }
      if (args.priority !== undefined) {
        const p = normalizePriority(args.priority);
        if (!p.ok) return { ok: false, error: p.error };
      }

      return {
        ok: true,
        args: {
          ...args,
          idOrTitle: existing.task.id,
          currentTitle: existing.task.title,
        },
      };
    },
    async handler(args) {
      const res = tasksStore.updateTask(args);
      if (!res.ok) return { ok: false, error: res.error };
      notifyChanged();
      return { ok: true, data: res.task };
    },
  };

  const completeTaskTool = {
    id: 'complete_task',
    name: 'Complete Task',
    description: 'Mark a pending task as completed by task ID or title.',
    permission: PERMISSION_LEVELS.WRITE,
    inputSchema: {
      properties: {
        idOrTitle: { type: 'string', minLength: 1, maxLength: 140 },
      },
      required: ['idOrTitle'],
    },
    async prepareProposal(args) {
      const existing = tasksStore.readTask(args.idOrTitle);
      if (!existing.ok) return { ok: false, error: existing.error };
      if (existing.task.status === 'Completed') {
        return { ok: false, error: `Task "${existing.task.title}" is already completed.` };
      }
      return {
        ok: true,
        args: {
          idOrTitle: existing.task.id,
          taskTitle: existing.task.title,
        },
      };
    },
    async handler(args) {
      const res = tasksStore.completeTask(args.idOrTitle);
      if (!res.ok) return { ok: false, error: res.error };
      notifyChanged();
      return { ok: true, data: res.task };
    },
  };

  const deleteTaskTool = {
    id: 'delete_task',
    name: 'Delete Task',
    description: 'Permanently delete a task by task ID or title after explicit confirmation.',
    permission: PERMISSION_LEVELS.DESTRUCTIVE,
    inputSchema: {
      properties: {
        idOrTitle: { type: 'string', minLength: 1, maxLength: 140 },
      },
      required: ['idOrTitle'],
    },
    async prepareProposal(args) {
      const existing = tasksStore.readTask(args.idOrTitle);
      if (!existing.ok) return { ok: false, error: existing.error };
      return {
        ok: true,
        args: {
          idOrTitle: existing.task.id,
          taskTitle: existing.task.title,
        },
      };
    },
    async handler(args) {
      const res = tasksStore.deleteTask(args.idOrTitle);
      if (!res.ok) return { ok: false, error: res.error };
      notifyChanged();
      return { ok: true, data: res.deleted };
    },
  };

  return [
    createTaskTool,
    listTasksTool,
    readTaskTool,
    updateTaskTool,
    completeTaskTool,
    deleteTaskTool,
  ];
}
