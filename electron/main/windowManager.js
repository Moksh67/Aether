import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { app, BrowserWindow, screen } from 'electron';
import {
  COLLAPSE_ANIMATION_MS,
  IPC_CHANNELS,
  ORB_WINDOW_SIZE,
  PANEL_WINDOW_SIZE,
  SCREEN_EDGE_MARGIN,
} from './constants.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '..', '..');

function clamp(value, min, max) {
  if (max < min) return min;
  return Math.max(min, Math.min(max, value));
}

function clampBoundsToWorkArea(bounds, workArea) {
  const x = clamp(bounds.x, workArea.x, workArea.x + workArea.width - bounds.width);
  const y = clamp(bounds.y, workArea.y, workArea.y + workArea.height - bounds.height);
  return {
    x: Math.round(x),
    y: Math.round(y),
    width: bounds.width,
    height: bounds.height,
  };
}

function getWorkAreaForPoint(point) {
  const display = screen.getDisplayNearestPoint(point);
  return display.workArea;
}

export function createWindowManager({ configStore, onStateChange }) {
  let win = null;
  let expanded = false;
  let isCollapsing = false;
  let isQuitting = false;
  let collapseTimer = null;
  let orbAnchor = null;
  let currentOrbOffset = { x: 0, y: 0 };
  let currentAnchorOrigin = 'bottom-right';
  let dragSession = null;
  let cursorTrackingInterval = null;
  let lastCursorDirection = null;

  function getDefaultOrbPosition() {
    const { workArea } = screen.getPrimaryDisplay();
    return {
      x: Math.round(workArea.x + workArea.width - ORB_WINDOW_SIZE.width - SCREEN_EDGE_MARGIN),
      y: Math.round(workArea.y + workArea.height - ORB_WINDOW_SIZE.height - SCREEN_EDGE_MARGIN),
    };
  }

  function ensureOrbAnchor() {
    if (!orbAnchor) {
      const saved = configStore.get().orbPosition;
      orbAnchor = saved || getDefaultOrbPosition();
    }
    const workArea = getWorkAreaForPoint({
      x: orbAnchor.x + Math.round(ORB_WINDOW_SIZE.width / 2),
      y: orbAnchor.y + Math.round(ORB_WINDOW_SIZE.height / 2),
    });
    const clamped = clampBoundsToWorkArea(
      {
        x: orbAnchor.x,
        y: orbAnchor.y,
        width: ORB_WINDOW_SIZE.width,
        height: ORB_WINDOW_SIZE.height,
      },
      workArea
    );
    orbAnchor = { x: clamped.x, y: clamped.y };
    return orbAnchor;
  }

  function computePanelLayout(anchor) {
    const center = {
      x: anchor.x + Math.round(ORB_WINDOW_SIZE.width / 2),
      y: anchor.y + Math.round(ORB_WINDOW_SIZE.height / 2),
    };
    const workArea = getWorkAreaForPoint(center);

    const alignRight = center.x >= workArea.x + workArea.width / 2;
    const alignBottom = center.y >= workArea.y + workArea.height / 2;

    const rawX = alignRight
      ? anchor.x + ORB_WINDOW_SIZE.width - PANEL_WINDOW_SIZE.width
      : anchor.x;
    const rawY = alignBottom
      ? anchor.y + ORB_WINDOW_SIZE.height - PANEL_WINDOW_SIZE.height
      : anchor.y;

    const panelBounds = clampBoundsToWorkArea(
      {
        x: rawX,
        y: rawY,
        width: PANEL_WINDOW_SIZE.width,
        height: PANEL_WINDOW_SIZE.height,
      },
      workArea
    );

    const orbOffset = {
      x: clamp(anchor.x - panelBounds.x, 0, PANEL_WINDOW_SIZE.width - ORB_WINDOW_SIZE.width),
      y: clamp(anchor.y - panelBounds.y, 0, PANEL_WINDOW_SIZE.height - ORB_WINDOW_SIZE.height),
    };

    const anchorOrigin = `${alignBottom ? 'bottom' : 'top'}-${alignRight ? 'right' : 'left'}`;

    return { panelBounds, orbOffset, anchorOrigin };
  }

  function reinforceAlwaysOnTop() {
    if (!win || win.isDestroyed()) return;
    try {
      win.setAlwaysOnTop(true, 'floating');
      win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    } catch (error) {
      console.warn('[windowManager] Could not reinforce topmost state:', error.message);
    }
  }

  function getWindowState() {
    return {
      expanded,
      isCollapsing,
      inOrbWindow: !expanded && !isCollapsing,
      alwaysOnTop: win && !win.isDestroyed() ? win.isAlwaysOnTop() : true,
      anchorOrigin: currentAnchorOrigin,
      orbOffset: { ...currentOrbOffset },
      orbPosition: ensureOrbAnchor(),
      panelSize: { ...PANEL_WINDOW_SIZE },
      orbSize: { ...ORB_WINDOW_SIZE },
    };
  }

  function notifyStateChange() {
    if (typeof onStateChange === 'function') {
      onStateChange(getWindowState());
    }
  }

  function clearCollapseTimer() {
    if (collapseTimer) {
      clearTimeout(collapseTimer);
      collapseTimer = null;
    }
  }

  function stopCursorTracking() {
    if (cursorTrackingInterval !== null) {
      clearInterval(cursorTrackingInterval);
      cursorTrackingInterval = null;
    }
    lastCursorDirection = null;
  }

  function publishCursorDirection() {
    if (
      !win ||
      win.isDestroyed() ||
      !win.isVisible() ||
      expanded ||
      isCollapsing ||
      win.webContents.isDestroyed()
    ) {
      stopCursorTracking();
      return;
    }

    const cursor = screen.getCursorScreenPoint();
    const bounds = win.getBounds();
    const deltaX = cursor.x - (bounds.x + bounds.width / 2);
    const deltaY = cursor.y - (bounds.y + bounds.height / 2);
    const distance = Math.hypot(deltaX, deltaY);
    const magnitude = distance === 0 ? 0 : Math.min(1, distance / (ORB_WINDOW_SIZE.width * 1.5));
    const direction = {
      x: distance === 0 ? 0 : Math.round((deltaX / distance) * magnitude * 100) / 100,
      y: distance === 0 ? 0 : Math.round((deltaY / distance) * magnitude * 100) / 100,
    };

    if (
      lastCursorDirection &&
      lastCursorDirection.x === direction.x &&
      lastCursorDirection.y === direction.y
    ) {
      return;
    }

    lastCursorDirection = direction;
    win.webContents.send(IPC_CHANNELS.ORB_CURSOR_DIRECTION, direction);
  }

  function syncCursorTracking() {
    const shouldTrack =
      win &&
      !win.isDestroyed() &&
      win.isVisible() &&
      !expanded &&
      !isCollapsing;

    if (!shouldTrack) {
      stopCursorTracking();
      return;
    }

    if (cursorTrackingInterval === null) {
      publishCursorDirection();
      cursorTrackingInterval = setInterval(publishCursorDirection, 33);
    }
  }

  function createWindow() {
    const initialAnchor = ensureOrbAnchor();
    const preloadPath = path.resolve(__dirname, '../preload/index.cjs');
    const iconPath = path.join(projectRoot, 'assets', 'app-icon.png');

    win = new BrowserWindow({
      x: initialAnchor.x,
      y: initialAnchor.y,
      width: ORB_WINDOW_SIZE.width,
      height: ORB_WINDOW_SIZE.height,
      frame: false,
      transparent: true,
      backgroundColor: '#00000000',
      hasShadow: false,
      resizable: false,
      maximizable: false,
      minimizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      show: false,
      icon: iconPath,
      webPreferences: {
        preload: preloadPath,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        webSecurity: true,
        spellcheck: true,
      },
    });

    reinforceAlwaysOnTop();

    win.once('ready-to-show', () => {
      if (!win || win.isDestroyed()) return;
      reinforceAlwaysOnTop();
      win.showInactive();
      syncCursorTracking();
      notifyStateChange();
    });

    win.on('blur', () => {
      reinforceAlwaysOnTop();
    });

    win.on('show', () => {
      reinforceAlwaysOnTop();
      syncCursorTracking();
    });

    win.on('hide', () => {
      stopCursorTracking();
    });

    win.on('closed', () => {
      stopCursorTracking();
    });

    win.on('close', (event) => {
      if (isQuitting) {
        return;
      }
      event.preventDefault();
      if (expanded) {
        collapse();
      } else if (win && !win.isDestroyed()) {
        win.showInactive();
        reinforceAlwaysOnTop();
      }
    });

    const devServerUrl = process.env.VITE_DEV_SERVER_URL;
    const allowedOrigin = devServerUrl ? new URL(devServerUrl).origin : null;

    // Prevent accidental navigation or opening dropped files/links inside the window
    win.webContents.on('will-navigate', (event, targetUrl) => {
      if (!allowedOrigin || !targetUrl.startsWith(allowedOrigin)) {
        event.preventDefault();
      }
    });
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

    if (devServerUrl) {
      win.loadURL(devServerUrl).catch((error) => {
        console.error('[windowManager] Failed to load dev server URL:', error);
      });
    } else {
      const indexHtml = path.join(projectRoot, 'dist', 'index.html');
      win.loadFile(indexHtml).catch((error) => {
        console.error('[windowManager] Failed to load built index.html:', error);
      });
    }

    return win;
  }

  function expand({ focus = true } = {}) {
    if (!win || win.isDestroyed()) return getWindowState();

    clearCollapseTimer();
    const anchor = ensureOrbAnchor();
    const { panelBounds, orbOffset, anchorOrigin } = computePanelLayout(anchor);

    isCollapsing = false;
    expanded = true;
    stopCursorTracking();
    currentOrbOffset = orbOffset;
    currentAnchorOrigin = anchorOrigin;

    win.setBounds(panelBounds, false);
    if (focus) {
      win.show();
      win.focus();
    } else {
      win.showInactive();
    }
    reinforceAlwaysOnTop();
    notifyStateChange();
    return getWindowState();
  }

  function collapse() {
    if (!win || win.isDestroyed()) return getWindowState();
    if (!expanded && !isCollapsing) {
      reinforceAlwaysOnTop();
      return getWindowState();
    }

    clearCollapseTimer();
    expanded = false;
    isCollapsing = true;
    stopCursorTracking();
    notifyStateChange();

    collapseTimer = setTimeout(() => {
      collapseTimer = null;
      if (!win || win.isDestroyed() || expanded) return;
      isCollapsing = false;
      const anchor = ensureOrbAnchor();
      win.setBounds(
        {
          x: anchor.x,
          y: anchor.y,
          width: ORB_WINDOW_SIZE.width,
          height: ORB_WINDOW_SIZE.height,
        },
        false
      );
      reinforceAlwaysOnTop();
      syncCursorTracking();
      notifyStateChange();
    }, COLLAPSE_ANIMATION_MS);

    return getWindowState();
  }

  function toggle() {
    if (expanded) {
      return collapse();
    }
    return expand({ focus: true });
  }

  function startDrag() {
    if (!win || win.isDestroyed()) return;
    const bounds = win.getBounds();
    const cursor = screen.getCursorScreenPoint();
    dragSession = {
      startBounds: bounds,
      startCursor: cursor,
    };
  }

  function moveDrag() {
    if (!win || win.isDestroyed() || !dragSession) return;
    const cursor = screen.getCursorScreenPoint();
    const rawX = dragSession.startBounds.x + (cursor.x - dragSession.startCursor.x);
    const rawY = dragSession.startBounds.y + (cursor.y - dragSession.startCursor.y);

    const probePoint = {
      x: rawX + Math.round(dragSession.startBounds.width / 2),
      y: rawY + Math.round(dragSession.startBounds.height / 2),
    };
    const workArea = getWorkAreaForPoint(probePoint);
    const clamped = clampBoundsToWorkArea(
      {
        x: rawX,
        y: rawY,
        width: dragSession.startBounds.width,
        height: dragSession.startBounds.height,
      },
      workArea
    );

    win.setBounds(clamped, false);

    if (expanded) {
      orbAnchor = {
        x: clamped.x + currentOrbOffset.x,
        y: clamped.y + currentOrbOffset.y,
      };
    } else {
      orbAnchor = { x: clamped.x, y: clamped.y };
    }
  }

  function endDrag() {
    if (!dragSession) return getWindowState();
    dragSession = null;
    const anchor = ensureOrbAnchor();
    configStore.setOrbPosition(anchor);
    reinforceAlwaysOnTop();
    notifyStateChange();
    return getWindowState();
  }

  function resetPosition() {
    if (!win || win.isDestroyed()) return getWindowState();
    clearCollapseTimer();
    isCollapsing = false;
    orbAnchor = getDefaultOrbPosition();
    configStore.setOrbPosition(orbAnchor);

    if (expanded) {
      const { panelBounds, orbOffset, anchorOrigin } = computePanelLayout(orbAnchor);
      currentOrbOffset = orbOffset;
      currentAnchorOrigin = anchorOrigin;
      win.setBounds(panelBounds, false);
    } else {
      win.setBounds(
        {
          x: orbAnchor.x,
          y: orbAnchor.y,
          width: ORB_WINDOW_SIZE.width,
          height: ORB_WINDOW_SIZE.height,
        },
        false
      );
    }
    reinforceAlwaysOnTop();
    notifyStateChange();
    return getWindowState();
  }

  function setQuitting(value) {
    isQuitting = Boolean(value);
  }

  function getBrowserWindow() {
    return win;
  }

  app.on('before-quit', () => {
    setQuitting(true);
    clearCollapseTimer();
    stopCursorTracking();
  });

  return {
    createWindow,
    expand,
    collapse,
    toggle,
    startDrag,
    moveDrag,
    endDrag,
    resetPosition,
    getWindowState,
    getBrowserWindow,
    refreshCursorDirection: publishCursorDirection,
    setQuitting,
    reinforceAlwaysOnTop,
  };
}
