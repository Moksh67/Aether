import { useCallback, useEffect, useRef, useState } from 'react';
import { createRecordingController } from '../voice/recordingController.js';
import { isShortcutComponentKey, keyEventToAccelerator } from '../utils/keyboardShortcut.js';

const INITIAL_STATE = { status: 'idle', recording: null, error: null };

export function useVoiceRecorder({ shortcut, enabled }) {
  const [state, setState] = useState(INITIAL_STATE);
  const controllerRef = useRef(null);
  const keyboardHeldRef = useRef(false);

  useEffect(() => {
    let mounted = true;
    const controller = createRecordingController({
      getUserMedia: (constraints) => navigator.mediaDevices.getUserMedia(constraints),
      MediaRecorderImpl: window.MediaRecorder,
      onStateChange: (nextState) => {
        if (mounted) setState(nextState);
      },
    });
    controllerRef.current = controller;

    const cancelOnFocusLoss = () => controller.cancel();
    const cancelWhenHidden = () => {
      if (document.visibilityState === 'hidden') controller.cancel();
    };
    const disposeBeforeUnload = () => controller.dispose();

    window.addEventListener('blur', cancelOnFocusLoss);
    window.addEventListener('beforeunload', disposeBeforeUnload);
    document.addEventListener('visibilitychange', cancelWhenHidden);

    return () => {
      mounted = false;
      window.removeEventListener('blur', cancelOnFocusLoss);
      window.removeEventListener('beforeunload', disposeBeforeUnload);
      document.removeEventListener('visibilitychange', cancelWhenHidden);
      controller.dispose();
      if (controllerRef.current === controller) controllerRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!enabled) controllerRef.current?.cancel();
  }, [enabled]);

  useEffect(() => {
    if (!enabled || !shortcut) return undefined;

    function handleKeyDown(event) {
      if (event.target instanceof Element && event.target.closest('[data-no-voice-shortcut]')) {
        return;
      }
      if (event.repeat || event.isComposing || keyEventToAccelerator(event) !== shortcut) return;
      event.preventDefault();
      keyboardHeldRef.current = true;
      void controllerRef.current?.start();
    }

    function handleKeyUp(event) {
      if (!keyboardHeldRef.current || !isShortcutComponentKey(event, shortcut)) return;
      keyboardHeldRef.current = false;
      controllerRef.current?.stop();
    }

    function handleEscape(event) {
      if (event.key !== 'Escape') return;
      const current = controllerRef.current?.getSnapshot();
      if (!current || (current.status === 'idle' && !current.recording)) return;
      event.preventDefault();
      keyboardHeldRef.current = false;
      controllerRef.current?.cancel();
    }

    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('keyup', handleKeyUp, true);
    window.addEventListener('keydown', handleEscape, true);
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('keyup', handleKeyUp, true);
      window.removeEventListener('keydown', handleEscape, true);
      if (keyboardHeldRef.current) {
        keyboardHeldRef.current = false;
        controllerRef.current?.cancel();
      }
    };
  }, [enabled, shortcut]);

  const start = useCallback(() => controllerRef.current?.start(), []);
  const stop = useCallback(() => controllerRef.current?.stop(), []);
  const cancel = useCallback(() => {
    keyboardHeldRef.current = false;
    return controllerRef.current?.cancel();
  }, []);
  const discard = useCallback(() => controllerRef.current?.discard(), []);

  return { ...state, start, stop, cancel, discard };
}
