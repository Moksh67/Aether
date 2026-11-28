import { useMemo, useState } from 'react';

const PRIORITY_STYLES = {
  High: 'bg-rose-500/15 border-rose-400/35 text-rose-300',
  Medium: 'bg-violet-500/15 border-violet-400/35 text-violet-200',
  Low: 'bg-cyan-500/15 border-cyan-400/35 text-cyan-300',
};

export function TasksView({ productivity, onNavigateTab }) {
  const {
    dashboard,
    createTask,
    updateTask,
    completeTask,
    reopenTask,
    deleteTask,
  } = productivity;

  const [search, setSearch] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [errorMsg, setErrorMsg] = useState(null);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [dueDate, setDueDate] = useState(dashboard.today || new Date().toISOString().slice(0, 10));
  const [dueTime, setDueTime] = useState('');
  const [priority, setPriority] = useState('Medium');

  const filteredTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return dashboard.tasks || [];
    return (dashboard.tasks || []).filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        (t.description || '').toLowerCase().includes(q)
    );
  }, [dashboard.tasks, search]);

  function openNewForm() {
    setEditingId(null);
    setTitle('');
    setDescription('');
    setDueDate(dashboard.today || new Date().toISOString().slice(0, 10));
    setDueTime('');
    setPriority('Medium');
    setErrorMsg(null);
    setShowForm(true);
  }

  function openEditForm(task) {
    setEditingId(task.id);
    setTitle(task.title);
    setDescription(task.description || '');
    setDueDate(task.dueDate);
    setDueTime(task.dueTime || '');
    setPriority(task.priority);
    setErrorMsg(null);
    setShowForm(true);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setErrorMsg(null);
    const payload = {
      title,
      description,
      dueDate,
      dueTime: dueTime.trim() ? dueTime.trim() : null,
      priority,
    };

    const res = editingId
      ? await updateTask({ idOrTitle: editingId, ...payload })
      : await createTask(payload);

    if (!res?.ok) {
      setErrorMsg(res?.error || 'Could not save task.');
      return;
    }
    setShowForm(false);
    setEditingId(null);
  }

  async function handleToggle(task) {
    setErrorMsg(null);
    const res =
      task.status === 'Completed' ? await reopenTask(task.id) : await completeTask(task.id);
    if (!res?.ok) {
      setErrorMsg(res?.error || 'Failed to update task status.');
    }
  }

  async function handleConfirmDelete(id) {
    setErrorMsg(null);
    const res = await deleteTask(id);
    setConfirmDeleteId(null);
    if (!res?.ok) {
      setErrorMsg(res?.error || 'Could not delete task.');
    }
  }

  const ov = dashboard.overview || {};

  return (
    <div className="flex-1 overflow-y-auto panel-scrollbar px-3.5 py-3 space-y-3">
      {/* Compact Overview grid */}
      <div className="grid grid-cols-4 gap-1.5" data-testid="productivity-overview">
        <div className="rounded-xl bg-[#131825] border border-white/[0.08] px-2 py-1.5 text-center">
          <div className="text-[13px] font-semibold text-white">{ov.pendingTasks || 0}</div>
          <div className="text-[9.5px] text-slate-400">Pending</div>
        </div>
        <div className="rounded-xl bg-[#131825] border border-white/[0.08] px-2 py-1.5 text-center">
          <div className="text-[13px] font-semibold text-emerald-300">{ov.completedTasks || 0}</div>
          <div className="text-[9.5px] text-slate-400">Done</div>
        </div>
        <div className="rounded-xl bg-[#131825] border border-white/[0.08] px-2 py-1.5 text-center">
          <div className={`text-[13px] font-semibold ${ov.overdueTasks ? 'text-rose-300' : 'text-slate-200'}`}>
            {ov.overdueTasks || 0}
          </div>
          <div className="text-[9.5px] text-slate-400">Overdue</div>
        </div>
        <button
          type="button"
          onClick={() => onNavigateTab?.('reminders')}
          className="rounded-xl bg-[#131825] hover:bg-[#192032] border border-white/[0.08] px-2 py-1.5 text-center transition-colors cursor-pointer"
        >
          <div className="text-[13px] font-semibold text-cyan-300">{ov.upcomingReminders || 0}</div>
          <div className="text-[9.5px] text-slate-400">Reminders</div>
        </button>
      </div>

      {/* Search & New Task button */}
      <div className="flex items-center gap-1.5">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search tasks…"
          className="flex-1 min-w-0 rounded-xl bg-[#121622] border border-white/10 focus:border-cyan-400/50 px-2.5 py-1.5 text-[11.5px] text-slate-100 placeholder:text-slate-500 focus:outline-none select-text"
        />
        <button
          type="button"
          onClick={openNewForm}
          className="px-2.5 py-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-cyan-500 text-white text-[11px] font-medium hover:brightness-110 transition cursor-pointer shrink-0"
        >
          + Task
        </button>
      </div>

      {errorMsg && (
        <div role="alert" className="rounded-lg bg-rose-950/40 border border-rose-500/30 px-2.5 py-1.5 text-[11px] text-rose-200">
          {errorMsg}
        </div>
      )}

      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="rounded-xl bg-[#131826] border border-violet-400/30 p-2.5 space-y-2"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-slate-200">
              {editingId ? 'Edit Task' : 'New Task'}
            </span>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="text-[11px] text-slate-400 hover:text-white cursor-pointer"
            >
              Cancel
            </button>
          </div>
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Task title"
            className="w-full rounded-lg bg-[#0b0e16] border border-white/10 px-2.5 py-1.5 text-[11.5px] text-white focus:outline-none focus:border-cyan-400/60 select-text"
          />
          <div className="grid grid-cols-3 gap-1.5">
            <input
              type="date"
              required
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="rounded-lg bg-[#0b0e16] border border-white/10 px-2 py-1 text-[10.5px] text-slate-200 focus:outline-none focus:border-cyan-400/60"
            />
            <input
              type="time"
              value={dueTime}
              onChange={(e) => setDueTime(e.target.value)}
              className="rounded-lg bg-[#0b0e16] border border-white/10 px-2 py-1 text-[10.5px] text-slate-200 focus:outline-none focus:border-cyan-400/60"
            />
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value)}
              className="rounded-lg bg-[#0b0e16] border border-white/10 px-2 py-1 text-[10.5px] text-slate-200 focus:outline-none focus:border-cyan-400/60"
            >
              <option value="Low">Low</option>
              <option value="Medium">Medium</option>
              <option value="High">High</option>
            </select>
          </div>
          <textarea
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Optional description"
            className="w-full rounded-lg bg-[#0b0e16] border border-white/10 px-2.5 py-1 text-[11px] text-slate-200 focus:outline-none focus:border-cyan-400/60 resize-none select-text"
          />
          <div className="flex justify-end">
            <button
              type="submit"
              className="px-3 py-1 rounded-lg bg-gradient-to-r from-violet-600 to-cyan-500 text-white text-[11px] font-medium hover:brightness-110 cursor-pointer"
            >
              {editingId ? 'Save Changes' : 'Create Task'}
            </button>
          </div>
        </form>
      )}

      {/* Today's Tasks */}
      {!search.trim() && (dashboard.todaysTasks || []).length > 0 && (
        <section className="space-y-1.5">
          <h3 className="text-[10.5px] font-semibold uppercase tracking-wider text-cyan-300/90">
            Today&apos;s Tasks
          </h3>
          {dashboard.todaysTasks.map((task) => (
            <div
              key={`today-${task.id}`}
              className="rounded-xl bg-[#131825] border border-cyan-400/20 px-2.5 py-2 flex items-center justify-between gap-2"
            >
              <div className="flex items-center gap-2 min-w-0">
                <input
                  type="checkbox"
                  checked={task.status === 'Completed'}
                  onChange={() => void handleToggle(task)}
                  aria-label={`Toggle ${task.title}`}
                  className="accent-cyan-400 cursor-pointer shrink-0"
                />
                <div className="min-w-0">
                  <div
                    className={`text-[11.5px] font-medium truncate ${
                      task.status === 'Completed' ? 'line-through text-slate-500' : 'text-slate-100'
                    }`}
                  >
                    {task.title}
                  </div>
                  {task.dueTime && (
                    <div className="text-[10px] text-slate-400">{task.dueTime}</div>
                  )}
                </div>
              </div>
              <span
                className={`px-1.5 py-0.5 rounded border text-[9.5px] font-medium shrink-0 ${
                  PRIORITY_STYLES[task.priority] || PRIORITY_STYLES.Medium
                }`}
              >
                {task.priority}
              </span>
            </div>
          ))}
        </section>
      )}

      {/* Upcoming Chronological Feed */}
      {!search.trim() && (dashboard.upcomingItems || []).length > 0 && (
        <section className="space-y-1.5">
          <h3 className="text-[10.5px] font-semibold uppercase tracking-wider text-violet-300/90">
            Upcoming
          </h3>
          <div className="space-y-1">
            {dashboard.upcomingItems.slice(0, 4).map((item) => (
              <div
                key={`${item.kind}-${item.id}`}
                className="rounded-lg bg-[#10141f] border border-white/[0.06] px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px]"
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <span
                    className={`px-1.5 py-0.2 rounded text-[9px] font-semibold uppercase ${
                      item.kind === 'reminder'
                        ? 'bg-cyan-500/15 text-cyan-300'
                        : 'bg-violet-500/15 text-violet-200'
                    }`}
                  >
                    {item.kind}
                  </span>
                  <span className="text-slate-200 truncate">{item.title}</span>
                </div>
                <span className="text-[10px] text-slate-400 shrink-0">
                  {item.dueDate}
                  {item.dueTime ? ` ${item.dueTime}` : ''}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* All / Filtered Tasks */}
      <section className="space-y-1.5">
        <h3 className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
          {search.trim() ? 'Matching Tasks' : 'All Tasks'}
        </h3>
        {filteredTasks.length === 0 ? (
          <p className="text-[11.5px] text-slate-500 py-4 text-center">
            No tasks found. Create one above or ask Aether in Chat.
          </p>
        ) : (
          filteredTasks.map((task) => (
            <div
              key={task.id}
              data-testid="task-card"
              className={`rounded-xl border px-2.5 py-2 space-y-1.5 ${
                task.isOverdue
                  ? 'bg-rose-950/20 border-rose-400/30'
                  : 'bg-[#131723] border-white/[0.08]'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2 min-w-0">
                  <input
                    type="checkbox"
                    checked={task.status === 'Completed'}
                    onChange={() => void handleToggle(task)}
                    aria-label={`Complete ${task.title}`}
                    className="mt-0.5 accent-cyan-400 cursor-pointer shrink-0"
                  />
                  <div className="min-w-0">
                    <div
                      className={`text-[12px] font-medium leading-snug break-words ${
                        task.status === 'Completed' ? 'line-through text-slate-500' : 'text-slate-100'
                      }`}
                    >
                      {task.title}
                    </div>
                    {task.description && (
                      <p className="text-[10.5px] text-slate-400 mt-0.5 line-clamp-2">
                        {task.description}
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[10px] text-slate-400">
                      <span>
                        {task.dueDate}
                        {task.dueTime ? ` • ${task.dueTime}` : ''}
                      </span>
                      {task.isOverdue && (
                        <span className="text-rose-300 font-medium">Overdue</span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <span
                    className={`px-1.5 py-0.5 rounded border text-[9px] font-medium ${
                      PRIORITY_STYLES[task.priority] || PRIORITY_STYLES.Medium
                    }`}
                  >
                    {task.priority}
                  </span>
                  <button
                    type="button"
                    onClick={() => openEditForm(task)}
                    className="px-1.5 py-0.5 rounded text-[10px] text-slate-400 hover:text-cyan-300 hover:bg-white/5 cursor-pointer"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(task.id)}
                    className="px-1.5 py-0.5 rounded text-[10px] text-slate-400 hover:text-rose-300 hover:bg-rose-500/10 cursor-pointer"
                  >
                    Del
                  </button>
                </div>
              </div>

              {confirmDeleteId === task.id && (
                <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-white/[0.06] text-[10.5px]">
                  <span className="text-rose-200">Delete this task permanently?</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="px-2 py-0.5 rounded bg-white/5 text-slate-300 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleConfirmDelete(task.id)}
                      className="px-2 py-0.5 rounded bg-rose-600 text-white cursor-pointer"
                    >
                      Confirm
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))
        )}
      </section>
    </div>
  );
}
