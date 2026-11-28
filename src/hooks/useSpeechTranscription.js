import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createTranscriptionController,
  INITIAL_TRANSCRIPTION_STATE,
} from '../voice/transcriptionController.js';

export function useSpeechTranscription() {
  const [state, setState] = useState({ ...INITIAL_TRANSCRIPTION_STATE });
  const controllerRef = useRef(null);

  useEffect(() => {
    const controller = createTranscriptionController({
      transcriptionApi: window.assistantAPI?.transcription,
      onStateChange: setState,
    });
    controllerRef.current = controller;

    return () => {
      controllerRef.current = null;
      void controller.dispose().catch((error) => {
        console.error('[useSpeechTranscription] Failed to stop transcription:', error);
      });
    };
  }, []);

  const transcribe = useCallback(
    (recording) => controllerRef.current?.transcribe(recording) || Promise.resolve(false),
    []
  );
  const updateText = useCallback((text) => controllerRef.current?.updateText(text) || false, []);
  const discard = useCallback(
    () => controllerRef.current?.discard() || Promise.resolve(false),
    []
  );
  const send = useCallback(
    (submitPrompt) =>
      controllerRef.current?.send(submitPrompt) ||
      Promise.resolve({ ok: false, error: 'Local transcription is unavailable.' }),
    []
  );

  return { ...state, transcribe, updateText, discard, send };
}
