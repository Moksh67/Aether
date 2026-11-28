const STATUS_BADGES = {
  pending_approval: {
    label: 'Awaiting Confirmation',
    className: 'bg-violet-500/20 border-violet-400/35 text-violet-200',
  },
  executing: {
    label: 'Executing…',
    className: 'bg-cyan-500/20 border-cyan-400/35 text-cyan-200 animate-pulse',
  },
  completed: {
    label: 'Completed',
    className: 'bg-emerald-500/20 border-emerald-400/35 text-emerald-300',
  },
  failed: {
    label: 'Failed',
    className: 'bg-rose-500/20 border-rose-400/35 text-rose-300',
  },
  cancelled: {
    label: 'Cancelled',
    className: 'bg-slate-500/20 border-slate-400/30 text-slate-300',
  },
};

function formatArgValue(val) {
  if (typeof val !== 'string') return JSON.stringify(val);
  return val.length > 140 ? `${val.slice(0, 140)}…` : val;
}

export function ActionCard({ action, onConfirm, onCancel }) {
  if (!action) return null;

  const isPending = action.status === 'pending_approval';
  const isExecuting = action.status === 'executing';
  const isDestructive = action.permission === 'destructive';
  const statusBadge = STATUS_BADGES[action.status] || STATUS_BADGES.pending_approval;
  const argEntries = Object.entries(action.arguments || {});

  return (
    <div
      data-testid="action-card"
      data-action-status={action.status}
      className={`mt-2.5 rounded-xl border p-3 text-left transition-all duration-150 ${
        isDestructive && isPending
          ? 'bg-rose-950/30 border-rose-400/40'
          : 'bg-[#0e121c]/90 border-violet-400/30'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[12px] font-semibold text-white truncate">
            {action.toolName}
          </div>
          <p className="text-[11px] text-slate-400 leading-snug mt-0.5">
            {action.description}
          </p>
        </div>
        <span
          className={`shrink-0 px-2 py-0.5 rounded-full border text-[9.5px] font-medium ${statusBadge.className}`}
        >
          {statusBadge.label}
        </span>
      </div>

      <div className="mt-2 text-[10.5px] flex items-center gap-1.5">
        <span
          className={`inline-block w-1.5 h-1.5 rounded-full ${
            isDestructive ? 'bg-rose-400' : 'bg-violet-400'
          }`}
        />
        <span className={isDestructive ? 'text-rose-200' : 'text-violet-200'}>
          {action.permissionLabel}
        </span>
      </div>

      {argEntries.length > 0 && (
        <div className="mt-2 rounded-lg bg-black/30 border border-white/[0.06] px-2.5 py-2 space-y-1">
          {argEntries.map(([key, value]) => (
            <div key={key} className="text-[11px] leading-snug break-words">
              <span className="font-mono text-[10px] text-cyan-300/90 mr-1.5">{key}:</span>
              <span className="text-slate-200 select-text">{formatArgValue(value)}</span>
            </div>
          ))}
        </div>
      )}

      {action.status === 'completed' && action.result && (
        <div className="mt-2 rounded-lg bg-emerald-950/30 border border-emerald-500/25 px-2.5 py-1.5 text-[11px] text-emerald-200">
          {action.toolId === 'create_note' && (
            <span>
              Created note <strong>{action.result.title}</strong> ({action.result.id})
            </span>
          )}
          {action.toolId === 'delete_note' && (
            <span>
              Deleted note <strong>{action.result.title}</strong> ({action.result.id})
            </span>
          )}
          {action.toolId !== 'create_note' && action.toolId !== 'delete_note' && (
            <span>Action executed successfully.</span>
          )}
        </div>
      )}

      {action.status === 'failed' && action.error && (
        <div className="mt-2 rounded-lg bg-rose-950/35 border border-rose-500/30 px-2.5 py-1.5 text-[11px] text-rose-200">
          {action.error}
        </div>
      )}

      {isPending && (
        <div className="mt-2.5 flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={isExecuting}
            onClick={() => void onCancel(action.actionId)}
            className="px-2.5 py-1 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-[11px] font-medium text-slate-200 transition-all duration-150 active:scale-95 cursor-pointer disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={isExecuting}
            onClick={() => void onConfirm(action.actionId)}
            className={`px-3 py-1 rounded-lg text-[11px] font-medium text-white transition-all duration-150 active:scale-95 cursor-pointer disabled:opacity-50 ${
              isDestructive
                ? 'bg-gradient-to-r from-rose-600 to-rose-500 hover:brightness-110'
                : 'bg-gradient-to-r from-violet-600 to-cyan-500 hover:brightness-110'
            }`}
          >
            Confirm
          </button>
        </div>
      )}
    </div>
  );
}
