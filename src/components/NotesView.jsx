import { useMemo, useState } from 'react';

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

export function NotesView({ productivity }) {
  const { dashboard, createNote, updateNote, pinNote, deleteNote } = productivity;

  const [search, setSearch] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editingNoteId, setEditingNoteId] = useState(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [errorMsg, setErrorMsg] = useState(null);

  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');

  const filteredNotes = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return dashboard.notes || [];
    return (dashboard.notes || []).filter(
      (n) =>
        n.title.toLowerCase().includes(q) ||
        (n.content || '').toLowerCase().includes(q)
    );
  }, [dashboard.notes, search]);

  const pinnedNotes = filteredNotes.filter((n) => n.pinned);
  const regularNotes = filteredNotes.filter((n) => !n.pinned);

  function openNewForm() {
    setEditingNoteId(null);
    setTitle('');
    setContent('');
    setErrorMsg(null);
    setShowForm(true);
  }

  function openEditNote(note) {
    setEditingNoteId(note.id);
    setTitle(note.title);
    setContent(note.content);
    setErrorMsg(null);
    setShowForm(true);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setErrorMsg(null);
    const res = editingNoteId
      ? await updateNote({ idOrTitle: editingNoteId, title, content })
      : await createNote({ title, content });

    if (!res?.ok) {
      setErrorMsg(res?.error || 'Could not save note.');
      return;
    }
    setShowForm(false);
    setEditingNoteId(null);
  }

  async function handlePinToggle(note) {
    setErrorMsg(null);
    const res = await pinNote({ idOrTitle: note.id, pinned: !note.pinned });
    if (!res?.ok) setErrorMsg(res?.error || 'Failed to update pin status.');
  }

  async function handleConfirmDelete(id) {
    setErrorMsg(null);
    const res = await deleteNote(id);
    setConfirmDeleteId(null);
    if (!res?.ok) setErrorMsg(res?.error || 'Could not delete note.');
  }

  const renderNoteCard = (note) => (
    <div
      key={note.id}
      data-testid="note-card"
      className={`rounded-xl border px-2.5 py-2 space-y-1.5 ${
        note.pinned
          ? 'bg-violet-950/20 border-violet-400/35'
          : 'bg-[#131723] border-white/[0.08]'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <button
          type="button"
          onClick={() => openEditNote(note)}
          className="text-left min-w-0 flex-1 cursor-pointer"
        >
          <div className="flex items-center gap-1.5">
            {note.pinned && (
              <span className="px-1.5 py-0.2 rounded bg-violet-500/20 text-violet-200 text-[9px] font-semibold">
                Pinned
              </span>
            )}
            <span className="text-[12px] font-medium text-slate-100 truncate">
              {note.title}
            </span>
          </div>
          <p className="text-[11px] text-slate-400 mt-0.5 line-clamp-2 whitespace-pre-wrap select-text">
            {note.content}
          </p>
          <div className="text-[9.5px] text-slate-500 mt-1">
            Created {formatShortDate(note.createdAt)} • Updated {formatShortDate(note.updatedAt)}
          </div>
        </button>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => void handlePinToggle(note)}
            className={`px-1.5 py-0.5 rounded text-[10px] cursor-pointer ${
              note.pinned
                ? 'bg-violet-500/20 text-violet-200'
                : 'text-slate-400 hover:text-violet-200 hover:bg-white/5'
            }`}
          >
            {note.pinned ? 'Unpin' : 'Pin'}
          </button>
          <button
            type="button"
            onClick={() => openEditNote(note)}
            className="px-1.5 py-0.5 rounded text-[10px] text-slate-400 hover:text-cyan-300 hover:bg-white/5 cursor-pointer"
          >
            Edit
          </button>
          <button
            type="button"
            onClick={() => setConfirmDeleteId(note.id)}
            className="px-1.5 py-0.5 rounded text-[10px] text-slate-400 hover:text-rose-300 hover:bg-rose-500/10 cursor-pointer"
          >
            Del
          </button>
        </div>
      </div>

      {confirmDeleteId === note.id && (
        <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-white/[0.06] text-[10.5px]">
          <span className="text-rose-200">Delete note permanently?</span>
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
              onClick={() => void handleConfirmDelete(note.id)}
              className="px-2 py-0.5 rounded bg-rose-600 text-white cursor-pointer"
            >
              Confirm
            </button>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div className="flex-1 overflow-y-auto panel-scrollbar px-3.5 py-3 space-y-3">
      <div className="flex items-center gap-1.5">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search notes…"
          className="flex-1 min-w-0 rounded-xl bg-[#121622] border border-white/10 focus:border-cyan-400/50 px-2.5 py-1.5 text-[11.5px] text-slate-100 placeholder:text-slate-500 focus:outline-none select-text"
        />
        <button
          type="button"
          onClick={openNewForm}
          className="px-2.5 py-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-cyan-500 text-white text-[11px] font-medium hover:brightness-110 transition cursor-pointer shrink-0"
        >
          + Note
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
              {editingNoteId ? 'Edit Note' : 'New Note'}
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
            placeholder="Note title"
            className="w-full rounded-lg bg-[#0b0e16] border border-white/10 px-2.5 py-1.5 text-[11.5px] text-white focus:outline-none focus:border-cyan-400/60 select-text"
          />
          <textarea
            rows={4}
            required
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Write your note…"
            className="w-full rounded-lg bg-[#0b0e16] border border-white/10 px-2.5 py-1.5 text-[11.5px] text-slate-200 focus:outline-none focus:border-cyan-400/60 resize-none panel-scrollbar select-text"
          />
          <div className="flex justify-end">
            <button
              type="submit"
              className="px-3 py-1 rounded-lg bg-gradient-to-r from-violet-600 to-cyan-500 text-white text-[11px] font-medium hover:brightness-110 cursor-pointer"
            >
              {editingNoteId ? 'Save Note' : 'Create Note'}
            </button>
          </div>
        </form>
      )}

      {pinnedNotes.length > 0 && (
        <section className="space-y-1.5">
          <h3 className="text-[10.5px] font-semibold uppercase tracking-wider text-violet-300">
            Pinned Notes ({pinnedNotes.length})
          </h3>
          {pinnedNotes.map(renderNoteCard)}
        </section>
      )}

      <section className="space-y-1.5">
        <h3 className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
          {pinnedNotes.length > 0 ? 'Other Notes' : 'Notes'} ({regularNotes.length})
        </h3>
        {filteredNotes.length === 0 ? (
          <p className="text-[11.5px] text-slate-500 py-4 text-center">
            No notes yet. Create one above or ask Aether in Chat.
          </p>
        ) : (
          regularNotes.map(renderNoteCard)
        )}
      </section>
    </div>
  );
}
