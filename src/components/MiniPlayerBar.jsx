export function MiniPlayerBar({ playback, onTogglePlay, onNext, onOpenMusic }) {
  const track = playback?.currentTrack;
  if (!track) return null;

  const isPlaying = playback.status === 'playing';
  const duration = playback.duration > 0 ? playback.duration : track.durationSec || 0;
  const progressPct =
    duration > 0 ? Math.max(0, Math.min(100, (playback.currentTime / duration) * 100)) : 0;

  return (
    <div
      data-testid="mini-player-bar"
      className="mx-3 mb-2 rounded-xl border border-white/[0.09] bg-[#101524]/95 px-2.5 py-1.5 shrink-0 shadow-[0_6px_20px_rgba(0,0,0,0.45)]"
    >
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onOpenMusic}
          title="Open Music Player"
          className="w-7 h-7 rounded-lg bg-gradient-to-br from-violet-500/30 to-cyan-500/25 border border-white/15 flex items-center justify-center shrink-0 overflow-hidden cursor-pointer hover:border-cyan-400/50 transition-colors"
        >
          {track.artworkDataUrl ? (
            <img
              src={track.artworkDataUrl}
              alt=""
              className="w-full h-full object-cover"
            />
          ) : (
            <svg viewBox="0 0 20 20" className="w-3.5 h-3.5 text-cyan-300" fill="none" stroke="currentColor" strokeWidth="1.7">
              <path strokeLinecap="round" strokeLinejoin="round" d="M8 14V5l7-1.5V12.5" />
              <circle cx="6.5" cy="14.5" r="2" />
              <circle cx="13.5" cy="13" r="2" />
            </svg>
          )}
        </button>

        <button
          type="button"
          onClick={onOpenMusic}
          className="flex-1 min-w-0 text-left cursor-pointer"
        >
          <p className="text-[11px] font-medium text-slate-100 truncate">
            {track.title}
          </p>
          <p className="text-[10px] text-slate-400 truncate">
            {playback.status === 'error'
              ? playback.error || 'Playback error'
              : `${track.artist || 'Unknown Artist'}${isPlaying ? ' • Playing' : ' • Paused'}`}
          </p>
        </button>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={isPlaying ? 'Pause music' : 'Play music'}
            className="w-6 h-6 rounded-lg bg-cyan-500/20 border border-cyan-400/35 text-cyan-100 flex items-center justify-center hover:bg-cyan-500/30 transition-all cursor-pointer"
          >
            {isPlaying ? (
              <svg viewBox="0 0 16 16" className="w-3 h-3" fill="currentColor">
                <rect x="4" y="3" width="2.8" height="10" rx="0.8" />
                <rect x="9.2" y="3" width="2.8" height="10" rx="0.8" />
              </svg>
            ) : (
              <svg viewBox="0 0 16 16" className="w-3 h-3" fill="currentColor">
                <path d="M4.5 3.2L12.5 8l-8 4.8V3.2z" />
              </svg>
            )}
          </button>

          <button
            type="button"
            onClick={onNext}
            aria-label="Next track"
            className="w-6 h-6 rounded-lg bg-white/[0.05] border border-white/10 text-slate-300 flex items-center justify-center hover:bg-white/[0.1] hover:text-white transition-all cursor-pointer"
          >
            <svg viewBox="0 0 16 16" className="w-3 h-3" fill="currentColor">
              <path d="M3 3.5L9.2 8 3 12.5V3.5zM10.5 3.5h2v9h-2v-9z" />
            </svg>
          </button>
        </div>
      </div>

      <div className="mt-1.5 h-1 rounded-full bg-white/[0.07] overflow-hidden">
        <div
          className="h-full bg-gradient-to-r from-violet-400 to-cyan-400 transition-[width] duration-300"
          style={{ width: `${progressPct}%` }}
        />
      </div>
    </div>
  );
}
