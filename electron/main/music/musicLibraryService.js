import fs from 'node:fs';
import path from 'node:path';
import { parseFile } from 'music-metadata';

export const ALLOWED_AUDIO_EXTENSIONS = Object.freeze(['.mp3', '.wav', '.ogg', '.m4a']);
const MAX_ARTWORK_BYTES = 300 * 1024;
const MAX_FOLDER_SCAN_FILES = 500;

function createTrackId() {
  return `trk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

function createPlaylistId() {
  return `pl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

// Never expose file_path to renderer; stream via aether-audio://track/<id>
function rowToPublicTrack(row) {
  if (!row) return null;
  let available = false;
  try {
    available = fs.existsSync(row.file_path) && fs.statSync(row.file_path).isFile();
  } catch {
    available = false;
  }

  return {
    id: row.id,
    fileName: row.file_name,
    title: row.title,
    artist: row.artist || 'Unknown Artist',
    album: row.album || '',
    durationSec: typeof row.duration_sec === 'number' ? row.duration_sec : 0,
    ext: row.ext,
    artworkDataUrl: row.artwork_data_url || null,
    streamUrl: `aether-audio://track/${row.id}`,
    available,
    createdAt: row.created_at,
  };
}

export function createMusicLibraryService(db) {
  function findTrackRow(idOrQuery) {
    const query = typeof idOrQuery === 'string' ? idOrQuery.trim() : '';
    if (!query) return null;

    const byId = db.prepare('SELECT * FROM music_tracks WHERE id = ? LIMIT 1').get(query);
    if (byId) return byId;

    const exactTitle = db
      .prepare('SELECT * FROM music_tracks WHERE LOWER(title) = LOWER(?) LIMIT 1')
      .get(query);
    if (exactTitle) return exactTitle;

    const term = `%${query.toLowerCase()}%`;
    const partial = db
      .prepare(
        'SELECT * FROM music_tracks WHERE LOWER(title) LIKE ? OR LOWER(artist) LIKE ? LIMIT 2'
      )
      .all(term, term);
    if (partial.length === 1) return partial[0];

    return null;
  }

  function findPlaylistRow(idOrName) {
    const query = typeof idOrName === 'string' ? idOrName.trim() : '';
    if (!query) return null;

    const byId = db.prepare('SELECT * FROM music_playlists WHERE id = ? LIMIT 1').get(query);
    if (byId) return byId;

    const exact = db
      .prepare('SELECT * FROM music_playlists WHERE LOWER(name) = LOWER(?) LIMIT 1')
      .get(query);
    if (exact) return exact;

    const partial = db
      .prepare('SELECT * FROM music_playlists WHERE LOWER(name) LIKE ? LIMIT 2')
      .all(`%${query.toLowerCase()}%`);
    if (partial.length === 1) return partial[0];

    return null;
  }

  function getTrackFileInfo(trackId) {
    if (typeof trackId !== 'string' || !trackId.trim()) return null;
    const row = db
      .prepare('SELECT id, file_path, ext, title FROM music_tracks WHERE id = ? LIMIT 1')
      .get(trackId.trim());
    if (!row) return null;
    return {
      id: row.id,
      filePath: row.file_path,
      ext: row.ext,
      title: row.title,
    };
  }

  async function extractAudioMetadata(filePath) {
    const fallbackTitle = path.basename(filePath, path.extname(filePath));
    try {
      const metadata = await parseFile(filePath, { duration: true, skipCovers: false });
      const common = metadata?.common || {};
      const format = metadata?.format || {};

      let artworkDataUrl = null;
      const pic = Array.isArray(common.picture) && common.picture[0];
      if (pic && pic.data && pic.data.length > 0 && pic.data.length <= MAX_ARTWORK_BYTES) {
        const mime = pic.format || 'image/jpeg';
        artworkDataUrl = `data:${mime};base64,${Buffer.from(pic.data).toString('base64')}`;
      }

      return {
        title: typeof common.title === 'string' && common.title.trim() ? common.title.trim() : fallbackTitle,
        artist:
          typeof common.artist === 'string' && common.artist.trim()
            ? common.artist.trim()
            : 'Unknown Artist',
        album: typeof common.album === 'string' ? common.album.trim() : '',
        durationSec:
          typeof format.duration === 'number' && Number.isFinite(format.duration)
            ? format.duration
            : 0,
        artworkDataUrl,
      };
    } catch {
      return {
        title: fallbackTitle,
        artist: 'Unknown Artist',
        album: '',
        durationSec: 0,
        artworkDataUrl: null,
      };
    }
  }

  async function importFilePath(rawPath) {
    if (typeof rawPath !== 'string' || !rawPath.trim()) {
      return { ok: false, error: 'Audio file path is required.' };
    }

    const resolved = path.resolve(rawPath.trim());
    const ext = path.extname(resolved).toLowerCase();
    if (!ALLOWED_AUDIO_EXTENSIONS.includes(ext)) {
      return {
        ok: false,
        error: `Unsupported audio format "${ext || 'unknown'}". Supported formats: MP3, WAV, OGG, M4A.`,
      };
    }

    let stat;
    try {
      stat = await fs.promises.stat(resolved);
    } catch {
      return { ok: false, error: `Audio file not found: ${path.basename(resolved)}` };
    }

    if (!stat.isFile() || stat.size === 0) {
      return { ok: false, error: `Invalid or empty audio file: ${path.basename(resolved)}` };
    }

    const existing = db
      .prepare('SELECT * FROM music_tracks WHERE LOWER(file_path) = LOWER(?) LIMIT 1')
      .get(resolved);
    if (existing) {
      return {
        ok: true,
        duplicate: true,
        track: rowToPublicTrack(existing),
      };
    }

    const meta = await extractAudioMetadata(resolved);
    const id = createTrackId();
    const now = Date.now();
    const fileName = path.basename(resolved);

    db.prepare(
      `INSERT INTO music_tracks (id, file_path, file_name, title, artist, album, duration_sec, ext, artwork_data_url, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      resolved,
      fileName,
      meta.title,
      meta.artist,
      meta.album,
      meta.durationSec,
      ext.slice(1),
      meta.artworkDataUrl,
      now
    );

    const inserted = db.prepare('SELECT * FROM music_tracks WHERE id = ?').get(id);
    return {
      ok: true,
      duplicate: false,
      track: rowToPublicTrack(inserted),
    };
  }

  async function importFilePaths(paths) {
    if (!Array.isArray(paths) || paths.length === 0) {
      return { ok: false, imported: [], duplicates: 0, errors: ['No audio files provided.'] };
    }

    const imported = [];
    const errors = [];
    let duplicates = 0;

    for (const p of paths) {
      const res = await importFilePath(p);
      if (res.ok) {
        if (res.duplicate) duplicates += 1;
        else imported.push(res.track);
      } else {
        errors.push(res.error);
      }
    }

    return {
      ok: imported.length > 0 || duplicates > 0,
      imported,
      duplicates,
      errors,
    };
  }

  async function collectAudioFilesInFolder(folderPath) {
    const collected = [];
    async function walk(dir) {
      if (collected.length >= MAX_FOLDER_SCAN_FILES) return;
      let entries;
      try {
        entries = await fs.promises.readdir(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const entry of entries) {
        if (collected.length >= MAX_FOLDER_SCAN_FILES) break;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          await walk(full);
        } else if (entry.isFile()) {
          const ext = path.extname(entry.name).toLowerCase();
          if (ALLOWED_AUDIO_EXTENSIONS.includes(ext)) {
            collected.push(full);
          }
        }
      }
    }
    await walk(folderPath);
    return collected;
  }

  async function importFilesDialog(parentWindow) {
    const { dialog } = await import('electron');
    const picked = await dialog.showOpenDialog(parentWindow || undefined, {
      title: 'Import Audio Tracks to Aether',
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: 'Supported Audio (MP3, WAV, OGG, M4A)', extensions: ['mp3', 'wav', 'ogg', 'm4a'] },
      ],
    });

    if (picked.canceled || !Array.isArray(picked.filePaths) || picked.filePaths.length === 0) {
      return { ok: false, canceled: true, imported: [], duplicates: 0, errors: [] };
    }

    return importFilePaths(picked.filePaths);
  }

  async function importFolderDialog(parentWindow) {
    const { dialog } = await import('electron');
    const picked = await dialog.showOpenDialog(parentWindow || undefined, {
      title: 'Import Music Folder to Aether',
      properties: ['openDirectory'],
    });

    if (picked.canceled || !Array.isArray(picked.filePaths) || picked.filePaths.length === 0) {
      return { ok: false, canceled: true, imported: [], duplicates: 0, errors: [] };
    }

    const files = await collectAudioFilesInFolder(picked.filePaths[0]);
    if (files.length === 0) {
      return {
        ok: false,
        imported: [],
        duplicates: 0,
        errors: ['No supported audio files (MP3, WAV, OGG, M4A) were found in that folder.'],
      };
    }

    return importFilePaths(files);
  }

  function listTracks({ search = null } = {}) {
    if (typeof search === 'string' && search.trim()) {
      const term = `%${search.trim().toLowerCase()}%`;
      return db
        .prepare(
          `SELECT * FROM music_tracks
           WHERE LOWER(title) LIKE ? OR LOWER(artist) LIKE ? OR LOWER(album) LIKE ?
           ORDER BY title ASC`
        )
        .all(term, term, term)
        .map(rowToPublicTrack);
    }

    return db
      .prepare('SELECT * FROM music_tracks ORDER BY created_at DESC, title ASC')
      .all()
      .map(rowToPublicTrack);
  }

  function searchTracks(query) {
    return listTracks({ search: query });
  }

  function getTrack(idOrQuery) {
    const row = findTrackRow(idOrQuery);
    if (!row) return { ok: false, error: `No track matching "${idOrQuery}" was found.` };
    return { ok: true, track: rowToPublicTrack(row) };
  }

  function removeTrack(trackId) {
    const row = findTrackRow(trackId);
    if (!row) return { ok: false, error: 'Track not found.' };
    db.prepare('DELETE FROM music_tracks WHERE id = ?').run(row.id);
    return { ok: true, deleted: rowToPublicTrack(row) };
  }

  function listPlaylists() {
    const playlists = db
      .prepare('SELECT * FROM music_playlists ORDER BY name ASC')
      .all();

    const tracksStmt = db.prepare(
      `SELECT t.* FROM music_tracks t
       INNER JOIN music_playlist_tracks pt ON pt.track_id = t.id
       WHERE pt.playlist_id = ?
       ORDER BY pt.position ASC`
    );

    return playlists.map((pl) => ({
      id: pl.id,
      name: pl.name,
      tracks: tracksStmt.all(pl.id).map(rowToPublicTrack),
      createdAt: pl.created_at,
      updatedAt: pl.updated_at,
    }));
  }

  function createPlaylist(name) {
    const cleanName = typeof name === 'string' ? name.trim() : '';
    if (!cleanName) return { ok: false, error: 'Playlist name cannot be empty.' };
    if (cleanName.length > 80) {
      return { ok: false, error: 'Playlist name cannot exceed 80 characters.' };
    }

    const dup = db
      .prepare('SELECT id, name FROM music_playlists WHERE LOWER(name) = LOWER(?) LIMIT 1')
      .get(cleanName);
    if (dup) {
      return { ok: false, error: `A playlist named "${dup.name}" already exists.` };
    }

    const now = Date.now();
    const id = createPlaylistId();
    db.prepare(
      'INSERT INTO music_playlists (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)'
    ).run(id, cleanName, now, now);

    return {
      ok: true,
      playlist: { id, name: cleanName, tracks: [], createdAt: now, updatedAt: now },
    };
  }

  function deletePlaylist(idOrName) {
    const row = findPlaylistRow(idOrName);
    if (!row) return { ok: false, error: 'Playlist not found.' };
    db.prepare('DELETE FROM music_playlists WHERE id = ?').run(row.id);
    return { ok: true, deleted: { id: row.id, name: row.name } };
  }

  function addTrackToPlaylist(playlistIdOrName, trackIdOrQuery) {
    const pl = findPlaylistRow(playlistIdOrName);
    if (!pl) return { ok: false, error: 'Playlist not found.' };

    const tr = findTrackRow(trackIdOrQuery);
    if (!tr) return { ok: false, error: 'Track not found.' };

    const maxPosRow = db
      .prepare(
        'SELECT COALESCE(MAX(position), -1) AS maxPos FROM music_playlist_tracks WHERE playlist_id = ?'
      )
      .get(pl.id);
    const nextPos = (maxPosRow?.maxPos ?? -1) + 1;

    db.prepare(
      'INSERT OR IGNORE INTO music_playlist_tracks (playlist_id, track_id, position) VALUES (?, ?, ?)'
    ).run(pl.id, tr.id, nextPos);
    db.prepare('UPDATE music_playlists SET updated_at = ? WHERE id = ?').run(Date.now(), pl.id);

    return { ok: true, playlistId: pl.id, trackId: tr.id };
  }

  function removeTrackFromPlaylist(playlistIdOrName, trackId) {
    const pl = findPlaylistRow(playlistIdOrName);
    if (!pl) return { ok: false, error: 'Playlist not found.' };

    db.prepare(
      'DELETE FROM music_playlist_tracks WHERE playlist_id = ? AND track_id = ?'
    ).run(pl.id, trackId);
    db.prepare('UPDATE music_playlists SET updated_at = ? WHERE id = ?').run(Date.now(), pl.id);
    return { ok: true };
  }

  function getPlaylist(idOrName) {
    const pl = findPlaylistRow(idOrName);
    if (!pl) return { ok: false, error: `No playlist matching "${idOrName}" was found.` };

    const tracks = db
      .prepare(
        `SELECT t.* FROM music_tracks t
         INNER JOIN music_playlist_tracks pt ON pt.track_id = t.id
         WHERE pt.playlist_id = ?
         ORDER BY pt.position ASC`
      )
      .all(pl.id)
      .map(rowToPublicTrack);

    return {
      ok: true,
      playlist: {
        id: pl.id,
        name: pl.name,
        tracks,
        createdAt: pl.created_at,
        updatedAt: pl.updated_at,
      },
    };
  }

  return {
    importFilePath,
    importFilePaths,
    importFilesDialog,
    importFolderDialog,
    listTracks,
    searchTracks,
    getTrack,
    getTrackFileInfo,
    removeTrack,
    listPlaylists,
    createPlaylist,
    deletePlaylist,
    addTrackToPlaylist,
    removeTrackFromPlaylist,
    getPlaylist,
  };
}
