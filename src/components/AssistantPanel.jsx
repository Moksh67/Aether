import { useEffect, useRef, useState } from 'react';
import { useWindowDrag } from '../hooks/useWindowDrag.js';
import { formatShortcutDisplay, ShortcutSettings } from './ShortcutSettings.jsx';
import { ActionCard } from './ActionCard.jsx';
import { TasksView } from './TasksView.jsx';
import { RemindersView } from './RemindersView.jsx';
import { NotesView } from './NotesView.jsx';
import { DesktopToolsView } from './DesktopToolsView.jsx';
import { MusicView } from './MusicView.jsx';
import { MiniPlayerBar } from './MiniPlayerBar.jsx';
import { MemoryView } from './MemoryView.jsx';
import { MemorySuggestionCard } from './MemorySuggestionCard.jsx';
import { TranscriptionPreview } from './TranscriptionPreview.jsx';
import { DailyBriefing } from './DailyBriefing.jsx';
import { useDailyBriefing } from '../hooks/useDailyBriefing.js';
import { SelectedTextAssistant } from './SelectedTextAssistant.jsx';

const STARTER_PROMPTS = [
  'Summarize how to stay focused in 3 bullet points',
  'Draft a concise, polite status update message',
  'Explain what local LLMs are in two sentences',
];

const DOC_AI_ACTIONS = [
  { id: 'summarize', label: 'Summarize' },
  { id: 'key_points', label: 'Key Points' },
  { id: 'explain', label: 'Explain' },
  { id: 'notes', label: 'Notes' },
];

function formatBytes(bytes) {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes)) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function getStatusBadgeConfig(status) {
  switch (status) {
    case 'connected':
      return {
        label: 'Connected',
        dotClass: 'bg-emerald-400 shadow-[0_0_6px_#34d399]',
        textClass: 'text-emerald-300',
      };
    case 'connecting':
      return {
        label: 'Connecting',
        dotClass: 'bg-cyan-400 animate-pulse shadow-[0_0_6px_#22d3ee]',
        textClass: 'text-cyan-300',
      };
    default:
      return {
        label: 'Disconnected',
        dotClass: 'bg-rose-400 shadow-[0_0_6px_#fb7185]',
        textClass: 'text-rose-300',
      };
  }
}

function hasDraggedFiles(event) {
  const types = event.dataTransfer?.types;
  if (!types) return false;
  return Array.from(types).includes('Files');
}

function FileTypeBadgeIcon({ type }) {
  const palette =
    type === 'pdf'
      ? 'bg-rose-500/15 border-rose-400/30 text-rose-300'
      : type === 'docx'
        ? 'bg-cyan-500/15 border-cyan-400/30 text-cyan-300'
        : 'bg-violet-500/15 border-violet-400/30 text-violet-300';

  return (
    <div
      className={`w-7 h-7 rounded-lg border flex flex-col items-center justify-center shrink-0 ${palette}`}
      aria-hidden="true"
    >
      <svg viewBox="0 0 20 20" className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="1.6">
        <path strokeLinecap="round" strokeLinejoin="round" d="M6 2.5h5.5L15 6v11.5H6a1.5 1.5 0 01-1.5-1.5V4A1.5 1.5 0 016 2.5z" />
        <path strokeLinecap="round" strokeLinejoin="round" d="M11 2.5V6h3.5" />
      </svg>
    </div>
  );
}

export function AssistantPanel({
  appState,
  chat,
  productivity,
  desktop,
  music,
  memory,
  activeTab,
  onTabChange,
  onComposerFocusChange,
  voiceRecorder,
  transcription,
  pushToTalkShortcut,
  onPushToTalkShortcutChange,
  selectedTextRequest,
  onCloseSelectedText,
  onSaveSelectedTextShortcut,
  onResetSelectedTextShortcut,
  onCollapse,
  onSaveShortcut,
  onResetShortcut,
  onResetPosition,
}) {
  const [showSettings, setShowSettings] = useState(false);
  const [draftInput, setDraftInput] = useState('');
  const [composerError, setComposerError] = useState(null);
  const [isDragOverPanel, setIsDragOverPanel] = useState(false);

  const dragCounterRef = useRef(0);
  const messagesEndRef = useRef(null);
  const textareaRef = useRef(null);
  const micPointerHeldRef = useRef(false);
  const micKeyHeldRef = useRef(false);
  const { isDragging, dragHandlers } = useWindowDrag();

  const shortcut = appState?.shortcut;
  const shortcutDisplay = formatShortcutDisplay(shortcut?.accelerator);
  const shortcutOk = Boolean(shortcut?.registered);

  const {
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
  } = chat;

  const dailyBriefing = useDailyBriefing({
    enabled:
      Boolean(appState?.expanded) &&
      !appState?.isCollapsing &&
      activeTab === 'chat' &&
      messages.length === 0,
  });

  const statusUi = getStatusBadgeConfig(connection?.status);
  const isDisconnected = connection?.status === 'disconnected';
  const isConnecting = connection?.status === 'connecting';
  const voiceStatus = voiceRecorder?.status || 'idle';
  const transcriptionBusy =
    transcription?.status === 'transcribing' || transcription?.status === 'review';
  const selectedTextVisible = Boolean(
    selectedTextRequest &&
      appState?.expanded &&
      !appState?.isCollapsing &&
      activeTab === 'chat'
  );

  function handleMicPointerDown(event) {
    if (
      event.button !== 0 ||
      !event.isPrimary ||
      voiceStatus !== 'idle' ||
      transcriptionBusy
    ) {
      return;
    }
    event.preventDefault();
    micPointerHeldRef.current = true;
    event.currentTarget.setPointerCapture(event.pointerId);
    void voiceRecorder?.start();
  }

  function handleMicPointerUp(event) {
    if (!micPointerHeldRef.current) return;
    event.preventDefault();
    micPointerHeldRef.current = false;
    voiceRecorder?.stop();
  }

  function handleMicPointerCancel() {
    if (!micPointerHeldRef.current) return;
    micPointerHeldRef.current = false;
    voiceRecorder?.cancel();
  }

  function handleMicKeyDown(event) {
    if (
      ![' ', 'Enter'].includes(event.key) ||
      event.repeat ||
      voiceStatus !== 'idle' ||
      transcriptionBusy
    ) {
      return;
    }
    event.preventDefault();
    micKeyHeldRef.current = true;
    void voiceRecorder?.start();
  }

  function handleMicKeyUp(event) {
    if (!micKeyHeldRef.current || ![' ', 'Enter'].includes(event.key)) return;
    event.preventDefault();
    micKeyHeldRef.current = false;
    voiceRecorder?.stop();
  }

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'auto', block: 'end' });
  }, [messages, isGenerating, isConverting]);

  useEffect(() => {
    if (!selectedTextRequest) return;
    setShowSettings(false);
    if (import.meta.env.DEV) {
      console.info('[SelectedTextAssistant] Panel visibility state.', {
        requestId: selectedTextRequest.requestId,
        visible: selectedTextVisible,
        activeTab,
        expanded: appState?.expanded === true,
        isCollapsing: appState?.isCollapsing === true,
      });
    }
  }, [
    selectedTextRequest?.requestId,
    selectedTextVisible,
    activeTab,
    appState?.expanded,
    appState?.isCollapsing,
  ]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 88)}px`;
  }, [draftInput]);

  function handlePanelDragEnter(event) {
    if (!hasDraggedFiles(event)) return;
    event.preventDefault();
    event.stopPropagation();
    dragCounterRef.current += 1;
    setIsDragOverPanel(true);
  }

  function handlePanelDragOver(event) {
    if (!hasDraggedFiles(event)) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = 'copy';
    }
    if (!isDragOverPanel) {
      setIsDragOverPanel(true);
    }
  }

  function handlePanelDragLeave(event) {
    if (!hasDraggedFiles(event)) return;
    event.preventDefault();
    event.stopPropagation();
    dragCounterRef.current = Math.max(0, dragCounterRef.current - 1);
    if (dragCounterRef.current === 0) {
      setIsDragOverPanel(false);
    }
  }

  async function handlePanelDrop(event) {
    event.preventDefault();
    event.stopPropagation();
    dragCounterRef.current = 0;
    setIsDragOverPanel(false);

    if (isGenerating || isConverting) {
      setComposerError('Please wait for the current operation to finish before dropping files.');
      return;
    }

    const dropped = event.dataTransfer?.files ? Array.from(event.dataTransfer.files) : [];
    if (dropped.length === 0) return;

    setComposerError(null);
    const result = await attachDroppedFiles(dropped);
    if (result && !result.ok && result.error && (!result.files || result.files.length === 0)) {
      setComposerError(result.error);
    }
  }

  async function submitPrompt(rawText) {
    const trimmed = rawText.trim();
    if (!trimmed || isGenerating) return;

    setComposerError(null);
    clearAttachmentNotice?.();
    setDraftInput('');

    const result =
      attachedFiles.length > 0
        ? await runDocumentTask('custom', trimmed)
        : await sendMessage(trimmed);

    if (!result?.ok) {
      setComposerError(result?.error || 'Could not send message.');
      setDraftInput(trimmed);
    }
  }

  async function handleAttachClick() {
    if (isGenerating || isConverting) return;
    setComposerError(null);
    const result = await attachDocuments();
    if (result && !result.ok && !result.canceled && (!result.files || result.files.length === 0)) {
      setComposerError(result.error || 'Could not attach document.');
    }
  }

  async function handleDocQuickAction(actionId) {
    if (attachedFiles.length === 0 || isGenerating || isConverting) return;
    setComposerError(null);
    const result = await runDocumentTask(actionId, draftInput.trim());
    if (result?.ok) {
      setDraftInput('');
    } else {
      setComposerError(result?.error || 'Could not process document.');
    }
  }

  async function handleConvert(fileId, targetFormat) {
    if (!fileId || isGenerating || isConverting) return;
    setComposerError(null);
    const result = await convertAttachedDocument(fileId, targetFormat);
    if (!result?.ok) {
      setComposerError(result?.error || 'Document conversion failed.');
    }
  }

  function handleFormSubmit(e) {
    e.preventDefault();
    void submitPrompt(draftInput);
  }

  async function handleOpenTranscriptionSetup() {
    try {
      const result = await window.assistantAPI?.transcription?.openSetupFolder();
      if (!result?.ok) {
        setComposerError(result?.error || 'Could not open the Whisper setup folder.');
      }
    } catch (error) {
      setComposerError(error?.message || 'Could not open the Whisper setup folder.');
    }
  }

  function handleKeyDown(e) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void submitPrompt(draftInput);
    }
  }

  const activeErrorBanner = composerError || attachmentNotice;

  return (
    <div
      onDragEnter={handlePanelDragEnter}
      onDragOver={handlePanelDragOver}
      onDragLeave={handlePanelDragLeave}
      onDrop={(e) => void handlePanelDrop(e)}
      className="w-[392px] h-[552px] rounded-2xl flex flex-col overflow-hidden border border-white/[0.11] text-slate-100 relative"
      style={{
        background:
          'linear-gradient(170deg, rgba(17, 20, 30, 0.97) 0%, rgba(11, 14, 21, 0.985) 55%, rgba(8, 10, 16, 0.995) 100%)',
        boxShadow:
          '0 18px 42px rgba(0, 0, 0, 0.72), 0 0 0 1px rgba(139, 92, 246, 0.16), 0 0 24px rgba(34, 211, 238, 0.09)',
      }}
    >
      {/* Top gradient accent hairline */}
      <div
        className="h-[2px] w-full shrink-0"
        style={{
          background:
            'linear-gradient(90deg, rgba(139, 92, 246, 0.9) 0%, rgba(34, 211, 238, 0.95) 55%, rgba(139, 92, 246, 0.25) 100%)',
        }}
      />

      {/* Full-panel drag & drop overlay */}
      {isDragOverPanel && (
        <div
          data-testid="panel-drop-overlay"
          className="drop-overlay-enter absolute inset-0 z-40 rounded-2xl p-3 bg-[#090c14]/88 flex items-center justify-center pointer-events-none"
        >
          <div
            className="w-full h-full rounded-xl border-2 border-dashed border-cyan-400/80 flex flex-col items-center justify-center text-center px-6"
            style={{
              background:
                'radial-gradient(circle at 50% 45%, rgba(34, 211, 238, 0.14), rgba(139, 92, 246, 0.12) 48%, rgba(9, 12, 20, 0.75) 100%)',
              boxShadow:
                'inset 0 0 26px rgba(34, 211, 238, 0.18), 0 0 24px rgba(139, 92, 246, 0.24)',
            }}
          >
            <div className="w-12 h-12 rounded-2xl mb-3 flex items-center justify-center bg-gradient-to-br from-violet-500/25 to-cyan-500/25 border border-cyan-300/40 text-cyan-200">
              <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none" stroke="currentColor" strokeWidth="1.8">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 16V4m0 0l-4 4m4-4l4 4M4 17v1.5A1.5 1.5 0 005.5 20h13a1.5 1.5 0 001.5-1.5V17" />
              </svg>
            </div>
            <p className="text-[14px] font-semibold tracking-tight text-white">
              Drop files to attach
            </p>
            <p className="mt-1 text-[11.5px] text-slate-300">
              PDF, DOCX, or TXT • up to 20 MB each
            </p>
          </div>
        </div>
      )}

      {/* Draggable header */}
      <header
        {...dragHandlers}
        style={{ cursor: isDragging ? 'grabbing' : 'grab' }}
        className="px-4 py-2.5 flex items-center justify-between border-b border-white/[0.07] bg-white/[0.02] shrink-0"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className="w-7 h-7 rounded-full flex items-center justify-center shrink-0 border border-white/15"
            style={{
              background:
                'radial-gradient(circle at 30% 30%, rgba(34, 211, 238, 0.36), rgba(139, 92, 246, 0.28) 60%, rgba(11, 14, 22, 0.95) 100%)',
            }}
          >
            <span className="w-2 h-2 rounded-full bg-cyan-300 shadow-[0_0_8px_#22d3ee]" />
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h1 className="text-[13.5px] font-semibold tracking-tight text-white truncate">
                Aether
              </h1>
              <span
                title={`Ollama model: ${connection?.model || 'qwen2.5:3b'}`}
                className="inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-white/[0.05] border border-white/10"
              >
                <span className={`inline-block w-1.5 h-1.5 rounded-full ${statusUi.dotClass}`} />
                <span className={statusUi.textClass}>{statusUi.label}</span>
              </span>
            </div>
            <p className="text-[10.5px] text-slate-400 flex items-center gap-1.5 truncate">
              <span
                className={`inline-block w-1.5 h-1.5 rounded-full ${
                  appState?.alwaysOnTop !== false ? 'bg-emerald-400/80' : 'bg-amber-400'
                }`}
              />
              <span className="truncate">
                {connection?.model || 'qwen2.5:3b'} • Floating companion
              </span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0" data-no-drag="true">
          <button
            type="button"
            onClick={() => {
              voiceRecorder?.cancel();
              setShowSettings((prev) => !prev);
            }}
            title="Configure global keyboard shortcut"
            className={`p-1.5 rounded-lg border transition-all duration-150 active:scale-95 cursor-pointer ${
              showSettings
                ? 'bg-violet-500/20 border-violet-400/40 text-violet-200'
                : 'bg-transparent border-transparent text-slate-400 hover:text-slate-100 hover:bg-white/[0.06]'
            }`}
            aria-label="Configure shortcut"
          >
            <svg viewBox="0 0 20 20" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.6">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M10 12.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5z"
              />
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M16.2 12.2a1.3 1.3 0 00.26 1.43l.05.05a1.58 1.58 0 11-2.23 2.23l-.05-.05a1.3 1.3 0 00-1.43-.26 1.3 1.3 0 00-.79 1.19v.14a1.58 1.58 0 11-3.16 0v-.07a1.3 1.3 0 00-.85-1.19 1.3 1.3 0 00-1.43.26l-.05.05a1.58 1.58 0 11-2.23-2.23l.05-.05a1.3 1.3 0 00.26-1.43 1.3 1.3 0 00-1.19-.79H3.4a1.58 1.58 0 110-3.16h.07a1.3 1.3 0 001.19-.85 1.3 1.3 0 00-.26-1.43l-.05-.05a1.58 1.58 0 112.23-2.23l.05.05a1.3 1.3 0 001.43.26h.06a1.3 1.3 0 00.79-1.19V3.4a1.58 1.58 0 113.16 0v.07a1.3 1.3 0 00.79 1.19 1.3 1.3 0 001.43-.26l.05-.05a1.58 1.58 0 112.23 2.23l-.05.05a1.3 1.3 0 00-.26 1.43v.06a1.3 1.3 0 001.19.79h.14a1.58 1.58 0 110 3.16h-.07a1.3 1.3 0 00-1.19.79z"
              />
            </svg>
          </button>

          <button
            type="button"
            onClick={onResetPosition}
            title="Snap back to default corner"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-white/[0.06] transition-all duration-150 active:scale-95 cursor-pointer"
            aria-label="Reset position"
          >
            <svg viewBox="0 0 20 20" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.6">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M4 9V4h5M16 11v5h-5M4.5 4.5L8.5 8.5M15.5 15.5l-4-4"
              />
            </svg>
          </button>

          <button
            type="button"
            onClick={onCollapse}
            title="Collapse to floating orb"
            className="p-1.5 rounded-lg text-slate-400 hover:text-cyan-300 hover:bg-cyan-500/10 transition-all duration-150 active:scale-95 cursor-pointer"
            aria-label="Collapse to orb"
          >
            <svg viewBox="0 0 20 20" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.75">
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 6l8 8M14 6l-8 8" />
            </svg>
          </button>
        </div>
      </header>

      {/* Utility status bar */}
      <div className="px-4 py-1.5 border-b border-white/[0.06] bg-[#0c0f17]/80 flex items-center justify-between gap-2 text-[11px] shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`inline-block w-1.5 h-1.5 rounded-full shrink-0 ${
              shortcutOk ? 'bg-cyan-400 shadow-[0_0_6px_#22d3ee]' : 'bg-rose-400'
            }`}
          />
          <button
            type="button"
            onClick={() => {
              voiceRecorder?.cancel();
              setShowSettings((prev) => !prev);
            }}
            title={shortcutOk ? 'Click to change global shortcut' : shortcut?.error || 'Hotkey unavailable'}
            className="font-mono text-[10px] text-slate-300 hover:text-cyan-300 transition-colors cursor-pointer truncate"
          >
            {shortcutDisplay}
          </button>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {isDisconnected && (
            <button
              type="button"
              onClick={() => void retryConnection()}
              disabled={isConnecting}
              className="px-2 py-0.5 rounded-md bg-rose-500/15 border border-rose-400/30 text-rose-200 hover:bg-rose-500/25 text-[10.5px] font-medium transition-all duration-150 active:scale-95 cursor-pointer disabled:opacity-50"
            >
              Retry Connection
            </button>
          )}
          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => void clearConversation()}
              title="Clear conversation history"
              className="px-2 py-0.5 rounded-md bg-white/[0.05] border border-white/10 text-slate-300 hover:text-white hover:border-violet-400/40 text-[10.5px] transition-all duration-150 active:scale-95 cursor-pointer"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      {appState?.selectedTextShortcut?.error && (
        <div
          role="alert"
          className="flex items-center justify-between gap-2 border-b border-amber-300/15 bg-amber-950/25 px-3 py-1.5 text-[10px] text-amber-100"
        >
          <span className="min-w-0 truncate">
            Selected Text shortcut: {appState.selectedTextShortcut.error}
          </span>
          <button
            type="button"
            onClick={() => setShowSettings(true)}
            className="shrink-0 text-cyan-200 hover:text-cyan-100"
          >
            Settings
          </button>
        </div>
      )}

      {/* Navigation tabs: Chat, Tasks, Remind, Notes, Tools, Music, Memory */}
      <nav
        aria-label="Workspace sections"
        className="px-2 py-1.5 border-b border-white/[0.06] bg-[#0b0e16]/90 grid grid-cols-7 gap-0.5 shrink-0"
      >
        {[
          { id: 'chat', label: 'Chat', count: null },
          {
            id: 'tasks',
            label: 'Tasks',
            count: productivity?.dashboard?.overview?.pendingTasks || 0,
          },
          {
            id: 'reminders',
            label: 'Remind',
            count:
              (productivity?.dashboard?.overview?.upcomingReminders || 0) +
              (productivity?.dashboard?.overview?.overdueReminders || 0),
          },
          {
            id: 'notes',
            label: 'Notes',
            count: productivity?.dashboard?.notes?.length || 0,
          },
          {
            id: 'tools',
            label: 'Tools',
            count: null,
          },
          {
            id: 'music',
            label: 'Music',
            count: music?.playback?.status === 'playing' ? 1 : 0,
          },
          {
            id: 'memory',
            label: 'Memory',
            count: memory?.overview?.totalCount || 0,
          },
        ].map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onTabChange?.(tab.id)}
              className={`px-0.5 py-1 rounded-lg text-[10px] font-medium flex items-center justify-center gap-0.5 transition-all duration-150 cursor-pointer min-w-0 ${
                isActive
                  ? 'bg-gradient-to-r from-violet-600/35 to-cyan-500/30 border border-cyan-400/40 text-white'
                  : 'bg-transparent border border-transparent text-slate-400 hover:text-slate-200 hover:bg-white/[0.04]'
              }`}
            >
              <span className="truncate">{tab.label}</span>
              {tab.count > 0 && (
                <span
                  className={`px-1 rounded-full text-[8px] shrink-0 ${
                    isActive
                      ? 'bg-cyan-400/25 text-cyan-200'
                      : 'bg-white/[0.07] text-slate-300'
                  }`}
                >
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {showSettings && (
        <ShortcutSettings
          shortcut={shortcut}
          pushToTalkShortcut={pushToTalkShortcut}
          selectedTextShortcut={appState?.selectedTextShortcut}
          onSave={onSaveShortcut}
          onReset={onResetShortcut}
          onPushToTalkShortcutChange={onPushToTalkShortcutChange}
          onSaveSelectedTextShortcut={onSaveSelectedTextShortcut}
          onResetSelectedTextShortcut={onResetSelectedTextShortcut}
          onClose={() => setShowSettings(false)}
        />
      )}

      {activeTab === 'tasks' && (
        <TasksView productivity={productivity} onNavigateTab={onTabChange} />
      )}

      {activeTab === 'reminders' && <RemindersView productivity={productivity} />}

      {activeTab === 'notes' && <NotesView productivity={productivity} />}

      {activeTab === 'tools' && <DesktopToolsView desktop={desktop} music={music} />}

      {activeTab === 'music' && <MusicView music={music} />}

      {activeTab === 'memory' && <MemoryView memory={memory} />}

      {activeTab === 'chat' && (
        <>
          {/* Connection error banner */}
          {isDisconnected && connection?.error && (
            <div
              role="alert"
              className="mx-3.5 mt-2.5 rounded-xl border border-rose-500/30 bg-rose-950/35 px-3 py-2 text-[11.5px] text-rose-200 flex items-start justify-between gap-2.5 shrink-0"
            >
              <p className="leading-snug flex-1 select-text">{connection.error}</p>
              <button
                type="button"
                onClick={() => void retryConnection()}
                disabled={isConnecting}
                className="shrink-0 px-2 py-1 rounded-lg bg-rose-500/20 border border-rose-400/40 text-[10.5px] font-medium text-rose-100 hover:bg-rose-500/30 transition-all duration-150 active:scale-95 cursor-pointer disabled:opacity-50"
              >
                {isConnecting ? 'Checking…' : 'Retry'}
              </button>
            </div>
          )}

      {/* Conversation area */}
      {selectedTextRequest ? (
        <SelectedTextAssistant
          request={selectedTextRequest}
          desktop={desktop}
          onClose={onCloseSelectedText}
        />
      ) : (
      <div className="flex-1 overflow-y-auto panel-scrollbar px-4 py-3.5">
        {messages.length === 0 ? (
          <div className="min-h-full flex flex-col items-center justify-start text-center px-2.5 py-2">
            <DailyBriefing
              briefing={dailyBriefing.briefing}
              loading={dailyBriefing.loading}
              error={dailyBriefing.error}
              onRefresh={dailyBriefing.refresh}
              onOpenTasks={() => onTabChange?.('tasks')}
              onOpenReminders={() => onTabChange?.('reminders')}
              onCompleteTask={(id) => productivity?.completeTask?.(id)}
            />
            <div
              className="mt-4 w-11 h-11 rounded-2xl flex items-center justify-center mb-3 border border-white/15"
              style={{
                background:
                  'radial-gradient(circle at 30% 25%, rgba(34, 211, 238, 0.28), rgba(139, 92, 246, 0.24) 60%, rgba(14, 17, 26, 0.95) 100%)',
                boxShadow: '0 0 20px rgba(139, 92, 246, 0.2)',
              }}
            >
              <svg viewBox="0 0 24 24" className="w-5 h-5 text-cyan-300" fill="none" stroke="currentColor" strokeWidth="1.75">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M12 3l1.9 5.3L19.2 10.2l-5.3 1.9L12 17.4l-1.9-5.3L4.8 10.2l5.3-1.9L12 3z"
                />
              </svg>
            </div>
            <h2 className="text-[14px] font-semibold tracking-tight text-white">
              Ready when you are
            </h2>
            <p className="mt-1 text-[11.5px] text-slate-400 leading-relaxed max-w-[275px]">
              Chat locally with <span className="text-cyan-300 font-medium">Qwen 2.5 3B</span> or drop <span className="text-violet-300 font-medium">PDF, DOCX, or TXT</span> files anywhere here.
            </p>

            <div className="mt-4 w-full space-y-1.5">
              {STARTER_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  disabled={isGenerating}
                  onClick={() => void submitPrompt(prompt)}
                  className="w-full text-left rounded-xl border border-white/[0.08] bg-[#131723]/85 hover:bg-[#191f30] hover:border-cyan-400/35 px-3 py-2 text-[11.5px] text-slate-200 transition-all duration-150 active:scale-[0.99] cursor-pointer disabled:opacity-50"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-2.5">
            {messages.map((msg) => {
              if (msg.role === 'conversion') {
                const gen = msg.generated;
                return (
                  <div key={msg.id} className="message-enter flex justify-start">
                    <div className="w-full max-w-[92%] rounded-2xl px-3.5 py-2.5 bg-[#141825] border border-cyan-400/25 shadow-sm">
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-300 text-[9.5px] font-semibold uppercase tracking-wide">
                              {gen.ext}
                            </span>
                            <span className="text-[12px] font-medium text-slate-100 truncate">
                              {gen.fileName}
                            </span>
                          </div>
                          <p className="text-[10.5px] text-slate-400 mt-0.5 truncate">
                            Converted from {gen.sourceName} • {formatBytes(gen.size)}
                          </p>
                        </div>

                        <button
                          type="button"
                          disabled={msg.saving}
                          onClick={() => void saveGeneratedFile(msg.id, gen.id)}
                          aria-label="Save converted file"
                          className="shrink-0 px-2.5 py-1.5 rounded-lg bg-gradient-to-r from-violet-600 to-cyan-500 text-white text-[11px] font-medium hover:brightness-110 transition-all duration-150 active:scale-95 cursor-pointer disabled:opacity-50"
                        >
                          {msg.saving ? 'Saving…' : msg.savedFileName ? 'Save Again' : 'Save File'}
                        </button>
                      </div>

                      {msg.savedFileName && (
                        <p className="mt-1.5 text-[11px] text-emerald-400">
                          Saved as {msg.savedFileName}
                        </p>
                      )}
                      {msg.saveError && (
                        <p className="mt-1.5 text-[11px] text-rose-400">{msg.saveError}</p>
                      )}
                    </div>
                  </div>
                );
              }

              const isUser = msg.role === 'user';
              const isWaitingFirstToken = Boolean(msg.streaming && !msg.content);
              const msgAttachments = Array.isArray(msg.attachments)
                ? msg.attachments
                : msg.attachment
                  ? [msg.attachment]
                  : [];

              return (
                <div
                  key={msg.id}
                  className={`message-enter flex ${isUser ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-[12.5px] leading-relaxed select-text whitespace-pre-wrap break-words ${
                      isUser
                        ? 'bg-gradient-to-br from-violet-600/90 via-indigo-600/85 to-cyan-600/80 text-white border border-white/15 shadow-sm'
                        : msg.error
                          ? 'bg-rose-950/35 text-rose-100 border border-rose-500/35'
                          : 'bg-[#141824] text-slate-200 border border-white/[0.08]'
                    }`}
                  >
                    {isUser && msgAttachments.length > 0 && (
                      <div className="mb-1.5 flex flex-wrap gap-1">
                        {msgAttachments.map((att) => (
                          <span
                            key={att.id || att.name}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-black/25 border border-white/15 text-[10px] text-cyan-100 max-w-full"
                          >
                            <span className="uppercase font-semibold text-[9px] text-cyan-200">
                              {att.type}
                            </span>
                            <span className="truncate max-w-[170px]">{att.name}</span>
                          </span>
                        ))}
                      </div>
                    )}

                    {!isUser && msg.toolResult && (
                      <div className="mb-1.5 inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-cyan-500/10 border border-cyan-400/25 text-[10px] text-cyan-200">
                        <span
                          className={`inline-block w-1.5 h-1.5 rounded-full ${
                            msg.toolResult.ok ? 'bg-emerald-400' : 'bg-rose-400'
                          }`}
                        />
                        <span>{msg.toolResult.toolName}</span>
                      </div>
                    )}

                    {isWaitingFirstToken ? (
                      <div className="flex items-center gap-1.5 py-0.5 text-slate-400" aria-label="Generating response">
                        <span className="w-1.5 h-1.5 rounded-full bg-violet-400 typing-dot-1" />
                        <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 typing-dot-2" />
                        <span className="w-1.5 h-1.5 rounded-full bg-violet-300 typing-dot-3" />
                        <span className="text-[11px] ml-1 text-slate-300">
                          {msg.stage || 'Thinking…'}
                        </span>
                      </div>
                    ) : (
                      <>
                        {msg.content}
                        {msg.streaming && (
                          <span className="inline-block w-1.5 h-3.5 ml-0.5 align-middle bg-cyan-400/90 animate-pulse rounded-xs" />
                        )}
                      </>
                    )}

                    {!isUser && msg.action && (
                      <ActionCard
                        action={msg.action}
                        onConfirm={confirmAction}
                        onCancel={cancelAction}
                      />
                    )}

                    {!isUser && msg.memorySuggestion && (
                      <MemorySuggestionCard
                        suggestion={msg.memorySuggestion}
                        onSave={(editedPayload) => saveMemorySuggestion(msg.id, editedPayload)}
                        onDismiss={() => dismissMemorySuggestion(msg.id, msg.memorySuggestion)}
                      />
                    )}

                    {msg.error && (
                      <div className={`${msg.content ? 'mt-2 pt-2 border-t border-rose-400/20' : ''} text-[11.5px] text-rose-200`}>
                        {msg.error}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
            <div ref={messagesEndRef} />
          </div>
        )}
      </div>
      )}

      {/* Footer composer + multi-attachment cards */}
      <form
        onSubmit={handleFormSubmit}
        className="p-3 border-t border-white/[0.07] bg-[#0a0d14]/95 shrink-0 space-y-2"
      >
        {voiceStatus !== 'idle' && (
          <div
            role="status"
            aria-live="polite"
            className="flex items-center justify-between gap-2 rounded-lg border border-rose-400/25 bg-rose-950/25 px-2.5 py-1.5 text-[11px] text-rose-100"
          >
            <span className="flex items-center gap-2">
              <span
                className={`w-2 h-2 rounded-full ${
                  voiceStatus === 'recording'
                    ? 'voice-recording-pulse bg-rose-400'
                    : 'bg-amber-300'
                }`}
              />
              {voiceStatus === 'recording'
                ? 'Recording — release to stop'
                : voiceStatus === 'requesting'
                  ? 'Waiting for microphone permission…'
                  : voiceStatus === 'stopping'
                    ? 'Stopping microphone…'
                    : 'Microphone ready'}
            </span>
            <button
              type="button"
              onClick={() => voiceRecorder?.cancel()}
              className="rounded-md px-2 py-0.5 text-rose-200 hover:bg-rose-400/15 hover:text-white cursor-pointer"
            >
              Cancel
            </button>
          </div>
        )}

        <TranscriptionPreview
          state={transcription}
          onTextChange={transcription?.updateText}
          onSend={() => void transcription?.send(submitPrompt)}
          onDiscard={() => void transcription?.discard()}
          onOpenSetup={() => void handleOpenTranscriptionSetup()}
          isGenerating={isGenerating}
        />

        {voiceRecorder?.error && (
          <p role="alert" className="rounded-lg border border-rose-500/25 bg-rose-950/20 px-2.5 py-1.5 text-[11px] text-rose-200">
            {voiceRecorder.error}
          </p>
        )}

        {activeErrorBanner && (
          <div
            role="alert"
            className="flex items-start justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-rose-950/40 border border-rose-500/30 text-[11px] text-rose-300 leading-snug"
          >
            <span className="flex-1 select-text">{activeErrorBanner}</span>
            <button
              type="button"
              onClick={() => {
                setComposerError(null);
                clearAttachmentNotice?.();
              }}
              aria-label="Dismiss error"
              className="text-rose-300/80 hover:text-rose-100 cursor-pointer shrink-0"
            >
              ×
            </button>
          </div>
        )}

        {attachedFiles.length > 0 && (
          <div className="space-y-1.5">
            <div className="max-h-[116px] overflow-y-auto panel-scrollbar space-y-1.5 pr-0.5">
              {attachedFiles.map((file) => {
                const isReadingThis = processingFileId === file.id;
                return (
                  <div
                    key={file.id}
                    data-testid="attachment-card"
                    className={`rounded-xl px-2.5 py-2 border transition-all duration-150 ${
                      isReadingThis
                        ? 'bg-violet-950/30 border-cyan-400/45'
                        : 'bg-[#131826] border-white/[0.09] hover:border-violet-400/35'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <FileTypeBadgeIcon type={file.type} />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span
                              title={file.name}
                              className="text-[11.5px] font-medium text-slate-100 truncate max-w-[165px]"
                            >
                              {file.name}
                            </span>
                            <span className="px-1.5 py-0.2 rounded bg-white/[0.06] border border-white/10 text-[9px] font-semibold uppercase text-slate-300 shrink-0">
                              {file.ext}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 text-[10px] text-slate-400">
                            <span>{formatBytes(file.size)}</span>
                            {isReadingThis && (
                              <span className="text-cyan-300 font-medium animate-pulse">
                                Reading document…
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        {file.supportedConversions?.map((targetFmt) => (
                          <button
                            key={targetFmt}
                            type="button"
                            disabled={isGenerating || isConverting}
                            onClick={() => void handleConvert(file.id, targetFmt)}
                            className="px-1.5 py-0.5 rounded-md bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/30 text-[10px] text-cyan-200 font-medium transition-all duration-150 active:scale-95 cursor-pointer disabled:opacity-45"
                          >
                            {isConverting ? '…' : `To ${targetFmt.toUpperCase()}`}
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() => void removeAttachment(file.id)}
                          disabled={isGenerating || isConverting}
                          aria-label={`Remove ${file.name}`}
                          title="Remove attachment"
                          className="p-1 rounded-md text-slate-400 hover:text-rose-300 hover:bg-rose-500/10 transition-colors cursor-pointer disabled:opacity-40 shrink-0"
                        >
                          <svg viewBox="0 0 20 20" className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="1.8">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M6 6l8 8M14 6l-8 8" />
                          </svg>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-1">
              {DOC_AI_ACTIONS.map((action) => (
                <button
                  key={action.id}
                  type="button"
                  disabled={isGenerating || isConverting}
                  onClick={() => void handleDocQuickAction(action.id)}
                  className="px-2 py-0.5 rounded-md bg-white/[0.05] hover:bg-violet-500/20 border border-white/10 hover:border-violet-400/40 text-[10.5px] text-slate-200 transition-all duration-150 active:scale-95 cursor-pointer disabled:opacity-45"
                >
                  {action.label}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="flex items-end gap-2 rounded-2xl bg-[#131825] border border-white/12 focus-within:border-cyan-400/60 focus-within:shadow-[0_0_0_1px_rgba(34,211,238,0.2),0_0_14px_rgba(139,92,246,0.14)] px-2.5 py-1.5 transition-all duration-150">
          <button
            type="button"
            onClick={() => void handleAttachClick()}
            disabled={isGenerating || isConverting}
            title="Attach PDF, TXT, or DOCX (or drag & drop)"
            aria-label="Attach document"
            className="w-7 h-7 mb-0.5 rounded-xl flex items-center justify-center text-slate-400 hover:text-cyan-300 hover:bg-white/[0.07] transition-all duration-150 active:scale-95 cursor-pointer disabled:opacity-40 shrink-0"
          >
            <svg viewBox="0 0 20 20" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.7">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M15.5 9.5l-6.36 6.36a3.5 3.5 0 01-4.95-4.95l7.07-7.07a2.25 2.25 0 113.18 3.18l-7.07 7.07a1 1 0 11-1.42-1.41l6.37-6.37"
              />
            </svg>
          </button>

          <textarea
            ref={textareaRef}
            rows={1}
            value={draftInput}
            onChange={(e) => setDraftInput(e.target.value)}
            onFocus={() => onComposerFocusChange?.(true)}
            onBlur={() => onComposerFocusChange?.(false)}
            onKeyDown={handleKeyDown}
            placeholder={
              attachedFiles.length === 1
                ? `Ask about ${attachedFiles[0].name}…`
                : attachedFiles.length > 1
                  ? `Ask about ${attachedFiles.length} attached files…`
                  : 'Ask Aether or drop files…'
            }
            className="flex-1 bg-transparent text-[12.5px] leading-relaxed text-slate-100 placeholder:text-slate-500 focus:outline-none resize-none max-h-[88px] py-1 panel-scrollbar select-text"
          />

          <button
            type="button"
            disabled={transcriptionBusy}
            aria-label={
              transcription?.status === 'transcribing'
                ? 'Transcribing audio'
                : voiceStatus === 'recording'
                  ? 'Recording; release to stop'
                  : 'Press and hold to record audio'
            }
            aria-pressed={voiceStatus === 'recording'}
            title={
              transcription?.status === 'transcribing'
                ? 'Transcribing locally'
                : `Hold to record${pushToTalkShortcut ? ` (${pushToTalkShortcut})` : ''}`
            }
            onPointerDown={handleMicPointerDown}
            onPointerUp={handleMicPointerUp}
            onPointerCancel={handleMicPointerCancel}
            onLostPointerCapture={handleMicPointerUp}
            onKeyDown={handleMicKeyDown}
            onKeyUp={handleMicKeyUp}
            onBlur={() => {
              if (!micKeyHeldRef.current) return;
              micKeyHeldRef.current = false;
              voiceRecorder?.cancel();
            }}
            className={`w-7 h-7 mb-0.5 rounded-xl flex items-center justify-center border transition-all duration-150 cursor-pointer shrink-0 disabled:opacity-45 disabled:cursor-wait ${
              voiceStatus === 'recording'
                ? 'bg-rose-500/20 border-rose-400/50 text-rose-200'
                : 'bg-white/[0.04] border-white/10 text-slate-400 hover:text-cyan-300 hover:bg-white/[0.08]'
            }`}
          >
            {voiceStatus === 'recording' ? (
              <span className="voice-recording-pulse w-2.5 h-2.5 rounded-full bg-rose-400" />
            ) : (
              <svg viewBox="0 0 20 20" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
                <rect x="7" y="2.5" width="6" height="10" rx="3" />
                <path strokeLinecap="round" d="M4.5 9.5a5.5 5.5 0 0011 0M10 15v2.5M7.5 17.5h5" />
              </svg>
            )}
          </button>

          {isGenerating ? (
            <button
              type="button"
              onClick={() => void stopGeneration()}
              title="Stop generating"
              aria-label="Stop generating"
              className="w-7 h-7 mb-0.5 rounded-xl flex items-center justify-center bg-rose-500/20 border border-rose-400/45 text-rose-200 hover:bg-rose-500/30 transition-all duration-150 active:scale-95 cursor-pointer shrink-0"
            >
              <span className="w-2.5 h-2.5 rounded-[2px] bg-rose-300" />
            </button>
          ) : (
            <button
              type="submit"
              disabled={!draftInput.trim()}
              aria-label="Send message"
              className="w-7 h-7 mb-0.5 rounded-xl flex items-center justify-center bg-gradient-to-br from-violet-500 to-cyan-500 text-white disabled:opacity-35 hover:brightness-110 transition-all duration-150 active:scale-95 cursor-pointer disabled:cursor-default shrink-0"
            >
              <svg viewBox="0 0 20 20" className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M4 10h11M10 5l5 5-5 5" />
              </svg>
            </button>
          )}
        </div>
      </form>
        </>
      )}

      {activeTab !== 'music' && music?.playback?.currentTrack && (
        <MiniPlayerBar
          playback={music.playback}
          onTogglePlay={() =>
            void (music.playback.status === 'playing' ? music.pause() : music.play())
          }
          onNext={() => void music.next()}
          onOpenMusic={() => onTabChange?.('music')}
        />
      )}
    </div>
  );
}
