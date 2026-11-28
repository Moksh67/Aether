import { useState } from 'react';

function getVisibleTasks(briefing) {
  const priorityTasks = [
    ...(briefing?.overdueTasks || []),
    ...(briefing?.dueTodayTasks || []),
  ];
  const uniquePriorities = [...new Map(priorityTasks.map((task) => [task.id, task])).values()];
  const priorityIds = new Set(uniquePriorities.map((task) => task.id));
  const upcomingDeadlines = (briefing?.upcomingDeadlines || []).filter(
    (task) => !priorityIds.has(task.id)
  );
  const visiblePriorities = uniquePriorities.slice(0, 2);
  return [
    ...visiblePriorities,
    ...upcomingDeadlines.slice(0, 3 - visiblePriorities.length),
  ];
}

function Icon({ children }) {
  return (
    <svg
      viewBox="0 0 20 20"
      className="h-3.5 w-3.5 shrink-0"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export function DailyBriefing({
  briefing,
  loading,
  error,
  onRefresh,
  onOpenTasks,
  onOpenReminders,
  onCompleteTask,
}) {
  const [completingId, setCompletingId] = useState(null);
  const [taskError, setTaskError] = useState(null);
  const tasks = getVisibleTasks(briefing);

  async function handleCompleteTask(task) {
    setCompletingId(task.id);
    setTaskError(null);
    try {
      const result = await onCompleteTask(task.id);
      if (!result?.ok) {
        throw new Error(result?.error || 'Could not mark the task complete.');
      }
      await onRefresh();
    } catch (actionError) {
      setTaskError(
        actionError instanceof Error
          ? actionError.message
          : 'Could not mark the task complete.'
      );
    } finally {
      setCompletingId(null);
    }
  }

  return (
    <section
      aria-labelledby="daily-briefing-title"
      className="message-enter w-full rounded-2xl border border-violet-400/20 bg-gradient-to-br from-[#171727] via-[#131723] to-[#101a25] p-3 text-left shadow-[0_8px_24px_rgba(7,10,20,0.28)]"
    >
      <header className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-[0.12em] text-cyan-300">
            <Icon>
              <path strokeLinecap="round" strokeLinejoin="round" d="M10 2.5v2m0 11v2M2.5 10h2m11 0h2M4.7 4.7l1.4 1.4m7.8 7.8 1.4 1.4m0-10.6-1.4 1.4m-7.8 7.8-1.4 1.4" />
              <circle cx="10" cy="10" r="4" />
            </Icon>
            Daily briefing
          </div>
          <h2 id="daily-briefing-title" className="mt-1 text-[13px] font-semibold text-white">
            {briefing?.greeting || 'Your day at a glance'}
          </h2>
          {briefing?.dateLabel && (
            <p className="mt-0.5 text-[10.5px] text-slate-400">{briefing.dateLabel}</p>
          )}
        </div>
        <button
          type="button"
          onClick={() => void onRefresh()}
          disabled={loading}
          aria-label="Refresh daily briefing"
          className="flex shrink-0 items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1.5 text-[10px] text-slate-300 transition-colors hover:border-cyan-300/30 hover:text-cyan-200 disabled:cursor-wait disabled:opacity-50"
        >
          <Icon>
            <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 7.5A7 7 0 004.4 5.2L3 6.5m0 0V3.8m0 2.7h2.7M3.5 12.5a7 7 0 0012.1 2.3L17 13.5m0 0v2.7m0-2.7h-2.7" />
          </Icon>
          Refresh
        </button>
      </header>

      {loading && !briefing ? (
        <p className="mt-3 text-[11px] text-slate-400" role="status">
          Gathering your schedule…
        </p>
      ) : error ? (
        <div className="mt-3 rounded-xl border border-rose-400/20 bg-rose-950/20 px-2.5 py-2">
          <p className="text-[11px] text-rose-200" role="alert">{error}</p>
          <button
            type="button"
            onClick={() => void onRefresh()}
            className="mt-1 text-[10px] font-medium text-cyan-200 hover:text-cyan-100"
          >
            Try again
          </button>
        </div>
      ) : briefing ? (
        <>
          <div className="mt-3 grid grid-cols-2 gap-1.5">
            <div className="rounded-xl border border-white/[0.07] bg-white/[0.035] px-2.5 py-2">
              <p className="text-[9.5px] text-slate-400">Due today</p>
              <p className="mt-0.5 text-[15px] font-semibold text-cyan-200">{briefing.dueTodayCount}</p>
            </div>
            <div className="rounded-xl border border-white/[0.07] bg-white/[0.035] px-2.5 py-2">
              <p className="text-[9.5px] text-slate-400">Overdue</p>
              <p className={`mt-0.5 text-[15px] font-semibold ${briefing.overdueTaskCount ? 'text-amber-200' : 'text-slate-200'}`}>
                {briefing.overdueTaskCount}
              </p>
            </div>
          </div>

          <div className="mt-2.5 rounded-xl border border-violet-300/10 bg-violet-300/[0.035] px-2.5 py-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[9px] font-semibold uppercase tracking-wide text-violet-200/80">
                Overview
              </p>
              {briefing.aiUnavailable && (
                <span className="text-[9px] text-slate-500">Schedule summary</span>
              )}
            </div>
            <p className="mt-1 text-[10.5px] leading-relaxed text-slate-300" aria-live="polite">
              {briefing.summary}
            </p>
          </div>

          {tasks.length > 0 && (
            <div className="mt-2.5">
              <p className="mb-1 text-[9px] font-semibold uppercase tracking-wide text-slate-500">
                Priorities &amp; upcoming deadlines
              </p>
              <ul className="space-y-1">
                {tasks.map((task) => (
                  <li key={task.id} className="flex items-center gap-2 rounded-lg bg-white/[0.025] px-2 py-1.5">
                    <span className="min-w-0 flex-1 truncate text-[10.5px] text-slate-200" title={task.title}>
                      {task.title}
                      <span className="ml-1.5 text-[9px] text-slate-500">
                        {task.isOverdue
                          ? 'Overdue'
                          : task.dueDate === briefing.date
                            ? 'Today'
                            : task.dueDate}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCompleteTask(task)}
                      disabled={completingId !== null}
                      aria-label={`Mark ${task.title} complete`}
                      className="shrink-0 rounded-md border border-emerald-300/15 p-1 text-emerald-200/80 hover:bg-emerald-300/10 hover:text-emerald-100 disabled:opacity-40"
                    >
                      <Icon>
                        <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 10.5 3.5 3.5 7.5-8" />
                      </Icon>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {briefing.upcomingReminders?.length > 0 && (
            <div className="mt-2.5">
              <p className="mb-1 text-[9px] font-semibold uppercase tracking-wide text-slate-500">
                Upcoming reminders
              </p>
              <ul className="space-y-1">
                {briefing.upcomingReminders.slice(0, 2).map((reminder) => (
                  <li key={reminder.id} className="flex items-center justify-between gap-2 text-[10.5px]">
                    <span className="truncate text-slate-300">{reminder.title}</span>
                    <span className="shrink-0 text-[9px] text-slate-500">
                      {reminder.dueDate} · {reminder.dueTime}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {taskError && (
            <p className="mt-2 text-[10px] text-rose-200" role="alert">{taskError}</p>
          )}

          <footer className="mt-3 flex items-center justify-between border-t border-white/[0.07] pt-2">
            <button
              type="button"
              onClick={onOpenTasks}
              className="text-[10px] font-medium text-cyan-200 hover:text-cyan-100"
            >
              Open Tasks
            </button>
            <button
              type="button"
              onClick={onOpenReminders}
              className="text-[10px] font-medium text-violet-200 hover:text-violet-100"
            >
              Open Reminders
            </button>
          </footer>
        </>
      ) : (
        <p className="mt-3 text-[11px] text-slate-400" role="status">
          {loading ? 'Refreshing your schedule…' : 'Your briefing has not loaded yet.'}
        </p>
      )}
    </section>
  );
}
