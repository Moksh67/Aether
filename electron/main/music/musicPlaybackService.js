import fs from 'node:fs';

export function createMusicPlaybackService({
  libraryService,
  sendAudioCommand = null,
  onStateChange = null,
  requireAudioAck = true,
} = {}) {
  let state = {
    status: 'idle', // 'idle' | 'playing' | 'paused' | 'error'
    currentTrack: null,
    queue: [],
    queueIndex: -1,
    currentTime: 0,
    duration: 0,
    volume: 0.8,
    shuffle: false,
    repeat: 'off', // 'off' | 'all' | 'one'
    error: null,
  };

  let pendingAck = null;

  function getState() {
    return {
      ...state,
      currentTrack: state.currentTrack ? { ...state.currentTrack } : null,
      queue: state.queue.map((t) => ({ ...t })),
    };
  }

  function emitState() {
    if (typeof onStateChange === 'function') {
      onStateChange(getState());
    }
  }

  function resolvePendingAck(outcome) {
    if (!pendingAck) return;
    const { resolve, timer } = pendingAck;
    pendingAck = null;
    clearTimeout(timer);
    resolve(outcome);
  }

  function dispatchAndVerifyAudio(command, expectedStatuses = []) {
    if (typeof sendAudioCommand !== 'function') {
      return Promise.resolve({ ok: true });
    }

    if (!requireAudioAck) {
      sendAudioCommand(command);
      return Promise.resolve({ ok: true });
    }

    if (pendingAck) {
      resolvePendingAck({ ok: false, error: 'Superseded by a newer playback command.' });
    }

    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        pendingAck = null;
        resolve({ ok: true, timedOutAck: true });
      }, 1500);

      pendingAck = {
        expectedStatuses,
        resolve,
        timer,
      };
      sendAudioCommand(command);
    });
  }

  function verifyTrackFileExists(track) {
    if (!track) return { ok: false, error: 'No track selected.' };
    const info = libraryService.getTrackFileInfo(track.id);
    if (!info) {
      return { ok: false, error: `Track "${track.title}" is no longer in the library.` };
    }
    try {
      const stat = fs.statSync(info.filePath);
      if (!stat.isFile() || stat.size === 0) {
        return { ok: false, error: `Audio file for "${track.title}" is invalid or empty.` };
      }
      return { ok: true };
    } catch {
      return {
        ok: false,
        error: `Audio file for "${track.title}" is missing on disk.`,
      };
    }
  }

  async function startTrackAtIndex(index) {
    if (index < 0 || index >= state.queue.length) {
      return { ok: false, error: 'Queue index out of range.' };
    }

    const track = state.queue[index];
    const check = verifyTrackFileExists(track);
    if (!check.ok) {
      state.status = 'error';
      state.currentTrack = track;
      state.queueIndex = index;
      state.error = check.error;
      emitState();
      return { ok: false, error: check.error, state: getState() };
    }

    state.currentTrack = track;
    state.queueIndex = index;
    state.currentTime = 0;
    state.duration = track.durationSec || 0;
    state.status = 'playing';
    state.error = null;
    emitState();

    const ack = await dispatchAndVerifyAudio(
      {
        type: 'play_track',
        track,
        volume: state.volume,
      },
      ['playing']
    );

    if (!ack.ok) {
      state.status = 'error';
      state.error = ack.error || `Failed to play "${track.title}".`;
      emitState();
      return { ok: false, error: state.error, state: getState() };
    }

    return { ok: true, state: getState() };
  }

  async function play(trackIdOrQuery = null) {
    if (typeof trackIdOrQuery === 'string' && trackIdOrQuery.trim()) {
      const found = libraryService.getTrack(trackIdOrQuery.trim());
      if (!found.ok) {
        return { ok: false, error: found.error };
      }

      const existingIdx = state.queue.findIndex((t) => t.id === found.track.id);
      if (existingIdx !== -1) {
        return startTrackAtIndex(existingIdx);
      }

      state.queue = [found.track, ...state.queue];
      return startTrackAtIndex(0);
    }

    if (state.currentTrack && state.status === 'paused') {
      const check = verifyTrackFileExists(state.currentTrack);
      if (!check.ok) {
        state.status = 'error';
        state.error = check.error;
        emitState();
        return { ok: false, error: check.error };
      }

      state.status = 'playing';
      state.error = null;
      emitState();

      const ack = await dispatchAndVerifyAudio({ type: 'resume' }, ['playing']);
      if (!ack.ok) {
        state.status = 'error';
        state.error = ack.error || 'Could not resume playback.';
        emitState();
        return { ok: false, error: state.error };
      }
      return { ok: true, state: getState() };
    }

    if (state.queue.length === 0) {
      const allTracks = libraryService.listTracks();
      if (allTracks.length === 0) {
        return { ok: false, error: 'Your music library is empty. Import songs first.' };
      }
      state.queue = allTracks;
    }

    const startIndex = state.queueIndex >= 0 && state.queueIndex < state.queue.length ? state.queueIndex : 0;
    return startTrackAtIndex(startIndex);
  }

  async function pause() {
    if (!state.currentTrack || state.status === 'idle') {
      return { ok: false, error: 'No track is currently loaded.' };
    }
    state.status = 'paused';
    emitState();
    await dispatchAndVerifyAudio({ type: 'pause' }, ['paused']);
    return { ok: true, state: getState() };
  }

  async function next({ autoAdvance = false } = {}) {
    if (state.queue.length === 0) {
      return { ok: false, error: 'The playback queue is empty.' };
    }

    if (autoAdvance && state.repeat === 'one' && state.queueIndex >= 0) {
      return startTrackAtIndex(state.queueIndex);
    }

    let nextIndex;
    if (state.shuffle && state.queue.length > 1) {
      const candidates = state.queue
        .map((_, idx) => idx)
        .filter((idx) => idx !== state.queueIndex);
      nextIndex = candidates[Math.floor(Math.random() * candidates.length)];
    } else {
      nextIndex = state.queueIndex + 1;
      if (nextIndex >= state.queue.length) {
        if (state.repeat === 'all' || !autoAdvance) {
          nextIndex = 0;
        } else {
          state.status = 'idle';
          state.currentTime = 0;
          emitState();
          return { ok: true, ended: true, state: getState() };
        }
      }
    }

    return startTrackAtIndex(nextIndex);
  }

  async function previous() {
    if (state.queue.length === 0) {
      return { ok: false, error: 'The playback queue is empty.' };
    }
    if (state.currentTime > 4 && state.queueIndex >= 0) {
      return seek(0);
    }
    const prevIndex =
      state.queueIndex - 1 < 0 ? state.queue.length - 1 : state.queueIndex - 1;
    return startTrackAtIndex(prevIndex);
  }

  async function seek(seconds) {
    if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 0) {
      return { ok: false, error: 'Seek position must be a non-negative number of seconds.' };
    }
    if (!state.currentTrack) {
      return { ok: false, error: 'No track is currently loaded to seek.' };
    }
    const maxDur = state.duration || state.currentTrack.durationSec || seconds;
    const clamped = Math.max(0, Math.min(seconds, maxDur > 0 ? maxDur : seconds));
    state.currentTime = clamped;
    emitState();
    await dispatchAndVerifyAudio({ type: 'seek', time: clamped });
    return { ok: true, state: getState() };
  }

  async function setVolume(rawVolume) {
    if (typeof rawVolume !== 'number' || !Number.isFinite(rawVolume)) {
      return { ok: false, error: 'Volume must be a valid number.' };
    }
    const normalized = rawVolume > 1 ? rawVolume / 100 : rawVolume;
    if (normalized < 0 || normalized > 1) {
      return { ok: false, error: 'Volume must be between 0% and 100%.' };
    }
    state.volume = Math.round(normalized * 100) / 100;
    emitState();
    await dispatchAndVerifyAudio({ type: 'set_volume', volume: state.volume });
    return { ok: true, volumePercent: Math.round(state.volume * 100), state: getState() };
  }

  function setShuffle(enabled) {
    state.shuffle = typeof enabled === 'boolean' ? enabled : !state.shuffle;
    emitState();
    return { ok: true, state: getState() };
  }

  function setRepeat(mode) {
    const allowed = ['off', 'all', 'one'];
    if (typeof mode === 'string' && allowed.includes(mode)) {
      state.repeat = mode;
    } else {
      const idx = allowed.indexOf(state.repeat);
      state.repeat = allowed[(idx + 1) % allowed.length];
    }
    emitState();
    return { ok: true, state: getState() };
  }

  async function playPlaylist(playlistIdOrName) {
    const res = libraryService.getPlaylist(playlistIdOrName);
    if (!res.ok) return res;
    if (res.playlist.tracks.length === 0) {
      return { ok: false, error: `Playlist "${res.playlist.name}" has no tracks.` };
    }

    state.queue = res.playlist.tracks;
    const playRes = await startTrackAtIndex(0);
    return {
      ...playRes,
      playlistName: res.playlist.name,
    };
  }

  function addToQueue(trackIdOrQuery) {
    const res = libraryService.getTrack(trackIdOrQuery);
    if (!res.ok) return res;
    const check = verifyTrackFileExists(res.track);
    if (!check.ok) return check;

    state.queue = [...state.queue, res.track];
    emitState();
    return { ok: true, track: res.track, queueLength: state.queue.length, state: getState() };
  }

  function removeFromQueue(index) {
    if (typeof index !== 'number' || index < 0 || index >= state.queue.length) {
      return { ok: false, error: 'Invalid queue index.' };
    }
    const nextQueue = state.queue.filter((_, i) => i !== index);
    let nextIndex = state.queueIndex;
    if (index < state.queueIndex) {
      nextIndex -= 1;
    } else if (index === state.queueIndex) {
      nextIndex = nextQueue.length > 0 ? Math.min(index, nextQueue.length - 1) : -1;
    }
    state.queue = nextQueue;
    state.queueIndex = nextIndex;
    if (nextIndex === -1) {
      state.currentTrack = null;
      state.status = 'idle';
      state.currentTime = 0;
    }
    emitState();
    return { ok: true, state: getState() };
  }

  function handleRendererReport(report) {
    if (!report || typeof report !== 'object') return getState();

    if (typeof report.currentTime === 'number' && Number.isFinite(report.currentTime)) {
      state.currentTime = report.currentTime;
    }
    if (typeof report.duration === 'number' && Number.isFinite(report.duration) && report.duration > 0) {
      state.duration = report.duration;
    }

    if (report.event === 'playing') {
      state.status = 'playing';
      state.error = null;
      if (pendingAck && (!pendingAck.expectedStatuses.length || pendingAck.expectedStatuses.includes('playing'))) {
        resolvePendingAck({ ok: true });
      }
      emitState();
    } else if (report.event === 'paused') {
      state.status = 'paused';
      if (pendingAck && (!pendingAck.expectedStatuses.length || pendingAck.expectedStatuses.includes('paused'))) {
        resolvePendingAck({ ok: true });
      }
      emitState();
    } else if (report.event === 'error') {
      const errMsg = report.error || 'Audio playback failed.';
      state.status = 'error';
      state.error = errMsg;
      if (pendingAck) {
        resolvePendingAck({ ok: false, error: errMsg });
      }
      emitState();
    } else if (report.event === 'ended') {
      void next({ autoAdvance: true });
    } else if (report.event === 'timeupdate') {
      emitState();
    }

    return getState();
  }

  return {
    getState,
    play,
    pause,
    next,
    previous,
    seek,
    setVolume,
    setShuffle,
    setRepeat,
    playPlaylist,
    addToQueue,
    removeFromQueue,
    handleRendererReport,
  };
}
