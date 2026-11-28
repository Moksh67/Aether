import { useEffect, useRef, useState } from 'react';

const ACTIONS = [
  { id: 'explain', label: 'Explain' },
  { id: 'summarize', label: 'Summarize' },
  { id: 'rewrite', label: 'Rewrite' },
  { id: 'translate', label: 'Translate' },
];

export function SelectedTextAssistant({ request, desktop, onClose }) {
  const [text, setText] = useState(request?.text || '');
  const [editing, setEditing] = useState(false);
  const [language, setLanguage] = useState('');
  const [languageRequired, setLanguageRequired] = useState(false);
  const [actionError, setActionError] = useState('');
  const [showResult, setShowResult] = useState(false);
  const languageRef = useRef(null);
  const displayedCharCount =
    text === (request?.text || '') ? request?.charCount ?? text.length : text.length;

  useEffect(() => {
    setText(request?.text || '');
    setEditing(false);
    setLanguage('');
    setLanguageRequired(false);
    setActionError('');
  }, [request?.requestId]);

  async function runAction(action) {
    setActionError('');
    if (!text.trim()) {
      setActionError('Add text before starting an action.');
      return;
    }
    if (action === 'translate' && !language.trim()) {
      setLanguageRequired(true);
      setActionError('Choose a language to translate into.');
      languageRef.current?.focus();
      return;
    }
    setShowResult(false);
    const result = await desktop.runClipboardAi(action, text, language.trim());
    if (!result?.ok) {
      setActionError(result?.error || 'Could not start the Selected Text action.');
    } else {
      setShowResult(true);
    }
  }

  function clearText() {
    if (showResult && desktop.clipboardStreaming) void desktop.cancelClipboardAi();
    setText('');
    setEditing(true);
    setActionError('');
    setShowResult(false);
  }

  function closePanel() {
    if (showResult && desktop.clipboardStreaming) void desktop.cancelClipboardAi();
    onClose();
  }

  return (
    <section
      data-no-voice-shortcut="true"
      aria-labelledby="selected-text-title"
      className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto panel-scrollbar p-3"
    >
      <header className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 id="selected-text-title" className="text-[13px] font-semibold text-white">
            Selected Text Assistant
          </h2>
          <p className="mt-0.5 text-[10.5px] leading-snug text-slate-400">
            Review the copied text, then choose what Aether should do with it.
          </p>
        </div>
        <button
          type="button"
          onClick={closePanel}
          aria-label="Close Selected Text Assistant and return to Chat"
          className="shrink-0 rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1 text-[10px] text-slate-300 hover:border-violet-300/30 hover:text-white"
        >
          Close
        </button>
      </header>

      {request?.error && !text.trim() && (
        <p role="alert" className="rounded-lg border border-rose-400/25 bg-rose-950/25 px-2.5 py-2 text-[11px] text-rose-200">
          {request.error}
        </p>
      )}

      {request?.empty && !text.trim() && !request?.error && (
        <p role="status" className="rounded-lg border border-amber-300/20 bg-amber-950/20 px-2.5 py-2 text-[11px] text-amber-100">
          The clipboard does not contain any text. Copy text and press the shortcut again.
        </p>
      )}

      {request?.truncated && text === (request?.text || '') && (
        <p role="status" className="rounded-lg border border-amber-300/20 bg-amber-950/20 px-2.5 py-2 text-[10.5px] text-amber-100">
          The copied text was shortened to the 16,000-character safety limit.
        </p>
      )}

      <div className="flex min-h-0 flex-1 flex-col rounded-xl border border-white/[0.09] bg-[#0b0e16] p-2.5">
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <label htmlFor="selected-text-content" className="text-[10px] font-medium uppercase tracking-wide text-slate-400">
            Copied text
          </label>
          <span className="shrink-0 text-[9.5px] text-slate-500">
            {displayedCharCount.toLocaleString()} / 16,000 characters
          </span>
        </div>
        {editing ? (
          <textarea
            id="selected-text-content"
            value={text}
            maxLength={16000}
            onChange={(event) => {
              setText(event.target.value);
              setActionError('');
            }}
            placeholder="Paste or type text to analyze…"
            className="min-h-[110px] flex-1 resize-none rounded-lg border border-white/[0.08] bg-[#111622] p-2 text-[11px] leading-relaxed text-slate-200 placeholder:text-slate-600 focus:border-cyan-400/40 focus:outline-none"
          />
        ) : (
          <div
            id="selected-text-content"
            className="min-h-[110px] flex-1 overflow-y-auto panel-scrollbar whitespace-pre-wrap break-words rounded-lg border border-white/[0.06] bg-[#111622] p-2 text-[11px] leading-relaxed text-slate-200"
          >
            {text || <span className="text-slate-600">No text selected.</span>}
          </div>
        )}
        <div className="mt-2 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setEditing((previous) => !previous)}
            className="text-[10.5px] font-medium text-cyan-200 hover:text-cyan-100"
          >
            {editing ? 'Preview text' : 'Edit text'}
          </button>
          <button
            type="button"
            onClick={clearText}
            disabled={!text && !desktop.clipboardAiResult}
            className="text-[10.5px] text-slate-400 hover:text-rose-200 disabled:opacity-40"
          >
            Clear text
          </button>
        </div>
      </div>

      {languageRequired && (
        <div>
          <label htmlFor="selected-text-language" className="mb-1 block text-[10px] font-medium text-slate-300">
            Translate into
          </label>
          <input
            ref={languageRef}
            id="selected-text-language"
            value={language}
            maxLength={80}
            onChange={(event) => {
              setLanguage(event.target.value);
              setActionError('');
            }}
            placeholder="For example, Spanish"
            className="w-full rounded-lg border border-white/10 bg-[#0d1017] px-2.5 py-2 text-[11px] text-slate-100 placeholder:text-slate-600 focus:border-cyan-400/40 focus:outline-none"
          />
        </div>
      )}

      <div className="grid grid-cols-4 gap-1.5">
        {ACTIONS.map((action) => (
          <button
            key={action.id}
            type="button"
            disabled={!text.trim() || desktop.clipboardStreaming}
            onClick={() => void runAction(action.id)}
            className="rounded-lg border border-violet-300/15 bg-gradient-to-br from-violet-500/15 to-cyan-500/10 px-1 py-2 text-[10px] font-medium text-slate-100 transition-colors hover:border-cyan-300/35 hover:bg-violet-400/20 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {action.label}
          </button>
        ))}
      </div>

      {desktop.clipboardStreaming && !showResult && (
        <p role="status" className="text-[10px] text-slate-400">
          Another clipboard analysis is still running. Try again when it finishes.
        </p>
      )}

      {showResult && desktop.clipboardStreaming && (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-cyan-300/20 bg-cyan-950/20 px-2.5 py-2">
          <p role="status" aria-live="polite" className="text-[10.5px] text-cyan-100">
            Aether is working locally…
          </p>
          <button
            type="button"
            onClick={() => void desktop.cancelClipboardAi()}
            className="rounded-md px-2 py-1 text-[10px] text-rose-200 hover:bg-rose-400/10"
          >
            Cancel
          </button>
        </div>
      )}

      {showResult && desktop.clipboardAiCancelled && (
        <p role="status" className="text-[10.5px] text-slate-400">
          Cancelled. You can edit the text and try again.
        </p>
      )}

      {(actionError || (showResult && desktop.clipboardAiError)) && (
        <p role="alert" className="rounded-lg border border-rose-400/20 bg-rose-950/20 px-2.5 py-2 text-[10.5px] text-rose-200">
          {actionError || (showResult ? desktop.clipboardAiError : '')}
        </p>
      )}

      {showResult && desktop.clipboardAiResult && (
        <div className="rounded-xl border border-cyan-400/20 bg-[#0e1422] p-2.5">
          <p className="mb-1 text-[9.5px] font-semibold uppercase tracking-wide text-cyan-200">
            {desktop.clipboardAiAction} result
          </p>
          <div className="max-h-[130px] overflow-y-auto panel-scrollbar whitespace-pre-wrap break-words text-[11px] leading-relaxed text-slate-100">
            {desktop.clipboardAiResult}
          </div>
        </div>
      )}
    </section>
  );
}
