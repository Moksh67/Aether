import { DEFAULT_SELECTED_TEXT_SHORTCUT } from '../../src/utils/keyboardShortcut.js';

export const ORB_WINDOW_SIZE = Object.freeze({
  width: 88,
  height: 88,
});

export const PANEL_WINDOW_SIZE = Object.freeze({
  width: 416,
  height: 576,
});

export const DEFAULT_SHORTCUT = 'CommandOrControl+Shift+Space';
export { DEFAULT_SELECTED_TEXT_SHORTCUT };

export const COLLAPSE_ANIMATION_MS = 220;

export const SCREEN_EDGE_MARGIN = 20;

export const OLLAMA_CONFIG = Object.freeze({
  BASE_URL: 'http://127.0.0.1:11434',
  MODEL: 'qwen2.5:3b',
  HEALTH_TIMEOUT_MS: 4000,
  CHAT_INITIAL_TIMEOUT_MS: 25000,
  CHAT_STREAM_IDLE_TIMEOUT_MS: 30000,
  CHUNK_TIMEOUT_MS: 45000,
  ROUTER_TIMEOUT_MS: 15000,
  MAX_PROMPT_LENGTH: 16000,
});

export const FILE_LIMITS = Object.freeze({
  ALLOWED_EXTENSIONS: Object.freeze(['.pdf', '.txt', '.docx']),
  MAX_FILE_SIZE_BYTES: 20 * 1024 * 1024, // 20 MB
  MAX_EXTRACTED_CHARS: 300000,
  CHUNK_SIZE_CHARS: 3200,
  CHUNK_OVERLAP_CHARS: 200,
  MAX_CHUNKS: 18,
  MAX_BATCH_FILES: 10,
});

export const SUPPORTED_CONVERSIONS = Object.freeze({
  txt: Object.freeze(['pdf', 'docx']),
  docx: Object.freeze(['txt']),
  pdf: Object.freeze([]),
});

export const IPC_CHANNELS = Object.freeze({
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
