import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const DB_FILENAME = 'aether-productivity.db';
const LEGACY_NOTES_FILENAME = 'aether-notes.json';

async function resolveUserDataPath(filename) {
  const { app } = await import('electron');
  return path.join(app.getPath('userData'), filename);
}

const MIGRATIONS = [
  {
    version: 1,
    name: '001_initial_productivity_schema',
    up(db) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS app_meta (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS tasks (
          id TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          description TEXT NOT NULL DEFAULT '',
          due_date TEXT NOT NULL,
          due_time TEXT,
          priority TEXT NOT NULL CHECK (priority IN ('Low', 'Medium', 'High')),
          status TEXT NOT NULL CHECK (status IN ('Pending', 'Completed')),
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_tasks_status_due
          ON tasks (status, due_date, due_time);

        CREATE TABLE IF NOT EXISTS reminders (
          id TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          description TEXT NOT NULL DEFAULT '',
          due_date TEXT NOT NULL,
          due_time TEXT NOT NULL,
          remind_at INTEGER NOT NULL,
          status TEXT NOT NULL CHECK (status IN ('Pending', 'Completed', 'Cancelled')),
          notified_at INTEGER,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_reminders_status_remind_at
          ON reminders (status, remind_at);

        CREATE TABLE IF NOT EXISTS notes (
          id TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          content TEXT NOT NULL,
          pinned INTEGER NOT NULL DEFAULT 0,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_notes_pinned_updated
          ON notes (pinned DESC, updated_at DESC);
      `);
    },
  },
  {
    version: 2,
    name: '002_desktop_intelligence_schema',
    up(db) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS app_shortcuts (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          exec_path TEXT NOT NULL,
          args_json TEXT NOT NULL DEFAULT '[]',
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS website_shortcuts (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          url TEXT NOT NULL,
          is_predefined INTEGER NOT NULL DEFAULT 0,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS folder_shortcuts (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          folder_path TEXT NOT NULL,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS quick_actions (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          description TEXT NOT NULL DEFAULT '',
          steps_json TEXT NOT NULL,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        );
      `);
    },
  },
  {
    version: 3,
    name: '003_local_music_library_schema',
    up(db) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS music_tracks (
          id TEXT PRIMARY KEY,
          file_path TEXT NOT NULL UNIQUE,
          file_name TEXT NOT NULL,
          title TEXT NOT NULL,
          artist TEXT NOT NULL DEFAULT 'Unknown Artist',
          album TEXT NOT NULL DEFAULT '',
          duration_sec REAL NOT NULL DEFAULT 0,
          ext TEXT NOT NULL,
          artwork_data_url TEXT,
          created_at INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS music_playlists (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL UNIQUE,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS music_playlist_tracks (
          playlist_id TEXT NOT NULL,
          track_id TEXT NOT NULL,
          position INTEGER NOT NULL,
          PRIMARY KEY (playlist_id, track_id),
          FOREIGN KEY (playlist_id) REFERENCES music_playlists(id) ON DELETE CASCADE,
          FOREIGN KEY (track_id) REFERENCES music_tracks(id) ON DELETE CASCADE
        );
      `);
    },
  },
  {
    version: 4,
    name: '004_persistent_memory_schema',
    up(db) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS memories (
          id TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          content TEXT NOT NULL,
          category TEXT NOT NULL CHECK (
            category IN ('Preferences', 'Projects', 'Education', 'Work', 'Goals', 'Routines', 'General')
          ),
          source TEXT NOT NULL DEFAULT 'user' CHECK (
            source IN ('user', 'explicit_ai', 'suggested_ai', 'import')
          ),
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL,
          last_accessed_at INTEGER,
          expires_at INTEGER,
          pinned INTEGER NOT NULL DEFAULT 0,
          status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived'))
        );

        CREATE INDEX IF NOT EXISTS idx_memories_status_pinned_updated
          ON memories (status, pinned DESC, updated_at DESC);

        CREATE INDEX IF NOT EXISTS idx_memories_category
          ON memories (category, status);
      `);
    },
  },
];

function runMigrations(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at INTEGER NOT NULL
    );
  `);

  const appliedRows = db.prepare('SELECT version FROM schema_migrations').all();
  const appliedVersions = new Set(appliedRows.map((r) => r.version));

  for (const migration of MIGRATIONS) {
    if (appliedVersions.has(migration.version)) {
      continue;
    }

    db.exec('BEGIN');
    try {
      migration.up(db);
      db.prepare(
        'INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)'
      ).run(migration.version, migration.name, Date.now());
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
}

function migrateLegacyNotes(db, legacyNotesPath) {
  if (!legacyNotesPath || !fs.existsSync(legacyNotesPath)) {
    return { migratedCount: 0 };
  }

  const alreadyMigrated = db
    .prepare('SELECT value FROM app_meta WHERE key = ?')
    .get('migrated_legacy_notes_v1');
  if (alreadyMigrated) {
    return { migratedCount: 0 };
  }

  let parsed;
  try {
    const raw = fs.readFileSync(legacyNotesPath, 'utf8').replace(/^\uFEFF/, '');
    parsed = JSON.parse(raw);
  } catch (error) {
    console.warn('[database] Could not parse legacy notes JSON:', error.message);
    return { migratedCount: 0 };
  }

  if (!Array.isArray(parsed)) {
    return { migratedCount: 0 };
  }

  let migratedCount = 0;
  const insertStmt = db.prepare(`
    INSERT OR IGNORE INTO notes (id, title, content, pinned, created_at, updated_at)
    VALUES (?, ?, ?, 0, ?, ?)
  `);
  const titleCheckStmt = db.prepare('SELECT id FROM notes WHERE LOWER(title) = LOWER(?) LIMIT 1');

  db.exec('BEGIN');
  try {
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      if (typeof item.id !== 'string' || !item.id.trim()) continue;
      if (typeof item.title !== 'string' || !item.title.trim()) continue;
      if (typeof item.content !== 'string') continue;

      const cleanTitle = item.title.trim().slice(0, 120);
      const existingTitle = titleCheckStmt.get(cleanTitle);
      if (existingTitle) continue;

      const createdAt = typeof item.createdAt === 'number' ? item.createdAt : Date.now();
      const updatedAt = typeof item.updatedAt === 'number' ? item.updatedAt : createdAt;

      const info = insertStmt.run(
        item.id.trim(),
        cleanTitle,
        item.content.slice(0, 20000),
        createdAt,
        updatedAt
      );
      if (info.changes > 0) {
        migratedCount += 1;
      }
    }

    db.prepare('INSERT OR REPLACE INTO app_meta (key, value) VALUES (?, ?)').run(
      'migrated_legacy_notes_v1',
      String(Date.now())
    );
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }

  try {
    const backupPath = `${legacyNotesPath}.migrated-backup`;
    if (!fs.existsSync(backupPath)) {
      fs.copyFileSync(legacyNotesPath, backupPath);
    }
  } catch {
    // Best-effort backup copy
  }

  return { migratedCount };
}

function openVerifiedDatabase(dbPath) {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });

  let db;
  try {
    db = new DatabaseSync(dbPath);
    const check = db.prepare('PRAGMA quick_check').get();
    const status = check ? Object.values(check)[0] : null;
    if (status !== 'ok') {
      throw new Error(`Database integrity check failed: ${status}`);
    }
  } catch (error) {
    if (db) {
      try {
        db.close();
      } catch {
        // ignore
      }
    }

    if (fs.existsSync(dbPath)) {
      const corruptBackup = `${dbPath}.corrupt-${Date.now()}`;
      try {
        fs.renameSync(dbPath, corruptBackup);
        console.error(
          `[database] Corrupt database moved to ${path.basename(corruptBackup)}:`,
          error.message
        );
      } catch (renameErr) {
        console.error('[database] Failed to quarantine corrupt database:', renameErr.message);
        throw error;
      }
    }
    db = new DatabaseSync(dbPath);
  }

  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  return db;
}

export async function createProductivityDatabase({
  dbPath = process.env.AETHER_DB_PATH || null,
  legacyNotesPath = process.env.AETHER_NOTES_PATH || null,
} = {}) {
  const resolvedDbPath =
    typeof dbPath === 'string' && dbPath.trim()
      ? path.resolve(dbPath)
      : await resolveUserDataPath(DB_FILENAME);

  const resolvedLegacyPath =
    typeof legacyNotesPath === 'string' && legacyNotesPath.trim()
      ? path.resolve(legacyNotesPath)
      : await resolveUserDataPath(LEGACY_NOTES_FILENAME);

  const db = openVerifiedDatabase(resolvedDbPath);
  runMigrations(db);
  const legacyResult = migrateLegacyNotes(db, resolvedLegacyPath);

  function getSchemaVersion() {
    const row = db.prepare('SELECT MAX(version) AS version FROM schema_migrations').get();
    return row?.version || 0;
  }

  function close() {
    try {
      db.close();
    } catch {
      // ignore close errors
    }
  }

  return {
    db,
    getSchemaVersion,
    migratedLegacyNotesCount: legacyResult.migratedCount,
    close,
  };
}
