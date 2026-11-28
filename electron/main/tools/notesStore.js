const MAX_TITLE_LENGTH = 120;
const MAX_CONTENT_LENGTH = 20000;

function createNoteId() {
  return `note-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

function rowToNote(row) {
  if (!row) return null;
  return {
    id: row.id,
    title: row.title,
    content: row.content,
    pinned: Boolean(row.pinned),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function createNotesStore(db) {
  function findRow(idOrTitle) {
    const query = typeof idOrTitle === 'string' ? idOrTitle.trim() : '';
    if (!query) return null;

    const byId = db.prepare('SELECT * FROM notes WHERE id = ? LIMIT 1').get(query);
    if (byId) return byId;

    const exact = db
      .prepare('SELECT * FROM notes WHERE LOWER(title) = LOWER(?) LIMIT 1')
      .get(query);
    if (exact) return exact;

    const substringMatches = db
      .prepare('SELECT * FROM notes WHERE LOWER(title) LIKE ? LIMIT 2')
      .all(`%${query.toLowerCase()}%`);
    if (substringMatches.length === 1) {
      return substringMatches[0];
    }

    return null;
  }

  function listNotes({ search = null, pinnedOnly = false } = {}) {
    const clauses = [];
    const params = [];

    if (pinnedOnly) {
      clauses.push('pinned = 1');
    }

    if (search && typeof search === 'string' && search.trim()) {
      clauses.push('(LOWER(title) LIKE ? OR LOWER(content) LIKE ?)');
      const term = `%${search.trim().toLowerCase()}%`;
      params.push(term, term);
    }

    const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const rows = db
      .prepare(
        `SELECT * FROM notes ${whereSql}
         ORDER BY pinned DESC, updated_at DESC, created_at DESC`
      )
      .all(...params);

    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      content: r.content,
      pinned: Boolean(r.pinned),
      length: r.content.length,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));
  }

  function searchNotes(query) {
    return listNotes({ search: query });
  }

  function readNote(idOrTitle) {
    const query = typeof idOrTitle === 'string' ? idOrTitle.trim() : '';
    if (!query) {
      return { ok: false, error: 'Note ID or title is required.' };
    }
    const row = findRow(query);
    if (!row) {
      return {
        ok: false,
        error: `No saved note matching "${query}" was found.`,
      };
    }
    return {
      ok: true,
      note: rowToNote(row),
    };
  }

  function createNote({ title, content, pinned = false }) {
    const cleanTitle = typeof title === 'string' ? title.trim() : '';
    const cleanContent = typeof content === 'string' ? content.trim() : '';

    if (!cleanTitle) {
      return { ok: false, error: 'Note title cannot be empty.' };
    }
    if (cleanTitle.length > MAX_TITLE_LENGTH) {
      return { ok: false, error: `Note title cannot exceed ${MAX_TITLE_LENGTH} characters.` };
    }
    if (!cleanContent) {
      return { ok: false, error: 'Note content cannot be empty.' };
    }
    if (cleanContent.length > MAX_CONTENT_LENGTH) {
      return { ok: false, error: `Note content cannot exceed ${MAX_CONTENT_LENGTH} characters.` };
    }

    const existing = findRow(cleanTitle);
    if (existing) {
      return {
        ok: false,
        error: `A note titled "${existing.title}" already exists. Choose a different title instead of overwriting it.`,
      };
    }

    const now = Date.now();
    const id = createNoteId();
    const pinnedInt = pinned ? 1 : 0;

    db.prepare(
      `INSERT INTO notes (id, title, content, pinned, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(id, cleanTitle, cleanContent, pinnedInt, now, now);

    return readNote(id);
  }

  function updateNote({ idOrTitle, title, content, pinned }) {
    const existing = readNote(idOrTitle);
    if (!existing.ok) return existing;

    const current = existing.note;
    let nextTitle = current.title;
    let nextContent = current.content;
    let nextPinned = current.pinned;

    if (title !== undefined) {
      const cleanTitle = typeof title === 'string' ? title.trim() : '';
      if (!cleanTitle) return { ok: false, error: 'Note title cannot be empty.' };
      if (cleanTitle.length > MAX_TITLE_LENGTH) {
        return { ok: false, error: `Note title cannot exceed ${MAX_TITLE_LENGTH} characters.` };
      }
      const conflict = db
        .prepare('SELECT id, title FROM notes WHERE id != ? AND LOWER(title) = LOWER(?) LIMIT 1')
        .get(current.id, cleanTitle);
      if (conflict) {
        return {
          ok: false,
          error: `Another note titled "${conflict.title}" already exists.`,
        };
      }
      nextTitle = cleanTitle;
    }

    if (content !== undefined) {
      if (typeof content !== 'string') {
        return { ok: false, error: 'Note content must be text.' };
      }
      const cleanContent = content.trim();
      if (!cleanContent) return { ok: false, error: 'Note content cannot be empty.' };
      if (cleanContent.length > MAX_CONTENT_LENGTH) {
        return {
          ok: false,
          error: `Note content cannot exceed ${MAX_CONTENT_LENGTH} characters.`,
        };
      }
      nextContent = cleanContent;
    }

    if (typeof pinned === 'boolean') {
      nextPinned = pinned;
    }

    const updatedAt = Date.now();
    db.prepare(
      `UPDATE notes
       SET title = ?, content = ?, pinned = ?, updated_at = ?
       WHERE id = ?`
    ).run(nextTitle, nextContent, nextPinned ? 1 : 0, updatedAt, current.id);

    return readNote(current.id);
  }

  function pinNote({ idOrTitle, pinned = true }) {
    return updateNote({ idOrTitle, pinned: Boolean(pinned) });
  }

  function deleteNote(idOrTitle) {
    const existing = readNote(idOrTitle);
    if (!existing.ok) return existing;
    db.prepare('DELETE FROM notes WHERE id = ?').run(existing.note.id);
    return {
      ok: true,
      deleted: {
        id: existing.note.id,
        title: existing.note.title,
      },
    };
  }

  return {
    listNotes,
    searchNotes,
    readNote,
    createNote,
    updateNote,
    pinNote,
    deleteNote,
  };
}
