import { useEffect, useState } from 'react';
import {
  acceleratorsMatch,
  FALLBACK_SELECTED_TEXT_SHORTCUT,
  DEFAULT_SELECTED_TEXT_SHORTCUT,
  isValidKeyboardAccelerator,
  keyEventToAccelerator,
  formatShortcutDisplay,
} from '../utils/keyboardShortcut.js';

export { formatShortcutDisplay };

export function ShortcutSettings({
  shortcut,
  pushToTalkShortcut,
  selectedTextShortcut,
  onSave,
  onReset,
  onPushToTalkShortcutChange,
  onSaveSelectedTextShortcut,
  onResetSelectedTextShortcut,
  onClose,
}) {
  const [draft, setDraft] = useState(shortcut?.accelerator || 'CommandOrControl+Shift+Space');
  const [capturing, setCapturing] = useState(false);
  const [voiceDraft, setVoiceDraft] = useState(pushToTalkShortcut || '');
  const [capturingVoice, setCapturingVoice] = useState(false);
  const [busy, setBusy] = useState(false);
  const [voiceBusy, setVoiceBusy] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [voiceFeedback, setVoiceFeedback] = useState(null);
  const [selectedDraft, setSelectedDraft] = useState(
    selectedTextShortcut?.accelerator || DEFAULT_SELECTED_TEXT_SHORTCUT
  );
  const [capturingSelected, setCapturingSelected] = useState(false);
  const [selectedBusy, setSelectedBusy] = useState(false);
  const [selectedFeedback, setSelectedFeedback] = useState(null);

  useEffect(() => {
    setDraft(shortcut?.accelerator || 'CommandOrControl+Shift+Space');
  }, [shortcut?.accelerator]);

  useEffect(() => {
    setVoiceDraft(pushToTalkShortcut || '');
  }, [pushToTalkShortcut]);

  useEffect(() => {
    setSelectedDraft(selectedTextShortcut?.accelerator || DEFAULT_SELECTED_TEXT_SHORTCUT);
  }, [selectedTextShortcut?.accelerator]);

  useEffect(() => {
    if (!capturing) return undefined;
    const handleKeyDown = (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (event.key === 'Escape') {
        setCapturing(false);
        return;
      }
      const accel = keyEventToAccelerator(event);
      if (accel) {
        setDraft(accel);
        setCapturing(false);
        setFeedback(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [capturing]);

  useEffect(() => {
    if (!capturingVoice) return undefined;
    const handleKeyDown = (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (event.key === 'Escape') {
        setCapturingVoice(false);
        return;
      }
      const accelerator = keyEventToAccelerator(event);
      if (accelerator) {
        setVoiceDraft(accelerator);
        setCapturingVoice(false);
        setVoiceFeedback(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [capturingVoice]);

  useEffect(() => {
    if (!capturingSelected) return undefined;
    const handleKeyDown = (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (event.key === 'Escape') {
        setCapturingSelected(false);
        return;
      }
      const accelerator = keyEventToAccelerator(event);
      if (accelerator) {
        setSelectedDraft(accelerator);
        setCapturingSelected(false);
        setSelectedFeedback(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [capturingSelected]);

  async function handleApply(e) {
    e.preventDefault();
    if (
      acceleratorsMatch(voiceDraft, draft) ||
      acceleratorsMatch(selectedDraft, draft)
    ) {
      setFeedback({
        type: 'err',
        text: 'The orb toggle, Selected Text, and push-to-talk shortcuts must be different.',
      });
      return;
    }
    setBusy(true);
    setFeedback(null);
    const res = await onSave(draft);
    setBusy(false);
    if (res?.ok) {
      setFeedback({ type: 'ok', text: `Registered ${formatShortcutDisplay(res.accelerator)}` });
    } else {
      setFeedback({ type: 'err', text: res?.error || 'Could not register shortcut.' });
    }
  }

  async function handleReset() {
    if (
      acceleratorsMatch(voiceDraft, 'CommandOrControl+Shift+Space') ||
      acceleratorsMatch(selectedDraft, 'CommandOrControl+Shift+Space')
    ) {
      setFeedback({
        type: 'err',
        text: 'The orb toggle, Selected Text, and push-to-talk shortcuts must be different.',
      });
      return;
    }
    setBusy(true);
    setFeedback(null);
    const res = await onReset();
    setBusy(false);
    if (res?.ok) {
      setDraft(res.accelerator);
      setFeedback({ type: 'ok', text: `Restored ${formatShortcutDisplay(res.accelerator)}` });
    } else {
      setFeedback({ type: 'err', text: res?.error || 'Could not restore default shortcut.' });
    }
  }

  async function handleApplyVoiceShortcut() {
    if (
      acceleratorsMatch(voiceDraft, shortcut?.accelerator) ||
      acceleratorsMatch(voiceDraft, selectedTextShortcut?.accelerator)
    ) {
      setVoiceFeedback({
        type: 'err',
        text: 'The orb toggle, Selected Text, and push-to-talk shortcuts must be different.',
      });
      return;
    }
    setCapturingVoice(false);
    setVoiceBusy(true);
    setVoiceFeedback(null);
    const result = await onPushToTalkShortcutChange(voiceDraft);
    setVoiceBusy(false);
    setVoiceFeedback(
      result?.ok
        ? { type: 'ok', text: voiceDraft ? `Hold ${formatShortcutDisplay(voiceDraft)} while Aether is focused.` : 'Push-to-talk shortcut disabled.' }
        : { type: 'err', text: result?.error || 'Could not save push-to-talk shortcut.' }
    );
  }

  async function applySelectedShortcut(accelerator) {
    if (!accelerator.trim() || !isValidKeyboardAccelerator(accelerator)) {
      setSelectedFeedback({ type: 'err', text: 'Enter or record a valid shortcut.' });
      return;
    }
    if (
      acceleratorsMatch(accelerator, shortcut?.accelerator) ||
      acceleratorsMatch(accelerator, voiceDraft)
    ) {
      setSelectedFeedback({
        type: 'err',
        text: 'Selected Text, orb toggle, and push-to-talk shortcuts must be different.',
      });
      return;
    }
    setCapturingSelected(false);
    setSelectedDraft(accelerator);
    setSelectedBusy(true);
    setSelectedFeedback(null);
    const result = await onSaveSelectedTextShortcut(accelerator);
    setSelectedBusy(false);
    setSelectedFeedback(
      result?.ok
        ? { type: 'ok', text: `Registered ${formatShortcutDisplay(result.accelerator)}` }
        : { type: 'err', text: result?.error || 'Could not save Selected Text shortcut.' }
    );
  }

  async function handleApplySelectedShortcut() {
    await applySelectedShortcut(selectedDraft);
  }

  async function handleUseFallbackSelectedShortcut() {
    await applySelectedShortcut(FALLBACK_SELECTED_TEXT_SHORTCUT);
  }

  async function handleResetSelectedShortcut() {
    if (
      acceleratorsMatch(DEFAULT_SELECTED_TEXT_SHORTCUT, shortcut?.accelerator) ||
      acceleratorsMatch(DEFAULT_SELECTED_TEXT_SHORTCUT, voiceDraft)
    ) {
      setSelectedFeedback({
        type: 'err',
        text: 'Selected Text, orb toggle, and push-to-talk shortcuts must be different.',
      });
      return;
    }
    setSelectedBusy(true);
    setSelectedFeedback(null);
    const result = await onResetSelectedTextShortcut();
    setSelectedBusy(false);
    if (result?.ok) {
      setSelectedDraft(result.accelerator);
      setSelectedFeedback({
        type: 'ok',
        text: `Restored ${formatShortcutDisplay(result.accelerator)}`,
      });
    } else {
      setSelectedFeedback({
        type: 'err',
        text: result?.error || 'Could not restore the Selected Text shortcut.',
      });
    }
  }

  return (
    <div
      data-no-voice-shortcut="true"
      data-no-drag="true"
      className="mx-3.5 mt-2.5 max-h-[360px] overflow-y-auto panel-scrollbar rounded-xl border border-white/10 bg-[#171b26]/95 p-3 shadow-lg"
    >
      <div className="flex items-center justify-between mb-2">
        <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
          Global Toggle Shortcut
        </span>
        <button
          type="button"
          onClick={onClose}
          className="text-[11px] text-slate-400 hover:text-slate-200 px-1.5 py-0.5 rounded transition-colors cursor-pointer"
        >
          Done
        </button>
      </div>

      <form onSubmit={handleApply} className="space-y-2">
        <div className="flex items-center gap-1.5">
          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="CommandOrControl+Shift+Space"
            className="flex-1 min-w-0 rounded-lg bg-[#0d1017] border border-white/10 px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-sky-400/60"
          />
          <button
            type="button"
            onClick={() => setCapturing((prev) => !prev)}
            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer whitespace-nowrap ${
              capturing
                ? 'bg-violet-500/25 border-violet-400/60 text-violet-200'
                : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
            }`}
          >
            {capturing ? 'Press keys…' : 'Record'}
          </button>
        </div>

        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={handleReset}
            className="text-[11px] text-slate-400 hover:text-sky-300 transition-colors cursor-pointer disabled:opacity-50"
          >
            Reset default
          </button>
          <button
            type="submit"
            disabled={busy || !draft.trim()}
            className="px-3 py-1 rounded-lg text-xs font-medium bg-gradient-to-r from-violet-600 to-sky-500 text-white hover:brightness-110 transition cursor-pointer disabled:opacity-50"
          >
            {busy ? 'Applying…' : 'Apply'}
          </button>
        </div>
      </form>

      {feedback && (
        <p
          className={`mt-2 text-[11px] leading-snug ${
            feedback.type === 'ok' ? 'text-emerald-400' : 'text-rose-400'
          }`}
        >
          {feedback.text}
        </p>
      )}

      <div className="mt-3 pt-3 border-t border-white/[0.08]">
        <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
          Push-to-talk (Aether focused)
        </p>
        <p className="mt-1 text-[10px] leading-snug text-slate-500">
          Hold this shortcut while the Chat panel is open. It is not a global hotkey.
        </p>
        <div className="mt-2 flex items-center gap-1.5">
          <span className="flex-1 rounded-lg bg-[#0d1017] border border-white/10 px-2.5 py-1.5 text-xs text-slate-200 font-mono">
            {voiceDraft ? formatShortcutDisplay(voiceDraft) : 'Off'}
          </span>
          <button
            type="button"
            onClick={() => setCapturingVoice((previous) => !previous)}
            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer whitespace-nowrap ${
              capturingVoice
                ? 'bg-violet-500/25 border-violet-400/60 text-violet-200'
                : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
            }`}
          >
            {capturingVoice ? 'Press keys…' : 'Record'}
          </button>
          <button
            type="button"
            disabled={voiceBusy || !voiceDraft}
            onClick={() => {
              setVoiceDraft('');
              setCapturingVoice(false);
              setVoiceFeedback(null);
            }}
            className="px-2 py-1.5 rounded-lg text-[11px] text-slate-400 hover:text-rose-300 disabled:opacity-40 cursor-pointer"
          >
            Off
          </button>
        </div>
        <div className="mt-2 flex justify-end">
          <button
            type="button"
            disabled={voiceBusy || voiceDraft === (pushToTalkShortcut || '')}
            onClick={() => void handleApplyVoiceShortcut()}
            className="px-3 py-1 rounded-lg text-xs font-medium bg-gradient-to-r from-violet-600 to-sky-500 text-white hover:brightness-110 transition cursor-pointer disabled:opacity-50"
          >
            {voiceBusy ? 'Saving…' : 'Save push-to-talk'}
          </button>
        </div>
        {voiceFeedback && (
          <p
            role={voiceFeedback.type === 'err' ? 'alert' : 'status'}
            className={`mt-2 text-[11px] leading-snug ${
              voiceFeedback.type === 'ok' ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {voiceFeedback.text}
          </p>
        )}

        <div className="mt-3 pt-3 border-t border-white/[0.08]">
          <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
            Selected Text Assistant (global)
          </p>
          <p className="mt-1 text-[10px] leading-snug text-slate-500">
            Copy text anywhere, then press this shortcut to review it in Aether.
          </p>
          <div className="mt-2 flex items-center gap-1.5">
            <input
              type="text"
              value={selectedDraft}
              onChange={(event) => setSelectedDraft(event.target.value)}
              placeholder={DEFAULT_SELECTED_TEXT_SHORTCUT}
              aria-label="Selected Text global shortcut"
              className="flex-1 min-w-0 rounded-lg bg-[#0d1017] border border-white/10 px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-sky-400/60"
            />
            <button
              type="button"
              onClick={() => setCapturingSelected((previous) => !previous)}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                capturingSelected
                  ? 'bg-violet-500/25 border-violet-400/60 text-violet-200'
                  : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
              }`}
            >
              {capturingSelected ? 'Press keys…' : 'Record'}
            </button>
          </div>
          {(selectedTextShortcut?.error || selectedTextShortcut?.registered === false) && (
            <p className="mt-1 text-[10px] leading-snug text-amber-200" role="status">
              {selectedTextShortcut.error || 'This shortcut is not registered.'}
              {' '}Try the fallback Ctrl+Alt+Shift+S below.
            </p>
          )}
          <div className="mt-2 flex items-center justify-between gap-2">
            <button
              type="button"
              disabled={selectedBusy}
              onClick={() => void handleResetSelectedShortcut()}
              className="text-[11px] text-slate-400 hover:text-sky-300 transition-colors cursor-pointer disabled:opacity-50"
            >
              Reset default
            </button>
            <button
              type="button"
              disabled={selectedBusy || !selectedDraft.trim()}
              onClick={() => void handleApplySelectedShortcut()}
              className="px-3 py-1 rounded-lg text-xs font-medium bg-gradient-to-r from-violet-600 to-sky-500 text-white hover:brightness-110 transition cursor-pointer disabled:opacity-50"
            >
              {selectedBusy ? 'Applying…' : 'Save Selected Text'}
            </button>
          </div>
          <div className="mt-1.5 flex justify-end">
            <button
              type="button"
              disabled={selectedBusy || selectedDraft === FALLBACK_SELECTED_TEXT_SHORTCUT}
              onClick={() => void handleUseFallbackSelectedShortcut()}
              className="text-[10px] text-slate-400 hover:text-sky-300 transition-colors cursor-pointer disabled:opacity-40"
            >
              Use fallback {formatShortcutDisplay(FALLBACK_SELECTED_TEXT_SHORTCUT)}
            </button>
          </div>
          {selectedFeedback && (
            <p
              role={selectedFeedback.type === 'err' ? 'alert' : 'status'}
              className={`mt-2 text-[11px] leading-snug ${
                selectedFeedback.type === 'ok' ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {selectedFeedback.text}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
