import { useCallback, useEffect, useState } from 'react';

export function useDesktopTools({ onNavigateTab } = {}) {
  const desktopApi = typeof window !== 'undefined' ? window.assistantAPI?.desktop : null;
  const aiApi = typeof window !== 'undefined' ? window.assistantAPI?.ai : null;

  const [apps, setApps] = useState([]);
  const [websites, setWebsites] = useState([]);
  const [folders, setFolders] = useState([]);
  const [quickActions, setQuickActions] = useState([]);
  const [quickActionRun, setQuickActionRun] = useState(null);

  const [clipboardText, setClipboardText] = useState('');
  const [clipboardCharCount, setClipboardCharCount] = useState(0);
  const [clipboardAiResult, setClipboardAiResult] = useState('');
  const [clipboardAiAction, setClipboardAiAction] = useState('');
  const [clipboardStreaming, setClipboardStreaming] = useState(false);
  const [clipboardAiError, setClipboardAiError] = useState('');
  const [clipboardAiCancelled, setClipboardAiCancelled] = useState(false);
  const [clipboardCopied, setClipboardCopied] = useState(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const refreshAll = useCallback(async () => {
    if (!desktopApi) return;
    try {
      const [appsRes, webRes, foldRes, qaRes] = await Promise.all([
        desktopApi.listApps({}),
        desktopApi.listWebsites({}),
        desktopApi.listFolders({}),
        desktopApi.listQuickActions(),
      ]);
      if (Array.isArray(appsRes)) setApps(appsRes);
      else if (appsRes?.ok) setApps(appsRes.apps || []);

      if (Array.isArray(webRes)) setWebsites(webRes);
      else if (webRes?.ok) setWebsites(webRes.websites || []);

      if (Array.isArray(foldRes)) setFolders(foldRes);
      else if (foldRes?.ok) setFolders(foldRes.folders || []);

      if (Array.isArray(qaRes)) setQuickActions(qaRes);
      else if (qaRes?.ok) setQuickActions(qaRes.quickActions || []);
    } catch (err) {
      setError(err?.message || 'Failed to load desktop tools.');
    } finally {
      setLoading(false);
    }
  }, [desktopApi]);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  useEffect(() => {
    if (!desktopApi) return undefined;
    const unsubProgress = desktopApi.onQuickActionProgress?.((progress) => {
      if (!progress) return;
      setQuickActionRun(progress);
      if (progress.status !== 'running') {
        void refreshAll();
      }
    });
    const unsubNav = desktopApi.onNavigateTab?.((payload) => {
      if (payload?.tab && typeof onNavigateTab === 'function') {
        onNavigateTab(payload.tab);
      }
    });
    return () => {
      unsubProgress?.();
      unsubNav?.();
    };
  }, [desktopApi, onNavigateTab, refreshAll]);

  useEffect(() => {
    if (!aiApi?.onClipboardChunk || !aiApi?.onClipboardEnd) return undefined;
    const unsubChunk = aiApi.onClipboardChunk((payload) => {
      if (typeof payload?.content === 'string') {
        setClipboardAiResult(payload.content);
      } else if (payload?.delta) {
        setClipboardAiResult((prev) => prev + payload.delta);
      }
    });
    const unsubEnd = aiApi.onClipboardEnd((payload) => {
      setClipboardStreaming(false);
      if (typeof payload?.content === 'string' && payload.content) {
        setClipboardAiResult(payload.content);
      }
      setClipboardAiError(payload?.cancelled ? '' : payload?.error || '');
      setClipboardAiCancelled(payload?.cancelled === true);
      if (payload?.error && !payload?.cancelled) setError(payload.error);
    });
    return () => {
      unsubChunk?.();
      unsubEnd?.();
    };
  }, [aiApi]);

  const wrap = useCallback(
    async (fn, { reload = true } = {}) => {
      setError('');
      try {
        const res = await fn();
        if (res && res.ok === false && !res.canceled) {
          setError(res.error || 'Action failed.');
        }
        if (reload) await refreshAll();
        return res;
      } catch (err) {
        const message = err?.message || 'Action failed.';
        setError(message);
        return { ok: false, error: message };
      }
    },
    [refreshAll],
  );

  const clearClipboardAiResult = useCallback(() => {
    setClipboardAiResult('');
    setClipboardAiAction('');
    setClipboardStreaming(false);
    setClipboardAiError('');
    setClipboardAiCancelled(false);
  }, []);

  const readClipboard = useCallback(async () => {
    if (!desktopApi?.readClipboard) return { ok: false };
    setError('');
    setClipboardCopied(false);
    const res = await desktopApi.readClipboard();
    if (res?.ok) {
      setClipboardText(res.text || '');
      setClipboardCharCount(res.charCount ?? res.characterCount ?? 0);
      clearClipboardAiResult();
    } else if (res?.error) {
      setError(res.error);
    }
    return res;
  }, [clearClipboardAiResult, desktopApi]);

  const clearClipboardPreview = useCallback(() => {
    setClipboardText('');
    setClipboardCharCount(0);
    clearClipboardAiResult();
    setClipboardCopied(false);
  }, [clearClipboardAiResult]);

  const writeClipboardResult = useCallback(
    async (text) => {
      if (!desktopApi?.writeClipboard) return { ok: false };
      setError('');
      const res = await desktopApi.writeClipboard(text);
      if (res?.ok) {
        setClipboardCopied(true);
        setTimeout(() => setClipboardCopied(false), 1800);
      } else if (res?.error) {
        setError(res.error);
      }
      return res;
    },
    [desktopApi],
  );

  const runClipboardAi = useCallback(
    async (action, text = clipboardText, language = '') => {
      if (!aiApi?.sendClipboardTask) {
        return { ok: false, error: 'Clipboard AI is unavailable.' };
      }
      const selectedText = typeof text === 'string' ? text : '';
      if (!selectedText.trim()) return { ok: false, error: 'Add text before starting an action.' };
      if (selectedText.length > 16000) {
        return { ok: false, error: 'Text exceeds the 16,000 character limit.' };
      }
      if (typeof language !== 'string' || language.length > 80) {
        return { ok: false, error: 'Translation language is invalid.' };
      }
      if (clipboardStreaming) {
        return { ok: false, error: 'A Selected Text action is already running.' };
      }
      if (action === 'translate' && !language.trim()) {
        return { ok: false, error: 'Choose a language to translate into.' };
      }
      setError('');
      setClipboardAiError('');
      setClipboardAiCancelled(false);
      setClipboardCopied(false);
      setClipboardAiAction(action);
      setClipboardAiResult('');
      setClipboardStreaming(true);
      let res;
      try {
        res = await aiApi.sendClipboardTask({
          action,
          text: selectedText,
          language,
        });
      } catch (requestError) {
        res = {
          ok: false,
          error: requestError?.message || 'Failed to start the Selected Text action.',
        };
      }
      if (!res?.ok) {
        setClipboardStreaming(false);
        const message = res?.error || 'Failed to start the Selected Text action.';
        setClipboardAiError(message);
        setError(message);
      }
      return res;
    },
    [aiApi, clipboardText, clipboardStreaming],
  );

  const cancelClipboardAi = useCallback(async () => {
    if (!aiApi?.abortClipboardTask) {
      return { ok: false, error: 'Clipboard cancellation is unavailable.' };
    }
    return aiApi.abortClipboardTask();
  }, [aiApi]);

  return {
    apps,
    websites,
    folders,
    quickActions,
    quickActionRun,
    clipboardText,
    clipboardCharCount,
    clipboardAiResult,
    clipboardAiAction,
    clipboardStreaming,
    clipboardAiError,
    clipboardAiCancelled,
    clipboardCopied,
    loading,
    error,
    clearError: () => setError(''),
    refreshAll,
    selectAndRegisterApp: (payload) => wrap(() => desktopApi.selectAndRegisterApp(payload)),
    updateApp: (payload) => wrap(() => desktopApi.updateApp(payload)),
    removeApp: (id) => wrap(() => desktopApi.removeApp(id)),
    launchApp: (id) => wrap(() => desktopApi.launchApp(id), { reload: false }),
    addWebsite: (payload) => wrap(() => desktopApi.addWebsite(payload)),
    updateWebsite: (payload) => wrap(() => desktopApi.updateWebsite(payload)),
    removeWebsite: (id) => wrap(() => desktopApi.removeWebsite(id)),
    openWebsite: (idOrUrl) => wrap(() => desktopApi.openWebsite(idOrUrl), { reload: false }),
    selectAndRegisterFolder: (payload) => wrap(() => desktopApi.selectAndRegisterFolder(payload)),
    updateFolder: (payload) => wrap(() => desktopApi.updateFolder(payload)),
    removeFolder: (id) => wrap(() => desktopApi.removeFolder(id)),
    openFolder: (id) => wrap(() => desktopApi.openFolder(id), { reload: false }),
    createQuickAction: (payload) => wrap(() => desktopApi.createQuickAction(payload)),
    updateQuickAction: (payload) => wrap(() => desktopApi.updateQuickAction(payload)),
    deleteQuickAction: (id) => wrap(() => desktopApi.deleteQuickAction(id)),
    executeQuickAction: (id) => wrap(() => desktopApi.executeQuickAction(id), { reload: false }),
    cancelQuickActionRun: (runId) =>
      wrap(() => desktopApi.cancelQuickActionRun(runId), { reload: false }),
    readClipboard,
    clearClipboardPreview,
    clearClipboardAiResult,
    writeClipboardResult,
    runClipboardAi,
    cancelClipboardAi,
  };
}
