import {
  TASK_PRIORITIES,
  TASK_STATUSES,
  isTaskOverdue,
  normalizePriority,
  validateDateString,
  validateTimeString,
} from './dateTimeValidation.js';

const MAX_TITLE_LENGTH = 140;
const MAX_DESCRIPTION_LENGTH = 4000;

function createTaskId() {
  return `task-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

function rowToTask(row, now = new Date()) {
  if (!row) return null;
  const task = {
    id: row.id,
    title: row.title,
    description: row.description || '',
    dueDate: row.due_date,
    dueTime: row.due_time || null,
    priority: row.priority,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
  return {
    ...task,
    isOverdue: isTaskOverdue(task, now),
  };
}

export function createTasksStore(db) {
  function findRow(idOrTitle) {
    const query = typeof idOrTitle === 'string' ? idOrTitle.trim() : '';
    if (!query) return null;

    const byId = db.prepare('SELECT * FROM tasks WHERE id = ? LIMIT 1').get(query);
    if (byId) return byId;

    const exact = db
      .prepare('SELECT * FROM tasks WHERE LOWER(title) = LOWER(?) ORDER BY created_at DESC LIMIT 1')
      .get(query);
    if (exact) return exact;

    const substringMatches = db
      .prepare('SELECT * FROM tasks WHERE LOWER(title) LIKE ? ORDER BY created_at DESC LIMIT 2')
      .all(`%${query.toLowerCase()}%`);
    if (substringMatches.length === 1) {
      return substringMatches[0];
    }

    const tokens = query
      .toLowerCase()
      .split(/\s+/)
      .filter((t) => t.length >= 3);
    if (tokens.length > 0) {
      const allPending = db
        .prepare('SELECT * FROM tasks ORDER BY CASE status WHEN \'Pending\' THEN 0 ELSE 1 END, created_at DESC')
        .all();
      const scored = allPending.filter((row) => {
        const lowerTitle = row.title.toLowerCase();
        return tokens.some((tok) => lowerTitle.includes(tok));
      });
      if (scored.length === 1) {
        return scored[0];
      }
    }

    return null;
  }

  function listTasks({ status = null, priority = null, dueDate = null, search = null } = {}) {
    const clauses = [];
    const params = [];

    if (status && typeof status === 'string') {
      const normalizedStatus = TASK_STATUSES.find(
        (s) => s.toLowerCase() === status.trim().toLowerCase()
      );
      if (normalizedStatus) {
        clauses.push('status = ?');
        params.push(normalizedStatus);
      }
    }

    if (priority && typeof priority === 'string') {
      const prioRes = normalizePriority(priority);
      if (prioRes.ok) {
        clauses.push('priority = ?');
        params.push(prioRes.value);
      }
    }

    if (dueDate && typeof dueDate === 'string') {
      const dateRes = validateDateString(dueDate);
      if (dateRes.ok) {
        clauses.push('due_date = ?');
        params.push(dateRes.value);
      }
    }

    if (search && typeof search === 'string' && search.trim()) {
      clauses.push('(LOWER(title) LIKE ? OR LOWER(description) LIKE ?)');
      const term = `%${search.trim().toLowerCase()}%`;
      params.push(term, term);
    }

    const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const rows = db
      .prepare(
        `SELECT * FROM tasks ${whereSql}
         ORDER BY
           CASE status WHEN 'Pending' THEN 0 ELSE 1 END,
           due_date ASC,
           COALESCE(due_time, '23:59') ASC,
           CASE priority WHEN 'High' THEN 0 WHEN 'Medium' THEN 1 ELSE 2 END,
           created_at DESC`
      )
      .all(...params);

    const now = new Date();
    return rows.map((r) => rowToTask(r, now));
  }

  function readTask(idOrTitle) {
    const query = typeof idOrTitle === 'string' ? idOrTitle.trim() : '';
    if (!query) {
      return { ok: false, error: 'Task ID or title is required.' };
    }
    const row = findRow(query);
    if (!row) {
      return { ok: false, error: `No task matching "${query}" was found.` };
    }
    return { ok: true, task: rowToTask(row) };
  }

  function createTask({ title, description = '', dueDate, dueTime = null, priority = 'Medium' }) {
    const cleanTitle = typeof title === 'string' ? title.trim() : '';
    if (!cleanTitle) {
      return { ok: false, error: 'Task title cannot be empty.' };
    }
    if (cleanTitle.length > MAX_TITLE_LENGTH) {
      return { ok: false, error: `Task title cannot exceed ${MAX_TITLE_LENGTH} characters.` };
    }

    const cleanDesc = typeof description === 'string' ? description.trim() : '';
    if (cleanDesc.length > MAX_DESCRIPTION_LENGTH) {
      return {
        ok: false,
        error: `Task description cannot exceed ${MAX_DESCRIPTION_LENGTH} characters.`,
      };
    }

    const dateRes = validateDateString(dueDate);
    if (!dateRes.ok) return { ok: false, error: dateRes.error };

    const timeRes = validateTimeString(dueTime, { required: false });
    if (!timeRes.ok) return { ok: false, error: timeRes.error };

    const prioRes = normalizePriority(priority);
    if (!prioRes.ok) return { ok: false, error: prioRes.error };

    const duplicate = db
      .prepare(
        'SELECT id, title FROM tasks WHERE LOWER(title) = LOWER(?) AND due_date = ? LIMIT 1'
      )
      .get(cleanTitle, dateRes.value);
    if (duplicate) {
      return {
        ok: false,
        error: `A task titled "${duplicate.title}" is already scheduled for ${dateRes.value}.`,
      };
    }

    const now = Date.now();
    const id = createTaskId();

    db.prepare(
      `INSERT INTO tasks (id, title, description, due_date, due_time, priority, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'Pending', ?, ?)`
    ).run(id, cleanTitle, cleanDesc, dateRes.value, timeRes.value, prioRes.value, now, now);

    return readTask(id);
  }

  function updateTask({ idOrTitle, title, description, dueDate, dueTime, priority }) {
    const existing = readTask(idOrTitle);
    if (!existing.ok) return existing;

    const current = existing.task;
    let nextTitle = current.title;
    let nextDesc = current.description;
    let nextDueDate = current.dueDate;
    let nextDueTime = current.dueTime;
    let nextPriority = current.priority;

    if (title !== undefined) {
      const cleanTitle = typeof title === 'string' ? title.trim() : '';
      if (!cleanTitle) return { ok: false, error: 'Task title cannot be empty.' };
      if (cleanTitle.length > MAX_TITLE_LENGTH) {
        return { ok: false, error: `Task title cannot exceed ${MAX_TITLE_LENGTH} characters.` };
      }
      nextTitle = cleanTitle;
    }

    if (description !== undefined) {
      if (typeof description !== 'string') {
        return { ok: false, error: 'Task description must be text.' };
      }
      const cleanDesc = description.trim();
      if (cleanDesc.length > MAX_DESCRIPTION_LENGTH) {
        return {
          ok: false,
          error: `Task description cannot exceed ${MAX_DESCRIPTION_LENGTH} characters.`,
        };
      }
      nextDesc = cleanDesc;
    }

    if (dueDate !== undefined) {
      const dateRes = validateDateString(dueDate);
      if (!dateRes.ok) return { ok: false, error: dateRes.error };
      nextDueDate = dateRes.value;
    }

    if (dueTime !== undefined) {
      const timeRes = validateTimeString(dueTime, { required: false });
      if (!timeRes.ok) return { ok: false, error: timeRes.error };
      nextDueTime = timeRes.value;
    }

    if (priority !== undefined) {
      const prioRes = normalizePriority(priority);
      if (!prioRes.ok) return { ok: false, error: prioRes.error };
      nextPriority = prioRes.value;
    }

    const conflict = db
      .prepare(
        'SELECT id, title FROM tasks WHERE id != ? AND LOWER(title) = LOWER(?) AND due_date = ? LIMIT 1'
      )
      .get(current.id, nextTitle, nextDueDate);
    if (conflict) {
      return {
        ok: false,
        error: `Another task titled "${conflict.title}" already exists for ${nextDueDate}.`,
      };
    }

    const updatedAt = Date.now();
    db.prepare(
      `UPDATE tasks
       SET title = ?, description = ?, due_date = ?, due_time = ?, priority = ?, updated_at = ?
       WHERE id = ?`
    ).run(nextTitle, nextDesc, nextDueDate, nextDueTime, nextPriority, updatedAt, current.id);

    return readTask(current.id);
  }

  function completeTask(idOrTitle) {
    const existing = readTask(idOrTitle);
    if (!existing.ok) return existing;
    if (existing.task.status === 'Completed') {
      return { ok: true, task: existing.task, alreadyCompleted: true };
    }
    db.prepare("UPDATE tasks SET status = 'Completed', updated_at = ? WHERE id = ?").run(
      Date.now(),
      existing.task.id
    );
    return readTask(existing.task.id);
  }

  function reopenTask(idOrTitle) {
    const existing = readTask(idOrTitle);
    if (!existing.ok) return existing;
    if (existing.task.status === 'Pending') {
      return { ok: true, task: existing.task, alreadyPending: true };
    }
    db.prepare("UPDATE tasks SET status = 'Pending', updated_at = ? WHERE id = ?").run(
      Date.now(),
      existing.task.id
    );
    return readTask(existing.task.id);
  }

  function deleteTask(idOrTitle) {
    const existing = readTask(idOrTitle);
    if (!existing.ok) return existing;
    db.prepare('DELETE FROM tasks WHERE id = ?').run(existing.task.id);
    return {
      ok: true,
      deleted: {
        id: existing.task.id,
        title: existing.task.title,
      },
    };
  }

  return {
    listTasks,
    readTask,
    createTask,
    updateTask,
    completeTask,
    reopenTask,
    deleteTask,
    priorities: TASK_PRIORITIES,
  };
}
