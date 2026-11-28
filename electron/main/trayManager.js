import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Menu, Tray, nativeImage } from 'electron';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '..', '..');

export function createTrayManager({ onOpen, onQuit }) {
  let tray = null;

  function create() {
    const iconPath = path.join(projectRoot, 'assets', 'tray-icon.png');
    let trayIcon = nativeImage.createFromPath(iconPath);
    if (trayIcon.isEmpty()) {
      console.warn('[trayManager] Tray icon missing or empty at:', iconPath);
      trayIcon = nativeImage.createEmpty();
    } else if (process.platform === 'win32') {
      trayIcon = trayIcon.resize({ width: 16, height: 16 });
    }

    tray = new Tray(trayIcon);
    tray.setToolTip('Aether Assistant');

    const contextMenu = Menu.buildFromTemplate([
      {
        label: 'Open',
        click: () => {
          if (typeof onOpen === 'function') {
            onOpen();
          }
        },
      },
      { type: 'separator' },
      {
        label: 'Quit',
        click: () => {
          if (typeof onQuit === 'function') {
            onQuit();
          }
        },
      },
    ]);

    tray.setContextMenu(contextMenu);

    tray.on('click', () => {
      if (typeof onOpen === 'function') {
        onOpen();
      }
    });

    tray.on('double-click', () => {
      if (typeof onOpen === 'function') {
        onOpen();
      }
    });

    return tray;
  }

  function destroy() {
    if (tray) {
      tray.destroy();
      tray = null;
    }
  }

  return {
    create,
    destroy,
  };
}
