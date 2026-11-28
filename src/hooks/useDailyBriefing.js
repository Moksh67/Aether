import { useCallback, useEffect, useState } from 'react';

export function useDailyBriefing({ enabled = true } = {}) {
  const [briefing, setBriefing] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const refresh = useCallback(async () => {
    const api = window.assistantAPI?.productivity;
    if (!api || typeof api.getDailyBriefing !== 'function') {
      const message = 'Daily briefing is unavailable.';
      setError(message);
      return { ok: false, error: message };
    }

    setLoading(true);
    setError(null);
    try {
      const result = await api.getDailyBriefing();
      if (!result?.ok || !result.briefing) {
        throw new Error(result?.error || 'Daily briefing could not be loaded.');
      }
      setBriefing(result.briefing);
      return { ok: true, briefing: result.briefing };
    } catch (requestError) {
      const message =
        requestError instanceof Error
          ? requestError.message
          : 'Daily briefing could not be loaded.';
      setError(message);
      return { ok: false, error: message };
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (enabled) void refresh();
  }, [enabled, refresh]);

  return { briefing, loading, error, refresh };
}
