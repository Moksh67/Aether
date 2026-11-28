import { convertRecordingToWav } from './audioConversion.js';

export const INITIAL_TRANSCRIPTION_STATE = Object.freeze({
  status: 'idle',
  text: '',
  error: null,
  errorCode: null,
});

function createRequestId() {
  if (typeof globalThis.crypto?.randomUUID !== 'function') {
    throw new Error('Secure request IDs are not available in this window.');
  }
  return globalThis.crypto.randomUUID();
}

export function createTranscriptionController({
  transcriptionApi,
  convertToWav = convertRecordingToWav,
  createId = createRequestId,
  onStateChange = () => {},
} = {}) {
  let state = { ...INITIAL_TRANSCRIPTION_STATE };
  let activeSession = null;
  let disposed = false;

  function publish(nextState) {
    state = nextState;
    if (!disposed) onStateChange({ ...state });
  }

  async function transcribe(recording) {
    if (disposed || activeSession) return false;
    const session = { requestId: null };
    activeSession = session;
    publish({ status: 'transcribing', text: '', error: null, errorCode: null });

    try {
      const wavBytes = await convertToWav(recording);
      if (disposed || activeSession !== session) return false;
      if (!transcriptionApi || typeof transcriptionApi.transcribe !== 'function') {
        throw new Error('The local transcription bridge is unavailable.');
      }

      session.requestId = createId();
      const result = await transcriptionApi.transcribe(wavBytes, session.requestId);
      if (disposed || activeSession !== session) return false;
      if (!result?.ok) {
        const error = new Error(result?.error || 'Local transcription failed.');
        error.code = result?.code || 'TRANSCRIPTION_FAILED';
        throw error;
      }
      if (typeof result.text !== 'string' || !result.text.trim()) {
        const error = new Error('No speech was recognized. Record again and try once more.');
        error.code = 'EMPTY_TRANSCRIPT';
        throw error;
      }

      publish({ status: 'review', text: result.text, error: null, errorCode: null });
      return true;
    } catch (error) {
      if (disposed || activeSession !== session) return false;
      publish({
        status: 'error',
        text: '',
        error: error?.message || 'Local transcription failed.',
        errorCode: error?.code || null,
      });
      activeSession = null;
      return false;
    }
  }

  function updateText(text) {
    if (state.status !== 'review' || typeof text !== 'string') return false;
    publish({ ...state, text });
    return true;
  }

  async function discard() {
    const session = activeSession;
    const shouldCancel = state.status === 'transcribing' && session?.requestId;
    activeSession = null;
    publish({ ...INITIAL_TRANSCRIPTION_STATE });

    if (shouldCancel && typeof transcriptionApi?.cancel === 'function') {
      try {
        await transcriptionApi.cancel(session.requestId);
      } catch (error) {
        if (!disposed) {
          publish({
            status: 'error',
            text: '',
            error: error?.message || 'Could not cancel local transcription.',
            errorCode: error?.code || 'CANCEL_FAILED',
          });
        }
      }
    }
    return true;
  }

  async function send(submitPrompt) {
    if (state.status !== 'review' || typeof submitPrompt !== 'function') {
      return { ok: false, error: 'There is no approved transcription to send.' };
    }
    const approvedText = state.text.trim();
    if (!approvedText) {
      return { ok: false, error: 'Transcription cannot be empty.' };
    }

    try {
      const result = await submitPrompt(approvedText);
      if (result?.ok) {
        await discard();
      }
      return result || { ok: false, error: 'Could not send transcription.' };
    } catch (error) {
      publish({
        ...state,
        error: error?.message || 'Could not send transcription.',
        errorCode: error?.code || null,
      });
      return { ok: false, error: error?.message || 'Could not send transcription.' };
    }
  }

  async function dispose() {
    const session = activeSession;
    const shouldCancel = state.status === 'transcribing' && session?.requestId;
    activeSession = null;
    disposed = true;
    if (shouldCancel && typeof transcriptionApi?.cancel === 'function') {
      await transcriptionApi.cancel(session.requestId);
    }
  }

  return Object.freeze({
    transcribe,
    updateText,
    discard,
    send,
    dispose,
    getSnapshot: () => ({ ...state }),
  });
}
