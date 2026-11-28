import {
  REMINDER_STATUSES,
  toLocalTimestamp,
  validateDateString,
  validateTimeString,
} from './dateTimeValidation.js';

const MAX_TITLE_LENGTH = 140;
const MAX_DESCRIPTION_LENGTH = 2000;

function createReminderId() {
  return `rem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

function rowToReminder(row, nowMs = Date.now()) {
  if (!row) return null;
  return {
    id: row.id,
    title: row.title,
    description: row.description || '',
    dueDate: row.due_date,
    dueTime: row.due_time,
    remindAt: row.remind_at,
    status: row.status,
    notifiedAt: row.notified_at || null,
    isOverdue: row.status === 'Pending' && row.remind_at <= nowMs,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function createRemindersStore(db) {
  function findRow(idOrTitle) {
    const query = typeof idOrTitle === 'string' ? idOrTitle.trim() : '';
    if (!query) return null;

    const byId = db.prepare('SELECT * FROM reminders WHERE id = ? LIMIT 1').get(query);
    if (byId) return byId;

    const exact = db
      .prepare(
        `SELECT * FROM reminders
         WHERE LOWER(title) = LOWER(?)
         ORDER BY CASE status WHEN 'Pending' THEN 0 ELSE 1 END, remind_at ASC
         LIMIT 1`
      )
      .get(query);
    if (exact) return exact;

    const substringMatches = db
      .prepare(
        `SELECT * FROM reminders
         WHERE LOWER(title) LIKE ?
         ORDER BY CASE status WHEN 'Pending' THEN 0 ELSE 1 END, remind_at ASC
         LIMIT 2`
      )
      .all(`%${query.toLowerCase()}%`);
    if (substringMatches.length === 1) {
      return substringMatches[0];
    }

    return null;
  }

  function listReminders({ status = null, filter = null } = {}) {
    const nowMs = Date.now();
    const clauses = [];
    const params = [];

    if (status && typeof status === 'string') {
      const matchedStatus = REMINDER_STATUSES.find(
        (s) => s.toLowerCase() === status.trim().toLowerCase()
      );
      if (matchedStatus) {
        clauses.push('status = ?');
        params.push(matchedStatus);
      }
    }

    if (filter === 'upcoming') {
      clauses.push("status = 'Pending' AND remind_at > ?");
      params.push(nowMs);
    } else if (filter === 'overdue') {
      clauses.push("status = 'Pending' AND remind_at <= ?");
      params.push(nowMs);
    }

    const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const rows = db
      .prepare(
        `SELECT * FROM reminders ${whereSql}
         ORDER BY
           CASE status WHEN 'Pending' THEN 0 WHEN 'Completed' THEN 1 ELSE 2 END,
           remind_at ASC`
      )
      .all(...params);

    return rows.map((r) => rowToReminder(r, nowMs));
  }

  function readReminder(idOrTitle) {
    const query = typeof idOrTitle === 'string' ? idOrTitle.trim() : '';
    if (!query) {
      return { ok: false, error: 'Reminder ID or title is required.' };
    }
    const row = findRow(query);
    if (!row) {
      return { ok: false, error: `No reminder matching "${query}" was found.` };
    }
    return { ok: true, reminder: rowToReminder(row) };
  }

  function createReminder({ title, description = '', dueDate, dueTime }) {
    const cleanTitle = typeof title === 'string' ? title.trim() : '';
    if (!cleanTitle) {
      return { ok: false, error: 'Reminder title cannot be empty.' };
    }
    if (cleanTitle.length > MAX_TITLE_LENGTH) {
      return { ok: false, error: `Reminder title cannot exceed ${MAX_TITLE_LENGTH} characters.` };
    }

    const cleanDesc = typeof description === 'string' ? description.trim() : '';
    if (cleanDesc.length > MAX_DESCRIPTION_LENGTH) {
      return {
        ok: false,
        error: `Reminder description cannot exceed ${MAX_DESCRIPTION_LENGTH} characters.`,
      };
    }

    const dateRes = validateDateString(dueDate);
    if (!dateRes.ok) return { ok: false, error: dateRes.error };

    const timeRes = validateTimeString(dueTime, { required: true });
    if (!timeRes.ok) return { ok: false, error: timeRes.error };

    const remindAt = toLocalTimestamp(dateRes.value, timeRes.value);
    if (!Number.isFinite(remindAt)) {
      return { ok: false, error: 'Could not compute reminder timestamp.' };
    }

    const duplicate = db
      .prepare(
        `SELECT id, title FROM reminders
         WHERE status = 'Pending' AND LOWER(title) = LOWER(?) AND due_date = ? AND due_time = ?
         LIMIT 1`
      )
      .get(cleanTitle, dateRes.value, timeRes.value);
    if (duplicate) {
      return {
        ok: false,
        error: `A pending reminder "${duplicate.title}" already exists for ${dateRes.value} at ${timeRes.value}.`,
      };
    }

    const now = Date.now();
    const id = createReminderId();
    db.prepare(
      `INSERT INTO reminders (id, title, description, due_date, due_time, remind_at, status, notified_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'Pending', NULL, ?, ?)`
    ).run(id, cleanTitle, cleanDesc, dateRes.value, timeRes.value, remindAt, now, now);

    return readReminder(id);
  }

  function updateReminder({ idOrTitle, title, description, dueDate, dueTime }) {
    const existing = readReminder(idOrTitle);
    if (!existing.ok) return existing;

    const current = existing.reminder;
    let nextTitle = current.title;
    let nextDesc = current.description;
    let nextDate = current.dueDate;
    let nextTime = current.dueTime;

    if (title !== undefined) {
      const cleanTitle = typeof title === 'string' ? title.trim() : '';
      if (!cleanTitle) return { ok: false, error: 'Reminder title cannot be empty.' };
      if (cleanTitle.length > MAX_TITLE_LENGTH) {
        return { ok: false, error: `Reminder title cannot exceed ${MAX_TITLE_LENGTH} characters.` };
      }
      nextTitle = cleanTitle;
    }

    if (description !== undefined) {
      if (typeof description !== 'string') {
        return { ok: false, error: 'Reminder description must be text.' };
      }
      const cleanDesc = description.trim();
      if (cleanDesc.length > MAX_DESCRIPTION_LENGTH) {
        return {
          ok: false,
          error: `Reminder description cannot exceed ${MAX_DESCRIPTION_LENGTH} characters.`,
        };
      }
      nextDesc = cleanDesc;
    }

    if (dueDate !== undefined) {
      const dateRes = validateDateString(dueDate);
      if (!dateRes.ok) return { ok: false, error: dateRes.error };
      nextDate = dateRes.value;
    }

    if (dueTime !== undefined) {
      const timeRes = validateTimeString(dueTime, { required: true });
      if (!timeRes.ok) return { ok: false, error: timeRes.error };
      nextTime = timeRes.value;
    }

    const nextRemindAt = toLocalTimestamp(nextDate, nextTime);
    if (!Number.isFinite(nextRemindAt)) {
      return { ok: false, error: 'Invalid reminder date/time.' };
    }

    const scheduleChanged = nextDate !== current.dueDate || nextTime !== current.dueTime;
    const nextNotifiedAt =
      scheduleChanged && nextRemindAt > Date.now() ? null : current.notifiedAt;

    const updatedAt = Date.now();
    db.prepare(
      `UPDATE reminders
       SET title = ?, description = ?, due_date = ?, due_time = ?, remind_at = ?, notified_at = ?, updated_at = ?
       WHERE id = ?`
    ).run(
      nextTitle,
      nextDesc,
      nextDate,
      nextTime,
      nextRemindAt,
      nextNotifiedAt,
      updatedAt,
      current.id
    );

    return readReminder(current.id);
  }

  function completeReminder(idOrTitle) {
    const existing = readReminder(idOrTitle);
    if (!existing.ok) return existing;
    db.prepare("UPDATE reminders SET status = 'Completed', updated_at = ? WHERE id = ?").run(
      Date.now(),
      existing.reminder.id
    );
    return readReminder(existing.reminder.id);
  }

  function cancelReminder(idOrTitle) {
    const existing = readReminder(idOrTitle);
    if (!existing.ok) return existing;
    if (existing.reminder.status === 'Cancelled') {
      return { ok: true, reminder: existing.reminder, alreadyCancelled: true };
    }
    db.prepare("UPDATE reminders SET status = 'Cancelled', updated_at = ? WHERE id = ?").run(
      Date.now(),
      existing.reminder.id
    );
    return readReminder(existing.reminder.id);
  }

  function getDueUnnotifiedReminders(nowMs = Date.now()) {
    const rows = db
      .prepare(
        `SELECT * FROM reminders
         WHERE status = 'Pending' AND notified_at IS NULL AND remind_at <= ?
         ORDER BY remind_at ASC`
      )
      .all(nowMs);
    return rows.map((r) => rowToReminder(r, nowMs));
  }

  function getNextScheduledReminder(nowMs = Date.now()) {
    const row = db
      .prepare(
        `SELECT * FROM reminders
         WHERE status = 'Pending' AND notified_at IS NULL AND remind_at > ?
         ORDER BY remind_at ASC
         LIMIT 1`
      )
      .get(nowMs);
    return row ? rowToReminder(row, nowMs) : null;
  }

  function markNotified(id, notifiedAt = Date.now()) {
    const info = db
      .prepare(
        `UPDATE reminders
         SET notified_at = ?, updated_at = ?
         WHERE id = ? AND status = 'Pending' AND notified_at IS NULL`
      )
      .run(notifiedAt, notifiedAt, id);
    return info.changes > 0;
  }

  function recomputeTimestampsForLocalTimezone() {
    const pendingRows = db
      .prepare("SELECT id, due_date, due_time, remind_at FROM reminders WHERE status = 'Pending'")
      .all();

    let updatedCount = 0;
    const updateStmt = db.prepare('UPDATE reminders SET remind_at = ? WHERE id = ?');

    db.exec('BEGIN');
    try {
      for (const row of pendingRows) {
        const recalculated = toLocalTimestamp(row.due_date, row.due_time);
        if (Number.isFinite(recalculated) && recalculated !== row.remind_at) {
          updateStmt.run(recalculated, row.id);
          updatedCount += 1;
        }
      }
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
    return updatedCount;
  }

  return {
    listReminders,
    readReminder,
    createReminder,
    updateReminder,
    completeReminder,
    cancelReminder,
    getDueUnnotifiedReminders,
    getNextScheduledReminder,
    markNotified,
    recomputeTimestampsForLocalTimezone,
  };
}
