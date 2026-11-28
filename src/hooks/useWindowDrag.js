import { useCallback, useRef, useState } from 'react';

const DRAG_THRESHOLD_PX = 4;

export function useWindowDrag({ onTap } = {}) {
  const [isDragging, setIsDragging] = useState(false);
  const dragRef = useRef({
    active: false,
    moved: false,
    pointerId: null,
    startX: 0,
    startY: 0,
    rafId: null,
  });

  const handlePointerDown = useCallback((event) => {
    if (event.button !== 0) return;
    if (event.target.closest('button, input, textarea, a, [data-no-drag="true"]')) {
      return;
    }

    const state = dragRef.current;
    state.active = true;
    state.moved = false;
    state.pointerId = event.pointerId;
    state.startX = event.clientX;
    state.startY = event.clientY;

    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Ignore if pointer capture is unavailable
    }
  }, []);

  const handlePointerMove = useCallback((event) => {
    const state = dragRef.current;
    if (!state.active || state.pointerId !== event.pointerId) return;

    const dist = Math.hypot(event.clientX - state.startX, event.clientY - state.startY);
    if (!state.moved) {
      if (dist <= DRAG_THRESHOLD_PX) return;
      state.moved = true;
      setIsDragging(true);
      window.assistantAPI?.startDrag();
    }

    if (state.rafId === null) {
      state.rafId = window.requestAnimationFrame(() => {
        state.rafId = null;
        if (dragRef.current.active && dragRef.current.moved) {
          window.assistantAPI?.moveDrag();
        }
      });
    }
  }, []);

  const finishDrag = useCallback(
    (event, cancelled = false) => {
      const state = dragRef.current;
      if (!state.active || state.pointerId !== event.pointerId) return;

      if (state.rafId !== null) {
        window.cancelAnimationFrame(state.rafId);
        state.rafId = null;
      }

      const didMove = state.moved;
      state.active = false;
      state.moved = false;
      state.pointerId = null;

      try {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
          event.currentTarget.releasePointerCapture(event.pointerId);
        }
      } catch {
        // Ignore if already released
      }

      if (didMove) {
        setIsDragging(false);
        window.assistantAPI?.endDrag();
      } else if (!cancelled && typeof onTap === 'function') {
        onTap();
      }
    },
    [onTap]
  );

  const handlePointerUp = useCallback(
    (event) => {
      finishDrag(event, false);
    },
    [finishDrag]
  );

  const handlePointerCancel = useCallback(
    (event) => {
      finishDrag(event, true);
    },
    [finishDrag]
  );

  return {
    isDragging,
    dragHandlers: {
      onPointerDown: handlePointerDown,
      onPointerMove: handlePointerMove,
      onPointerUp: handlePointerUp,
      onPointerCancel: handlePointerCancel,
    },
  };
}
