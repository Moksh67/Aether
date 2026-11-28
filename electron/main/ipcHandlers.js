import fs from 'node:fs';
import { dialog, ipcMain, shell } from 'electron';
import { IPC_CHANNELS } from './constants.js';
import { TRANSCRIPTION_LIMITS } from './transcriptionService.js';
import { MAX_CLIPBOARD_TEXT_CHARS } from './desktop/clipboardService.js';

const CLIPBOARD_AI_ACTIONS = new Set([
  'explain',
  'summarize',
  'rewrite',
  'translate',
  'key_points',
]);

export function registerIpcHandlers({
  windowManager,
  shortcutManager,
  ollamaService,
  documentService,
  toolRegistry,
  tasksStore,
  remindersStore,
  dailyBriefingService = null,
  notesStore,
  memoryStore = null,
  memoryExtractor = null,
  reminderService,
  overviewService,
  appLauncherService,
  websiteLauncherService,
  folderShortcutsService,
  clipboardService,
  quickActionsService,
  musicLibraryService,
  musicPlaybackService,
  spotifyService,
  transcriptionService = null,
  onProductivityChanged,
  onMemoryChanged,
  buildFullState,
}) {
  function notifyProductivity() {
    if (typeof onProductivityChanged === 'function') {
      onProductivityChanged();
    }
  }
  function notifyMemory() {
    if (typeof onMemoryChanged === 'function') {
      onMemoryChanged();
    }
  }

  const activeTranscriptions = new Map();
  function isTrustedApplicationSender(event) {
    const win = windowManager.getBrowserWindow();
    if (!win || win.isDestroyed() || event.sender !== win.webContents) return false;
    const mainFrame = win.webContents.mainFrame;
    return Boolean(
      event.senderFrame &&
        event.senderFrame === mainFrame &&
        event.senderFrame.url === win.webContents.getURL()
    );
  }
  function isTrustedTranscriptionSender(event) {
    return isTrustedApplicationSender(event);
  }
  function isValidTranscriptionRequestId(value) {
    return (
      typeof value === 'string' &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
    );
  }

  ipcMain.handle(IPC_CHANNELS.TRANSCRIPTION_GET_STATUS, async (event) => {
    if (!isTrustedTranscriptionSender(event)) {
      return { ready: false, error: 'Transcription is available only in the Aether window.' };
    }
    if (!transcriptionService) {
      return { ready: false, error: 'Local transcription service is unavailable.' };
    }
    return transcriptionService.getStatus();
  });
  ipcMain.handle(IPC_CHANNELS.TRANSCRIPTION_RUN, async (event, payload) => {
    if (!isTrustedTranscriptionSender(event)) {
      return { ok: false, error: 'Transcription is available only in the Aether window.' };
    }
    if (
      !transcriptionService ||
      !payload ||
      typeof payload !== 'object' ||
      !isValidTranscriptionRequestId(payload.requestId) ||
      !(payload.wavBytes instanceof Uint8Array) ||
      payload.wavBytes.byteLength === 0 ||
      payload.wavBytes.byteLength > TRANSCRIPTION_LIMITS.MAX_WAV_BYTES
    ) {
      return { ok: false, error: 'Invalid local transcription request.' };
    }

    const requestKey = `${event.sender.id}:${payload.requestId}`;
    if (activeTranscriptions.has(requestKey)) {
      return { ok: false, error: 'This transcription request is already active.' };
    }
    const controller = new AbortController();
    activeTranscriptions.set(requestKey, controller);

    try {
      return await transcriptionService.transcribe(payload.wavBytes, {
        signal: controller.signal,
      });
    } catch (error) {
      return {
        ok: false,
        code: error?.code || 'TRANSCRIPTION_FAILED',
        error: error?.message || 'Local transcription failed.',
      };
    } finally {
      activeTranscriptions.delete(requestKey);
    }
  });
  ipcMain.handle(IPC_CHANNELS.TRANSCRIPTION_CANCEL, (event, requestId) => {
    if (
      !isTrustedTranscriptionSender(event) ||
      !isValidTranscriptionRequestId(requestId)
    ) {
      return { ok: false, error: 'Invalid transcription cancellation request.' };
    }
    const controller = activeTranscriptions.get(`${event.sender.id}:${requestId}`);
    if (!controller) return { ok: false, error: 'No active transcription was found.' };
    controller.abort();
    return { ok: true };
  });
  ipcMain.handle(IPC_CHANNELS.TRANSCRIPTION_OPEN_SETUP_FOLDER, async (event) => {
    if (!isTrustedTranscriptionSender(event) || !transcriptionService) {
      return { ok: false, error: 'Whisper setup folder is unavailable.' };
    }
    const setupDirectory = transcriptionService.getSetupDirectory();
    await fs.promises.mkdir(setupDirectory, { recursive: true });
    const error = await shell.openPath(setupDirectory);
    return error
      ? { ok: false, error: `Could not open the Whisper setup folder: ${error}` }
      : { ok: true };
  });

  ipcMain.handle(IPC_CHANNELS.GET_STATE, () => buildFullState());
  ipcMain.handle(IPC_CHANNELS.EXPAND, () => {
    windowManager.expand({ focus: true });
    return buildFullState();
  });
  ipcMain.handle(IPC_CHANNELS.COLLAPSE, () => {
    windowManager.collapse();
    return buildFullState();
  });
  ipcMain.handle(IPC_CHANNELS.TOGGLE, () => {
    windowManager.toggle();
    return buildFullState();
  });

  ipcMain.on(IPC_CHANNELS.DRAG_START, () => windowManager.startDrag());
  ipcMain.on(IPC_CHANNELS.DRAG_MOVE, () => windowManager.moveDrag());
  ipcMain.on(IPC_CHANNELS.DRAG_END, () => windowManager.endDrag());
  ipcMain.on(IPC_CHANNELS.ORB_CURSOR_DIRECTION_REQUEST, (event) => {
    const win = windowManager.getBrowserWindow();
    if (win && !win.isDestroyed() && event.sender === win.webContents) {
      windowManager.refreshCursorDirection();
    }
  });

  ipcMain.handle(IPC_CHANNELS.SET_SHORTCUT, (_event, accelerator) => {
    if (typeof accelerator !== 'string') {
      return { ok: false, ...shortcutManager.getStatus(), error: 'Shortcut must be a string.' };
    }
    return shortcutManager.updateShortcut(accelerator);
  });
  ipcMain.handle(IPC_CHANNELS.RESET_SHORTCUT, () => shortcutManager.resetShortcut());
  ipcMain.handle(IPC_CHANNELS.SET_SELECTED_TEXT_SHORTCUT, (event, accelerator) => {
    if (!isTrustedApplicationSender(event)) {
      return {
        ok: false,
        ...shortcutManager.getSelectedTextShortcutStatus(),
        error: 'Shortcut settings are available only in the Aether window.',
      };
    }
    if (typeof accelerator !== 'string') {
      return {
        ok: false,
        ...shortcutManager.getSelectedTextShortcutStatus(),
        error: 'Shortcut must be a string.',
      };
    }
    return shortcutManager.updateSelectedTextShortcut(accelerator);
  });
  ipcMain.handle(IPC_CHANNELS.RESET_SELECTED_TEXT_SHORTCUT, (event) => {
    if (!isTrustedApplicationSender(event)) {
      return {
        ok: false,
        ...shortcutManager.getSelectedTextShortcutStatus(),
        error: 'Shortcut settings are available only in the Aether window.',
      };
    }
    return shortcutManager.resetSelectedTextShortcut();
  });
  ipcMain.handle(IPC_CHANNELS.RESET_POSITION, () => {
    windowManager.resetPosition();
    return buildFullState();
  });

  // Local AI IPC
  ipcMain.handle(IPC_CHANNELS.AI_GET_STATE, () => ollamaService.getState());
  ipcMain.handle(IPC_CHANNELS.AI_CHECK_CONNECTION, async () => ollamaService.checkConnection());
  ipcMain.handle(IPC_CHANNELS.AI_SEND_MESSAGE, (_event, prompt) => {
    if (typeof prompt !== 'string') return { ok: false, error: 'Prompt must be a string.' };
    return ollamaService.sendMessage(prompt);
  });
  ipcMain.handle(IPC_CHANNELS.AI_SEND_DOCUMENT_TASK, (_event, payload) => {
    if (!payload || typeof payload !== 'object') {
      return { ok: false, error: 'Invalid document request.' };
    }
    return ollamaService.sendDocumentTask({
      fileId: payload.fileId,
      fileIds: payload.fileIds,
      taskType: payload.taskType,
      prompt: payload.prompt,
      documentService,
    });
  });
  ipcMain.handle(IPC_CHANNELS.AI_SEND_CLIPBOARD_TASK, (event, payload) => {
    if (!isTrustedApplicationSender(event)) {
      return { ok: false, error: 'Selected Text actions are available only in the Aether window.' };
    }
    if (
      !payload ||
      typeof payload !== 'object' ||
      Array.isArray(payload) ||
      !CLIPBOARD_AI_ACTIONS.has(payload.action) ||
      typeof payload.text !== 'string' ||
      payload.text.length > MAX_CLIPBOARD_TEXT_CHARS ||
      typeof (payload.language ?? '') !== 'string' ||
      (payload.language ?? '').length > 80
    ) {
      return { ok: false, error: 'Invalid clipboard AI request.' };
    }
    if (!payload.text.trim()) {
      return { ok: false, error: 'Clipboard text cannot be empty.' };
    }
    if (payload.action === 'translate' && !payload.language.trim()) {
      return { ok: false, error: 'Choose a language to translate into.' };
    }
    return ollamaService.sendClipboardTask({
      action: payload.action,
      text: payload.text,
      language: payload.language || '',
    });
  });
  ipcMain.handle(IPC_CHANNELS.AI_ABORT_CLIPBOARD_TASK, (event) => {
    if (!isTrustedApplicationSender(event)) {
      return { ok: false, error: 'Selected Text actions are available only in the Aether window.' };
    }
    return ollamaService.abortClipboardTask();
  });
  ipcMain.handle(IPC_CHANNELS.AI_ABORT, () => ollamaService.abortGeneration());
  ipcMain.handle(IPC_CHANNELS.AI_CLEAR_CONVERSATION, () => ollamaService.clearConversation());

  // Action Engine IPC
  ipcMain.handle(IPC_CHANNELS.ACTIONS_LIST_TOOLS, () =>
    toolRegistry ? toolRegistry.listTools() : []
  );
  ipcMain.handle(IPC_CHANNELS.ACTIONS_CONFIRM, async (_event, actionId) => {
    if (typeof actionId !== 'string' || !actionId.trim()) {
      return { ok: false, error: 'Invalid action reference.' };
    }
    return ollamaService.confirmAction(actionId);
  });
  ipcMain.handle(IPC_CHANNELS.ACTIONS_CANCEL, (_event, actionId) => {
    if (typeof actionId !== 'string' || !actionId.trim()) {
      return { ok: false, error: 'Invalid action reference.' };
    }
    return ollamaService.cancelAction(actionId);
  });

  // Productivity IPC
  ipcMain.handle(IPC_CHANNELS.PRODUCTIVITY_GET_DASHBOARD, () =>
    overviewService.getDashboardData()
  );
  ipcMain.handle(IPC_CHANNELS.PRODUCTIVITY_GET_DAILY_BRIEFING, async () => {
    if (!dailyBriefingService) {
      return { ok: false, error: 'Daily briefing is unavailable.' };
    }
    try {
      return { ok: true, briefing: await dailyBriefingService.getBriefing() };
    } catch (error) {
      console.error(
        '[DailyBriefing] Failed to read local productivity data:',
        error?.code || error?.name || 'Unknown error'
      );
      return { ok: false, error: 'Daily briefing could not be loaded.' };
    }
  });
  ipcMain.handle(IPC_CHANNELS.PRODUCTIVITY_LIST_TASKS, (_event, filters) =>
    tasksStore.listTasks(filters && typeof filters === 'object' ? filters : {})
  );
  ipcMain.handle(IPC_CHANNELS.PRODUCTIVITY_CREATE_TASK, (_event, payload) => {
    if (!payload || typeof payload !== 'object') return { ok: false, error: 'Invalid task payload.' };
    const res = tasksStore.createTask(payload);
    if (res.ok) notifyProductivity();
    return res;
  });
  ipcMain.handle(IPC_CHANNELS.PRODUCTIVITY_UPDATE_TASK, (_event, payload) => {
    if (!payload || typeof payload !== 'object') return { ok: false, error: 'Invalid task update.' };
    const res = tasksStore.updateTask(payload);
    if (res.ok) notifyProductivity();
    return res;
  });
  ipcMain.handle(IPC_CHANNELS.PRODUCTIVITY_COMPLETE_TASK, (_event, idOrTitle) => {
    const res = tasksStore.completeTask(idOrTitle);
    if (res.ok) notifyProductivity();
    return res;
  });
  ipcMain.handle(IPC_CHANNELS.PRODUCTIVITY_REOPEN_TASK, (_event, idOrTitle) => {
    const res = tasksStore.reopenTask(idOrTitle);
    if (res.ok) notifyProductivity();
    return res;
  });
  ipcMain.handle(IPC_CHANNELS.PRODUCTIVITY_DELETE_TASK, (_event, idOrTitle) => {
    const res = tasksStore.deleteTask(idOrTitle);
    if (res.ok) notifyProductivity();
    return res;
  });

  ipcMain.handle(IPC_CHANNELS.PRODUCTIVITY_LIST_REMINDERS, (_event, filters) =>
    remindersStore.listReminders(filters && typeof filters === 'object' ? filters : {})
  );
  ipcMain.handle(IPC_CHANNELS.PRODUCTIVITY_CREATE_REMINDER, (_event, payload) => {
    if (!payload || typeof payload !== 'object') return { ok: false, error: 'Invalid reminder payload.' };
    const res = remindersStore.createReminder(payload);
    if (res.ok) {
      reminderService.reschedule();
      notifyProductivity();
    }
    return res;
  });
  ipcMain.handle(IPC_CHANNELS.PRODUCTIVITY_UPDATE_REMINDER, (_event, payload) => {
    if (!payload || typeof payload !== 'object') return { ok: false, error: 'Invalid reminder update.' };
    const res = remindersStore.updateReminder(payload);
    if (res.ok) {
      reminderService.reschedule();
      notifyProductivity();
    }
    return res;
  });
  ipcMain.handle(IPC_CHANNELS.PRODUCTIVITY_COMPLETE_REMINDER, (_event, idOrTitle) => {
    const res = remindersStore.completeReminder(idOrTitle);
    if (res.ok) {
      reminderService.reschedule();
      notifyProductivity();
    }
    return res;
  });
  ipcMain.handle(IPC_CHANNELS.PRODUCTIVITY_CANCEL_REMINDER, (_event, idOrTitle) => {
    const res = remindersStore.cancelReminder(idOrTitle);
    if (res.ok) {
      reminderService.reschedule();
      notifyProductivity();
    }
    return res;
  });

  ipcMain.handle(IPC_CHANNELS.PRODUCTIVITY_LIST_NOTES, (_event, filters) =>
    notesStore.listNotes(filters && typeof filters === 'object' ? filters : {})
  );
  ipcMain.handle(IPC_CHANNELS.PRODUCTIVITY_CREATE_NOTE, (_event, payload) => {
    if (!payload || typeof payload !== 'object') return { ok: false, error: 'Invalid note payload.' };
    const res = notesStore.createNote(payload);
    if (res.ok) notifyProductivity();
    return res;
  });
  ipcMain.handle(IPC_CHANNELS.PRODUCTIVITY_UPDATE_NOTE, (_event, payload) => {
    if (!payload || typeof payload !== 'object') return { ok: false, error: 'Invalid note update.' };
    const res = notesStore.updateNote(payload);
    if (res.ok) notifyProductivity();
    return res;
  });
  ipcMain.handle(IPC_CHANNELS.PRODUCTIVITY_PIN_NOTE, (_event, payload) => {
    if (!payload || typeof payload !== 'object') return { ok: false, error: 'Invalid note pin payload.' };
    const res = notesStore.pinNote(payload);
    if (res.ok) notifyProductivity();
    return res;
  });
  ipcMain.handle(IPC_CHANNELS.PRODUCTIVITY_DELETE_NOTE, (_event, idOrTitle) => {
    const res = notesStore.deleteNote(idOrTitle);
    if (res.ok) notifyProductivity();
    return res;
  });

  // Phase 7: Desktop Launchers, Folders, Clipboard & Quick Actions
  ipcMain.handle(IPC_CHANNELS.DESKTOP_LIST_APPS, (_event, filters) =>
    appLauncherService.listApps(filters && typeof filters === 'object' ? filters : {})
  );
  ipcMain.handle(IPC_CHANNELS.DESKTOP_SELECT_APP, async (_event, payload) => {
    const win = windowManager.getBrowserWindow();
    const res = await appLauncherService.selectAndRegisterApp(
      win,
      payload && typeof payload === 'object' ? payload : {}
    );
    windowManager.reinforceAlwaysOnTop();
    return res;
  });
  ipcMain.handle(IPC_CHANNELS.DESKTOP_UPDATE_APP, (_event, payload) => {
    if (!payload || typeof payload !== 'object') return { ok: false, error: 'Invalid app update.' };
    return appLauncherService.updateApp(payload);
  });
  ipcMain.handle(IPC_CHANNELS.DESKTOP_REMOVE_APP, (_event, idOrName) =>
    appLauncherService.removeApp(idOrName)
  );
  ipcMain.handle(IPC_CHANNELS.DESKTOP_LAUNCH_APP, async (_event, idOrName) =>
    appLauncherService.launchApp(idOrName)
  );

  ipcMain.handle(IPC_CHANNELS.DESKTOP_LIST_WEBSITES, (_event, filters) =>
    websiteLauncherService.listWebsites(filters && typeof filters === 'object' ? filters : {})
  );
  ipcMain.handle(IPC_CHANNELS.DESKTOP_ADD_WEBSITE, (_event, payload) => {
    if (!payload || typeof payload !== 'object') return { ok: false, error: 'Invalid website payload.' };
    return websiteLauncherService.addWebsite(payload);
  });
  ipcMain.handle(IPC_CHANNELS.DESKTOP_UPDATE_WEBSITE, (_event, payload) => {
    if (!payload || typeof payload !== 'object') return { ok: false, error: 'Invalid website update.' };
    return websiteLauncherService.updateWebsite(payload);
  });
  ipcMain.handle(IPC_CHANNELS.DESKTOP_REMOVE_WEBSITE, (_event, idOrName) =>
    websiteLauncherService.removeWebsite(idOrName)
  );
  ipcMain.handle(IPC_CHANNELS.DESKTOP_OPEN_WEBSITE, async (_event, idOrUrl) =>
    websiteLauncherService.openWebsite(idOrUrl)
  );

  ipcMain.handle(IPC_CHANNELS.DESKTOP_LIST_FOLDERS, (_event, filters) =>
    folderShortcutsService.listFolders(filters && typeof filters === 'object' ? filters : {})
  );
  ipcMain.handle(IPC_CHANNELS.DESKTOP_SELECT_FOLDER, async (_event, payload) => {
    const win = windowManager.getBrowserWindow();
    const res = await folderShortcutsService.selectAndRegisterFolder(
      win,
      payload && typeof payload === 'object' ? payload : {}
    );
    windowManager.reinforceAlwaysOnTop();
    return res;
  });
  ipcMain.handle(IPC_CHANNELS.DESKTOP_UPDATE_FOLDER, (_event, payload) => {
    if (!payload || typeof payload !== 'object') return { ok: false, error: 'Invalid folder update.' };
    return folderShortcutsService.updateFolder(payload);
  });
  ipcMain.handle(IPC_CHANNELS.DESKTOP_REMOVE_FOLDER, (_event, idOrName) =>
    folderShortcutsService.removeFolder(idOrName)
  );
  ipcMain.handle(IPC_CHANNELS.DESKTOP_OPEN_FOLDER, async (_event, idOrName) =>
    folderShortcutsService.openFolder(idOrName)
  );

  ipcMain.handle(IPC_CHANNELS.DESKTOP_CLIPBOARD_READ, async () =>
    clipboardService.readTextExplicit()
  );
  ipcMain.handle(IPC_CHANNELS.DESKTOP_CLIPBOARD_WRITE, async (_event, text) =>
    clipboardService.writeTextExplicit(text)
  );

  ipcMain.handle(IPC_CHANNELS.DESKTOP_LIST_QUICK_ACTIONS, () =>
    quickActionsService.listQuickActions()
  );
  ipcMain.handle(IPC_CHANNELS.DESKTOP_CREATE_QUICK_ACTION, (_event, payload) => {
    if (!payload || typeof payload !== 'object') return { ok: false, error: 'Invalid Quick Action payload.' };
    return quickActionsService.createQuickAction(payload);
  });
  ipcMain.handle(IPC_CHANNELS.DESKTOP_UPDATE_QUICK_ACTION, (_event, payload) => {
    if (!payload || typeof payload !== 'object') return { ok: false, error: 'Invalid Quick Action update.' };
    return quickActionsService.updateQuickAction(payload);
  });
  ipcMain.handle(IPC_CHANNELS.DESKTOP_DELETE_QUICK_ACTION, (_event, idOrName) =>
    quickActionsService.deleteQuickAction(idOrName)
  );
  ipcMain.handle(IPC_CHANNELS.DESKTOP_EXECUTE_QUICK_ACTION, async (_event, idOrName) =>
    quickActionsService.executeQuickAction(idOrName)
  );
  ipcMain.handle(IPC_CHANNELS.DESKTOP_CANCEL_QUICK_ACTION, (_event, runId) =>
    quickActionsService.cancelRun(runId)
  );

  // Phase 7: Local Music Library & Playback IPC
  ipcMain.handle(IPC_CHANNELS.MUSIC_GET_LIBRARY, (_event, filters) => ({
    tracks: musicLibraryService.listTracks(filters && typeof filters === 'object' ? filters : {}),
    playlists: musicLibraryService.listPlaylists(),
  }));
  ipcMain.handle(IPC_CHANNELS.MUSIC_IMPORT_FILES, async () => {
    const win = windowManager.getBrowserWindow();
    const res = await musicLibraryService.importFilesDialog(win);
    windowManager.reinforceAlwaysOnTop();
    return res;
  });
  ipcMain.handle(IPC_CHANNELS.MUSIC_IMPORT_FOLDER, async () => {
    const win = windowManager.getBrowserWindow();
    const res = await musicLibraryService.importFolderDialog(win);
    windowManager.reinforceAlwaysOnTop();
    return res;
  });
  ipcMain.handle(IPC_CHANNELS.MUSIC_REMOVE_TRACK, (_event, trackId) =>
    musicLibraryService.removeTrack(trackId)
  );
  ipcMain.handle(IPC_CHANNELS.MUSIC_CREATE_PLAYLIST, (_event, name) =>
    musicLibraryService.createPlaylist(name)
  );
  ipcMain.handle(IPC_CHANNELS.MUSIC_DELETE_PLAYLIST, (_event, idOrName) =>
    musicLibraryService.deletePlaylist(idOrName)
  );
  ipcMain.handle(IPC_CHANNELS.MUSIC_ADD_TO_PLAYLIST, (_event, payload) => {
    if (!payload || typeof payload !== 'object') return { ok: false, error: 'Invalid playlist track request.' };
    return musicLibraryService.addTrackToPlaylist(payload.playlistId, payload.trackId);
  });
  ipcMain.handle(IPC_CHANNELS.MUSIC_REMOVE_FROM_PLAYLIST, (_event, payload) => {
    if (!payload || typeof payload !== 'object') return { ok: false, error: 'Invalid playlist track removal.' };
    return musicLibraryService.removeTrackFromPlaylist(payload.playlistId, payload.trackId);
  });

  ipcMain.handle(IPC_CHANNELS.MUSIC_GET_STATE, () => musicPlaybackService.getState());
  ipcMain.handle(IPC_CHANNELS.MUSIC_PLAY, async (_event, trackIdOrQuery) =>
    musicPlaybackService.play(trackIdOrQuery || null)
  );
  ipcMain.handle(IPC_CHANNELS.MUSIC_PAUSE, async () => musicPlaybackService.pause());
  ipcMain.handle(IPC_CHANNELS.MUSIC_NEXT, async () => musicPlaybackService.next());
  ipcMain.handle(IPC_CHANNELS.MUSIC_PREVIOUS, async () => musicPlaybackService.previous());
  ipcMain.handle(IPC_CHANNELS.MUSIC_SEEK, async (_event, seconds) =>
    musicPlaybackService.seek(seconds)
  );
  ipcMain.handle(IPC_CHANNELS.MUSIC_SET_VOLUME, async (_event, volume) =>
    musicPlaybackService.setVolume(volume)
  );
  ipcMain.handle(IPC_CHANNELS.MUSIC_SET_SHUFFLE, (_event, enabled) =>
    musicPlaybackService.setShuffle(enabled)
  );
  ipcMain.handle(IPC_CHANNELS.MUSIC_SET_REPEAT, (_event, mode) =>
    musicPlaybackService.setRepeat(mode)
  );
  ipcMain.handle(IPC_CHANNELS.MUSIC_PLAY_PLAYLIST, async (_event, idOrName) =>
    musicPlaybackService.playPlaylist(idOrName)
  );
  ipcMain.handle(IPC_CHANNELS.MUSIC_ADD_TO_QUEUE, (_event, trackIdOrQuery) =>
    musicPlaybackService.addToQueue(trackIdOrQuery)
  );
  ipcMain.handle(IPC_CHANNELS.MUSIC_REMOVE_FROM_QUEUE, (_event, index) =>
    musicPlaybackService.removeFromQueue(index)
  );
  ipcMain.on(IPC_CHANNELS.MUSIC_REPORT_STATE, (_event, report) =>
    musicPlaybackService.handleRendererReport(report)
  );
  ipcMain.handle(IPC_CHANNELS.MUSIC_SPOTIFY_STATUS, () => spotifyService.getStatus());

  // Phase 3 & 4: Documents IPC
  ipcMain.handle(IPC_CHANNELS.FILES_SELECT_DOCUMENT, async () => {
    const win = windowManager.getBrowserWindow();
    const result = await documentService.selectDocument(win);
    windowManager.reinforceAlwaysOnTop();
    return result;
  });
  ipcMain.handle(IPC_CHANNELS.FILES_REGISTER_DROPPED, async (_event, filePaths) => {
    if (!Array.isArray(filePaths) || filePaths.length === 0) {
      return { ok: false, files: [], errors: ['No valid dropped files were detected.'] };
    }
    const cleanPaths = filePaths.filter((p) => typeof p === 'string' && p.trim().length > 0);
    if (cleanPaths.length === 0) {
      return { ok: false, files: [], errors: ['No valid dropped file paths were received.'] };
    }
    return documentService.registerMultiplePaths(cleanPaths);
  });
  ipcMain.handle(IPC_CHANNELS.FILES_REMOVE_SELECTED, (_event, fileId) => {
    if (typeof fileId !== 'string') return { ok: false, removed: false };
    return documentService.removeSelectedFile(fileId);
  });
  ipcMain.handle(IPC_CHANNELS.FILES_CONVERT_DOCUMENT, async (_event, payload) => {
    if (!payload || typeof payload !== 'object') return { ok: false, error: 'Invalid conversion request.' };
    return documentService.convertDocument(payload.fileId, payload.targetFormat);
  });
  ipcMain.handle(IPC_CHANNELS.FILES_SAVE_GENERATED, async (_event, generatedId) => {
    if (typeof generatedId !== 'string') return { ok: false, error: 'Invalid generated file reference.' };
    const win = windowManager.getBrowserWindow();
    const result = await documentService.saveGeneratedFile(generatedId, win);
    windowManager.reinforceAlwaysOnTop();
    return result;
  });

  // Phase 8: Persistent AI Memory IPC
  ipcMain.handle(IPC_CHANNELS.MEMORY_LIST, (_event, filters) => {
    if (!memoryStore) return [];
    return memoryStore.listMemories(filters && typeof filters === 'object' ? filters : {});
  });
  ipcMain.handle(IPC_CHANNELS.MEMORY_GET_OVERVIEW, () => {
    if (!memoryStore) return { totalCount: 0, pinnedCount: 0, categoryCounts: {} };
    return memoryStore.getOverview();
  });
  ipcMain.handle(IPC_CHANNELS.MEMORY_CREATE, (_event, payload) => {
    if (!memoryStore || !payload || typeof payload !== 'object') {
      return { ok: false, error: 'Invalid memory payload.' };
    }
    const res = memoryStore.createMemory({ ...payload, source: 'user' });
    if (res.ok) notifyMemory();
    return res;
  });
  ipcMain.handle(IPC_CHANNELS.MEMORY_UPDATE, (_event, payload) => {
    if (!memoryStore || !payload || typeof payload !== 'object') {
      return { ok: false, error: 'Invalid memory update.' };
    }
    const res = memoryStore.updateMemory(payload);
    if (res.ok) notifyMemory();
    return res;
  });
  ipcMain.handle(IPC_CHANNELS.MEMORY_PIN, (_event, idOrTitle) => {
    if (!memoryStore) return { ok: false, error: 'Memory store unavailable.' };
    const res = memoryStore.pinMemory(idOrTitle, true);
    if (res.ok) notifyMemory();
    return res;
  });
  ipcMain.handle(IPC_CHANNELS.MEMORY_UNPIN, (_event, idOrTitle) => {
    if (!memoryStore) return { ok: false, error: 'Memory store unavailable.' };
    const res = memoryStore.unpinMemory(idOrTitle);
    if (res.ok) notifyMemory();
    return res;
  });
  ipcMain.handle(IPC_CHANNELS.MEMORY_DELETE, (_event, idOrTitle) => {
    if (!memoryStore) return { ok: false, error: 'Memory store unavailable.' };
    const res = memoryStore.deleteMemory(idOrTitle);
    if (res.ok) notifyMemory();
    return res;
  });
  ipcMain.handle(IPC_CHANNELS.MEMORY_DELETE_ALL, (_event, confirmToken) => {
    if (!memoryStore) return { ok: false, error: 'Memory store unavailable.' };
    if (confirmToken !== 'CONFIRM_DELETE_ALL_MEMORIES') {
      return { ok: false, error: 'Explicit confirmation is required to delete all memories.' };
    }
    const res = memoryStore.deleteAllMemories();
    if (res.ok) notifyMemory();
    return res;
  });
  ipcMain.handle(IPC_CHANNELS.MEMORY_EXPORT_JSON, () => {
    if (!memoryStore) return { ok: false, error: 'Memory store unavailable.' };
    return memoryStore.exportToJson();
  });
  ipcMain.handle(IPC_CHANNELS.MEMORY_EXPORT_FILE, async () => {
    if (!memoryStore) return { ok: false, error: 'Memory store unavailable.' };
    const exported = memoryStore.exportToJson();
    if (!exported.ok) return exported;

    const win = windowManager.getBrowserWindow();
    const picked = await dialog.showSaveDialog(win || undefined, {
      title: 'Export Aether Memories',
      defaultPath: 'aether-memories.json',
      filters: [{ name: 'JSON Files', extensions: ['json'] }],
    });
    windowManager.reinforceAlwaysOnTop();
    if (picked.canceled || !picked.filePath) {
      return { ok: false, canceled: true };
    }
    try {
      await fs.promises.writeFile(
        picked.filePath,
        JSON.stringify(exported.payload, null, 2),
        'utf8'
      );
      return { ok: true, count: exported.payload.count };
    } catch (error) {
      return { ok: false, error: `Failed to export memories: ${error.message}` };
    }
  });
  ipcMain.handle(IPC_CHANNELS.MEMORY_IMPORT_JSON, (_event, rawJson) => {
    if (!memoryStore) return { ok: false, error: 'Memory store unavailable.' };
    const res = memoryStore.importFromJson(rawJson);
    if (res.ok && res.importedCount > 0) notifyMemory();
    return res;
  });
  ipcMain.handle(IPC_CHANNELS.MEMORY_IMPORT_FILE, async () => {
    if (!memoryStore) return { ok: false, error: 'Memory store unavailable.' };
    const win = windowManager.getBrowserWindow();
    const picked = await dialog.showOpenDialog(win || undefined, {
      title: 'Import Aether Memories JSON',
      properties: ['openFile'],
      filters: [{ name: 'JSON Files', extensions: ['json'] }],
    });
    windowManager.reinforceAlwaysOnTop();
    if (picked.canceled || !Array.isArray(picked.filePaths) || picked.filePaths.length === 0) {
      return { ok: false, canceled: true };
    }
    try {
      const content = await fs.promises.readFile(picked.filePaths[0], 'utf8');
      const res = memoryStore.importFromJson(content);
      if (res.ok && res.importedCount > 0) notifyMemory();
      return res;
    } catch (error) {
      return { ok: false, error: `Failed to import memories: ${error.message}` };
    }
  });
  ipcMain.handle(IPC_CHANNELS.MEMORY_SAVE_SUGGESTION, (_event, payload) => {
    if (!memoryStore || !payload || typeof payload !== 'object') {
      return { ok: false, error: 'Invalid memory suggestion payload.' };
    }
    const res = memoryStore.createMemory({
      title: payload.title,
      content: payload.content,
      category: payload.category || 'General',
      source: 'suggested_ai',
    });
    if (res.ok) notifyMemory();
    return res;
  });
  ipcMain.handle(IPC_CHANNELS.MEMORY_DISMISS_SUGGESTION, (_event, payload) => {
    if (!memoryExtractor || !payload || typeof payload !== 'object') {
      return { ok: true };
    }
    return memoryExtractor.dismissCandidate(payload);
  });

  return {
    cancelActiveTranscriptions() {
      for (const controller of activeTranscriptions.values()) {
        controller.abort();
      }
    },
  };
}
