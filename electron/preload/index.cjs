'use strict';

const { contextBridge, ipcRenderer, webUtils } = require('electron');
const MAX_CLIPBOARD_TEXT_CHARS = 16000;
const CLIPBOARD_AI_ACTIONS = new Set(['explain', 'summarize', 'rewrite', 'translate']);
const IS_DEV = process.env.NODE_ENV === 'development' || Boolean(process.env.VITE_DEV_SERVER_URL);

const CHANNELS = Object.freeze({
  GET_STATE: 'assistant:get-state',
  EXPAND: 'assistant:expand',
  COLLAPSE: 'assistant:collapse',
  TOGGLE: 'assistant:toggle',
  DRAG_START: 'assistant:drag-start',
  DRAG_MOVE: 'assistant:drag-move',
  DRAG_END: 'assistant:drag-end',
  SET_SHORTCUT: 'assistant:set-shortcut',
  RESET_SHORTCUT: 'assistant:reset-shortcut',
  SET_SELECTED_TEXT_SHORTCUT: 'assistant:set-selected-text-shortcut',
  RESET_SELECTED_TEXT_SHORTCUT: 'assistant:reset-selected-text-shortcut',
  RESET_POSITION: 'assistant:reset-position',
  STATE_CHANGED: 'assistant:state-changed',
  SELECTED_TEXT_REQUEST: 'assistant:selected-text-request',
  ORB_CURSOR_DIRECTION: 'orb:cursor-direction',
  ORB_CURSOR_DIRECTION_REQUEST: 'orb:cursor-direction-request',

  AI_GET_STATE: 'ai:get-state',
  AI_CHECK_CONNECTION: 'ai:check-connection',
  AI_SEND_MESSAGE: 'ai:send-message',
  AI_SEND_DOCUMENT_TASK: 'ai:send-document-task',
  AI_SEND_CLIPBOARD_TASK: 'ai:send-clipboard-task',
  AI_ABORT_CLIPBOARD_TASK: 'ai:abort-clipboard-task',
  AI_ABORT: 'ai:abort',
  AI_CLEAR_CONVERSATION: 'ai:clear-conversation',
  AI_STATUS_CHANGED: 'ai:status-changed',
  AI_STREAM_CHUNK: 'ai:stream-chunk',
  AI_STREAM_END: 'ai:stream-end',
  AI_PROCESSING_STAGE: 'ai:processing-stage',
  AI_CLIPBOARD_CHUNK: 'ai:clipboard-chunk',
  AI_CLIPBOARD_END: 'ai:clipboard-end',
  AI_MEMORY_SUGGESTION: 'ai:memory-suggestion',

  TRANSCRIPTION_GET_STATUS: 'transcription:get-status',
  TRANSCRIPTION_RUN: 'transcription:run',
  TRANSCRIPTION_CANCEL: 'transcription:cancel',
  TRANSCRIPTION_OPEN_SETUP_FOLDER: 'transcription:open-setup-folder',

  ACTIONS_LIST_TOOLS: 'actions:list-tools',
  ACTIONS_CONFIRM: 'actions:confirm',
  ACTIONS_CANCEL: 'actions:cancel',
  ACTIONS_UPDATED: 'actions:updated',

  PRODUCTIVITY_GET_DASHBOARD: 'productivity:get-dashboard',
  PRODUCTIVITY_GET_DAILY_BRIEFING: 'productivity:get-daily-briefing',
  PRODUCTIVITY_LIST_TASKS: 'productivity:list-tasks',
  PRODUCTIVITY_CREATE_TASK: 'productivity:create-task',
  PRODUCTIVITY_UPDATE_TASK: 'productivity:update-task',
  PRODUCTIVITY_COMPLETE_TASK: 'productivity:complete-task',
  PRODUCTIVITY_REOPEN_TASK: 'productivity:reopen-task',
  PRODUCTIVITY_DELETE_TASK: 'productivity:delete-task',

  PRODUCTIVITY_LIST_REMINDERS: 'productivity:list-reminders',
  PRODUCTIVITY_CREATE_REMINDER: 'productivity:create-reminder',
  PRODUCTIVITY_UPDATE_REMINDER: 'productivity:update-reminder',
  PRODUCTIVITY_COMPLETE_REMINDER: 'productivity:complete-reminder',
  PRODUCTIVITY_CANCEL_REMINDER: 'productivity:cancel-reminder',

  PRODUCTIVITY_LIST_NOTES: 'productivity:list-notes',
  PRODUCTIVITY_CREATE_NOTE: 'productivity:create-note',
  PRODUCTIVITY_UPDATE_NOTE: 'productivity:update-note',
  PRODUCTIVITY_PIN_NOTE: 'productivity:pin-note',
  PRODUCTIVITY_DELETE_NOTE: 'productivity:delete-note',

  PRODUCTIVITY_UPDATED: 'productivity:updated',
  PRODUCTIVITY_OPEN_REMINDER: 'productivity:open-reminder',

  DESKTOP_LIST_APPS: 'desktop:list-apps',
  DESKTOP_SELECT_APP: 'desktop:select-app',
  DESKTOP_UPDATE_APP: 'desktop:update-app',
  DESKTOP_REMOVE_APP: 'desktop:remove-app',
  DESKTOP_LAUNCH_APP: 'desktop:launch-app',

  DESKTOP_LIST_WEBSITES: 'desktop:list-websites',
  DESKTOP_ADD_WEBSITE: 'desktop:add-website',
  DESKTOP_UPDATE_WEBSITE: 'desktop:update-website',
  DESKTOP_REMOVE_WEBSITE: 'desktop:remove-website',
  DESKTOP_OPEN_WEBSITE: 'desktop:open-website',

  DESKTOP_LIST_FOLDERS: 'desktop:list-folders',
  DESKTOP_SELECT_FOLDER: 'desktop:select-folder',
  DESKTOP_UPDATE_FOLDER: 'desktop:update-folder',
  DESKTOP_REMOVE_FOLDER: 'desktop:remove-folder',
  DESKTOP_OPEN_FOLDER: 'desktop:open-folder',

  DESKTOP_CLIPBOARD_READ: 'desktop:clipboard-read',
  DESKTOP_CLIPBOARD_WRITE: 'desktop:clipboard-write',

  DESKTOP_LIST_QUICK_ACTIONS: 'desktop:list-quick-actions',
  DESKTOP_CREATE_QUICK_ACTION: 'desktop:create-quick-action',
  DESKTOP_UPDATE_QUICK_ACTION: 'desktop:update-quick-action',
  DESKTOP_DELETE_QUICK_ACTION: 'desktop:delete-quick-action',
  DESKTOP_EXECUTE_QUICK_ACTION: 'desktop:execute-quick-action',
  DESKTOP_CANCEL_QUICK_ACTION: 'desktop:cancel-quick-action',
  DESKTOP_QUICK_ACTION_PROGRESS: 'desktop:quick-action-progress',
  DESKTOP_NAVIGATE_TAB: 'desktop:navigate-tab',

  MUSIC_GET_LIBRARY: 'music:get-library',
  MUSIC_IMPORT_FILES: 'music:import-files',
  MUSIC_IMPORT_FOLDER: 'music:import-folder',
  MUSIC_REMOVE_TRACK: 'music:remove-track',
  MUSIC_CREATE_PLAYLIST: 'music:create-playlist',
  MUSIC_DELETE_PLAYLIST: 'music:delete-playlist',
  MUSIC_ADD_TO_PLAYLIST: 'music:add-to-playlist',
  MUSIC_REMOVE_FROM_PLAYLIST: 'music:remove-from-playlist',

  MUSIC_GET_STATE: 'music:get-state',
  MUSIC_PLAY: 'music:play',
  MUSIC_PAUSE: 'music:pause',
  MUSIC_NEXT: 'music:next',
  MUSIC_PREVIOUS: 'music:previous',
  MUSIC_SEEK: 'music:seek',
  MUSIC_SET_VOLUME: 'music:set-volume',
  MUSIC_SET_SHUFFLE: 'music:set-shuffle',
  MUSIC_SET_REPEAT: 'music:set-repeat',
  MUSIC_PLAY_PLAYLIST: 'music:play-playlist',
  MUSIC_ADD_TO_QUEUE: 'music:add-to-queue',
  MUSIC_REMOVE_FROM_QUEUE: 'music:remove-from-queue',
  MUSIC_REPORT_STATE: 'music:report-state',
  MUSIC_COMMAND: 'music:command',
  MUSIC_STATE_CHANGED: 'music:state-changed',
  MUSIC_SPOTIFY_STATUS: 'music:spotify-status',

  FILES_SELECT_DOCUMENT: 'files:select-document',
  FILES_REGISTER_DROPPED: 'files:register-dropped',
  FILES_REMOVE_SELECTED: 'files:remove-selected',
  FILES_CONVERT_DOCUMENT: 'files:convert-document',
  FILES_SAVE_GENERATED: 'files:save-generated',

  MEMORY_LIST: 'memory:list',
  MEMORY_GET_OVERVIEW: 'memory:get-overview',
  MEMORY_CREATE: 'memory:create',
  MEMORY_UPDATE: 'memory:update',
  MEMORY_PIN: 'memory:pin',
  MEMORY_UNPIN: 'memory:unpin',
  MEMORY_DELETE: 'memory:delete',
  MEMORY_DELETE_ALL: 'memory:delete-all',
  MEMORY_EXPORT_JSON: 'memory:export-json',
  MEMORY_EXPORT_FILE: 'memory:export-file',
  MEMORY_IMPORT_JSON: 'memory:import-json',
  MEMORY_IMPORT_FILE: 'memory:import-file',
  MEMORY_SAVE_SUGGESTION: 'memory:save-suggestion',
  MEMORY_DISMISS_SUGGESTION: 'memory:dismiss-suggestion',
  MEMORY_UPDATED: 'memory:updated',
});

function subscribe(channel, callback) {
  if (typeof callback !== 'function') {
    return () => {};
  }
  const listener = (_event, payload) => {
    callback(payload);
  };
  ipcRenderer.on(channel, listener);
  return () => {
    ipcRenderer.removeListener(channel, listener);
  };
}

contextBridge.exposeInMainWorld('assistantAPI', {
  getState: () => ipcRenderer.invoke(CHANNELS.GET_STATE),
  expand: () => ipcRenderer.invoke(CHANNELS.EXPAND),
  collapse: () => ipcRenderer.invoke(CHANNELS.COLLAPSE),
  toggle: () => ipcRenderer.invoke(CHANNELS.TOGGLE),
  startDrag: () => ipcRenderer.send(CHANNELS.DRAG_START),
  moveDrag: () => ipcRenderer.send(CHANNELS.DRAG_MOVE),
  endDrag: () => ipcRenderer.send(CHANNELS.DRAG_END),
  setShortcut: (accelerator) => {
    if (typeof accelerator !== 'string') {
      return Promise.resolve({ ok: false, error: 'Shortcut must be a string.' });
    }
    return ipcRenderer.invoke(CHANNELS.SET_SHORTCUT, accelerator);
  },
  resetShortcut: () => ipcRenderer.invoke(CHANNELS.RESET_SHORTCUT),
  setSelectedTextShortcut: (accelerator) => {
    if (typeof accelerator !== 'string') {
      return Promise.resolve({ ok: false, error: 'Shortcut must be a string.' });
    }
    return ipcRenderer.invoke(CHANNELS.SET_SELECTED_TEXT_SHORTCUT, accelerator);
  },
  resetSelectedTextShortcut: () =>
    ipcRenderer.invoke(CHANNELS.RESET_SELECTED_TEXT_SHORTCUT),
  resetPosition: () => ipcRenderer.invoke(CHANNELS.RESET_POSITION),
  onStateChange: (callback) => subscribe(CHANNELS.STATE_CHANGED, callback),
  onSelectedTextRequest: (callback) => {
    if (typeof callback !== 'function') return () => {};
    return subscribe(CHANNELS.SELECTED_TEXT_REQUEST, (payload) => {
      if (!payload || typeof payload !== 'object') return;
      if (payload.ok === false) {
        if (IS_DEV) {
          console.info('[SelectedTextAssistant] Preload received clipboard request result.', {
            ok: false,
            requestId: Number.isSafeInteger(payload.requestId) ? payload.requestId : 0,
          });
        }
        callback({
          ok: false,
          requestId: Number.isSafeInteger(payload.requestId) ? payload.requestId : 0,
          error:
            typeof payload.error === 'string'
              ? payload.error
              : 'Could not read clipboard text.',
        });
        return;
      }
      if (
        payload.ok !== true ||
        typeof payload.text !== 'string' ||
        payload.text.length > MAX_CLIPBOARD_TEXT_CHARS
      ) {
        if (IS_DEV) {
          console.warn('[SelectedTextAssistant] Preload rejected an invalid clipboard request payload.');
        }
        callback({
          ok: false,
          requestId: Number.isSafeInteger(payload.requestId) ? payload.requestId : 0,
          error: 'Clipboard text was invalid or exceeded the size limit.',
        });
        return;
      }
      if (IS_DEV) {
        console.info('[SelectedTextAssistant] Preload received clipboard request result.', {
          ok: true,
          requestId: Number.isSafeInteger(payload.requestId) ? payload.requestId : 0,
          charCount:
            Number.isSafeInteger(payload.charCount) && payload.charCount >= 0
              ? payload.charCount
              : payload.text.length,
          truncated: payload.truncated === true,
          empty: payload.text.trim().length === 0,
        });
      }
      callback({
        ok: true,
        requestId: Number.isSafeInteger(payload.requestId) ? payload.requestId : 0,
        text: payload.text,
        charCount:
          Number.isSafeInteger(payload.charCount) && payload.charCount >= 0
            ? payload.charCount
            : payload.text.length,
        truncated: payload.truncated === true,
        empty: payload.text.trim().length === 0,
      });
    });
  },
  orb: Object.freeze({
    onCursorDirection: (callback) => {
      if (typeof callback !== 'function') return () => {};
      const unsubscribe = subscribe(CHANNELS.ORB_CURSOR_DIRECTION, (direction) => {
        if (
          !direction ||
          typeof direction.x !== 'number' ||
          !Number.isFinite(direction.x) ||
          typeof direction.y !== 'number' ||
          !Number.isFinite(direction.y)
        ) {
          return;
        }
        callback({
          x: Math.max(-1, Math.min(1, direction.x)),
          y: Math.max(-1, Math.min(1, direction.y)),
        });
      });
      ipcRenderer.send(CHANNELS.ORB_CURSOR_DIRECTION_REQUEST);
      return unsubscribe;
    },
  }),

  ai: Object.freeze({
    getState: () => ipcRenderer.invoke(CHANNELS.AI_GET_STATE),
    checkConnection: () => ipcRenderer.invoke(CHANNELS.AI_CHECK_CONNECTION),
    sendMessage: (prompt) => {
      if (typeof prompt !== 'string') {
        return Promise.resolve({ ok: false, error: 'Message must be a string.' });
      }
      return ipcRenderer.invoke(CHANNELS.AI_SEND_MESSAGE, prompt);
    },
    sendDocumentTask: ({ fileId, fileIds, taskType = 'custom', prompt = '' } = {}) => {
      const normalizedIds = Array.isArray(fileIds)
        ? fileIds.filter((id) => typeof id === 'string' && id.trim())
        : typeof fileId === 'string' && fileId.trim()
          ? [fileId.trim()]
          : [];
      if (normalizedIds.length === 0) {
        return Promise.resolve({ ok: false, error: 'Invalid file reference.' });
      }
      return ipcRenderer.invoke(CHANNELS.AI_SEND_DOCUMENT_TASK, {
        fileIds: normalizedIds,
        taskType: typeof taskType === 'string' ? taskType : 'custom',
        prompt: typeof prompt === 'string' ? prompt : '',
      });
    },
    sendClipboardTask: (request = {}) => {
      if (!request || typeof request !== 'object' || Array.isArray(request)) {
        return Promise.resolve({ ok: false, error: 'Invalid selected text request.' });
      }
      const action = request.action === undefined ? 'summarize' : request.action;
      const text = request.text === undefined ? '' : request.text;
      const language = request.language === undefined ? '' : request.language;
      if (
        !CLIPBOARD_AI_ACTIONS.has(action) ||
        typeof text !== 'string' ||
        text.length > MAX_CLIPBOARD_TEXT_CHARS ||
        typeof language !== 'string' ||
        language.length > 80
      ) {
        return Promise.resolve({ ok: false, error: 'Invalid selected text request.' });
      }
      if (action === 'translate' && !language.trim()) {
        return Promise.resolve({ ok: false, error: 'Choose a language to translate into.' });
      }
      return ipcRenderer.invoke(CHANNELS.AI_SEND_CLIPBOARD_TASK, {
        action,
        text,
        language: language.trim(),
      });
    },
    abortClipboardTask: () =>
      ipcRenderer.invoke(CHANNELS.AI_ABORT_CLIPBOARD_TASK),
    abort: () => ipcRenderer.invoke(CHANNELS.AI_ABORT),
    clearConversation: () => ipcRenderer.invoke(CHANNELS.AI_CLEAR_CONVERSATION),
    onStatusChange: (callback) => subscribe(CHANNELS.AI_STATUS_CHANGED, callback),
    onStreamChunk: (callback) => subscribe(CHANNELS.AI_STREAM_CHUNK, callback),
    onStreamEnd: (callback) => subscribe(CHANNELS.AI_STREAM_END, callback),
    onProcessingStage: (callback) => subscribe(CHANNELS.AI_PROCESSING_STAGE, callback),
    onClipboardChunk: (callback) => subscribe(CHANNELS.AI_CLIPBOARD_CHUNK, callback),
    onClipboardEnd: (callback) => subscribe(CHANNELS.AI_CLIPBOARD_END, callback),
  }),

  transcription: Object.freeze({
    getStatus: () => ipcRenderer.invoke(CHANNELS.TRANSCRIPTION_GET_STATUS),
    transcribe: (wavBytes, requestId) => {
      if (
        !(wavBytes instanceof Uint8Array) ||
        wavBytes.byteLength === 0 ||
        wavBytes.byteLength > 25 * 1024 * 1024 ||
        typeof requestId !== 'string'
      ) {
        return Promise.resolve({ ok: false, error: 'Invalid local transcription request.' });
      }
      return ipcRenderer.invoke(CHANNELS.TRANSCRIPTION_RUN, { wavBytes, requestId });
    },
    cancel: (requestId) => {
      if (typeof requestId !== 'string') {
        return Promise.resolve({ ok: false, error: 'Invalid transcription cancellation request.' });
      }
      return ipcRenderer.invoke(CHANNELS.TRANSCRIPTION_CANCEL, requestId);
    },
    openSetupFolder: () =>
      ipcRenderer.invoke(CHANNELS.TRANSCRIPTION_OPEN_SETUP_FOLDER),
  }),

  actions: Object.freeze({
    listTools: () => ipcRenderer.invoke(CHANNELS.ACTIONS_LIST_TOOLS),
    confirm: (actionId) => {
      if (typeof actionId !== 'string' || !actionId.trim()) {
        return Promise.resolve({ ok: false, error: 'Invalid action reference.' });
      }
      return ipcRenderer.invoke(CHANNELS.ACTIONS_CONFIRM, actionId);
    },
    cancel: (actionId) => {
      if (typeof actionId !== 'string' || !actionId.trim()) {
        return Promise.resolve({ ok: false, error: 'Invalid action reference.' });
      }
      return ipcRenderer.invoke(CHANNELS.ACTIONS_CANCEL, actionId);
    },
    onUpdated: (callback) => subscribe(CHANNELS.ACTIONS_UPDATED, callback),
  }),

  productivity: Object.freeze({
    getDashboard: () => ipcRenderer.invoke(CHANNELS.PRODUCTIVITY_GET_DASHBOARD),
    getDailyBriefing: () =>
      ipcRenderer.invoke(CHANNELS.PRODUCTIVITY_GET_DAILY_BRIEFING),
    listTasks: (filters) => ipcRenderer.invoke(CHANNELS.PRODUCTIVITY_LIST_TASKS, filters),
    createTask: (payload) => ipcRenderer.invoke(CHANNELS.PRODUCTIVITY_CREATE_TASK, payload),
    updateTask: (payload) => ipcRenderer.invoke(CHANNELS.PRODUCTIVITY_UPDATE_TASK, payload),
    completeTask: (idOrTitle) =>
      ipcRenderer.invoke(CHANNELS.PRODUCTIVITY_COMPLETE_TASK, idOrTitle),
    reopenTask: (idOrTitle) =>
      ipcRenderer.invoke(CHANNELS.PRODUCTIVITY_REOPEN_TASK, idOrTitle),
    deleteTask: (idOrTitle) =>
      ipcRenderer.invoke(CHANNELS.PRODUCTIVITY_DELETE_TASK, idOrTitle),

    listReminders: (filters) =>
      ipcRenderer.invoke(CHANNELS.PRODUCTIVITY_LIST_REMINDERS, filters),
    createReminder: (payload) =>
      ipcRenderer.invoke(CHANNELS.PRODUCTIVITY_CREATE_REMINDER, payload),
    updateReminder: (payload) =>
      ipcRenderer.invoke(CHANNELS.PRODUCTIVITY_UPDATE_REMINDER, payload),
    completeReminder: (idOrTitle) =>
      ipcRenderer.invoke(CHANNELS.PRODUCTIVITY_COMPLETE_REMINDER, idOrTitle),
    cancelReminder: (idOrTitle) =>
      ipcRenderer.invoke(CHANNELS.PRODUCTIVITY_CANCEL_REMINDER, idOrTitle),

    listNotes: (filters) => ipcRenderer.invoke(CHANNELS.PRODUCTIVITY_LIST_NOTES, filters),
    createNote: (payload) => ipcRenderer.invoke(CHANNELS.PRODUCTIVITY_CREATE_NOTE, payload),
    updateNote: (payload) => ipcRenderer.invoke(CHANNELS.PRODUCTIVITY_UPDATE_NOTE, payload),
    pinNote: (payload) => ipcRenderer.invoke(CHANNELS.PRODUCTIVITY_PIN_NOTE, payload),
    deleteNote: (idOrTitle) =>
      ipcRenderer.invoke(CHANNELS.PRODUCTIVITY_DELETE_NOTE, idOrTitle),

    onUpdated: (callback) => subscribe(CHANNELS.PRODUCTIVITY_UPDATED, callback),
    onOpenReminder: (callback) => subscribe(CHANNELS.PRODUCTIVITY_OPEN_REMINDER, callback),
  }),

  desktop: Object.freeze({
    listApps: (filters) => ipcRenderer.invoke(CHANNELS.DESKTOP_LIST_APPS, filters),
    selectAndRegisterApp: (payload) => ipcRenderer.invoke(CHANNELS.DESKTOP_SELECT_APP, payload),
    updateApp: (payload) => ipcRenderer.invoke(CHANNELS.DESKTOP_UPDATE_APP, payload),
    removeApp: (idOrName) => ipcRenderer.invoke(CHANNELS.DESKTOP_REMOVE_APP, idOrName),
    launchApp: (idOrName) => ipcRenderer.invoke(CHANNELS.DESKTOP_LAUNCH_APP, idOrName),

    listWebsites: (filters) => ipcRenderer.invoke(CHANNELS.DESKTOP_LIST_WEBSITES, filters),
    addWebsite: (payload) => ipcRenderer.invoke(CHANNELS.DESKTOP_ADD_WEBSITE, payload),
    updateWebsite: (payload) => ipcRenderer.invoke(CHANNELS.DESKTOP_UPDATE_WEBSITE, payload),
    removeWebsite: (idOrName) => ipcRenderer.invoke(CHANNELS.DESKTOP_REMOVE_WEBSITE, idOrName),
    openWebsite: (idOrUrl) => ipcRenderer.invoke(CHANNELS.DESKTOP_OPEN_WEBSITE, idOrUrl),

    listFolders: (filters) => ipcRenderer.invoke(CHANNELS.DESKTOP_LIST_FOLDERS, filters),
    selectAndRegisterFolder: (payload) =>
      ipcRenderer.invoke(CHANNELS.DESKTOP_SELECT_FOLDER, payload),
    updateFolder: (payload) => ipcRenderer.invoke(CHANNELS.DESKTOP_UPDATE_FOLDER, payload),
    removeFolder: (idOrName) => ipcRenderer.invoke(CHANNELS.DESKTOP_REMOVE_FOLDER, idOrName),
    openFolder: (idOrName) => ipcRenderer.invoke(CHANNELS.DESKTOP_OPEN_FOLDER, idOrName),

    readClipboard: () => ipcRenderer.invoke(CHANNELS.DESKTOP_CLIPBOARD_READ),
    writeClipboard: (text) => ipcRenderer.invoke(CHANNELS.DESKTOP_CLIPBOARD_WRITE, text),

    listQuickActions: () => ipcRenderer.invoke(CHANNELS.DESKTOP_LIST_QUICK_ACTIONS),
    createQuickAction: (payload) =>
      ipcRenderer.invoke(CHANNELS.DESKTOP_CREATE_QUICK_ACTION, payload),
    updateQuickAction: (payload) =>
      ipcRenderer.invoke(CHANNELS.DESKTOP_UPDATE_QUICK_ACTION, payload),
    deleteQuickAction: (idOrName) =>
      ipcRenderer.invoke(CHANNELS.DESKTOP_DELETE_QUICK_ACTION, idOrName),
    executeQuickAction: (idOrName) =>
      ipcRenderer.invoke(CHANNELS.DESKTOP_EXECUTE_QUICK_ACTION, idOrName),
    cancelQuickActionRun: (runId) =>
      ipcRenderer.invoke(CHANNELS.DESKTOP_CANCEL_QUICK_ACTION, runId),
    onQuickActionProgress: (callback) =>
      subscribe(CHANNELS.DESKTOP_QUICK_ACTION_PROGRESS, callback),
    onNavigateTab: (callback) => subscribe(CHANNELS.DESKTOP_NAVIGATE_TAB, callback),
  }),

  music: Object.freeze({
    getLibrary: (filters) => ipcRenderer.invoke(CHANNELS.MUSIC_GET_LIBRARY, filters),
    importFiles: () => ipcRenderer.invoke(CHANNELS.MUSIC_IMPORT_FILES),
    importFolder: () => ipcRenderer.invoke(CHANNELS.MUSIC_IMPORT_FOLDER),
    removeTrack: (trackId) => ipcRenderer.invoke(CHANNELS.MUSIC_REMOVE_TRACK, trackId),
    createPlaylist: (name) => ipcRenderer.invoke(CHANNELS.MUSIC_CREATE_PLAYLIST, name),
    deletePlaylist: (idOrName) => ipcRenderer.invoke(CHANNELS.MUSIC_DELETE_PLAYLIST, idOrName),
    addToPlaylist: (playlistId, trackId) =>
      ipcRenderer.invoke(CHANNELS.MUSIC_ADD_TO_PLAYLIST, { playlistId, trackId }),
    removeFromPlaylist: (playlistId, trackId) =>
      ipcRenderer.invoke(CHANNELS.MUSIC_REMOVE_FROM_PLAYLIST, { playlistId, trackId }),

    getState: () => ipcRenderer.invoke(CHANNELS.MUSIC_GET_STATE),
    play: (trackIdOrQuery) => ipcRenderer.invoke(CHANNELS.MUSIC_PLAY, trackIdOrQuery),
    pause: () => ipcRenderer.invoke(CHANNELS.MUSIC_PAUSE),
    next: () => ipcRenderer.invoke(CHANNELS.MUSIC_NEXT),
    previous: () => ipcRenderer.invoke(CHANNELS.MUSIC_PREVIOUS),
    seek: (seconds) => ipcRenderer.invoke(CHANNELS.MUSIC_SEEK, seconds),
    setVolume: (volume) => ipcRenderer.invoke(CHANNELS.MUSIC_SET_VOLUME, volume),
    setShuffle: (enabled) => ipcRenderer.invoke(CHANNELS.MUSIC_SET_SHUFFLE, enabled),
    setRepeat: (mode) => ipcRenderer.invoke(CHANNELS.MUSIC_SET_REPEAT, mode),
    playPlaylist: (idOrName) => ipcRenderer.invoke(CHANNELS.MUSIC_PLAY_PLAYLIST, idOrName),
    addToQueue: (trackIdOrQuery) => ipcRenderer.invoke(CHANNELS.MUSIC_ADD_TO_QUEUE, trackIdOrQuery),
    removeFromQueue: (index) => ipcRenderer.invoke(CHANNELS.MUSIC_REMOVE_FROM_QUEUE, index),
    reportState: (report) => ipcRenderer.send(CHANNELS.MUSIC_REPORT_STATE, report),
    onCommand: (callback) => subscribe(CHANNELS.MUSIC_COMMAND, callback),
    onStateChange: (callback) => subscribe(CHANNELS.MUSIC_STATE_CHANGED, callback),
    getSpotifyStatus: () => ipcRenderer.invoke(CHANNELS.MUSIC_SPOTIFY_STATUS),
  }),

  files: Object.freeze({
    selectDocument: () => ipcRenderer.invoke(CHANNELS.FILES_SELECT_DOCUMENT),
    ingestDroppedFiles: (droppedFiles) => {
      try {
        const list = droppedFiles ? Array.from(droppedFiles) : [];
        const paths = list
          .map((file) => {
            try {
              return webUtils.getPathForFile(file);
            } catch {
              return '';
            }
          })
          .filter((p) => typeof p === 'string' && p.length > 0);

        if (paths.length === 0) {
          return Promise.resolve({
            ok: false,
            files: [],
            errors: ['Could not read dropped file locations.'],
            error: 'Could not read dropped file locations.',
          });
        }
        return ipcRenderer.invoke(CHANNELS.FILES_REGISTER_DROPPED, paths);
      } catch {
        return Promise.resolve({
          ok: false,
          files: [],
          errors: ['Failed to process dropped files.'],
          error: 'Failed to process dropped files.',
        });
      }
    },
    removeSelected: (fileId) => {
      if (typeof fileId !== 'string') {
        return Promise.resolve({ ok: false, removed: false });
      }
      return ipcRenderer.invoke(CHANNELS.FILES_REMOVE_SELECTED, fileId);
    },
    convertDocument: (fileId, targetFormat) => {
      if (typeof fileId !== 'string' || typeof targetFormat !== 'string') {
        return Promise.resolve({ ok: false, error: 'Invalid conversion arguments.' });
      }
      return ipcRenderer.invoke(CHANNELS.FILES_CONVERT_DOCUMENT, {
        fileId,
        targetFormat,
      });
    },
    saveGenerated: (generatedId) => {
      if (typeof generatedId !== 'string') {
        return Promise.resolve({ ok: false, error: 'Invalid generated file reference.' });
      }
      return ipcRenderer.invoke(CHANNELS.FILES_SAVE_GENERATED, generatedId);
    },
  }),

  memory: Object.freeze({
    list: (filters) => ipcRenderer.invoke(CHANNELS.MEMORY_LIST, filters),
    getOverview: () => ipcRenderer.invoke(CHANNELS.MEMORY_GET_OVERVIEW),
    create: (payload) => ipcRenderer.invoke(CHANNELS.MEMORY_CREATE, payload),
    update: (payload) => ipcRenderer.invoke(CHANNELS.MEMORY_UPDATE, payload),
    pin: (idOrTitle) => ipcRenderer.invoke(CHANNELS.MEMORY_PIN, idOrTitle),
    unpin: (idOrTitle) => ipcRenderer.invoke(CHANNELS.MEMORY_UNPIN, idOrTitle),
    remove: (idOrTitle) => ipcRenderer.invoke(CHANNELS.MEMORY_DELETE, idOrTitle),
    deleteAll: (confirmToken) => ipcRenderer.invoke(CHANNELS.MEMORY_DELETE_ALL, confirmToken),
    exportJson: () => ipcRenderer.invoke(CHANNELS.MEMORY_EXPORT_JSON),
    exportFile: () => ipcRenderer.invoke(CHANNELS.MEMORY_EXPORT_FILE),
    importJson: (rawJson) => ipcRenderer.invoke(CHANNELS.MEMORY_IMPORT_JSON, rawJson),
    importFile: () => ipcRenderer.invoke(CHANNELS.MEMORY_IMPORT_FILE),
    saveSuggestion: (payload) => ipcRenderer.invoke(CHANNELS.MEMORY_SAVE_SUGGESTION, payload),
    dismissSuggestion: (payload) => ipcRenderer.invoke(CHANNELS.MEMORY_DISMISS_SUGGESTION, payload),
    onUpdated: (callback) => subscribe(CHANNELS.MEMORY_UPDATED, callback),
    onSuggestion: (callback) => subscribe(CHANNELS.AI_MEMORY_SUGGESTION, callback),
  }),
});
