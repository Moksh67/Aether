import { useState } from 'react';

function formatTime(sec) {
  if (typeof sec !== 'number' || !Number.isFinite(sec) || sec < 0) return '0:00';
  const total = Math.floor(sec);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function MusicView({ music }) {
  const [subTab, setSubTab] = useState('library');
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [expandedPlaylistId, setExpandedPlaylistId] = useState(null);
  const [addTrackTargetPlaylist, setAddTrackTargetPlaylist] = useState('');
  const [seekingTime, setSeekingTime] = useState(null);

  const playback = music?.playback || {};
  const tracks = music?.library?.tracks || [];
  const playlists = music?.library?.playlists || [];
  const currentTrack = playback.currentTrack;
  const isPlaying = playback.status === 'playing';
  const duration = playback.duration > 0 ? playback.duration : currentTrack?.durationSec || 0;
  const displayedTime = seekingTime !== null ? seekingTime : playback.currentTime || 0;

  const handleTogglePlay = () => {
    if (isPlaying) {
      void music.pause();
    } else {
      void music.play();
    }
  };

  const handleCycleRepeat = () => {
    const order = ['off', 'all', 'one'];
    const idx = order.indexOf(playback.repeat || 'off');
    const nextMode = order[(idx + 1) % order.length];
    void music.setRepeat(nextMode);
  };

  const handleCreatePlaylist = async (e) => {
    e.preventDefault();
    if (!newPlaylistName.trim()) return;
    const res = await music.createPlaylist(newPlaylistName.trim());
    if (res?.ok) {
      setNewPlaylistName('');
      if (res.playlist?.id) {
        setExpandedPlaylistId(res.playlist.id);
      }
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
      {/* Now Playing Card */}
      <div className="mx-3 mt-2.5 rounded-2xl border border-white/[0.08] bg-gradient-to-br from-[#14192b]/95 to-[#0d111b]/95 p-3 shrink-0 shadow-[0_10px_28px_rgba(0,0,0,0.4)]">
        <div className="flex items-center gap-2.5">
          <div className="w-11 h-11 rounded-xl border border-white/15 bg-gradient-to-br from-violet-500/30 to-cyan-500/25 flex items-center justify-center shrink-0 overflow-hidden">
            {currentTrack?.artworkDataUrl ? (
              <img
                src={currentTrack.artworkDataUrl}
                alt=""
                className="w-full h-full object-cover"
              />
            ) : (
              <svg viewBox="0 0 24 24" className="w-5 h-5 text-cyan-300" fill="none" stroke="currentColor" strokeWidth="1.7">
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 17V6l9-2v11" />
                <circle cx="7" cy="17.5" r="2.5" />
                <circle cx="16" cy="15.5" r="2.5" />
              </svg>
            )}
          </div>

          <div className="min-w-0 flex-1">
            <p className="text-[12.5px] font-semibold text-white truncate">
              {currentTrack ? currentTrack.title : 'Local Music Player'}
            </p>
            <p className="text-[11px] text-slate-400 truncate">
              {currentTrack
                ? `${currentTrack.artist || 'Unknown Artist'}${currentTrack.album ? ` • ${currentTrack.album}` : ''}`
                : 'Import MP3, WAV, OGG, or M4A tracks below'}
            </p>
            {playback.status === 'error' && playback.error && (
              <p className="text-[10px] text-rose-300 truncate mt-0.5">{playback.error}</p>
            )}
          </div>
        </div>

        {/* Seek bar */}
        <div className="mt-2.5 flex items-center gap-2">
          <span className="text-[10px] tabular-nums text-slate-400 w-8">
            {formatTime(displayedTime)}
          </span>
          <input
            type="range"
            aria-label="Seek audio position"
            min={0}
            max={duration > 0 ? duration : 100}
            step={0.5}
            disabled={!currentTrack || duration <= 0}
            value={duration > 0 ? Math.min(displayedTime, duration) : 0}
            onChange={(e) => setSeekingTime(Number(e.target.value))}
            onMouseUp={(e) => {
              const target = Number(e.currentTarget.value);
              setSeekingTime(null);
              void music.seek(target);
            }}
            onTouchEnd={(e) => {
              const target = Number(e.currentTarget.value);
              setSeekingTime(null);
              void music.seek(target);
            }}
            className="flex-1 accent-cyan-400 h-1 cursor-pointer disabled:opacity-35"
          />
          <span className="text-[10px] tabular-nums text-slate-400 w-8 text-right">
            {formatTime(duration)}
          </span>
        </div>

        {/* Controls */}
        <div className="mt-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => void music.setShuffle(!playback.shuffle)}
              title={playback.shuffle ? 'Shuffle on' : 'Shuffle off'}
              className={`px-2 py-1 rounded-lg text-[10px] font-medium border cursor-pointer transition-colors ${
                playback.shuffle
                  ? 'bg-violet-500/25 border-violet-400/45 text-violet-100'
                  : 'bg-white/[0.04] border-white/10 text-slate-400 hover:text-slate-200'
              }`}
            >
              Shuf
            </button>
            <button
              type="button"
              onClick={handleCycleRepeat}
              title={`Repeat: ${playback.repeat || 'off'}`}
              className={`px-2 py-1 rounded-lg text-[10px] font-medium border cursor-pointer transition-colors ${
                playback.repeat && playback.repeat !== 'off'
                  ? 'bg-cyan-500/20 border-cyan-400/45 text-cyan-100'
                  : 'bg-white/[0.04] border-white/10 text-slate-400 hover:text-slate-200'
              }`}
            >
              {playback.repeat === 'one' ? 'Rep 1' : playback.repeat === 'all' ? 'Rep All' : 'Rep'}
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void music.previous()}
              aria-label="Previous track"
              className="w-7 h-7 rounded-lg bg-white/[0.06] border border-white/10 text-slate-200 flex items-center justify-center hover:bg-white/[0.12] cursor-pointer"
            >
              <svg viewBox="0 0 16 16" className="w-3.5 h-3.5" fill="currentColor">
                <path d="M13 3.5L6.8 8 13 12.5V3.5zM3.5 3.5h2v9h-2v-9z" />
              </svg>
            </button>

            <button
              type="button"
              onClick={handleTogglePlay}
              disabled={!currentTrack && tracks.length === 0}
              aria-label={isPlaying ? 'Pause' : 'Play'}
              className="w-8 h-8 rounded-xl bg-gradient-to-br from-violet-500 to-cyan-500 text-white flex items-center justify-center hover:brightness-110 disabled:opacity-35 cursor-pointer"
            >
              {isPlaying ? (
                <svg viewBox="0 0 16 16" className="w-3.5 h-3.5" fill="currentColor">
                  <rect x="4" y="3" width="2.8" height="10" rx="0.8" />
                  <rect x="9.2" y="3" width="2.8" height="10" rx="0.8" />
                </svg>
              ) : (
                <svg viewBox="0 0 16 16" className="w-3.5 h-3.5" fill="currentColor">
                  <path d="M4.5 3.2L12.5 8l-8 4.8V3.2z" />
                </svg>
              )}
            </button>

            <button
              type="button"
              onClick={() => void music.next()}
              aria-label="Next track"
              className="w-7 h-7 rounded-lg bg-white/[0.06] border border-white/10 text-slate-200 flex items-center justify-center hover:bg-white/[0.12] cursor-pointer"
            >
              <svg viewBox="0 0 16 16" className="w-3.5 h-3.5" fill="currentColor">
                <path d="M3 3.5L9.2 8 3 12.5V3.5zM10.5 3.5h2v9h-2v-9z" />
              </svg>
            </button>
          </div>

          <div className="flex items-center gap-1 w-20">
            <span className="text-[10px] text-slate-400">Vol</span>
            <input
              type="range"
              aria-label="Volume"
              min={0}
              max={1}
              step={0.02}
              value={typeof playback.volume === 'number' ? playback.volume : 0.8}
              onChange={(e) => void music.setVolume(Number(e.target.value))}
              className="w-full accent-violet-400 h-1 cursor-pointer"
            />
          </div>
        </div>
      </div>

      {/* Music Error Banner */}
      {music?.error && (
        <div
          role="alert"
          className="mx-3 mt-2 rounded-xl border border-rose-500/35 bg-rose-950/40 px-2.5 py-1.5 text-[11px] text-rose-200 flex items-center justify-between gap-2 shrink-0"
        >
          <span className="truncate">{music.error}</span>
          <button
            type="button"
            onClick={music.clearError}
            className="text-[10px] text-rose-300 hover:text-white cursor-pointer shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Sub-tabs */}
      <div className="mx-3 mt-2 grid grid-cols-4 gap-1 shrink-0">
        {[
          { id: 'library', label: `Library (${tracks.length})` },
          { id: 'playlists', label: `Playlists (${playlists.length})` },
          { id: 'queue', label: `Queue (${playback.queue?.length || 0})` },
          { id: 'spotify', label: 'Spotify' },
        ].map((tab) => {
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`px-1.5 py-1 rounded-lg text-[10px] font-medium transition-all cursor-pointer ${
                active
                  ? 'bg-cyan-500/20 border border-cyan-400/40 text-cyan-100'
                  : 'bg-white/[0.03] border border-white/[0.06] text-slate-400 hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto panel-scrollbar px-3 py-2 space-y-2">
        {subTab === 'library' && (
          <>
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={music.search}
                onChange={(e) => void music.setSearch(e.target.value)}
                placeholder="Search title, artist, album..."
                className="flex-1 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-[11.5px] text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400/50"
              />
              <button
                type="button"
                onClick={() => void music.importFiles()}
                disabled={music.busy}
                className="px-2 py-1.5 rounded-lg bg-violet-500/25 border border-violet-400/35 text-[10.5px] font-medium text-violet-100 hover:bg-violet-500/35 cursor-pointer shrink-0 disabled:opacity-50"
              >
                + Files
              </button>
              <button
                type="button"
                onClick={() => void music.importFolder()}
                disabled={music.busy}
                className="px-2 py-1.5 rounded-lg bg-cyan-500/20 border border-cyan-400/35 text-[10.5px] font-medium text-cyan-100 hover:bg-cyan-500/30 cursor-pointer shrink-0 disabled:opacity-50"
              >
                + Folder
              </button>
            </div>

            {playlists.length > 0 && (
              <div className="flex items-center gap-1.5 text-[10.5px] text-slate-400">
                <span>Quick-add target playlist:</span>
                <select
                  value={addTrackTargetPlaylist || playlists[0]?.id || ''}
                  onChange={(e) => setAddTrackTargetPlaylist(e.target.value)}
                  className="flex-1 rounded bg-[#141926] border border-white/10 px-1.5 py-0.5 text-[10.5px] text-slate-200"
                >
                  {playlists.map((pl) => (
                    <option key={pl.id} value={pl.id}>
                      {pl.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {tracks.length === 0 ? (
              <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-4 text-center space-y-1">
                <p className="text-[11.5px] text-slate-300">No local tracks imported yet.</p>
                <p className="text-[10px] text-slate-500">
                  Import MP3, WAV, OGG, or M4A files from your computer.
                </p>
              </div>
            ) : (
              <div className="space-y-1.5">
                {tracks.map((track) => {
                  const isCurrent = currentTrack?.id === track.id;
                  const targetPlId = addTrackTargetPlaylist || playlists[0]?.id;
                  return (
                    <div
                      key={track.id}
                      className={`rounded-xl border px-2.5 py-2 flex items-center justify-between gap-2 ${
                        isCurrent
                          ? 'border-cyan-400/45 bg-cyan-500/10'
                          : 'border-white/[0.08] bg-white/[0.03]'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[11.5px] font-medium text-slate-100 truncate">
                            {track.title}
                          </span>
                          {!track.available && (
                            <span className="px-1 rounded bg-rose-500/20 text-[9px] text-rose-300">
                              Missing
                            </span>
                          )}
                        </div>
                        <p className="text-[10px] text-slate-400 truncate">
                          {track.artist} • {formatTime(track.durationSec)}
                        </p>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => void music.play(track.id)}
                          className="px-2 py-1 rounded-lg bg-cyan-500/20 border border-cyan-400/35 text-[10px] font-medium text-cyan-100 hover:bg-cyan-500/30 cursor-pointer"
                        >
                          Play
                        </button>
                        <button
                          type="button"
                          onClick={() => void music.addToQueue(track.id)}
                          className="px-1.5 py-1 rounded-lg bg-white/[0.06] text-[10px] text-slate-300 hover:text-white cursor-pointer"
                        >
                          +Q
                        </button>
                        {targetPlId && (
                          <button
                            type="button"
                            onClick={() => void music.addToPlaylist(targetPlId, track.id)}
                            title="Add to selected playlist"
                            className="px-1.5 py-1 rounded-lg bg-violet-500/15 text-[10px] text-violet-200 hover:bg-violet-500/25 cursor-pointer"
                          >
                            +PL
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void music.removeTrack(track.id)}
                          className="px-1.5 py-1 rounded-lg bg-rose-500/10 text-[10px] text-rose-300 hover:bg-rose-500/20 cursor-pointer"
                        >
                          ✕
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}

        {subTab === 'playlists' && (
          <>
            <form onSubmit={handleCreatePlaylist} className="flex items-center gap-1.5">
              <input
                type="text"
                value={newPlaylistName}
                onChange={(e) => setNewPlaylistName(e.target.value)}
                placeholder="New playlist name..."
                className="flex-1 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-[11.5px] text-slate-100 placeholder:text-slate-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={!newPlaylistName.trim()}
                className="px-2.5 py-1.5 rounded-lg bg-gradient-to-r from-violet-500/30 to-cyan-500/30 border border-cyan-400/35 text-[11px] font-medium text-white disabled:opacity-40 cursor-pointer shrink-0"
              >
                Create
              </button>
            </form>

            {playlists.length === 0 ? (
              <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-4 text-center text-[11.5px] text-slate-400">
                No playlists yet. Create one above and add tracks with +PL in Library.
              </div>
            ) : (
              <div className="space-y-1.5">
                {playlists.map((pl) => {
                  const expanded = expandedPlaylistId === pl.id;
                  return (
                    <div
                      key={pl.id}
                      className="rounded-xl border border-white/[0.08] bg-white/[0.03] px-2.5 py-2 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => setExpandedPlaylistId(expanded ? null : pl.id)}
                          className="min-w-0 flex-1 text-left cursor-pointer"
                        >
                          <p className="text-[12px] font-medium text-slate-100 truncate">
                            {pl.name}
                          </p>
                          <p className="text-[10px] text-slate-400">
                            {pl.tracks?.length || 0} tracks
                          </p>
                        </button>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={!pl.tracks?.length}
                            onClick={() => void music.playPlaylist(pl.id)}
                            className="px-2 py-1 rounded-lg bg-cyan-500/20 border border-cyan-400/35 text-[10.5px] font-medium text-cyan-100 disabled:opacity-40 cursor-pointer"
                          >
                            Play
                          </button>
                          <button
                            type="button"
                            onClick={() => void music.deletePlaylist(pl.id)}
                            className="px-1.5 py-1 rounded-lg bg-rose-500/10 text-[10px] text-rose-300 hover:bg-rose-500/20 cursor-pointer"
                          >
                            Delete
                          </button>
                        </div>
                      </div>

                      {expanded && (
                        <div className="pt-1 border-t border-white/[0.06] space-y-1">
                          {(pl.tracks || []).length === 0 ? (
                            <p className="text-[10.5px] text-slate-500">
                              Empty playlist. Use +PL in the Library tab to add tracks.
                            </p>
                          ) : (
                            pl.tracks.map((tr) => (
                              <div
                                key={tr.id}
                                className="flex items-center justify-between gap-2 text-[10.5px]"
                              >
                                <span className="text-slate-200 truncate">{tr.title}</span>
                                <button
                                  type="button"
                                  onClick={() => void music.removeFromPlaylist(pl.id, tr.id)}
                                  className="text-rose-300 hover:text-rose-200 cursor-pointer shrink-0"
                                >
                                  Remove
                                </button>
                              </div>
                            ))
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}

        {subTab === 'queue' && (
          <>
            {(playback.queue || []).length === 0 ? (
              <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-4 text-center text-[11.5px] text-slate-400">
                Playback queue is empty. Play a track or click +Q in Library.
              </div>
            ) : (
              <div className="space-y-1.5">
                {playback.queue.map((track, idx) => {
                  const isCurrent = idx === playback.queueIndex;
                  return (
                    <div
                      key={`${track.id}-${idx}`}
                      className={`rounded-xl border px-2.5 py-2 flex items-center justify-between gap-2 ${
                        isCurrent
                          ? 'border-cyan-400/45 bg-cyan-500/10'
                          : 'border-white/[0.08] bg-white/[0.03]'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-[11.5px] font-medium text-slate-100 truncate">
                          {idx + 1}. {track.title}
                        </p>
                        <p className="text-[10px] text-slate-400 truncate">{track.artist}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void music.removeFromQueue(idx)}
                        className="px-1.5 py-1 rounded-lg bg-white/[0.05] text-[10px] text-slate-300 hover:text-rose-300 cursor-pointer shrink-0"
                      >
                        Remove
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}

        {subTab === 'spotify' && (
          <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-3 space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-[12px] font-semibold text-white">Spotify (Optional)</h3>
              <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-[10px] text-emerald-200">
                Local-First Mode
              </span>
            </div>
            <p className="text-[11px] text-slate-300 leading-relaxed">
              Aether&apos;s local MP3/WAV/OGG/M4A player works completely offline without Spotify.
              Spotify support uses official OAuth 2.0 PKCE boundaries only.
            </p>
            <div className="space-y-1">
              <p className="text-[10.5px] font-medium text-cyan-300">Supported Architecture</p>
              {(music?.spotify?.supportedCapabilities || []).map((cap, idx) => (
                <p key={idx} className="text-[10.5px] text-slate-400">
                  • {cap}
                </p>
              ))}
            </div>
            <div className="space-y-1">
              <p className="text-[10.5px] font-medium text-amber-300">Important Limitations</p>
              {(music?.spotify?.limitations || []).map((lim, idx) => (
                <p key={idx} className="text-[10.5px] text-slate-400">
                  • {lim}
                </p>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
