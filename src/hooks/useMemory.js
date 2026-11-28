import { useCallback, useEffect, useState } from 'react';

export function useMemory() {
  const api = typeof window !== 'undefined' ? window.assistantAPI?.memory : null;

  const [memories, setMemories] = useState([]);
  const [overview, setOverview] = useState({
    totalCount: 0,
    pinnedCount: 0,
    categoryCounts: {},
  });
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const refresh = useCallback(async () => {
    if (!api) return;
    try {
      const [list, ov] = await Promise.all([api.list({}), api.getOverview()]);
      if (Array.isArray(list)) setMemories(list);
      if (ov && typeof ov === 'object') setOverview(ov);
    } catch (err) {
      setError(err?.message || 'Failed to load memories.');
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    void refresh();
    if (!api?.onUpdated) return undefined;
    const unsub = api.onUpdated((payload) => {
      if (payload && Array.isArray(payload.memories)) {
        setMemories(payload.memories);
      }
      if (payload && payload.overview) {
        setOverview(payload.overview);
      }
    });
    return () => unsub?.();
  }, [api, refresh]);

  const wrap = useCallback(
    async (fn, successMsg = '') => {
      setError('');
      setNotice('');
      if (!api) return { ok: false, error: 'Memory API unavailable.' };
      try {
        const res = await fn();
        if (res && res.ok === false && !res.canceled) {
          setError(res.error || 'Operation failed.');
        } else if (res?.ok && successMsg) {
          setNotice(successMsg);
        }
        await refresh();
        return res;
      } catch (err) {
        const msg = err?.message || 'Operation failed.';
        setError(msg);
        return { ok: false, error: msg };
      }
    },
    [api, refresh]
  );

  return {
    memories,
    overview,
    categoryFilter,
    setCategoryFilter,
    search,
    setSearch,
    loading,
    error,
    notice,
    clearError: () => setError(''),
    clearNotice: () => setNotice(''),
    refresh,
    createMemory: (payload) => wrap(() => api.create(payload), 'Memory saved.'),
    updateMemory: (payload) => wrap(() => api.update(payload), 'Memory updated.'),
    pinMemory: (idOrTitle) => wrap(() => api.pin(idOrTitle)),
    unpinMemory: (idOrTitle) => wrap(() => api.unpin(idOrTitle)),
    deleteMemory: (idOrTitle) => wrap(() => api.remove(idOrTitle), 'Memory deleted.'),
    deleteAllMemories: () =>
      wrap(() => api.deleteAll('CONFIRM_DELETE_ALL_MEMORIES'), 'All memories deleted.'),
    exportJson: () => (api ? api.exportJson() : Promise.resolve({ ok: false })),
    exportFile: () =>
      wrap(async () => {
        const res = await api.exportFile();
        return res;
      }, 'Memories exported to JSON file.'),
    importJson: (rawJson) =>
      wrap(async () => {
        const res = await api.importJson(rawJson);
        return res;
      }),
    importFile: () =>
      wrap(async () => {
        const res = await api.importFile();
        if (res?.ok) {
          setNotice(
            `Imported ${res.importedCount} memory item(s)${
              res.skippedDuplicates > 0 ? ` (${res.skippedDuplicates} duplicates skipped)` : ''
            }.`
          );
        }
        return res;
      }),
  };
}
