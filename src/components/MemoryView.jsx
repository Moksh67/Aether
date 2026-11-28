import { useMemo, useState } from 'react';

const CATEGORIES = [
  'All',
  'Preferences',
  'Projects',
  'Education',
  'Work',
  'Goals',
  'Routines',
  'General',
];

const EDITABLE_CATEGORIES = CATEGORIES.filter((c) => c !== 'All');

function formatShortDate(ms) {
  if (!ms) return '';
  try {
    return new Date(ms).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export function MemoryView({ memory }) {
  const {
    memories = [],
    overview = { totalCount: 0, pinnedCount: 0, categoryCounts: {} },
    categoryFilter = 'All',
    setCategoryFilter,
    search = '',
    setSearch,
    error,
    notice,
    clearError,
    clearNotice,
    createMemory,
    updateMemory,
    pinMemory,
    unpinMemory,
    deleteMemory,
    deleteAllMemories,
    exportFile,
    importFile,
    importJson,
  } = memory || {};

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [category, setCategory] = useState('General');
  const [pinned, setPinned] = useState(false);

  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [showJsonImport, setShowJsonImport] = useState(false);
  const [jsonInput, setJsonInput] = useState('');

  const filteredMemories = useMemo(() => {
    const q = (search || '').trim().toLowerCase();
    return memories.filter((item) => {
      if (categoryFilter && categoryFilter !== 'All' && item.category !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.content.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    });
  }, [memories, categoryFilter, search]);

  function openNewForm() {
    setEditingId(null);
    setTitle('');
    setContent('');
    setCategory(categoryFilter !== 'All' ? categoryFilter : 'General');
    setPinned(false);
    clearError?.();
    setShowForm(true);
  }

  function openEditForm(item) {
    setEditingId(item.id);
    setTitle(item.title);
    setContent(item.content);
    setCategory(item.category);
    setPinned(Boolean(item.pinned));
    clearError?.();
    setShowForm(true);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    const res = editingId
      ? await updateMemory({ idOrTitle: editingId, title, content, category, pinned })
      : await createMemory({ title, content, category, pinned });
    if (res?.ok) {
      setShowForm(false);
      setEditingId(null);
    }
  }

  async function handleJsonImportSubmit(e) {
    e.preventDefault();
    if (!jsonInput.trim()) return;
    const res = await importJson(jsonInput.trim());
    if (res?.ok) {
      setJsonInput('');
      setShowJsonImport(false);
    }
  }

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
      {/* Overview header */}
      <div
        data-testid="memory-overview"
        className="mx-3 mt-2.5 rounded-2xl border border-white/[0.08] bg-[#131723]/90 p-2.5 shrink-0 space-y-2"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 text-[11px]">
            <span className="text-slate-300">
              <strong className="text-white font-semibold">{overview.totalCount || 0}</strong> saved
            </span>
            <span className="text-slate-400">
              <strong className="text-violet-300 font-semibold">{overview.pinnedCount || 0}</strong> pinned
            </span>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={openNewForm}
              className="px-2 py-1 rounded-lg bg-gradient-to-r from-violet-500/35 to-cyan-500/30 border border-cyan-400/35 text-[10.5px] font-medium text-white hover:brightness-110 cursor-pointer"
            >
              + New
            </button>
            <button
              type="button"
              onClick={() => void exportFile()}
              disabled={!memories.length}
              className="px-2 py-1 rounded-lg bg-white/[0.06] text-[10.5px] text-slate-200 hover:bg-white/[0.1] disabled:opacity-40 cursor-pointer"
            >
              Export
            </button>
            <button
              type="button"
              onClick={() => void importFile()}
              className="px-2 py-1 rounded-lg bg-white/[0.06] text-[10.5px] text-slate-200 hover:bg-white/[0.1] cursor-pointer"
            >
              Import
            </button>
            <button
              type="button"
              onClick={() => setShowJsonImport((v) => !v)}
              title="Paste JSON backup"
              className="px-1.5 py-1 rounded-lg bg-white/[0.05] text-[10px] text-slate-300 hover:text-white cursor-pointer"
            >
              JSON
            </button>
            {memories.length > 0 && (
              <button
                type="button"
                onClick={() => setConfirmClearAll(true)}
                className="px-2 py-1 rounded-lg bg-rose-500/15 border border-rose-400/30 text-[10px] text-rose-200 hover:bg-rose-500/25 cursor-pointer"
              >
                Clear All
              </button>
            )}
          </div>
        </div>

        {/* Search + Category filter */}
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch?.(e.target.value)}
          placeholder="Search memories..."
          className="w-full rounded-lg border border-white/10 bg-[#0b0e16] px-2.5 py-1.5 text-[11.5px] text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400/50"
        />

        <div className="flex items-center gap-1 overflow-x-auto panel-scrollbar pb-0.5">
          {CATEGORIES.map((cat) => {
            const active = categoryFilter === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter?.(cat)}
                className={`px-2 py-0.5 rounded-full text-[10px] font-medium shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'bg-cyan-500/25 border border-cyan-400/45 text-cyan-100'
                    : 'bg-white/[0.04] border border-white/[0.06] text-slate-400 hover:text-slate-200'
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>
      </div>

      {/* Banners */}
      {error && (
        <div
          role="alert"
          className="mx-3 mt-2 rounded-xl border border-rose-500/35 bg-rose-950/40 px-2.5 py-1.5 text-[11px] text-rose-200 flex items-center justify-between gap-2 shrink-0"
        >
          <span className="truncate">{error}</span>
          <button
            type="button"
            onClick={clearError}
            className="text-[10px] text-rose-300 hover:text-white cursor-pointer shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {notice && (
        <div className="mx-3 mt-2 rounded-xl border border-emerald-500/35 bg-emerald-950/35 px-2.5 py-1.5 text-[11px] text-emerald-200 flex items-center justify-between gap-2 shrink-0">
          <span className="truncate">{notice}</span>
          <button
            type="button"
            onClick={clearNotice}
            className="text-[10px] text-emerald-300 hover:text-white cursor-pointer shrink-0"
          >
            OK
          </button>
        </div>
      )}

      {confirmClearAll && (
        <div
          data-testid="confirm-clear-all-memories"
          className="mx-3 mt-2 rounded-xl border border-rose-500/40 bg-rose-950/40 px-2.5 py-2 flex items-center justify-between gap-2 shrink-0"
        >
          <span className="text-[11px] text-rose-100">
            Delete all {memories.length} saved memories? (Tasks &amp; Notes stay safe)
          </span>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={async () => {
                setConfirmClearAll(false);
                await deleteAllMemories();
              }}
              className="px-2 py-1 rounded-lg bg-rose-500/30 border border-rose-400/50 text-[10.5px] font-medium text-white cursor-pointer"
            >
              Confirm
            </button>
            <button
              type="button"
              onClick={() => setConfirmClearAll(false)}
              className="px-2 py-1 rounded-lg bg-white/[0.08] text-[10.5px] text-slate-200 cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Body */}
      <div className="flex-1 overflow-y-auto panel-scrollbar px-3 py-2.5 space-y-2">
        {showJsonImport && (
          <form
            onSubmit={handleJsonImportSubmit}
            className="rounded-xl border border-white/10 bg-[#121624] p-2.5 space-y-2"
          >
            <p className="text-[10.5px] text-slate-300">
              Paste exported Aether Memory JSON (`{`{ "memories": [...] }`}`):
            </p>
            <textarea
              rows={3}
              value={jsonInput}
              onChange={(e) => setJsonInput(e.target.value)}
              placeholder='{"memories":[{"title":"...","content":"...","category":"Preferences"}]}'
              className="w-full rounded-lg border border-white/10 bg-[#0b0e16] px-2 py-1.5 text-[10.5px] text-slate-100 font-mono focus:outline-none"
            />
            <div className="flex justify-end gap-1.5">
              <button
                type="button"
                onClick={() => setShowJsonImport(false)}
                className="px-2 py-1 rounded-lg bg-white/[0.06] text-[10.5px] text-slate-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-2.5 py-1 rounded-lg bg-cyan-500/25 border border-cyan-400/40 text-[10.5px] text-white cursor-pointer"
              >
                Import JSON
              </button>
            </div>
          </form>
        )}

        {showForm && (
          <form
            onSubmit={handleSubmit}
            className="rounded-xl border border-cyan-400/30 bg-[#121725] p-2.5 space-y-2"
          >
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Memory title (e.g. Main project)"
                className="flex-1 rounded-lg border border-white/10 bg-[#0b0e16] px-2.5 py-1.5 text-[11.5px] text-white placeholder:text-slate-500 focus:outline-none"
              />
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="rounded-lg border border-white/10 bg-[#0b0e16] px-2 py-1.5 text-[11px] text-slate-200 focus:outline-none"
              >
                {EDITABLE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <textarea
              rows={2}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="What should Aether remember?"
              className="w-full rounded-lg border border-white/10 bg-[#0b0e16] px-2.5 py-1.5 text-[11.5px] text-slate-100 placeholder:text-slate-500 focus:outline-none resize-none"
            />

            <div className="flex items-center justify-between gap-2">
              <label className="flex items-center gap-1.5 text-[10.5px] text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={pinned}
                  onChange={(e) => setPinned(e.target.checked)}
                  className="accent-violet-400"
                />
                Pin memory
              </label>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setShowForm(false);
                    setEditingId(null);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-white/[0.06] text-[11px] text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-2.5 py-1 rounded-lg bg-gradient-to-r from-violet-500 to-cyan-500 text-[11px] font-medium text-white cursor-pointer"
                >
                  {editingId ? 'Save Changes' : 'Save Memory'}
                </button>
              </div>
            </div>
          </form>
        )}

        {filteredMemories.length === 0 ? (
          <div
            data-testid="memory-empty-state"
            className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-4 text-center space-y-1"
          >
            <p className="text-[12px] text-slate-300">
              {memories.length === 0
                ? 'No persistent memories saved yet.'
                : 'No memories match the current filter.'}
            </p>
            <p className="text-[10.5px] text-slate-500">
              Tell Aether &quot;Remember that...&quot; in chat or add one manually above.
            </p>
          </div>
        ) : (
          filteredMemories.map((item) => (
            <div
              key={item.id}
              data-testid="memory-card"
              className={`rounded-xl border px-2.5 py-2 space-y-1.5 transition-all duration-150 ${
                item.pinned
                  ? 'bg-violet-950/20 border-violet-400/35'
                  : 'bg-[#131723] border-white/[0.08]'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[12px] font-medium text-white truncate">
                      {item.title}
                    </span>
                    <span className="px-1.5 py-0.2 rounded bg-cyan-500/15 text-cyan-200 text-[9px] font-medium">
                      {item.category}
                    </span>
                    {item.pinned && (
                      <span className="px-1.5 py-0.2 rounded bg-violet-500/20 text-violet-200 text-[9px] font-semibold">
                        Pinned
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-300 mt-1 leading-snug whitespace-pre-wrap select-text">
                    {item.content}
                  </p>
                  <p className="text-[9.5px] text-slate-500 mt-1">
                    Created {formatShortDate(item.createdAt)} • Updated {formatShortDate(item.updatedAt)}
                  </p>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      void (item.pinned ? unpinMemory(item.id) : pinMemory(item.id))
                    }
                    className={`px-1.5 py-0.5 rounded text-[10px] cursor-pointer ${
                      item.pinned
                        ? 'bg-violet-500/20 text-violet-200'
                        : 'text-slate-400 hover:text-violet-200 hover:bg-white/5'
                    }`}
                  >
                    {item.pinned ? 'Unpin' : 'Pin'}
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditForm(item)}
                    className="px-1.5 py-0.5 rounded text-[10px] text-slate-400 hover:text-cyan-300 hover:bg-white/5 cursor-pointer"
                  >
                    Edit
                  </button>
                  {confirmDeleteId === item.id ? (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmDeleteId(null);
                          void deleteMemory(item.id);
                        }}
                        className="px-1.5 py-0.5 rounded bg-rose-500/25 text-rose-100 text-[10px] cursor-pointer"
                      >
                        Confirm
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="px-1 py-0.5 rounded text-slate-400 text-[10px] cursor-pointer"
                      >
                        No
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(item.id)}
                      className="px-1.5 py-0.5 rounded text-[10px] text-rose-300 hover:bg-rose-500/15 cursor-pointer"
                    >
                      Delete
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
