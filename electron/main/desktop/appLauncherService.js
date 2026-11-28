import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const ALLOWED_APP_EXTENSIONS = new Set(['.exe', '.lnk']);
const MAX_NAME_LENGTH = 80;

function createAppId() {
  return `app-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

function toPublicApp(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function createAppLauncherService(db, { processSpawner = spawn } = {}) {
  function seedInitialDefaults() {
    const alreadySeeded = db
      .prepare('SELECT value FROM app_meta WHERE key = ?')
      .get('seeded_default_apps_v1');
    if (alreadySeeded) return;

    const candidates = [
      { id: 'app-notepad', name: 'Notepad', execPath: 'C:\\Windows\\System32\\notepad.exe' },
      { id: 'app-explorer', name: 'File Explorer', execPath: 'C:\\Windows\\explorer.exe' },
    ];

    const now = Date.now();
    const insertStmt = db.prepare(
      `INSERT OR IGNORE INTO app_shortcuts (id, name, exec_path, args_json, created_at, updated_at)
       VALUES (?, ?, ?, '[]', ?, ?)`
    );

    for (const item of candidates) {
      try {
        if (fs.existsSync(item.execPath) && fs.statSync(item.execPath).isFile()) {
          insertStmt.run(item.id, item.name, item.execPath, now, now);
        }
      } catch {
        // Skip unavailable default
      }
    }

    db.prepare('INSERT OR REPLACE INTO app_meta (key, value) VALUES (?, ?)').run(
      'seeded_default_apps_v1',
      String(now)
    );
  }

  seedInitialDefaults();

  function findRow(idOrName) {
    const query = typeof idOrName === 'string' ? idOrName.trim() : '';
    if (!query) return null;

    const byId = db.prepare('SELECT * FROM app_shortcuts WHERE id = ? LIMIT 1').get(query);
    if (byId) return byId;

    const exact = db
      .prepare('SELECT * FROM app_shortcuts WHERE LOWER(name) = LOWER(?) LIMIT 1')
      .get(query);
    if (exact) return exact;

    const partial = db
      .prepare('SELECT * FROM app_shortcuts WHERE LOWER(name) LIKE ? LIMIT 2')
      .all(`%${query.toLowerCase()}%`);
    if (partial.length === 1) return partial[0];

    return null;
  }

  function listApps({ search = null } = {}) {
    if (typeof search === 'string' && search.trim()) {
      const term = `%${search.trim().toLowerCase()}%`;
      return db
        .prepare('SELECT * FROM app_shortcuts WHERE LOWER(name) LIKE ? ORDER BY name ASC')
        .all(term)
        .map(toPublicApp);
    }
    return db.prepare('SELECT * FROM app_shortcuts ORDER BY name ASC').all().map(toPublicApp);
  }

  function getApp(idOrName) {
    const row = findRow(idOrName);
    if (!row) {
      return { ok: false, error: `No registered application matching "${idOrName}" was found.` };
    }
    return { ok: true, app: toPublicApp(row) };
  }

  function validateExecutablePath(rawPath) {
    if (typeof rawPath !== 'string' || !rawPath.trim()) {
      return { ok: false, error: 'Application path is required.' };
    }
    const resolved = path.resolve(rawPath.trim());
    const ext = path.extname(resolved).toLowerCase();
    if (!ALLOWED_APP_EXTENSIONS.has(ext)) {
      return {
        ok: false,
        error: `Unsupported application file "${ext || 'unknown'}". Only .exe and .lnk files are allowed.`,
      };
    }

    try {
      const stat = fs.statSync(resolved);
      if (!stat.isFile()) {
        return { ok: false, error: 'Selected application path is not a file.' };
      }
    } catch {
      return { ok: false, error: 'Selected application executable does not exist on disk.' };
    }

    return { ok: true, execPath: resolved };
  }

  function registerApp({ name, execPath }) {
    const cleanName = typeof name === 'string' ? name.trim() : '';
    if (!cleanName) return { ok: false, error: 'Application display name cannot be empty.' };
    if (cleanName.length > MAX_NAME_LENGTH) {
      return { ok: false, error: `Display name cannot exceed ${MAX_NAME_LENGTH} characters.` };
    }

    const pathRes = validateExecutablePath(execPath);
    if (!pathRes.ok) return pathRes;

    const dup = db
      .prepare('SELECT id, name FROM app_shortcuts WHERE LOWER(name) = LOWER(?) LIMIT 1')
      .get(cleanName);
    if (dup) {
      return { ok: false, error: `An application shortcut named "${dup.name}" already exists.` };
    }

    const now = Date.now();
    const id = createAppId();
    db.prepare(
      `INSERT INTO app_shortcuts (id, name, exec_path, args_json, created_at, updated_at)
       VALUES (?, ?, ?, '[]', ?, ?)`
    ).run(id, cleanName, pathRes.execPath, now, now);

    return getApp(id);
  }

  async function selectAndRegisterApp(parentWindow, { name = '' } = {}) {
    const { dialog } = await import('electron');
    const picked = await dialog.showOpenDialog(parentWindow || undefined, {
      title: 'Select Windows Application Shortcut',
      properties: ['openFile'],
      filters: [
        { name: 'Windows Applications', extensions: ['exe', 'lnk'] },
      ],
    });

    if (picked.canceled || !Array.isArray(picked.filePaths) || picked.filePaths.length === 0) {
      return { ok: false, canceled: true };
    }

    const chosenPath = picked.filePaths[0];
    const derivedName =
      typeof name === 'string' && name.trim()
        ? name.trim()
        : path.basename(chosenPath, path.extname(chosenPath));

    return registerApp({ name: derivedName, execPath: chosenPath });
  }

  function updateApp({ id, name, execPath }) {
    const row = findRow(id);
    if (!row) return { ok: false, error: 'Registered application not found.' };

    let nextName = row.name;
    let nextPath = row.exec_path;

    if (name !== undefined) {
      const cleanName = typeof name === 'string' ? name.trim() : '';
      if (!cleanName) return { ok: false, error: 'Application display name cannot be empty.' };
      if (cleanName.length > MAX_NAME_LENGTH) {
        return { ok: false, error: `Display name cannot exceed ${MAX_NAME_LENGTH} characters.` };
      }
      const conflict = db
        .prepare('SELECT id, name FROM app_shortcuts WHERE id != ? AND LOWER(name) = LOWER(?) LIMIT 1')
        .get(row.id, cleanName);
      if (conflict) {
        return { ok: false, error: `Another shortcut named "${conflict.name}" already exists.` };
      }
      nextName = cleanName;
    }

    if (execPath !== undefined) {
      const pathRes = validateExecutablePath(execPath);
      if (!pathRes.ok) return pathRes;
      nextPath = pathRes.execPath;
    }

    db.prepare(
      'UPDATE app_shortcuts SET name = ?, exec_path = ?, updated_at = ? WHERE id = ?'
    ).run(nextName, nextPath, Date.now(), row.id);

    return getApp(row.id);
  }

  function removeApp(idOrName) {
    const row = findRow(idOrName);
    if (!row) return { ok: false, error: 'Registered application not found.' };

    db.prepare('DELETE FROM app_shortcuts WHERE id = ?').run(row.id);
    return { ok: true, deleted: toPublicApp(row) };
  }

  async function launchApp(idOrName) {
    const row = findRow(idOrName);
    if (!row) {
      return {
        ok: false,
        error: `Application "${idOrName}" is not registered. Only approved registered applications can be launched.`,
      };
    }

    const pathCheck = validateExecutablePath(row.exec_path);
    if (!pathCheck.ok) {
      return {
        ok: false,
        error: `Cannot launch "${row.name}": ${pathCheck.error}`,
      };
    }

    const ext = path.extname(row.exec_path).toLowerCase();
    if (ext === '.lnk') {
      try {
        const { shell } = await import('electron');
        const err = await shell.openPath(row.exec_path);
        if (err) {
          return { ok: false, error: `Failed to launch "${row.name}": ${err}` };
        }
        return { ok: true, launched: toPublicApp(row) };
      } catch (error) {
        return { ok: false, error: `Failed to launch "${row.name}": ${error.message}` };
      }
    }

    return new Promise((resolve) => {
      try {
        const child = processSpawner(row.exec_path, [], {
          detached: true,
          stdio: 'ignore',
          shell: false,
          windowsHide: false,
        });

        let settled = false;
        child.once('error', (err) => {
          if (settled) return;
          settled = true;
          resolve({
            ok: false,
            error: `Failed to launch "${row.name}": ${err.message}`,
          });
        });

        child.once('spawn', () => {
          if (settled) return;
          settled = true;
          try {
            child.unref();
          } catch {
            // ignore
          }
          resolve({
            ok: true,
            launched: toPublicApp(row),
          });
        });
      } catch (error) {
        resolve({
          ok: false,
          error: `Failed to launch "${row.name}": ${error.message}`,
        });
      }
    });
  }

  return {
    listApps,
    getApp,
    registerApp,
    selectAndRegisterApp,
    updateApp,
    removeApp,
    launchApp,
  };
}
