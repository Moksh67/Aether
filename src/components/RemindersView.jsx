import { useState } from 'react';

export function RemindersView({ productivity }) {
  const {
    dashboard,
    highlightedReminderId,
    clearHighlightedReminder,
    createReminder,
    updateReminder,
    completeReminder,
    cancelReminder,
  } = productivity;

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [confirmCancelId, setConfirmCancelId] = useState(null);
  const [errorMsg, setErrorMsg] = useState(null);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [dueDate, setDueDate] = useState(dashboard.today || new Date().toISOString().slice(0, 10));
  const [dueTime, setDueTime] = useState('19:00');

  function openNewForm() {
    setEditingId(null);
    setTitle('');
    setDescription('');
    setDueDate(dashboard.today || new Date().toISOString().slice(0, 10));
    setDueTime('19:00');
    setErrorMsg(null);
    setShowForm(true);
  }

  function openEditForm(rem) {
    setEditingId(rem.id);
    setTitle(rem.title);
    setDescription(rem.description || '');
    setDueDate(rem.dueDate);
    setDueTime(rem.dueTime);
    setErrorMsg(null);
    setShowForm(true);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setErrorMsg(null);
    const payload = { title, description, dueDate, dueTime };
    const res = editingId
      ? await updateReminder({ idOrTitle: editingId, ...payload })
      : await createReminder(payload);

    if (!res?.ok) {
      setErrorMsg(res?.error || 'Could not save reminder.');
      return;
    }
    setShowForm(false);
    setEditingId(null);
  }

  async function handleComplete(id) {
    setErrorMsg(null);
    const res = await completeReminder(id);
    if (!res?.ok) setErrorMsg(res?.error || 'Could not complete reminder.');
  }

  async function handleConfirmCancel(id) {
    setErrorMsg(null);
    const res = await cancelReminder(id);
    setConfirmCancelId(null);
    if (!res?.ok) setErrorMsg(res?.error || 'Could not cancel reminder.');
  }

  const reminders = dashboard.reminders || [];
  const overdue = reminders.filter((r) => r.status === 'Pending' && r.isOverdue);
  const upcoming = reminders.filter((r) => r.status === 'Pending' && !r.isOverdue);
  const history = reminders.filter((r) => r.status !== 'Pending');

  const renderCard = (rem) => {
    const isHighlighted = highlightedReminderId === rem.id;
    return (
      <div
        key={rem.id}
        data-testid="reminder-card"
        onClick={() => isHighlighted && clearHighlightedReminder?.()}
        className={`rounded-xl border px-2.5 py-2 space-y-1.5 transition-colors ${
          isHighlighted
            ? 'bg-cyan-950/35 border-cyan-400/70'
            : rem.isOverdue
              ? 'bg-rose-950/25 border-rose-400/35'
              : 'bg-[#131723] border-white/[0.08]'
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="text-[12px] font-medium text-slate-100 truncate">
                {rem.title}
              </span>
              {rem.isOverdue && (
                <span className="px-1.5 py-0.2 rounded bg-rose-500/20 text-rose-300 text-[9px] font-semibold">
                  Overdue
                </span>
              )}
              {rem.status !== 'Pending' && (
                <span className="px-1.5 py-0.2 rounded bg-white/10 text-slate-300 text-[9px]">
                  {rem.status}
                </span>
              )}
            </div>
            {rem.description && (
              <p className="text-[10.5px] text-slate-400 mt-0.5">{rem.description}</p>
            )}
            <div className="text-[10px] text-slate-400 mt-0.5">
              {rem.dueDate} at {rem.dueTime}
              {rem.notifiedAt ? ' • Notified' : ''}
            </div>
          </div>

          {rem.status === 'Pending' && (
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => void handleComplete(rem.id)}
                className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/30 text-[10px] text-emerald-300 hover:bg-emerald-500/25 cursor-pointer"
              >
                Done
              </button>
              <button
                type="button"
                onClick={() => openEditForm(rem)}
                className="px-1.5 py-0.5 rounded text-[10px] text-slate-400 hover:text-cyan-300 hover:bg-white/5 cursor-pointer"
              >
                Edit
              </button>
              <button
                type="button"
                onClick={() => setConfirmCancelId(rem.id)}
                className="px-1.5 py-0.5 rounded text-[10px] text-slate-400 hover:text-rose-300 hover:bg-rose-500/10 cursor-pointer"
              >
                Cancel
              </button>
            </div>
          )}
        </div>

        {confirmCancelId === rem.id && (
          <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-white/[0.06] text-[10.5px]">
            <span className="text-rose-200">Cancel this reminder?</span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setConfirmCancelId(null)}
                className="px-2 py-0.5 rounded bg-white/5 text-slate-300 cursor-pointer"
              >
                Keep
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmCancel(rem.id)}
                className="px-2 py-0.5 rounded bg-rose-600 text-white cursor-pointer"
              >
                Confirm
              </button>
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="flex-1 overflow-y-auto panel-scrollbar px-3.5 py-3 space-y-3">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-[12.5px] font-semibold text-white">Reminders</h2>
          <p className="text-[10.5px] text-slate-400">
            Local desktop notifications with restart recovery
          </p>
        </div>
        <button
          type="button"
          onClick={openNewForm}
          className="px-2.5 py-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-cyan-500 text-white text-[11px] font-medium hover:brightness-110 transition cursor-pointer shrink-0"
        >
          + Reminder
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
              {editingId ? 'Edit Reminder' : 'New Reminder'}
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
            placeholder="Reminder title"
            className="w-full rounded-lg bg-[#0b0e16] border border-white/10 px-2.5 py-1.5 text-[11.5px] text-white focus:outline-none focus:border-cyan-400/60 select-text"
          />
          <div className="grid grid-cols-2 gap-1.5">
            <input
              type="date"
              required
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="rounded-lg bg-[#0b0e16] border border-white/10 px-2 py-1 text-[10.5px] text-slate-200 focus:outline-none focus:border-cyan-400/60"
            />
            <input
              type="time"
              required
              value={dueTime}
              onChange={(e) => setDueTime(e.target.value)}
              className="rounded-lg bg-[#0b0e16] border border-white/10 px-2 py-1 text-[10.5px] text-slate-200 focus:outline-none focus:border-cyan-400/60"
            />
          </div>
          <input
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Optional note or context"
            className="w-full rounded-lg bg-[#0b0e16] border border-white/10 px-2.5 py-1 text-[11px] text-slate-200 focus:outline-none focus:border-cyan-400/60 select-text"
          />
          <div className="flex justify-end">
            <button
              type="submit"
              className="px-3 py-1 rounded-lg bg-gradient-to-r from-violet-600 to-cyan-500 text-white text-[11px] font-medium hover:brightness-110 cursor-pointer"
            >
              {editingId ? 'Save Reminder' : 'Schedule Reminder'}
            </button>
          </div>
        </form>
      )}

      {overdue.length > 0 && (
        <section className="space-y-1.5">
          <h3 className="text-[10.5px] font-semibold uppercase tracking-wider text-rose-300">
            Overdue ({overdue.length})
          </h3>
          {overdue.map(renderCard)}
        </section>
      )}

      <section className="space-y-1.5">
        <h3 className="text-[10.5px] font-semibold uppercase tracking-wider text-cyan-300/90">
          Upcoming ({upcoming.length})
        </h3>
        {upcoming.length === 0 ? (
          <p className="text-[11.5px] text-slate-500 py-3 text-center">
            No upcoming reminders scheduled.
          </p>
        ) : (
          upcoming.map(renderCard)
        )}
      </section>

      {history.length > 0 && (
        <section className="space-y-1.5">
          <h3 className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
            Completed / Cancelled
          </h3>
          {history.map(renderCard)}
        </section>
      )}
    </div>
  );
}
