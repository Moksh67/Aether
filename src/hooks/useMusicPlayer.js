import { useCallback, useEffect, useRef, useState } from 'react';

const INITIAL_PLAYBACK = {
  status: 'idle',
  currentTrack: null,
  queue: [],
  queueIndex: -1,
  currentTime: 0,
  duration: 0,
  volume: 0.8,
  shuffle: false,
  repeat: 'off',
  error: null,
};

export function useMusicPlayer() {
  const api = typeof window !== 'undefined' ? window.assistantAPI?.music : null;
  const audioRef = useRef(null);
  const isSwitchingSrcRef = useRef(false);
  const lastTimeReportRef = useRef(0);

  const [playback, setPlayback] = useState(INITIAL_PLAYBACK);
  const [library, setLibrary] = useState({ tracks: [], playlists: [] });
  const [search, setSearch] = useState('');
  const [spotify, setSpotify] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const refreshLibrary = useCallback(
    async (searchOverride) => {
      if (!api?.getLibrary) return { ok: false };
      const q = typeof searchOverride === 'string' ? searchOverride : search;
      const res = await api.getLibrary({ search: q });
      if (res && (res.ok || Array.isArray(res.tracks))) {
        setLibrary({
          tracks: Array.isArray(res.tracks) ? res.tracks : [],
          playlists: Array.isArray(res.playlists) ? res.playlists : [],
        });
      }
      return res;
    },
    [api, search],
  );

  const refreshState = useCallback(async () => {
    if (!api?.getState) return;
    const state = await api.getState();
    if (state && typeof state === 'object') {
      setPlayback(state);
    }
  }, [api]);

  useEffect(() => {
    if (!api) {
      setLoading(false);
      return;
    }

    let cancelled = false;

    const audio = new Audio();
    audio.preload = 'metadata';
    audio.volume = 0.8;
    audioRef.current = audio;

    const handlePlaying = () => {
      void api.reportState({
        event: 'playing',
        currentTime: Number.isFinite(audio.currentTime) ? audio.currentTime : 0,
        duration: Number.isFinite(audio.duration) ? audio.duration : 0,
      });
    };

    const handlePause = () => {
      if (isSwitchingSrcRef.current || audio.ended) return;
      void api.reportState({
        event: 'paused',
        currentTime: Number.isFinite(audio.currentTime) ? audio.currentTime : 0,
        duration: Number.isFinite(audio.duration) ? audio.duration : 0,
      });
    };

    const handleEnded = () => {
      void api.reportState({
        event: 'ended',
        currentTime: Number.isFinite(audio.duration) ? audio.duration : audio.currentTime || 0,
        duration: Number.isFinite(audio.duration) ? audio.duration : 0,
      });
    };

    const handleError = () => {
      if (isSwitchingSrcRef.current && !audio.getAttribute('src')) return;
      const mediaErr = audio.error;
      const message =
        mediaErr?.message ||
        (mediaErr?.code === 4
          ? 'Unsupported or unreadable audio source.'
          : 'Audio playback error.');
      void api.reportState({
        event: 'error',
        error: message,
      });
    };

    const handleTimeUpdate = () => {
      const now = Date.now();
      if (now - lastTimeReportRef.current < 500) return;
      lastTimeReportRef.current = now;
      void api.reportState({
        event: 'timeupdate',
        currentTime: Number.isFinite(audio.currentTime) ? audio.currentTime : 0,
        duration: Number.isFinite(audio.duration) ? audio.duration : 0,
      });
    };

    audio.addEventListener('playing', handlePlaying);
    audio.addEventListener('pause', handlePause);
    audio.addEventListener('ended', handleEnded);
    audio.addEventListener('error', handleError);
    audio.addEventListener('timeupdate', handleTimeUpdate);

    const unsubCommand = api.onCommand?.((cmd) => {
      if (!cmd || !audioRef.current) return;
      const el = audioRef.current;

      if (cmd.type === 'play_track' && cmd.track?.streamUrl) {
        isSwitchingSrcRef.current = true;
        if (typeof cmd.volume === 'number') {
          el.volume = Math.max(0, Math.min(1, cmd.volume));
        }
        el.pause();
        el.src = cmd.track.streamUrl;
        el.currentTime = 0;
        isSwitchingSrcRef.current = false;
        el.play().catch((err) => {
          void api.reportState({
            event: 'error',
            error: err?.message || 'Unable to start audio playback.',
          });
        });
      } else if (cmd.type === 'resume') {
        if (typeof cmd.volume === 'number') {
          el.volume = Math.max(0, Math.min(1, cmd.volume));
        }
        el.play().catch((err) => {
          void api.reportState({
            event: 'error',
            error: err?.message || 'Unable to resume audio playback.',
          });
        });
      } else if (cmd.type === 'pause') {
        el.pause();
      } else if (cmd.type === 'seek' && typeof cmd.time === 'number') {
        const clamped = Math.max(
          0,
          Number.isFinite(el.duration) && el.duration > 0
            ? Math.min(cmd.time, el.duration)
            : cmd.time,
        );
        el.currentTime = clamped;
      } else if (cmd.type === 'set_volume' && typeof cmd.volume === 'number') {
        el.volume = Math.max(0, Math.min(1, cmd.volume));
      }
    });

    const unsubState = api.onStateChange?.((nextState) => {
      if (cancelled || !nextState) return;
      setPlayback(nextState);
      if (nextState.status === 'idle' && !nextState.currentTrack && audioRef.current) {
        isSwitchingSrcRef.current = true;
        audioRef.current.pause();
        audioRef.current.removeAttribute('src');
        audioRef.current.load();
        isSwitchingSrcRef.current = false;
      }
    });

    (async () => {
      try {
        const [libRes, stRes, spotRes] = await Promise.all([
          api.getLibrary({ search: '' }),
          api.getState(),
          api.getSpotifyStatus?.(),
        ]);
        if (cancelled) return;
        if (libRes && (libRes.ok || Array.isArray(libRes.tracks))) {
          setLibrary({
            tracks: Array.isArray(libRes.tracks) ? libRes.tracks : [],
            playlists: Array.isArray(libRes.playlists) ? libRes.playlists : [],
          });
        }
        if (stRes) setPlayback(stRes);
        if (spotRes) setSpotify(spotRes);
      } catch (err) {
        if (!cancelled) setError(err?.message || 'Failed to load music player.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
      unsubCommand?.();
      unsubState?.();
      audio.removeEventListener('playing', handlePlaying);
      audio.removeEventListener('pause', handlePause);
      audio.removeEventListener('ended', handleEnded);
      audio.removeEventListener('error', handleError);
      audio.removeEventListener('timeupdate', handleTimeUpdate);
      audio.pause();
      audio.removeAttribute('src');
      audioRef.current = null;
    };
  }, [api]);

  const runAction = useCallback(async (fn, { reloadLibrary = false } = {}) => {
    setError('');
    setBusy(true);
    try {
      const res = await fn();
      if (res && res.ok === false && !res.canceled) {
        setError(res.error || 'Operation failed.');
      }
      if (res?.state) setPlayback(res.state);
      if (reloadLibrary) await refreshLibrary();
      return res;
    } catch (err) {
      const message = err?.message || 'Operation failed.';
      setError(message);
      return { ok: false, error: message };
    } finally {
      setBusy(false);
    }
  }, [refreshLibrary]);

  const handleSearchChange = useCallback(
    async (value) => {
      setSearch(value);
      await refreshLibrary(value);
    },
    [refreshLibrary],
  );

  return {
    playback,
    library,
    search,
    setSearch: handleSearchChange,
    spotify,
    loading,
    busy,
    error,
    clearError: () => setError(''),
    refreshLibrary,
    refreshState,
    importFiles: () => runAction(() => api.importFiles(), { reloadLibrary: true }),
    importFolder: () => runAction(() => api.importFolder(), { reloadLibrary: true }),
    removeTrack: (trackId) => runAction(() => api.removeTrack(trackId), { reloadLibrary: true }),
    createPlaylist: (name) => runAction(() => api.createPlaylist(name), { reloadLibrary: true }),
    deletePlaylist: (idOrName) =>
      runAction(() => api.deletePlaylist(idOrName), { reloadLibrary: true }),
    addToPlaylist: (playlistId, trackId) =>
      runAction(() => api.addToPlaylist(playlistId, trackId), { reloadLibrary: true }),
    removeFromPlaylist: (playlistId, trackId) =>
      runAction(() => api.removeFromPlaylist(playlistId, trackId), { reloadLibrary: true }),
    play: (trackIdOrQuery = null) => runAction(() => api.play(trackIdOrQuery)),
    pause: () => runAction(() => api.pause()),
    next: () => runAction(() => api.next()),
    previous: () => runAction(() => api.previous()),
    seek: (seconds) => runAction(() => api.seek(seconds)),
    setVolume: (volume) => runAction(() => api.setVolume(volume)),
    setShuffle: (enabled) => runAction(() => api.setShuffle(enabled)),
    setRepeat: (mode) => runAction(() => api.setRepeat(mode)),
    playPlaylist: (idOrName) => runAction(() => api.playPlaylist(idOrName)),
    addToQueue: (trackIdOrQuery) => runAction(() => api.addToQueue(trackIdOrQuery)),
    removeFromQueue: (index) => runAction(() => api.removeFromQueue(index)),
  };
}
