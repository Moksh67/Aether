import {
  MEMORY_CATEGORIES,
  MEMORY_SOURCES,
  containsSensitiveSecret,
  normalizeCategory,
  normalizeComparisonText,
  sanitizeMemoryText,
} from './memoryPrivacy.js';

const MAX_TITLE_LENGTH = 120;
const MAX_CONTENT_LENGTH = 1000;
const MAX_IMPORT_ITEMS = 500;

function createMemoryId() {
  return `mem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

// Never expose internal SQLite paths or raw DB internals; expose only public DTOs.
function rowToMemoryDto(row) {
  if (!row) return null;
  return {
    id: row.id,
    title: row.title,
    content: row.content,
    category: row.category,
    source: row.source,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    lastAccessedAt: row.last_accessed_at ?? null,
    expiresAt: row.expires_at ?? null,
    pinned: Boolean(row.pinned),
    status: row.status,
  };
}

export function createMemoryStore(db, { nowProvider = () => Date.now() } = {}) {
  function purgeExpired(now = nowProvider()) {
    try {
      db.prepare(
        "DELETE FROM memories WHERE expires_at IS NOT NULL AND expires_at <= ?"
      ).run(now);
    } catch {
      // Ignore cleanup errors
    }
  }

  function validatePayload({ title, content, category, expiresAt = null }, { partial = false } = {}) {
    let cleanTitle;
    if (title !== undefined) {
      cleanTitle = sanitizeMemoryText(title, MAX_TITLE_LENGTH + 10);
      if (!cleanTitle) {
        return { ok: false, error: 'Memory title cannot be empty.' };
      }
      if (cleanTitle.length > MAX_TITLE_LENGTH) {
        return { ok: false, error: `Memory title cannot exceed ${MAX_TITLE_LENGTH} characters.` };
      }
      if (containsSensitiveSecret(cleanTitle)) {
        return {
          ok: false,
          error: 'Sensitive credentials, tokens, or financial secrets cannot be saved as memories.',
        };
      }
    } else if (!partial) {
      return { ok: false, error: 'Memory title is required.' };
    }

    let cleanContent;
    if (content !== undefined) {
      cleanContent = sanitizeMemoryText(content, MAX_CONTENT_LENGTH + 10);
      if (!cleanContent) {
        return { ok: false, error: 'Memory content cannot be empty.' };
      }
      if (cleanContent.length > MAX_CONTENT_LENGTH) {
        return { ok: false, error: `Memory content cannot exceed ${MAX_CONTENT_LENGTH} characters.` };
      }
      if (containsSensitiveSecret(cleanContent)) {
        return {
          ok: false,
          error: 'Sensitive credentials, tokens, or financial secrets cannot be saved as memories.',
        };
      }
    } else if (!partial) {
      return { ok: false, error: 'Memory content is required.' };
    }

    let cleanCategory;
    if (category !== undefined) {
      cleanCategory = normalizeCategory(category, null);
      if (!cleanCategory) {
        return {
          ok: false,
          error: `Invalid category. Allowed categories: ${MEMORY_CATEGORIES.join(', ')}.`,
        };
      }
    } else if (!partial) {
      cleanCategory = 'General';
    }

    let parsedExpiresAt = expiresAt === undefined ? undefined : null;
    if (expiresAt !== undefined && expiresAt !== null && expiresAt !== '') {
      const ts = typeof expiresAt === 'number' ? expiresAt : Date.parse(String(expiresAt));
      if (!Number.isFinite(ts) || ts <= nowProvider()) {
        return {
          ok: false,
          error: 'Expiration timestamp must be a valid future date/time.',
        };
      }
      parsedExpiresAt = Math.floor(ts);
    }

    return {
      ok: true,
      title: cleanTitle,
      content: cleanContent,
      category: cleanCategory,
      expiresAt: parsedExpiresAt,
    };
  }

  function resolveTarget(idOrQuery) {
    const now = nowProvider();
    purgeExpired(now);

    const query = typeof idOrQuery === 'string' ? idOrQuery.trim() : '';
    if (!query) {
      return { ok: false, error: 'Memory ID or search phrase is required.' };
    }

    const byId = db
      .prepare("SELECT * FROM memories WHERE id = ? AND status = 'active' LIMIT 1")
      .get(query);
    if (byId) {
      return { ok: true, memory: rowToMemoryDto(byId) };
    }

    const exactTitle = db
      .prepare("SELECT * FROM memories WHERE LOWER(title) = LOWER(?) AND status = 'active'")
      .all(query);
    if (exactTitle.length === 1) {
      return { ok: true, memory: rowToMemoryDto(exactTitle[0]) };
    }
    if (exactTitle.length > 1) {
      return {
        ok: false,
        ambiguous: true,
        matches: exactTitle.map(rowToMemoryDto),
        error: `Multiple memories match "${query}". Please specify the exact memory title or ID.`,
      };
    }

    const term = `%${query.toLowerCase()}%`;
    const partial = db
      .prepare(
        `SELECT * FROM memories
         WHERE status = 'active'
           AND (LOWER(title) LIKE ? OR LOWER(content) LIKE ?)
         ORDER BY pinned DESC, updated_at DESC
         LIMIT 8`
      )
      .all(term, term);

    if (partial.length === 1) {
      return { ok: true, memory: rowToMemoryDto(partial[0]) };
    }
    if (partial.length > 1) {
      return {
        ok: false,
        ambiguous: true,
        matches: partial.map(rowToMemoryDto),
        error: `Multiple memories match "${query}": ${partial
          .slice(0, 4)
          .map((m) => `"${m.title}" (${m.id})`)
          .join(', ')}. Please identify which one you mean.`,
      };
    }

    return {
      ok: false,
      error: `No saved memory matching "${query}" was found.`,
    };
  }

  function findDuplicate(title, content, excludeId = null) {
    purgeExpired();
    const normTitle = normalizeComparisonText(title);
    const normContent = normalizeComparisonText(content);
    const rows = db.prepare("SELECT * FROM memories WHERE status = 'active'").all();

    for (const row of rows) {
      if (excludeId && row.id === excludeId) continue;
      if (normContent && normalizeComparisonText(row.content) === normContent) {
        return rowToMemoryDto(row);
      }
      if (normTitle && normalizeComparisonText(row.title) === normTitle) {
        return rowToMemoryDto(row);
      }
    }
    return null;
  }

  function listMemories({ category = null, search = null, pinnedOnly = false, limit = 200 } = {}) {
    const now = nowProvider();
    purgeExpired(now);

    const clauses = ["status = 'active'", '(expires_at IS NULL OR expires_at > ?)'];
    const params = [now];

    if (category && category !== 'All') {
      const cleanCat = normalizeCategory(category, null);
      if (!cleanCat) return [];
      clauses.push('category = ?');
      params.push(cleanCat);
    }

    if (pinnedOnly) {
      clauses.push('pinned = 1');
    }

    if (typeof search === 'string' && search.trim()) {
      const term = `%${search.trim().toLowerCase()}%`;
      clauses.push('(LOWER(title) LIKE ? OR LOWER(content) LIKE ? OR LOWER(category) LIKE ?)');
      params.push(term, term, term);
    }

    const safeLimit = Math.max(1, Math.min(Number(limit) || 200, 500));
    params.push(safeLimit);

    const rows = db
      .prepare(
        `SELECT * FROM memories
         WHERE ${clauses.join(' AND ')}
         ORDER BY pinned DESC, updated_at DESC, created_at DESC
         LIMIT ?`
      )
      .all(...params);

    return rows.map(rowToMemoryDto);
  }

  function searchMemories({ query = '', category = null, limit = 50 } = {}) {
    return listMemories({ search: query, category, limit });
  }

  function getOverview() {
    const active = listMemories({ limit: 500 });
    const categoryCounts = {};
    for (const cat of MEMORY_CATEGORIES) {
      categoryCounts[cat] = 0;
    }
    let pinnedCount = 0;
    for (const mem of active) {
      if (mem.pinned) pinnedCount += 1;
      categoryCounts[mem.category] = (categoryCounts[mem.category] || 0) + 1;
    }
    return {
      totalCount: active.length,
      pinnedCount,
      categoryCounts,
    };
  }

  function createMemory({
    title,
    content,
    category = 'General',
    source = 'user',
    pinned = false,
    expiresAt = null,
  }) {
    const validated = validatePayload({ title, content, category, expiresAt }, { partial: false });
    if (!validated.ok) return validated;

    const duplicate = findDuplicate(validated.title, validated.content);
    if (duplicate) {
      return {
        ok: false,
        duplicate: true,
        existingMemory: duplicate,
        error: `A matching memory "${duplicate.title}" is already saved.`,
      };
    }

    const cleanSource = MEMORY_SOURCES.includes(source) ? source : 'user';
    const now = nowProvider();
    const id = createMemoryId();

    db.prepare(
      `INSERT INTO memories (
         id, title, content, category, source,
         created_at, updated_at, last_accessed_at, expires_at, pinned, status
       ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, 'active')`
    ).run(
      id,
      validated.title,
      validated.content,
      validated.category,
      cleanSource,
      now,
      now,
      validated.expiresAt ?? null,
      pinned ? 1 : 0
    );

    const created = db.prepare('SELECT * FROM memories WHERE id = ?').get(id);
    return { ok: true, memory: rowToMemoryDto(created) };
  }

  function readMemory(idOrQuery, { touchAccess = true } = {}) {
    const resolved = resolveTarget(idOrQuery);
    if (!resolved.ok) return resolved;

    if (touchAccess) {
      const now = nowProvider();
      db.prepare('UPDATE memories SET last_accessed_at = ? WHERE id = ?').run(now, resolved.memory.id);
      resolved.memory.lastAccessedAt = now;
    }

    return resolved;
  }

  function touchAccessed(ids) {
    if (!Array.isArray(ids) || ids.length === 0) return;
    const now = nowProvider();
    const stmt = db.prepare('UPDATE memories SET last_accessed_at = ? WHERE id = ?');
    for (const id of ids) {
      if (typeof id === 'string' && id) {
        stmt.run(now, id);
      }
    }
  }

  function updateMemory({ idOrTitle, title, content, category, expiresAt, pinned }) {
    const target = resolveTarget(idOrTitle);
    if (!target.ok) return target;

    const current = target.memory;
    const validated = validatePayload({ title, content, category, expiresAt }, { partial: true });
    if (!validated.ok) return validated;

    const nextTitle = validated.title !== undefined ? validated.title : current.title;
    const nextContent = validated.content !== undefined ? validated.content : current.content;
    const nextCategory = validated.category !== undefined ? validated.category : current.category;
    const nextExpires = expiresAt !== undefined ? validated.expiresAt : current.expiresAt;
    const nextPinned = typeof pinned === 'boolean' ? (pinned ? 1 : 0) : current.pinned ? 1 : 0;

    const duplicate = findDuplicate(nextTitle, nextContent, current.id);
    if (duplicate) {
      return {
        ok: false,
        duplicate: true,
        error: `Another memory "${duplicate.title}" already stores that title or content.`,
      };
    }

    const now = nowProvider();
    db.prepare(
      `UPDATE memories
       SET title = ?, content = ?, category = ?, expires_at = ?, pinned = ?, updated_at = ?
       WHERE id = ?`
    ).run(nextTitle, nextContent, nextCategory, nextExpires ?? null, nextPinned, now, current.id);

    const updated = db.prepare('SELECT * FROM memories WHERE id = ?').get(current.id);
    return { ok: true, memory: rowToMemoryDto(updated) };
  }

  function pinMemory(idOrTitle, pinned = true) {
    const target = resolveTarget(idOrTitle);
    if (!target.ok) return target;

    const now = nowProvider();
    db.prepare('UPDATE memories SET pinned = ?, updated_at = ? WHERE id = ?').run(
      pinned ? 1 : 0,
      now,
      target.memory.id
    );

    const updated = db.prepare('SELECT * FROM memories WHERE id = ?').get(target.memory.id);
    return { ok: true, memory: rowToMemoryDto(updated) };
  }

  function unpinMemory(idOrTitle) {
    return pinMemory(idOrTitle, false);
  }

  function deleteMemory(idOrTitle) {
    const target = resolveTarget(idOrTitle);
    if (!target.ok) return target;

    db.prepare('DELETE FROM memories WHERE id = ?').run(target.memory.id);
    return { ok: true, deleted: target.memory };
  }

  function deleteAllMemories() {
    const countRow = db.prepare('SELECT COUNT(*) AS count FROM memories').get();
    const deletedCount = countRow?.count || 0;
    db.prepare('DELETE FROM memories').run();
    return { ok: true, deletedCount };
  }

  function exportToJson() {
    const memories = listMemories({ limit: 500 });
    return {
      ok: true,
      payload: {
        schema: 'aether-memories-v1',
        exportedAt: new Date(nowProvider()).toISOString(),
        count: memories.length,
        memories: memories.map((m) => ({
          title: m.title,
          content: m.content,
          category: m.category,
          pinned: m.pinned,
          expiresAt: m.expiresAt,
          createdAt: m.createdAt,
          updatedAt: m.updatedAt,
        })),
      },
    };
  }

  function importFromJson(rawInput) {
    let parsed;
    try {
      parsed = typeof rawInput === 'string' ? JSON.parse(rawInput) : rawInput;
    } catch {
      return { ok: false, error: 'Invalid JSON format.' };
    }

    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, error: 'Import payload must be a JSON object.' };
    }

    const allowedTopKeys = new Set(['schema', 'exportedAt', 'count', 'memories']);
    for (const key of Object.keys(parsed)) {
      if (!allowedTopKeys.has(key)) {
        return { ok: false, error: `Unexpected field "${key}" in memory import payload.` };
      }
    }

    if (!Array.isArray(parsed.memories)) {
      return { ok: false, error: 'Import payload must include a "memories" array.' };
    }

    if (parsed.memories.length > MAX_IMPORT_ITEMS) {
      return { ok: false, error: `Cannot import more than ${MAX_IMPORT_ITEMS} memories at once.` };
    }

    const allowedItemKeys = new Set([
      'title',
      'content',
      'category',
      'pinned',
      'expiresAt',
      'createdAt',
      'updatedAt',
    ]);

    const normalizedItems = [];
    for (let i = 0; i < parsed.memories.length; i++) {
      const item = parsed.memories[i];
      if (!item || typeof item !== 'object' || Array.isArray(item)) {
        return { ok: false, error: `Malformed memory entry at index ${i}.` };
      }

      for (const key of Object.keys(item)) {
        if (!allowedItemKeys.has(key)) {
          return {
            ok: false,
            error: `Unexpected field "${key}" in memory entry at index ${i}.`,
          };
        }
      }

      if (item.pinned !== undefined && typeof item.pinned !== 'boolean') {
        return { ok: false, error: `Invalid "pinned" boolean at index ${i}.` };
      }

      const check = validatePayload(
        {
          title: item.title,
          content: item.content,
          category: item.category || 'General',
          expiresAt: item.expiresAt ?? null,
        },
        { partial: false }
      );

      if (!check.ok) {
        return { ok: false, error: `Invalid memory entry at index ${i}: ${check.error}` };
      }

      normalizedItems.push({
        ...check,
        pinned: Boolean(item.pinned),
      });
    }

    let importedCount = 0;
    let skippedDuplicates = 0;
    const now = nowProvider();

    db.exec('BEGIN');
    try {
      for (const entry of normalizedItems) {
        const dup = findDuplicate(entry.title, entry.content);
        if (dup) {
          skippedDuplicates += 1;
          continue;
        }
        const id = createMemoryId();
        db.prepare(
          `INSERT INTO memories (
             id, title, content, category, source,
             created_at, updated_at, last_accessed_at, expires_at, pinned, status
           ) VALUES (?, ?, ?, ?, 'import', ?, ?, NULL, ?, ?, 'active')`
        ).run(
          id,
          entry.title,
          entry.content,
          entry.category,
          now,
          now,
          entry.expiresAt ?? null,
          entry.pinned ? 1 : 0
        );
        importedCount += 1;
      }
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      return { ok: false, error: `Import failed: ${error.message}` };
    }

    return {
      ok: true,
      importedCount,
      skippedDuplicates,
    };
  }

  return {
    listMemories,
    searchMemories,
    getOverview,
    createMemory,
    readMemory,
    touchAccessed,
    updateMemory,
    pinMemory,
    unpinMemory,
    deleteMemory,
    deleteAllMemories,
    exportToJson,
    importFromJson,
    resolveTarget,
  };
}
