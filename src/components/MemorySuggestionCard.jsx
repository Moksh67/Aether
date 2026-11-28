import { useState } from 'react';

const CATEGORIES = [
  'Preferences',
  'Projects',
  'Education',
  'Work',
  'Goals',
  'Routines',
  'General',
];

export function MemorySuggestionCard({ suggestion, onSave, onDismiss }) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(suggestion?.title || '');
  const [category, setCategory] = useState(suggestion?.category || 'General');
  const [content, setContent] = useState(suggestion?.content || '');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  if (!suggestion || suggestion.status === 'dismissed') return null;

  if (suggestion.status === 'saved') {
    return (
      <div
        data-testid="memory-suggestion-card"
        data-suggestion-status="saved"
        className="mt-2 rounded-xl border border-emerald-400/30 bg-emerald-950/25 px-2.5 py-2 text-[11px] text-emerald-200"
      >
        Saved to memory ({suggestion.savedCategory || suggestion.category}): {suggestion.savedContent || suggestion.content}
      </div>
    );
  }

  async function handleSave() {
    setErrorMsg('');
    setSaving(true);
    const res = await onSave?.({
      title: editing ? title : suggestion.title,
      category: editing ? category : suggestion.category,
      content: editing ? content : suggestion.content,
    });
    setSaving(false);
    if (res && res.ok === false) {
      setErrorMsg(res.error || 'Could not save memory.');
    }
  }

  return (
    <div
      data-testid="memory-suggestion-card"
      data-suggestion-status="pending"
      className="mt-2.5 rounded-xl border border-cyan-400/30 bg-[#0d1422]/90 p-2.5 text-left space-y-2 transition-all duration-150"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold text-cyan-200">
          Save this as a memory?
        </span>
        <span className="px-1.5 py-0.5 rounded bg-violet-500/20 text-[9.5px] font-medium text-violet-200">
          {editing ? category : suggestion.category}
        </span>
      </div>

      {editing ? (
        <div className="space-y-1.5">
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Title"
              className="flex-1 rounded-lg border border-white/15 bg-[#090d16] px-2 py-1 text-[11px] text-white focus:outline-none focus:border-cyan-400/50"
            />
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="rounded-lg border border-white/15 bg-[#090d16] px-1.5 py-1 text-[10.5px] text-slate-200 focus:outline-none"
            >
              {CATEGORIES.map((c) => (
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
            className="w-full rounded-lg border border-white/15 bg-[#090d16] px-2 py-1 text-[11px] text-slate-100 focus:outline-none focus:border-cyan-400/50 resize-none"
          />
        </div>
      ) : (
        <div className="text-[11px] text-slate-200 leading-snug">
          <span className="font-medium text-white">{suggestion.title}: </span>
          {suggestion.content}
        </div>
      )}

      {errorMsg && <p className="text-[10.5px] text-rose-300">{errorMsg}</p>}

      <div className="flex items-center justify-end gap-1.5">
        <button
          type="button"
          onClick={() => setEditing((v) => !v)}
          className="px-2 py-1 rounded-lg bg-white/[0.06] text-[10.5px] text-slate-300 hover:text-white cursor-pointer"
        >
          {editing ? 'Preview' : 'Edit'}
        </button>
        <button
          type="button"
          disabled={saving}
          onClick={() => void onDismiss?.()}
          className="px-2 py-1 rounded-lg bg-white/[0.06] text-[10.5px] text-slate-300 hover:bg-white/[0.1] cursor-pointer"
        >
          Dismiss
        </button>
        <button
          type="button"
          disabled={saving}
          onClick={() => void handleSave()}
          className="px-2.5 py-1 rounded-lg bg-gradient-to-r from-violet-500 to-cyan-500 text-[10.5px] font-medium text-white hover:brightness-110 disabled:opacity-50 cursor-pointer"
        >
          {saving ? 'Saving…' : 'Save'}
        </button>
      </div>
    </div>
  );
}
