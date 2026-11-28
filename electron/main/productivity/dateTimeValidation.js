export const TASK_PRIORITIES = Object.freeze(['Low', 'Medium', 'High']);
export const TASK_STATUSES = Object.freeze(['Pending', 'Completed']);
export const REMINDER_STATUSES = Object.freeze(['Pending', 'Completed', 'Cancelled']);

export function getLocalTodayDateString(now = new Date()) {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getLocalCurrentTimeString(now = new Date()) {
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function validateDateString(rawDate) {
  if (typeof rawDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(rawDate.trim())) {
    return { ok: false, error: 'Due date must use YYYY-MM-DD format (e.g., 2026-11-29).' };
  }

  const trimmed = rawDate.trim();
  const [yStr, mStr, dStr] = trimmed.split('-');
  const year = Number(yStr);
  const month = Number(mStr);
  const day = Number(dStr);

  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return { ok: false, error: `Invalid calendar date "${trimmed}".` };
  }

  const probe = new Date(year, month - 1, day, 12, 0, 0, 0);
  if (
    probe.getFullYear() !== year ||
    probe.getMonth() !== month - 1 ||
    probe.getDate() !== day
  ) {
    return { ok: false, error: `Invalid calendar date "${trimmed}".` };
  }

  return { ok: true, value: trimmed };
}

export function validateTimeString(rawTime, { required = false } = {}) {
  if (rawTime === undefined || rawTime === null || (typeof rawTime === 'string' && !rawTime.trim())) {
    if (required) {
      return { ok: false, error: 'Time is required in HH:MM (24-hour) format.' };
    }
    return { ok: true, value: null };
  }

  if (typeof rawTime !== 'string' || !/^\d{1,2}:\d{2}$/.test(rawTime.trim())) {
    return { ok: false, error: 'Time must use HH:MM 24-hour format (e.g., 19:00).' };
  }

  const [hStr, mStr] = rawTime.trim().split(':');
  const hours = Number(hStr);
  const minutes = Number(mStr);

  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) {
    return { ok: false, error: `Invalid time "${rawTime}". Hours must be 00-23 and minutes 00-59.` };
  }

  return {
    ok: true,
    value: `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`,
  };
}

export function normalizePriority(rawPriority) {
  if (rawPriority === undefined || rawPriority === null || rawPriority === '') {
    return { ok: true, value: 'Medium' };
  }
  if (typeof rawPriority !== 'string') {
    return { ok: false, error: 'Priority must be Low, Medium, or High.' };
  }
  const match = TASK_PRIORITIES.find((p) => p.toLowerCase() === rawPriority.trim().toLowerCase());
  if (!match) {
    return { ok: false, error: `Invalid priority "${rawPriority}". Must be Low, Medium, or High.` };
  }
  return { ok: true, value: match };
}

export function toLocalTimestamp(dueDate, dueTime = '09:00') {
  const dateRes = validateDateString(dueDate);
  if (!dateRes.ok) return null;
  const timeRes = validateTimeString(dueTime, { required: true });
  if (!timeRes.ok) return null;

  const [year, month, day] = dateRes.value.split('-').map(Number);
  const [hours, minutes] = timeRes.value.split(':').map(Number);
  return new Date(year, month - 1, day, hours, minutes, 0, 0).getTime();
}

export function isTaskOverdue(task, now = new Date()) {
  if (!task || task.status !== 'Pending') return false;
  const today = getLocalTodayDateString(now);
  if (task.dueDate < today) return true;
  if (task.dueDate > today) return false;
  if (!task.dueTime) return false;
  return task.dueTime < getLocalCurrentTimeString(now);
}
