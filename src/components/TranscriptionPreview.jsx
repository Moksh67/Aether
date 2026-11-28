export function TranscriptionPreview({
  state,
  onTextChange,
  onSend,
  onDiscard,
  onOpenSetup,
  isGenerating = false,
}) {
  if (!state || state.status === 'idle') return null;

  if (state.status === 'transcribing') {
    return (
      <div
        role="status"
        aria-live="polite"
        className="flex items-center justify-between gap-2 rounded-lg border border-cyan-400/25 bg-cyan-950/25 px-2.5 py-2 text-[11px] text-cyan-100"
      >
        <span className="flex items-center gap-2">
          <span className="voice-recording-pulse h-2 w-2 rounded-full bg-cyan-300" />
          Transcribing locally…
        </span>
        <button
          type="button"
          onClick={onDiscard}
          className="rounded-md px-2 py-0.5 text-cyan-200 hover:bg-cyan-400/15 hover:text-white cursor-pointer"
        >
          Cancel
        </button>
      </div>
    );
  }

  if (state.status === 'review') {
    return (
      <section
        aria-label="Transcription review"
        className="space-y-2 rounded-lg border border-cyan-400/25 bg-cyan-950/20 p-2.5"
      >
        <label
          htmlFor="transcription-preview"
          className="block text-[10px] font-medium uppercase tracking-wide text-cyan-200"
        >
          Review and edit before sending
        </label>
        <textarea
          id="transcription-preview"
          aria-label="Editable transcription"
          value={state.text}
          onChange={(event) => onTextChange?.(event.target.value)}
          rows={3}
          className="w-full resize-y rounded-md border border-white/10 bg-black/20 px-2 py-1.5 text-[11px] leading-relaxed text-slate-100 focus:border-cyan-300/50 focus:outline-none"
        />
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onDiscard}
            className="rounded-md border border-white/10 px-2.5 py-1 text-[10.5px] text-slate-300 hover:bg-white/[0.06] cursor-pointer"
          >
            Discard
          </button>
          <button
            type="button"
            onClick={onSend}
            disabled={isGenerating || !state.text.trim()}
            className="rounded-md bg-gradient-to-r from-violet-500 to-cyan-500 px-2.5 py-1 text-[10.5px] font-medium text-white hover:brightness-110 disabled:opacity-40 cursor-pointer disabled:cursor-default"
          >
            Send
          </button>
        </div>
      </section>
    );
  }

  return (
    <div
      role="alert"
      className="flex items-start justify-between gap-2 rounded-lg border border-rose-500/25 bg-rose-950/25 px-2.5 py-2 text-[10.5px] leading-relaxed text-rose-200"
    >
      <div className="flex-1">
        <p>{state.error || 'Local transcription failed.'}</p>
        {(state.errorCode === 'MISSING_EXECUTABLE' || state.errorCode === 'MISSING_MODEL') && (
          <div className="mt-1 text-rose-100/80">
            <p>
              Add the official whisper.cpp CLI and base.en model to the setup folder. The model
              is about 142 MiB; Aether will not download it automatically.
            </p>
            <details className="mt-1">
              <summary className="cursor-pointer">Setup instructions</summary>
              <p className="mt-1">
                Build the official source at github.com/ggml-org/whisper.cpp, then copy
                whisper-cli.exe (and its runtime DLLs) plus ggml-base.en.bin from
                huggingface.co/ggerganov/whisper.cpp into this folder. The expected model
                SHA-1 is 137c40403d78fd54d454da0f9bd998f78703390c.
              </p>
            </details>
          </div>
        )}
        {state.errorCode !== 'MISSING_EXECUTABLE' && state.errorCode !== 'MISSING_MODEL' && (
          <p className="mt-1 text-rose-100/70">Record another clip to retry.</p>
        )}
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1">
        {(state.errorCode === 'MISSING_EXECUTABLE' || state.errorCode === 'MISSING_MODEL') && (
          <button
            type="button"
            onClick={onOpenSetup}
            className="rounded-md px-2 py-0.5 text-rose-100 hover:bg-rose-400/15 cursor-pointer"
          >
            Open setup folder
          </button>
        )}
        <button
          type="button"
          onClick={onDiscard}
          aria-label="Dismiss transcription error"
          className="rounded-md px-2 py-0.5 text-rose-100 hover:bg-rose-400/15 cursor-pointer"
        >
          Dismiss
        </button>
      </div>
    </div>
  );
}
