import { useCallback, useEffect, useState } from 'react';

const INITIAL_CONNECTION = {
  status: 'connecting',
  model: 'qwen2.5:3b',
  modelAvailable: false,
  error: null,
  errorCode: null,
  lastCheckedAt: null,
};

function mergeMessagesPreservingConversions(prevMessages, mainMessages) {
  const conversions = prevMessages.filter((m) => m.role === 'conversion');
  if (conversions.length === 0) return mainMessages;
  return [...mainMessages, ...conversions].sort(
    (a, b) => (a.createdAt || 0) - (b.createdAt || 0)
  );
}

function appendUniqueFiles(existing, incoming) {
  const next = [...existing];
  for (const file of incoming) {
    const duplicate = next.some(
      (item) => item.name === file.name && item.size === file.size && item.type === file.type
    );
    if (!duplicate) {
      next.push(file);
    }
  }
  return next;
}

export function useAssistantChat() {
  const [connection, setConnection] = useState(INITIAL_CONNECTION);
  const [messages, setMessages] = useState([]);
  const [isGenerating, setIsGenerating] = useState(false);
  const [attachedFiles, setAttachedFiles] = useState([]);
  const [processingFileId, setProcessingFileId] = useState(null);
  const [isConverting, setIsConverting] = useState(false);
  const [attachmentNotice, setAttachmentNotice] = useState(null);

  const syncFromMain = useCallback(async () => {
    const ai = window.assistantAPI?.ai;
    if (!ai) return;
    try {
      const state = await ai.getState();
      if (state) {
        if (state.connection) setConnection(state.connection);
        if (Array.isArray(state.messages)) {
          setMessages((prev) => mergeMessagesPreservingConversions(prev, state.messages));
        }
        setIsGenerating(Boolean(state.isGenerating));
      }
    } catch (error) {
      console.error('[useAssistantChat] Failed to sync AI state:', error);
    }
  }, []);

  useEffect(() => {
    const ai = window.assistantAPI?.ai;
    const actionsApi = window.assistantAPI?.actions;
    if (!ai) return undefined;

    void syncFromMain();

    const unsubStatus = ai.onStatusChange((nextStatus) => {
      if (nextStatus) {
        setConnection(nextStatus);
      }
    });

    const unsubStage = ai.onProcessingStage(({ messageId, stage, activeFileId }) => {
      setProcessingFileId(activeFileId || null);
      if (!messageId) return;
      setMessages((prev) =>
        prev.map((msg) => (msg.id === messageId ? { ...msg, stage } : msg))
      );
    });

    const unsubChunk = ai.onStreamChunk(({ messageId, content }) => {
      setProcessingFileId(null);
      if (!messageId) return;
      setMessages((prev) =>
        prev.map((msg) =>
          msg.id === messageId
            ? { ...msg, content, streaming: true, stage: null, error: null }
            : msg
        )
      );
    });

    const memApi = window.assistantAPI?.memory;

    const unsubEnd = ai.onStreamEnd(({ messageId, ok, content, error, toolResult, action, memorySuggestion }) => {
      setIsGenerating(false);
      setProcessingFileId(null);
      if (!messageId) return;
      setMessages((prev) =>
        prev.map((msg) =>
          msg.id === messageId
            ? {
                ...msg,
                content: typeof content === 'string' ? content : msg.content,
                streaming: false,
                stage: null,
                toolResult: toolResult || msg.toolResult || null,
                action: action || msg.action || null,
                memorySuggestion: memorySuggestion || msg.memorySuggestion || null,
                error: ok ? null : error || 'Failed to complete response.',
              }
            : msg
        )
      );
    });

    const unsubMemorySuggestion = memApi?.onSuggestion
      ? memApi.onSuggestion(({ messageId, suggestion }) => {
          if (!messageId || !suggestion) return;
          setMessages((prev) =>
            prev.map((msg) =>
              msg.id === messageId ? { ...msg, memorySuggestion: suggestion } : msg
            )
          );
        })
      : () => {};

    const unsubActions = actionsApi
      ? actionsApi.onUpdated(({ action, messageId, content }) => {
          if (!action) return;
          setMessages((prev) =>
            prev.map((msg) => {
              const matches =
                msg.id === messageId || msg.action?.actionId === action.actionId;
              if (!matches) return msg;
              return {
                ...msg,
                action,
                content: typeof content === 'string' ? content : msg.content,
              };
            })
          );
        })
      : () => {};

    return () => {
      unsubStatus();
      unsubStage();
      unsubChunk();
      unsubEnd();
      unsubMemorySuggestion();
      unsubActions();
    };
  }, [syncFromMain]);

  const retryConnection = useCallback(async () => {
    const ai = window.assistantAPI?.ai;
    if (!ai) {
      return {
        status: 'disconnected',
        model: 'qwen2.5:3b',
        modelAvailable: false,
        error: 'Desktop bridge unavailable.',
      };
    }
    setConnection((prev) => ({ ...prev, status: 'connecting', error: null }));
    try {
      const status = await ai.checkConnection();
      if (status) setConnection(status);
      return status;
    } catch (error) {
      const fallback = {
        status: 'disconnected',
        model: 'qwen2.5:3b',
        modelAvailable: false,
        error: error?.message || 'Failed to check Ollama connection.',
      };
      setConnection(fallback);
      return fallback;
    }
  }, []);

  const sendMessage = useCallback(
    async (text) => {
      const ai = window.assistantAPI?.ai;
      if (!ai) {
        return { ok: false, error: 'Desktop bridge unavailable.' };
      }

      const trimmed = typeof text === 'string' ? text.trim() : '';
      if (!trimmed) {
        return { ok: false, error: 'Message cannot be empty.' };
      }

      setIsGenerating(true);
      try {
        const result = await ai.sendMessage(trimmed);
        if (!result?.ok) {
          setIsGenerating(false);
          return result || { ok: false, error: 'Could not send message.' };
        }

        setMessages((prev) => {
          const next = [...prev];
          if (result.userMessage && !next.some((m) => m.id === result.userMessage.id)) {
            next.push(result.userMessage);
          }
          if (
            result.assistantMessage &&
            !next.some((m) => m.id === result.assistantMessage.id)
          ) {
            next.push(result.assistantMessage);
          }
          return next;
        });

        void syncFromMain();
        return result;
      } catch (error) {
        setIsGenerating(false);
        return { ok: false, error: error?.message || 'Failed to send message.' };
      }
    },
    [syncFromMain]
  );

  const confirmAction = useCallback(
    async (actionId) => {
      const actionsApi = window.assistantAPI?.actions;
      if (!actionsApi) {
        return { ok: false, error: 'Actions bridge unavailable.' };
      }
      const res = await actionsApi.confirm(actionId);
      void syncFromMain();
      return res;
    },
    [syncFromMain]
  );

  const cancelAction = useCallback(
    async (actionId) => {
      const actionsApi = window.assistantAPI?.actions;
      if (!actionsApi) {
        return { ok: false, error: 'Actions bridge unavailable.' };
      }
      const res = await actionsApi.cancel(actionId);
      void syncFromMain();
      return res;
    },
    [syncFromMain]
  );

  const handleBatchRegistrationResult = useCallback((result) => {
    if (!result || result.canceled) {
      return result;
    }

    const accepted = Array.isArray(result.files)
      ? result.files
      : result.file
        ? [result.file]
        : [];
    const errors = Array.isArray(result.errors)
      ? result.errors
      : result.error
        ? [result.error]
        : [];

    if (accepted.length > 0) {
      setAttachedFiles((prev) => appendUniqueFiles(prev, accepted));
    }

    if (errors.length > 0) {
      setAttachmentNotice(errors.join(' '));
    } else {
      setAttachmentNotice(null);
    }

    return result;
  }, []);

  const attachDocuments = useCallback(async () => {
    const filesApi = window.assistantAPI?.files;
    if (!filesApi) {
      return { ok: false, error: 'File bridge unavailable.' };
    }
    const result = await filesApi.selectDocument();
    return handleBatchRegistrationResult(result);
  }, [handleBatchRegistrationResult]);

  const attachDroppedFiles = useCallback(
    async (fileList) => {
      const filesApi = window.assistantAPI?.files;
      if (!filesApi) {
        return { ok: false, error: 'File bridge unavailable.' };
      }
      const result = await filesApi.ingestDroppedFiles(fileList);
      return handleBatchRegistrationResult(result);
    },
    [handleBatchRegistrationResult]
  );

  const removeAttachment = useCallback(async (fileId) => {
    const filesApi = window.assistantAPI?.files;
    if (fileId && filesApi) {
      await filesApi.removeSelected(fileId);
    }
    setAttachedFiles((prev) => prev.filter((f) => f.id !== fileId));
    setAttachmentNotice(null);
  }, []);

  const clearAttachmentNotice = useCallback(() => {
    setAttachmentNotice(null);
  }, []);

  const runDocumentTask = useCallback(
    async (taskType, prompt = '') => {
      const ai = window.assistantAPI?.ai;
      if (!ai) {
        return { ok: false, error: 'Desktop bridge unavailable.' };
      }
      if (attachedFiles.length === 0) {
        return { ok: false, error: 'Please attach at least one document first.' };
      }

      setAttachmentNotice(null);
      setIsGenerating(true);
      try {
        const result = await ai.sendDocumentTask({
          fileIds: attachedFiles.map((f) => f.id),
          taskType,
          prompt,
        });

        if (!result?.ok) {
          setIsGenerating(false);
          return result || { ok: false, error: 'Could not process document.' };
        }

        setMessages((prev) => {
          const next = [...prev];
          if (result.userMessage && !next.some((m) => m.id === result.userMessage.id)) {
            next.push(result.userMessage);
          }
          if (
            result.assistantMessage &&
            !next.some((m) => m.id === result.assistantMessage.id)
          ) {
            next.push(result.assistantMessage);
          }
          return next;
        });

        void syncFromMain();
        return result;
      } catch (error) {
        setIsGenerating(false);
        return { ok: false, error: error?.message || 'Failed to process document.' };
      }
    },
    [attachedFiles, syncFromMain]
  );

  const convertAttachedDocument = useCallback(async (fileId, targetFormat) => {
    const filesApi = window.assistantAPI?.files;
    if (!filesApi) {
      return { ok: false, error: 'File bridge unavailable.' };
    }
    if (!fileId) {
      return { ok: false, error: 'Please attach a document first.' };
    }

    setIsConverting(true);
    try {
      const result = await filesApi.convertDocument(fileId, targetFormat);
      if (!result?.ok) {
        return result || { ok: false, error: 'Conversion failed.' };
      }

      const cardId = `conv-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setMessages((prev) => [
        ...prev,
        {
          id: cardId,
          role: 'conversion',
          createdAt: Date.now(),
          generated: result.generated,
          savedFileName: null,
          saveError: null,
          saving: false,
        },
      ]);

      return result;
    } catch (error) {
      return { ok: false, error: error?.message || 'Document conversion failed.' };
    } finally {
      setIsConverting(false);
    }
  }, []);

  const saveGeneratedFile = useCallback(async (cardId, generatedId) => {
    const filesApi = window.assistantAPI?.files;
    if (!filesApi) {
      return { ok: false, error: 'File bridge unavailable.' };
    }

    setMessages((prev) =>
      prev.map((m) =>
        m.id === cardId ? { ...m, saving: true, saveError: null } : m
      )
    );

    try {
      const result = await filesApi.saveGenerated(generatedId);
      setMessages((prev) =>
        prev.map((m) => {
          if (m.id !== cardId) return m;
          if (result?.ok) {
            return {
              ...m,
              saving: false,
              savedFileName: result.fileName,
              saveError: null,
            };
          }
          if (result?.canceled) {
            return { ...m, saving: false };
          }
          return {
            ...m,
            saving: false,
            saveError: result?.error || 'Could not save file.',
          };
        })
      );
      return result;
    } catch (error) {
      const errMsg = error?.message || 'Could not save file.';
      setMessages((prev) =>
        prev.map((m) =>
          m.id === cardId ? { ...m, saving: false, saveError: errMsg } : m
        )
      );
      return { ok: false, error: errMsg };
    }
  }, []);

  const stopGeneration = useCallback(async () => {
    const ai = window.assistantAPI?.ai;
    if (!ai) return;
    await ai.abort();
  }, []);

  const clearConversation = useCallback(async () => {
    const ai = window.assistantAPI?.ai;
    if (!ai) return;
    const state = await ai.clearConversation();
    if (state) {
      if (state.connection) setConnection(state.connection);
      setMessages(Array.isArray(state.messages) ? state.messages : []);
      setIsGenerating(Boolean(state.isGenerating));
    } else {
      setMessages([]);
      setIsGenerating(false);
    }
  }, []);

  const saveMemorySuggestion = useCallback(async (messageId, payload) => {
    const mem = window.assistantAPI?.memory;
    if (!mem?.saveSuggestion) return { ok: false, error: 'Memory API unavailable.' };
    const res = await mem.saveSuggestion(payload);
    if (res?.ok) {
      setMessages((prev) =>
        prev.map((msg) =>
          msg.id === messageId && msg.memorySuggestion
            ? {
                ...msg,
                memorySuggestion: {
                  ...msg.memorySuggestion,
                  status: 'saved',
                  savedContent: res.memory?.content || payload.content,
                  savedCategory: res.memory?.category || payload.category,
                },
              }
            : msg
        )
      );
    }
    return res;
  }, []);

  const dismissMemorySuggestion = useCallback(async (messageId, suggestion) => {
    const mem = window.assistantAPI?.memory;
    if (mem?.dismissSuggestion && suggestion) {
      await mem.dismissSuggestion(suggestion);
    }
    setMessages((prev) =>
      prev.map((msg) =>
        msg.id === messageId && msg.memorySuggestion
          ? {
              ...msg,
              memorySuggestion: { ...msg.memorySuggestion, status: 'dismissed' },
            }
          : msg
      )
    );
  }, []);

  return {
    connection,
    messages,
    isGenerating,
    attachedFiles,
    processingFileId,
    isConverting,
    attachmentNotice,
    retryConnection,
    sendMessage,
    confirmAction,
    cancelAction,
    saveMemorySuggestion,
    dismissMemorySuggestion,
    attachDocuments,
    attachDroppedFiles,
    removeAttachment,
    clearAttachmentNotice,
    runDocumentTask,
    convertAttachedDocument,
    saveGeneratedFile,
    stopGeneration,
    clearConversation,
  };
}
