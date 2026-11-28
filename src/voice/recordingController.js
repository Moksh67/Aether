function getRecordingError(error) {
  switch (error?.name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return 'Microphone permission was denied. Allow microphone access and try again.';
    case 'NotFoundError':
      return 'No microphone was found.';
    case 'NotReadableError':
      return 'The microphone is unavailable.';
    default:
      return 'Could not start microphone recording.';
  }
}

export function createRecordingController({
  getUserMedia,
  MediaRecorderImpl = globalThis.MediaRecorder,
  BlobImpl = globalThis.Blob,
  onStateChange = () => {},
}) {
  let state = { status: 'idle', recording: null, error: null };
  let activeSession = null;
  let disposed = false;

  function publish(nextState) {
    state = nextState;
    onStateChange({ ...state });
  }

  function stopTracks(session) {
    if (!session.stream || session.tracksStopped) return;
    session.tracksStopped = true;
    for (const track of session.stream.getTracks()) {
      track.stop();
    }
  }

  function finishSession(session) {
    if (activeSession !== session) return;
    stopTracks(session);
    const recording =
      !disposed && !session.discard && session.chunks.length > 0
        ? new BlobImpl(session.chunks, {
            type: session.recorder?.mimeType || 'audio/webm',
          })
        : null;
    session.chunks.length = 0;
    activeSession = null;
    publish({ status: 'idle', recording, error: session.error });
  }

  function stopSession(session, discard) {
    session.stopRequested = true;
    session.discard ||= discard;
    if (session.discard) session.chunks.length = 0;

    publish({ status: 'stopping', recording: null, error: null });
    if (!session.recorder) return true;

    try {
      if (session.recorder.state === 'inactive') {
        finishSession(session);
      } else {
        session.recorder.stop();
        stopTracks(session);
      }
    } catch {
      session.error = 'Recording could not be finalized.';
      session.discard = true;
      session.chunks.length = 0;
      stopTracks(session);
      finishSession(session);
    }
    return true;
  }

  async function start() {
    if (disposed || activeSession) return false;
    if (typeof getUserMedia !== 'function') {
      publish({
        status: 'idle',
        recording: null,
        error: 'Microphone capture is not available in this window.',
      });
      return false;
    }
    if (typeof MediaRecorderImpl !== 'function') {
      publish({
        status: 'idle',
        recording: null,
        error: 'Audio recording is not supported by this system.',
      });
      return false;
    }

    const session = {
      stream: null,
      recorder: null,
      chunks: [],
      tracksStopped: false,
      stopRequested: false,
      discard: false,
      error: null,
    };
    activeSession = session;
    publish({ status: 'requesting', recording: null, error: null });

    let stream;
    try {
      stream = await getUserMedia({ audio: true, video: false });
    } catch (error) {
      if (activeSession === session) {
        activeSession = null;
        publish({
          status: 'idle',
          recording: null,
          error: session.stopRequested ? null : getRecordingError(error),
        });
      }
      return false;
    }

    session.stream = stream;
    if (disposed || activeSession !== session || session.stopRequested) {
      stopTracks(session);
      finishSession(session);
      return false;
    }

    try {
      const recorder = new MediaRecorderImpl(stream);
      session.recorder = recorder;
      recorder.ondataavailable = (event) => {
        if (!session.discard && event.data?.size > 0) {
          session.chunks.push(event.data);
        }
      };
      recorder.onstop = () => finishSession(session);
      recorder.onerror = () => {
        session.error = 'Recording failed. Try again.';
        stopSession(session, true);
      };
      recorder.start();
      publish({ status: 'recording', recording: null, error: null });
      return true;
    } catch {
      session.error = 'Could not start microphone recording.';
      stopTracks(session);
      finishSession(session);
      return false;
    }
  }

  function stop() {
    return activeSession ? stopSession(activeSession, false) : false;
  }

  function cancel() {
    if (activeSession) return stopSession(activeSession, true);
    if (state.recording) {
      publish({ status: 'idle', recording: null, error: null });
      return true;
    }
    return false;
  }

  function discard() {
    return cancel();
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    if (activeSession) {
      stopSession(activeSession, true);
    } else if (state.recording) {
      publish({ status: 'idle', recording: null, error: null });
    }
  }

  return {
    start,
    stop,
    cancel,
    discard,
    dispose,
    getSnapshot: () => ({ ...state }),
  };
}
