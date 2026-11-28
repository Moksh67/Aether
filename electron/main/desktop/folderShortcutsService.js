import fs from 'node:fs';
import path from 'node:path';

const MAX_NAME_LENGTH = 80;

function createFolderId() {
  return `dir-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

// Never expose folder_path to renderer
function toPublicFolder(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function createFolderShortcutsService(db, { folderOpener = null } = {}) {
  function findRow(idOrName) {
    const query = typeof idOrName === 'string' ? idOrName.trim() : '';
    if (!query) return null;

    const byId = db.prepare('SELECT * FROM folder_shortcuts WHERE id = ? LIMIT 1').get(query);
    if (byId) return byId;

    const exact = db
      .prepare('SELECT * FROM folder_shortcuts WHERE LOWER(name) = LOWER(?) LIMIT 1')
      .get(query);
    if (exact) return exact;

    const partial = db
      .prepare('SELECT * FROM folder_shortcuts WHERE LOWER(name) LIKE ? LIMIT 2')
      .all(`%${query.toLowerCase()}%`);
    if (partial.length === 1) return partial[0];

    return null;
  }

  function listFolders({ search = null } = {}) {
    if (typeof search === 'string' && search.trim()) {
      const term = `%${search.trim().toLowerCase()}%`;
      return db
        .prepare('SELECT * FROM folder_shortcuts WHERE LOWER(name) LIKE ? ORDER BY name ASC')
        .all(term)
        .map(toPublicFolder);
    }
    return db.prepare('SELECT * FROM folder_shortcuts ORDER BY name ASC').all().map(toPublicFolder);
  }

  function getFolder(idOrName) {
    const row = findRow(idOrName);
    if (!row) return { ok: false, error: `No registered folder matching "${idOrName}" was found.` };
    return { ok: true, folder: toPublicFolder(row) };
  }

  function validateFolderPath(rawPath) {
    if (typeof rawPath !== 'string' || !rawPath.trim()) {
      return { ok: false, error: 'Folder path is required.' };
    }
    const resolved = path.resolve(rawPath.trim());
    try {
      const stat = fs.statSync(resolved);
      if (!stat.isDirectory()) {
        return { ok: false, error: 'Selected path is not a directory.' };
      }
      return { ok: true, folderPath: resolved };
    } catch {
      return { ok: false, error: 'Selected folder no longer exists on disk.' };
    }
  }

  function registerFolder({ name, folderPath }) {
    const pathRes = validateFolderPath(folderPath);
    if (!pathRes.ok) return pathRes;

    const cleanName =
      typeof name === 'string' && name.trim()
        ? name.trim()
        : path.basename(pathRes.folderPath) || pathRes.folderPath;

    if (cleanName.length > MAX_NAME_LENGTH) {
      return { ok: false, error: `Folder name cannot exceed ${MAX_NAME_LENGTH} characters.` };
    }

    const dup = db
      .prepare('SELECT id, name FROM folder_shortcuts WHERE LOWER(name) = LOWER(?) LIMIT 1')
      .get(cleanName);
    if (dup) {
      return { ok: false, error: `A folder shortcut named "${dup.name}" already exists.` };
    }

    const now = Date.now();
    const id = createFolderId();
    db.prepare(
      `INSERT INTO folder_shortcuts (id, name, folder_path, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?)`
    ).run(id, cleanName, pathRes.folderPath, now, now);

    return getFolder(id);
  }

  async function selectAndRegisterFolder(parentWindow, { name = '' } = {}) {
    const { dialog } = await import('electron');
    const picked = await dialog.showOpenDialog(parentWindow || undefined, {
      title: 'Select Folder Shortcut for Aether',
      properties: ['openDirectory'],
    });

    if (picked.canceled || !Array.isArray(picked.filePaths) || picked.filePaths.length === 0) {
      return { ok: false, canceled: true };
    }

    return registerFolder({ name, folderPath: picked.filePaths[0] });
  }

  function updateFolder({ id, name }) {
    const row = findRow(id);
    if (!row) return { ok: false, error: 'Folder shortcut not found.' };

    const cleanName = typeof name === 'string' ? name.trim() : '';
    if (!cleanName) return { ok: false, error: 'Folder display name cannot be empty.' };
    if (cleanName.length > MAX_NAME_LENGTH) {
      return { ok: false, error: `Folder name cannot exceed ${MAX_NAME_LENGTH} characters.` };
    }

    const conflict = db
      .prepare('SELECT id, name FROM folder_shortcuts WHERE id != ? AND LOWER(name) = LOWER(?) LIMIT 1')
      .get(row.id, cleanName);
    if (conflict) {
      return { ok: false, error: `Another folder shortcut named "${conflict.name}" already exists.` };
    }

    db.prepare('UPDATE folder_shortcuts SET name = ?, updated_at = ? WHERE id = ?').run(
      cleanName,
      Date.now(),
      row.id
    );

    return getFolder(row.id);
  }

  function removeFolder(idOrName) {
    const row = findRow(idOrName);
    if (!row) return { ok: false, error: 'Folder shortcut not found.' };

    db.prepare('DELETE FROM folder_shortcuts WHERE id = ?').run(row.id);
    return { ok: true, deleted: toPublicFolder(row) };
  }

  async function openFolder(idOrName) {
    const row = findRow(idOrName);
    if (!row) {
      return {
        ok: false,
        error: `Folder "${idOrName}" is not registered. Only approved folder shortcuts can be opened.`,
      };
    }

    const check = validateFolderPath(row.folder_path);
    if (!check.ok) {
      return { ok: false, error: `Cannot open "${row.name}": ${check.error}` };
    }

    try {
      if (typeof folderOpener === 'function') {
        const res = await folderOpener(check.folderPath);
        if (typeof res === 'string' && res.length > 0) {
          return { ok: false, error: `Failed to open "${row.name}": ${res}` };
        }
      } else {
        const { shell } = await import('electron');
        const err = await shell.openPath(check.folderPath);
        if (err) {
          return { ok: false, error: `Failed to open "${row.name}": ${err}` };
        }
      }
      return { ok: true, opened: toPublicFolder(row) };
    } catch (error) {
      return { ok: false, error: `Failed to open "${row.name}": ${error.message}` };
    }
  }

  return {
    listFolders,
    getFolder,
    registerFolder,
    selectAndRegisterFolder,
    updateFolder,
    removeFolder,
    openFolder,
  };
}
