import { PERMISSION_LEVELS } from '../toolPermissions.js';

export function createMusicTools({ libraryService, playbackService }) {
  const getStatusTool = {
    id: 'music_get_status',
    name: 'Get Music Status',
    description: 'Get current local music player state, active track, volume, and queue.',
    permission: PERMISSION_LEVELS.READ_ONLY,
    inputSchema: { properties: {}, required: [] },
    async handler() {
      const s = playbackService.getState();
      return {
        ok: true,
        data: {
          status: s.status,
          currentTrack: s.currentTrack
            ? {
                id: s.currentTrack.id,
                title: s.currentTrack.title,
                artist: s.currentTrack.artist,
                album: s.currentTrack.album,
              }
            : null,
          currentTime: Math.round(s.currentTime),
          duration: Math.round(s.duration),
          volumePercent: Math.round(s.volume * 100),
          shuffle: s.shuffle,
          repeat: s.repeat,
          queueLength: s.queue.length,
          error: s.error,
        },
      };
    },
  };

  const playTool = {
    id: 'music_play',
    name: 'Play Local Music',
    description:
      'Play or resume local music. Optional trackIdOrQuery to play a specific track by ID, title, or artist.',
    permission: PERMISSION_LEVELS.MEDIA,
    inputSchema: {
      properties: {
        trackIdOrQuery: { type: 'string', minLength: 1, maxLength: 140 },
      },
      required: [],
    },
    async handler(args) {
      const res = await playbackService.play(args.trackIdOrQuery || null);
      if (!res.ok) return { ok: false, error: res.error };
      const track = res.state.currentTrack;
      return {
        ok: true,
        data: {
          status: res.state.status,
          track: track ? { id: track.id, title: track.title, artist: track.artist } : null,
        },
      };
    },
  };

  const pauseTool = {
    id: 'music_pause',
    name: 'Pause Music',
    description: 'Pause the currently playing local audio track.',
    permission: PERMISSION_LEVELS.MEDIA,
    inputSchema: { properties: {}, required: [] },
    async handler() {
      const res = await playbackService.pause();
      if (!res.ok) return { ok: false, error: res.error };
      return { ok: true, data: { status: res.state.status } };
    },
  };

  const nextTool = {
    id: 'music_next',
    name: 'Next Track',
    description: 'Skip to the next track in the local music queue.',
    permission: PERMISSION_LEVELS.MEDIA,
    inputSchema: { properties: {}, required: [] },
    async handler() {
      const res = await playbackService.next();
      if (!res.ok) return { ok: false, error: res.error };
      const track = res.state.currentTrack;
      return {
        ok: true,
        data: {
          status: res.state.status,
          track: track ? { id: track.id, title: track.title, artist: track.artist } : null,
        },
      };
    },
  };

  const previousTool = {
    id: 'music_previous',
    name: 'Previous Track',
    description: 'Return to the previous track in the local music queue.',
    permission: PERMISSION_LEVELS.MEDIA,
    inputSchema: { properties: {}, required: [] },
    async handler() {
      const res = await playbackService.previous();
      if (!res.ok) return { ok: false, error: res.error };
      const track = res.state.currentTrack;
      return {
        ok: true,
        data: {
          status: res.state.status,
          track: track ? { id: track.id, title: track.title, artist: track.artist } : null,
        },
      };
    },
  };

  const setVolumeTool = {
    id: 'music_set_volume',
    name: 'Set Music Volume',
    description: 'Set music playback volume percentage (0 to 100).',
    permission: PERMISSION_LEVELS.MEDIA,
    inputSchema: {
      properties: {
        volumePercent: { type: 'number' },
      },
      required: ['volumePercent'],
    },
    validate(args) {
      if (args.volumePercent < 0 || args.volumePercent > 100) {
        return { ok: false, error: 'volumePercent must be between 0 and 100.' };
      }
      return { ok: true, args };
    },
    async handler(args) {
      const res = await playbackService.setVolume(args.volumePercent);
      if (!res.ok) return { ok: false, error: res.error };
      return { ok: true, data: { volumePercent: res.volumePercent } };
    },
  };

  const seekTool = {
    id: 'music_seek',
    name: 'Seek Music Position',
    description: 'Seek the current track to a playback position in seconds.',
    permission: PERMISSION_LEVELS.MEDIA,
    inputSchema: {
      properties: {
        seconds: { type: 'number' },
      },
      required: ['seconds'],
    },
    validate(args) {
      if (args.seconds < 0) {
        return { ok: false, error: 'seconds must be 0 or greater.' };
      }
      return { ok: true, args };
    },
    async handler(args) {
      const res = await playbackService.seek(args.seconds);
      if (!res.ok) return { ok: false, error: res.error };
      return { ok: true, data: { currentTime: res.state.currentTime } };
    },
  };

  const listTracksTool = {
    id: 'music_list_tracks',
    name: 'List Music Tracks',
    description: 'List imported tracks in the local music library.',
    permission: PERMISSION_LEVELS.READ_ONLY,
    inputSchema: { properties: {}, required: [] },
    async handler() {
      const tracks = libraryService.listTracks().map((t) => ({
        id: t.id,
        title: t.title,
        artist: t.artist,
        album: t.album,
        durationSec: Math.round(t.durationSec),
        available: t.available,
      }));
      return { ok: true, data: { count: tracks.length, tracks } };
    },
  };

  const searchTracksTool = {
    id: 'music_search_tracks',
    name: 'Search Music Tracks',
    description: 'Search the local music library by track title, artist, or album.',
    permission: PERMISSION_LEVELS.READ_ONLY,
    inputSchema: {
      properties: {
        query: { type: 'string', minLength: 1, maxLength: 120 },
      },
      required: ['query'],
    },
    async handler(args) {
      const matches = libraryService.searchTracks(args.query).map((t) => ({
        id: t.id,
        title: t.title,
        artist: t.artist,
        album: t.album,
        durationSec: Math.round(t.durationSec),
      }));
      return { ok: true, data: { count: matches.length, tracks: matches } };
    },
  };

  const playPlaylistTool = {
    id: 'music_play_playlist',
    name: 'Play Music Playlist',
    description: 'Start playing a saved local music playlist by ID or name.',
    permission: PERMISSION_LEVELS.MEDIA,
    inputSchema: {
      properties: {
        playlistIdOrName: { type: 'string', minLength: 1, maxLength: 80 },
      },
      required: ['playlistIdOrName'],
    },
    async handler(args) {
      const res = await playbackService.playPlaylist(args.playlistIdOrName);
      if (!res.ok) return { ok: false, error: res.error };
      return {
        ok: true,
        data: {
          playlistName: res.playlistName,
          status: res.state.status,
          track: res.state.currentTrack
            ? { title: res.state.currentTrack.title, artist: res.state.currentTrack.artist }
            : null,
        },
      };
    },
  };

  const addToQueueTool = {
    id: 'music_add_to_queue',
    name: 'Add Track to Queue',
    description: 'Append a local track to the playback queue by track ID or title.',
    permission: PERMISSION_LEVELS.MEDIA,
    inputSchema: {
      properties: {
        trackIdOrQuery: { type: 'string', minLength: 1, maxLength: 140 },
      },
      required: ['trackIdOrQuery'],
    },
    async handler(args) {
      const res = playbackService.addToQueue(args.trackIdOrQuery);
      if (!res.ok) return { ok: false, error: res.error };
      return {
        ok: true,
        data: {
          addedTrack: { id: res.track.id, title: res.track.title, artist: res.track.artist },
          queueLength: res.queueLength,
        },
      };
    },
  };

  return [
    getStatusTool,
    playTool,
    pauseTool,
    nextTool,
    previousTool,
    setVolumeTool,
    seekTool,
    listTracksTool,
    searchTracksTool,
    playPlaylistTool,
    addToQueueTool,
  ];
}
