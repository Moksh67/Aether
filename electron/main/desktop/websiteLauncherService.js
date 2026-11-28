const MAX_NAME_LENGTH = 80;
const MAX_URL_LENGTH = 2048;

function createWebsiteId() {
  return `web-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

function toPublicWebsite(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    url: row.url,
    isPredefined: Boolean(row.is_predefined),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function validateHttpUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    return { ok: false, error: 'Website URL cannot be empty.' };
  }

  let candidate = rawUrl.trim();
  if (candidate.length > MAX_URL_LENGTH) {
    return { ok: false, error: `URL cannot exceed ${MAX_URL_LENGTH} characters.` };
  }

  // Reject explicit unsafe protocols immediately before normalization
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(candidate) && !/^https?:/i.test(candidate)) {
    const scheme = candidate.split(':')[0];
    return {
      ok: false,
      error: `Protocol "${scheme}:" is not allowed. Only HTTP and HTTPS URLs are permitted.`,
    };
  }

  if (!/^https?:\/\//i.test(candidate)) {
    candidate = `https://${candidate}`;
  }

  let parsed;
  try {
    parsed = new URL(candidate);
  } catch {
    return { ok: false, error: `Invalid website URL "${rawUrl}".` };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return {
      ok: false,
      error: `Protocol "${parsed.protocol}" is not allowed. Only HTTP and HTTPS URLs are permitted.`,
    };
  }

  if (!parsed.hostname || parsed.hostname.includes(' ')) {
    return { ok: false, error: 'URL must contain a valid hostname.' };
  }

  return { ok: true, url: parsed.toString() };
}

export function createWebsiteLauncherService(db, { externalOpener = null } = {}) {
  function seedPredefinedWebsites() {
    const seeded = db
      .prepare('SELECT value FROM app_meta WHERE key = ?')
      .get('seeded_predefined_websites_v1');
    if (seeded) return;

    const defaults = [
      { id: 'web-youtube', name: 'YouTube', url: 'https://www.youtube.com/' },
      { id: 'web-github', name: 'GitHub', url: 'https://github.com/' },
      { id: 'web-gdrive', name: 'Google Drive', url: 'https://drive.google.com/' },
      { id: 'web-google', name: 'Google', url: 'https://www.google.com/' },
      { id: 'web-wikipedia', name: 'Wikipedia', url: 'https://www.wikipedia.org/' },
    ];

    const now = Date.now();
    const stmt = db.prepare(
      `INSERT OR IGNORE INTO website_shortcuts (id, name, url, is_predefined, created_at, updated_at)
       VALUES (?, ?, ?, 1, ?, ?)`
    );

    for (const item of defaults) {
      stmt.run(item.id, item.name, item.url, now, now);
    }

    db.prepare('INSERT OR REPLACE INTO app_meta (key, value) VALUES (?, ?)').run(
      'seeded_predefined_websites_v1',
      String(now)
    );
  }

  seedPredefinedWebsites();

  function findRow(idOrName) {
    const query = typeof idOrName === 'string' ? idOrName.trim() : '';
    if (!query) return null;

    const byId = db.prepare('SELECT * FROM website_shortcuts WHERE id = ? LIMIT 1').get(query);
    if (byId) return byId;

    const exact = db
      .prepare('SELECT * FROM website_shortcuts WHERE LOWER(name) = LOWER(?) LIMIT 1')
      .get(query);
    if (exact) return exact;

    const partial = db
      .prepare('SELECT * FROM website_shortcuts WHERE LOWER(name) LIKE ? LIMIT 2')
      .all(`%${query.toLowerCase()}%`);
    if (partial.length === 1) return partial[0];

    return null;
  }

  function listWebsites({ search = null } = {}) {
    if (typeof search === 'string' && search.trim()) {
      const term = `%${search.trim().toLowerCase()}%`;
      return db
        .prepare(
          'SELECT * FROM website_shortcuts WHERE LOWER(name) LIKE ? OR LOWER(url) LIKE ? ORDER BY is_predefined DESC, name ASC'
        )
        .all(term, term)
        .map(toPublicWebsite);
    }
    return db
      .prepare('SELECT * FROM website_shortcuts ORDER BY is_predefined DESC, name ASC')
      .all()
      .map(toPublicWebsite);
  }

  function getWebsite(idOrName) {
    const row = findRow(idOrName);
    if (!row) return { ok: false, error: `No website shortcut matching "${idOrName}" was found.` };
    return { ok: true, website: toPublicWebsite(row) };
  }

  function addWebsite({ name, url }) {
    const cleanName = typeof name === 'string' ? name.trim() : '';
    if (!cleanName) return { ok: false, error: 'Website name cannot be empty.' };
    if (cleanName.length > MAX_NAME_LENGTH) {
      return { ok: false, error: `Website name cannot exceed ${MAX_NAME_LENGTH} characters.` };
    }

    const urlRes = validateHttpUrl(url);
    if (!urlRes.ok) return urlRes;

    const dup = db
      .prepare('SELECT id, name FROM website_shortcuts WHERE LOWER(name) = LOWER(?) LIMIT 1')
      .get(cleanName);
    if (dup) {
      return { ok: false, error: `A website shortcut named "${dup.name}" already exists.` };
    }

    const now = Date.now();
    const id = createWebsiteId();
    db.prepare(
      `INSERT INTO website_shortcuts (id, name, url, is_predefined, created_at, updated_at)
       VALUES (?, ?, ?, 0, ?, ?)`
    ).run(id, cleanName, urlRes.url, now, now);

    return getWebsite(id);
  }

  function updateWebsite({ id, name, url }) {
    const row = findRow(id);
    if (!row) return { ok: false, error: 'Website shortcut not found.' };

    let nextName = row.name;
    let nextUrl = row.url;

    if (name !== undefined) {
      const cleanName = typeof name === 'string' ? name.trim() : '';
      if (!cleanName) return { ok: false, error: 'Website name cannot be empty.' };
      if (cleanName.length > MAX_NAME_LENGTH) {
        return { ok: false, error: `Website name cannot exceed ${MAX_NAME_LENGTH} characters.` };
      }
      const conflict = db
        .prepare(
          'SELECT id, name FROM website_shortcuts WHERE id != ? AND LOWER(name) = LOWER(?) LIMIT 1'
        )
        .get(row.id, cleanName);
      if (conflict) {
        return { ok: false, error: `Another website named "${conflict.name}" already exists.` };
      }
      nextName = cleanName;
    }

    if (url !== undefined) {
      const urlRes = validateHttpUrl(url);
      if (!urlRes.ok) return urlRes;
      nextUrl = urlRes.url;
    }

    db.prepare(
      'UPDATE website_shortcuts SET name = ?, url = ?, updated_at = ? WHERE id = ?'
    ).run(nextName, nextUrl, Date.now(), row.id);

    return getWebsite(row.id);
  }

  function removeWebsite(idOrName) {
    const row = findRow(idOrName);
    if (!row) return { ok: false, error: 'Website shortcut not found.' };

    db.prepare('DELETE FROM website_shortcuts WHERE id = ?').run(row.id);
    return { ok: true, deleted: toPublicWebsite(row) };
  }

  function resolveDestination(idOrUrl) {
    if (typeof idOrUrl !== 'string' || !idOrUrl.trim()) {
      return { ok: false, error: 'Website name, ID, or URL is required.' };
    }
    const raw = idOrUrl.trim();
    const row = findRow(raw);
    if (row) {
      const check = validateHttpUrl(row.url);
      if (!check.ok) return check;
      return {
        ok: true,
        id: row.id,
        name: row.name,
        url: check.url,
      };
    }

    // Reject if it looks like an explicit non-http scheme or local path
    if (/^[a-zA-Z]:[\\/]/.test(raw) || /^\\\\/.test(raw)) {
      return {
        ok: false,
        error: 'Local filesystem paths cannot be opened via the website launcher.',
      };
    }

    const urlRes = validateHttpUrl(raw);
    if (!urlRes.ok) return urlRes;

    // Require explicit URL structure (scheme or domain dot) when not matching a shortcut
    if (!/^https?:\/\//i.test(raw) && !raw.includes('.')) {
      return {
        ok: false,
        error: `No registered website matching "${raw}" was found.`,
      };
    }

    return {
      ok: true,
      id: null,
      name: new URL(urlRes.url).hostname,
      url: urlRes.url,
    };
  }

  async function openWebsite(idOrUrl) {
    const resolved = resolveDestination(idOrUrl);
    if (!resolved.ok) return resolved;

    try {
      if (typeof externalOpener === 'function') {
        await externalOpener(resolved.url);
      } else {
        const { shell } = await import('electron');
        await shell.openExternal(resolved.url);
      }
      return {
        ok: true,
        opened: {
          id: resolved.id,
          name: resolved.name,
          url: resolved.url,
        },
      };
    } catch (error) {
      return {
        ok: false,
        error: `Failed to open "${resolved.url}": ${error.message}`,
      };
    }
  }

  return {
    listWebsites,
    getWebsite,
    addWebsite,
    updateWebsite,
    removeWebsite,
    resolveDestination,
    openWebsite,
  };
}
