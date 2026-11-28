import { useEffect, useRef, useState } from 'react';
import { useWindowDrag } from '../hooks/useWindowDrag.js';

function hasDraggedFiles(event) {
  const types = event.dataTransfer?.types;
  if (!types) return false;
  return Array.from(types).includes('Files');
}

export function FloatingOrb({
  onExpand,
  onDropFiles,
  orbState = 'idle',
  motionActive = true,
  shortcutLabel,
  shortcutRegistered,
}) {
  const [isDragOver, setIsDragOver] = useState(false);
  const dragCounterRef = useRef(0);
  const leftPupilRef = useRef(null);
  const rightPupilRef = useRef(null);
  const pupilTargetRef = useRef({ x: 0, y: 0 });
  const pupilPositionRef = useRef({ x: 0, y: 0 });
  const animationFrameRef = useRef(null);
  const reducedMotionRef = useRef(false);

  const { isDragging, dragHandlers } = useWindowDrag({
    onTap: onExpand,
  });

  useEffect(() => {
    const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const updateReducedMotion = () => {
      reducedMotionRef.current = mediaQuery.matches;
    };
    updateReducedMotion();
    mediaQuery.addEventListener('change', updateReducedMotion);
    return () => mediaQuery.removeEventListener('change', updateReducedMotion);
  }, []);

  useEffect(() => {
    if (!motionActive) return undefined;

    function applyPupilPosition(x, y) {
      const transform = `translate(${x} ${y})`;
      leftPupilRef.current?.setAttribute('transform', transform);
      rightPupilRef.current?.setAttribute('transform', transform);
    }

    function animatePupils() {
      const current = pupilPositionRef.current;
      const target = pupilTargetRef.current;
      current.x += (target.x - current.x) * 0.28;
      current.y += (target.y - current.y) * 0.28;
      applyPupilPosition(current.x, current.y);

      if (Math.hypot(target.x - current.x, target.y - current.y) > 0.015) {
        animationFrameRef.current = window.requestAnimationFrame(animatePupils);
      } else {
        current.x = target.x;
        current.y = target.y;
        applyPupilPosition(current.x, current.y);
        animationFrameRef.current = null;
      }
    }

    const unsubscribe = window.assistantAPI?.orb?.onCursorDirection(({ x, y }) => {
      const scale = 2.1;
      pupilTargetRef.current = { x: x * scale, y: y * scale };
      if (reducedMotionRef.current) {
        pupilPositionRef.current = pupilTargetRef.current;
        applyPupilPosition(pupilTargetRef.current.x, pupilTargetRef.current.y);
        return;
      }
      if (animationFrameRef.current === null) {
        animationFrameRef.current = window.requestAnimationFrame(animatePupils);
      }
    });

    return () => {
      unsubscribe?.();
      if (animationFrameRef.current !== null) {
        window.cancelAnimationFrame(animationFrameRef.current);
        animationFrameRef.current = null;
      }
    };
  }, [motionActive]);

  useEffect(() => {
    if (isDragOver) return;
    const { x, y } = pupilPositionRef.current;
    const transform = `translate(${x} ${y})`;
    leftPupilRef.current?.setAttribute('transform', transform);
    rightPupilRef.current?.setAttribute('transform', transform);
  }, [isDragOver]);

  function handleDragEnter(event) {
    if (!hasDraggedFiles(event)) return;
    event.preventDefault();
    event.stopPropagation();
    dragCounterRef.current += 1;
    setIsDragOver(true);
  }

  function handleDragOver(event) {
    if (!hasDraggedFiles(event)) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = 'copy';
    }
    if (!isDragOver) setIsDragOver(true);
  }

  function handleDragLeave(event) {
    if (!hasDraggedFiles(event)) return;
    event.preventDefault();
    event.stopPropagation();
    dragCounterRef.current = Math.max(0, dragCounterRef.current - 1);
    if (dragCounterRef.current === 0) {
      setIsDragOver(false);
    }
  }

  function handleDrop(event) {
    event.preventDefault();
    event.stopPropagation();
    dragCounterRef.current = 0;
    setIsDragOver(false);
    const files = event.dataTransfer?.files ? Array.from(event.dataTransfer.files) : [];
    if (files.length > 0 && typeof onDropFiles === 'function') {
      void onDropFiles(files);
    }
  }

  const visualState = orbState === 'responding' ? 'speaking' : orbState;
  const isBusy = visualState === 'thinking' || visualState === 'speaking';

  const tooltip = isDragOver
    ? 'Drop PDF, DOCX, or TXT to attach'
    : shortcutRegistered
      ? `Open Aether (${shortcutLabel}) — Drag to move or drop files`
      : 'Open Aether — Drag to move or drop files';

  const ringGradient = isDragOver
    ? 'conic-gradient(from 0deg, #22D3EE, #A78BFA, #38BDF8, #8B5CF6, #22D3EE)'
    : visualState === 'speaking'
      ? 'conic-gradient(from 0deg, rgba(34, 211, 238, 0.95), rgba(139, 92, 246, 0.75), rgba(56, 189, 248, 0.95), rgba(167, 139, 250, 0.65), rgba(34, 211, 238, 0.95))'
      : 'conic-gradient(from 0deg, rgba(139, 92, 246, 0.92), rgba(34, 211, 238, 0.92), rgba(139, 92, 246, 0.25), rgba(56, 189, 248, 0.85), rgba(139, 92, 246, 0.92))';

  return (
    <div
      className="orb-root w-[88px] h-[88px] flex items-center justify-center"
      title={tooltip}
      role="button"
      tabIndex={0}
      aria-label="Open Aether Assistant"
      data-orb-state={isDragOver ? 'drag-over' : visualState}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onExpand?.();
        }
      }}
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      {...dragHandlers}
      style={{ cursor: isDragging ? 'grabbing' : 'pointer' }}
    >
      <div
        className={`orb-motion-shell relative w-[58px] h-[58px] flex items-center justify-center group ${
          motionActive ? '' : 'orb-motion-paused'
        }`}
      >
        {/* Ambient breathing glow */}
        <div
          className={`orb-ambient-pulse absolute -inset-2.5 rounded-full pointer-events-none transition-opacity duration-200 ${
            isDragOver ? 'opacity-100 scale-110' : ''
          }`}
          style={{
            background: isDragOver
              ? 'radial-gradient(circle, rgba(34, 211, 238, 0.48) 0%, rgba(139, 92, 246, 0.32) 52%, rgba(9, 11, 16, 0) 75%)'
              : visualState === 'speaking'
                ? 'radial-gradient(circle, rgba(34, 211, 238, 0.36) 0%, rgba(139, 92, 246, 0.22) 50%, rgba(9, 11, 16, 0) 74%)'
                : 'radial-gradient(circle, rgba(139, 92, 246, 0.34) 0%, rgba(56, 189, 248, 0.2) 48%, rgba(9, 11, 16, 0) 74%)',
          }}
        />

        {/* Animated violet-to-cyan gradient ring */}
        <div
          className={`${isBusy || isDragOver ? 'orb-ring-spin-fast' : 'orb-ring-spin'} absolute inset-0 rounded-full p-[1.75px] pointer-events-none transition-transform duration-200 ${
            isDragOver ? 'scale-108' : 'group-hover:scale-105'
          }`}
          style={{ background: ringGradient }}
        >
          <div className="w-full h-full rounded-full bg-[#0b0e16]" />
        </div>

        {/* Orb body */}
        <div
          className={`relative w-[54px] h-[54px] rounded-full flex items-center justify-center overflow-hidden transition-transform duration-200 border ${
            isDragOver
              ? 'scale-105 border-cyan-300/70 shadow-[0_0_20px_rgba(34,211,238,0.45)]'
              : isDragging
                ? 'scale-95 border-violet-300/40 shadow-[0_6px_18px_rgba(139,92,246,0.4)]'
                : 'group-hover:scale-[1.04] active:scale-95 border-white/15 shadow-[0_8px_20px_rgba(0,0,0,0.68),0_0_14px_rgba(56,189,248,0.22)]'
          }`}
          style={{
            background: isDragOver
              ? 'radial-gradient(circle at 30% 25%, rgba(34, 211, 238, 0.38), rgba(20, 24, 38, 0.96) 58%, rgba(9, 11, 16, 1) 100%)'
              : 'radial-gradient(circle at 30% 25%, rgba(56, 189, 248, 0.25), rgba(14, 17, 26, 0.96) 56%, rgba(9, 11, 16, 1) 100%)',
          }}
        >
          {/* Specular highlight */}
          <div
            className="absolute top-1.5 left-2.5 w-6 h-3 rounded-full pointer-events-none opacity-60"
            style={{
              background:
                'radial-gradient(ellipse at center, rgba(255,255,255,0.42) 0%, rgba(255,255,255,0) 75%)',
            }}
          />

          {/* Aether's expressive eyes */}
          {isDragOver ? (
            <svg
              viewBox="0 0 24 24"
              className="w-5 h-5 text-cyan-200 relative z-10"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 5v10m0 0l-4-4m4 4l4-4M5 19h14" />
            </svg>
          ) : (
            <svg
              viewBox="0 0 32 32"
              className="w-[28px] h-[28px] relative z-10 pointer-events-none"
              fill="none"
              aria-hidden="true"
            >
              <defs>
                <linearGradient id="orbEyeGrad" x1="6" y1="7" x2="26" y2="26" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#A78BFA" />
                  <stop offset="55%" stopColor="#38BDF8" />
                  <stop offset="100%" stopColor="#22D3EE" />
                </linearGradient>
              </defs>
              {[10, 22].map((centerX, index) => (
                <g key={centerX}>
                  <ellipse
                    className="orb-eye-white"
                    cx={centerX}
                    cy="16"
                    rx="5.6"
                    ry="7.1"
                    fill="#E9F7FF"
                    fillOpacity="0.94"
                    stroke="url(#orbEyeGrad)"
                    strokeWidth="0.8"
                  />
                  <g ref={index === 0 ? leftPupilRef : rightPupilRef}>
                    <ellipse
                      cx={centerX}
                      cy="16"
                      rx="3.3"
                      ry="4.3"
                      fill="#15172A"
                      stroke="#A5EFFF"
                      strokeOpacity="0.55"
                      strokeWidth="0.6"
                    />
                    <circle cx={centerX} cy="16" r="2.35" fill="url(#orbEyeGrad)" />
                    <circle
                      cx={centerX - 0.7}
                      cy="14.8"
                      r="0.78"
                      fill="white"
                      fillOpacity="0.95"
                    />
                    <circle
                      cx={centerX + 1}
                      cy="17.5"
                      r="0.36"
                      fill="#B5F5FF"
                      fillOpacity="0.7"
                    />
                  </g>
                </g>
              ))}
            </svg>
          )}
        </div>
      </div>
    </div>
  );
}
