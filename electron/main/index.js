import { app, globalShortcut, protocol, session } from 'electron';
import { IPC_CHANNELS } from './constants.js';
import { createConfigStore } from './configStore.js';
import { createWindowManager } from './windowManager.js';
import { createShortcutManager } from './shortcutManager.js';
import { createTrayManager } from './trayManager.js';
import { createOllamaService } from './ollamaService.js';
import { createDocumentService } from './documentService.js';
import { createProductivityDatabase } from './db/database.js';
import { createTasksStore } from './productivity/tasksStore.js';
import { createRemindersStore } from './productivity/remindersStore.js';
import { createReminderService } from './productivity/reminderService.js';
import { createOverviewService } from './productivity/overviewService.js';
import { createDailyBriefingService } from './productivity/dailyBriefingService.js';
import { createNotesStore } from './tools/notesStore.js';
import { createAppLauncherService } from './desktop/appLauncherService.js';
import { createWebsiteLauncherService } from './desktop/websiteLauncherService.js';
import { createFolderShortcutsService } from './desktop/folderShortcutsService.js';
import { createClipboardService } from './desktop/clipboardService.js';
import { createQuickActionsService } from './desktop/quickActionsService.js';
import { createMusicLibraryService } from './music/musicLibraryService.js';
import { createMusicPlaybackService } from './music/musicPlaybackService.js';
import { registerAudioProtocol } from './music/musicProtocol.js';
import { createSpotifyArchitectureService } from './music/spotifyService.js';
import { createMemoryStore } from './memory/memoryStore.js';
import { createMemoryExtractor } from './memory/memoryExtractor.js';
import { createMemoryRetriever } from './memory/memoryRetriever.js';
import { createActionEngine } from './tools/index.js';
import { registerIpcHandlers } from './ipcHandlers.js';
import { canGrantMicrophonePermission } from './microphonePermissions.js';
import { createTranscriptionService } from './transcriptionService.js';

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'aether-audio',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      stream: true,
    },
  },
]);

const gotLock = app.requestSingleInstanceLock();
let selectedTextRequestSequence = 0;
const isDevelopment = !app.isPackaged;
if (!gotLock) {
  app.quit();
} else {
  let windowManager = null;
  let shortcutManager = null;
  let trayManager = null;
  let ollamaService = null;
  let documentService = null;
  let dbContainer = null;
  let reminderService = null;
  let clipboardService = null;
  let overviewService = null;
  let dailyBriefingService = null;
  let actionEngine = null;
  let transcriptionService = null;
  let transcriptionIpcLifecycle = null;
  let selectedTextReadInProgress = false;

  function buildFullState() {
    return {
      ...windowManager.getWindowState(),
      shortcut: shortcutManager.getStatus(),
      selectedTextShortcut: shortcutManager.getSelectedTextShortcutStatus(),
      platform: process.platform,
      version: app.getVersion(),
    };
  }

  function sendToRenderer(channel, payload) {
    if (!windowManager) return false;
    const win = windowManager.getBrowserWindow();
    if (win && !win.isDestroyed() && !win.webContents.isDestroyed()) {
      win.webContents.send(channel, payload);
      return true;
    }
    return false;
  }

  async function handleSelectedTextShortcut() {
    if (!windowManager || !clipboardService || selectedTextReadInProgress) {
      if (isDevelopment) {
        console.warn('[SelectedTextAssistant] Shortcut callback skipped; app services are not ready or a read is active.');
      }
      return;
    }
    selectedTextReadInProgress = true;
    try {
      if (isDevelopment) {
        console.info('[SelectedTextAssistant] Clipboard read requested by global shortcut.');
      }
      const result = await clipboardService.readTextExplicit();
      const requestId = ++selectedTextRequestSequence;
      windowManager.expand({ focus: true });
      const delivered = sendToRenderer(IPC_CHANNELS.SELECTED_TEXT_REQUEST, {
        ...result,
        requestId,
      });
      if (isDevelopment) {
        console.info('[SelectedTextAssistant] Clipboard read completed and renderer event sent.', {
          ok: result.ok === true,
          empty: result.empty === true,
          charCount: Number.isSafeInteger(result.charCount) ? result.charCount : null,
          truncated: result.truncated === true,
          delivered,
        });
      }
    } catch (error) {
      console.error(
        '[SelectedTextAssistant] Failed to open panel:',
        error?.code || error?.name || 'Unknown error'
      );
      const requestId = ++selectedTextRequestSequence;
      const delivered = sendToRenderer(IPC_CHANNELS.SELECTED_TEXT_REQUEST, {
        ok: false,
        error: 'Selected Text Assistant could not be opened.',
        requestId,
      });
      if (isDevelopment) {
        console.info('[SelectedTextAssistant] Error result sent to renderer.', {
          ok: false,
          requestId,
          delivered,
        });
      }
    } finally {
      selectedTextReadInProgress = false;
    }
  }

  function broadcastState() {
    sendToRenderer(IPC_CHANNELS.STATE_CHANGED, buildFullState());
  }

  function broadcastProductivityUpdate() {
    if (!overviewService) return;
    sendToRenderer(IPC_CHANNELS.PRODUCTIVITY_UPDATED, overviewService.getDashboardData());
  }

  let memoryStoreRef = null;
  function broadcastMemoryUpdate() {
    if (!memoryStoreRef) return;
    sendToRenderer(IPC_CHANNELS.MEMORY_UPDATED, {
      memories: memoryStoreRef.listMemories({}),
      overview: memoryStoreRef.getOverview(),
    });
  }

  app.on('second-instance', () => {
    if (windowManager) {
      windowManager.expand({ focus: true });
    }
  });

  app.whenReady().then(async () => {
    const configStore = createConfigStore();
    configStore.load();

    windowManager = createWindowManager({
      configStore,
      onStateChange: () => {
        broadcastState();
      },
    });
    session.defaultSession.setPermissionRequestHandler(
      (webContents, permission, callback, details) => {
        const win = windowManager.getBrowserWindow();
        callback(
          canGrantMicrophonePermission({
            permission,
            mediaTypes: details?.mediaTypes,
            isMainFrame: details?.isMainFrame,
            requestingUrl: details?.requestingUrl,
            applicationUrl: webContents.getURL(),
            isApplicationWindow: Boolean(win && !win.isDestroyed() && webContents === win.webContents),
            isExpanded: windowManager.getWindowState().expanded,
          })
        );
      }
    );

    shortcutManager = createShortcutManager({
      configStore,
      globalShortcutApi: globalShortcut,
      isDevelopment,
      onTrigger: () => {
        if (windowManager) {
          windowManager.toggle();
        }
      },
      onSelectedTextTrigger: () => void handleSelectedTextShortcut(),
      onStatusChange: () => {
        broadcastState();
      },
    });

    documentService = createDocumentService();
    transcriptionService = createTranscriptionService({
      userDataPath: app.getPath('userData'),
    });

    dbContainer = await createProductivityDatabase();
    const tasksStore = createTasksStore(dbContainer.db);
    const remindersStore = createRemindersStore(dbContainer.db);
    const notesStore = createNotesStore(dbContainer.db);
    overviewService = createOverviewService({ tasksStore, remindersStore, notesStore });

    // Phase 8: Persistent local memory system
    const memoryStore = createMemoryStore(dbContainer.db);
    memoryStoreRef = memoryStore;
    const memoryExtractor = createMemoryExtractor({ db: dbContainer.db });
    const memoryRetriever = createMemoryRetriever(memoryStore);

    // Independent desktop intelligence & local music services
    const appLauncherService = createAppLauncherService(dbContainer.db);
    const websiteLauncherService = createWebsiteLauncherService(dbContainer.db);
    const folderShortcutsService = createFolderShortcutsService(dbContainer.db);
    clipboardService = createClipboardService();

    const musicLibraryService = createMusicLibraryService(dbContainer.db);
    registerAudioProtocol({ protocol, musicLibraryService });

    const musicPlaybackService = createMusicPlaybackService({
      libraryService: musicLibraryService,
      sendAudioCommand: (cmd) => {
        sendToRenderer(IPC_CHANNELS.MUSIC_COMMAND, cmd);
      },
      onStateChange: (playbackState) => {
        sendToRenderer(IPC_CHANNELS.MUSIC_STATE_CHANGED, playbackState);
      },
    });

    const spotifyService = createSpotifyArchitectureService();

    const quickActionsService = createQuickActionsService(dbContainer.db, {
      appLauncherService,
      websiteLauncherService,
      folderShortcutsService,
      musicPlaybackService,
      onNavigateTab: (tab) => {
        sendToRenderer(IPC_CHANNELS.DESKTOP_NAVIGATE_TAB, { tab });
      },
      onRunProgress: (run) => {
        sendToRenderer(IPC_CHANNELS.DESKTOP_QUICK_ACTION_PROGRESS, run);
      },
    });

    reminderService = createReminderService({
      remindersStore,
      onReminderTriggered: () => {
        broadcastProductivityUpdate();
      },
      onNotificationClick: (reminder) => {
        if (windowManager) {
          windowManager.expand({ focus: true });
        }
        sendToRenderer(IPC_CHANNELS.PRODUCTIVITY_OPEN_REMINDER, {
          reminderId: reminder.id,
        });
      },
    });

    actionEngine = createActionEngine({
      tasksStore,
      remindersStore,
      notesStore,
      memoryStore,
      reminderService,
      appLauncherService,
      websiteLauncherService,
      folderShortcutsService,
      quickActionsService,
      musicLibraryService,
      musicPlaybackService,
      onActionUpdated: (action) => {
        if (ollamaService) {
          ollamaService.syncActionIntoMessages(action);
        }
      },
      onProductivityChanged: () => {
        broadcastProductivityUpdate();
      },
      onMemoryChanged: () => {
        broadcastMemoryUpdate();
      },
    });

    ollamaService = createOllamaService({
      toolRegistry: actionEngine.toolRegistry,
      toolExecutor: actionEngine.toolExecutor,
      memoryStore,
      memoryRetriever,
      memoryExtractor,
      onMemoryChanged: () => {
        broadcastMemoryUpdate();
      },
      onMemorySuggestion: (payload) => {
        sendToRenderer(IPC_CHANNELS.AI_MEMORY_SUGGESTION, payload);
      },
      onStatusChange: (status) => {
        sendToRenderer(IPC_CHANNELS.AI_STATUS_CHANGED, status);
      },
      onStreamChunk: (chunk) => {
        sendToRenderer(IPC_CHANNELS.AI_STREAM_CHUNK, chunk);
      },
      onStreamEnd: (result) => {
        sendToRenderer(IPC_CHANNELS.AI_STREAM_END, result);
      },
      onProcessingStage: (stageInfo) => {
        sendToRenderer(IPC_CHANNELS.AI_PROCESSING_STAGE, stageInfo);
      },
      onActionUpdated: (payload) => {
        sendToRenderer(IPC_CHANNELS.ACTIONS_UPDATED, payload);
      },
      onClipboardChunk: (payload) => {
        sendToRenderer(IPC_CHANNELS.AI_CLIPBOARD_CHUNK, payload);
      },
      onClipboardEnd: (payload) => {
        sendToRenderer(IPC_CHANNELS.AI_CLIPBOARD_END, payload);
      },
    });

    dailyBriefingService = createDailyBriefingService({
      tasksStore,
      remindersStore,
      generateSummary: (productivityData) =>
        ollamaService.generateDailyBriefing(productivityData),
    });

    trayManager = createTrayManager({
      onOpen: () => {
        if (windowManager) {
          windowManager.expand({ focus: true });
        }
      },
      onQuit: () => {
        if (windowManager) {
          windowManager.setQuitting(true);
        }
        app.quit();
      },
    });

    transcriptionIpcLifecycle = registerIpcHandlers({
      windowManager,
      shortcutManager,
      ollamaService,
      documentService,
      toolRegistry: actionEngine.toolRegistry,
      tasksStore,
      remindersStore,
      dailyBriefingService,
      notesStore,
      memoryStore,
      memoryExtractor,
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
      transcriptionService,
      onProductivityChanged: broadcastProductivityUpdate,
      onMemoryChanged: broadcastMemoryUpdate,
      buildFullState,
    });

    const appWindow = windowManager.createWindow();
    appWindow.webContents.once('did-finish-load', () => {
      if (isDevelopment) {
        console.info('[SelectedTextAssistant] Renderer finished loading; registering global shortcuts.');
      }
      shortcutManager.init();
      broadcastState();
    });
    trayManager.create();
    reminderService.start();
    void ollamaService.checkConnection();
  });

  app.on('window-all-closed', () => {
    // Keep desktop companion running in tray unless explicitly quit
  });

  app.on('will-quit', () => {
    transcriptionIpcLifecycle?.cancelActiveTranscriptions();
    if (reminderService) {
      reminderService.stop();
    }
    if (ollamaService) {
      ollamaService.abortGeneration();
    }
    if (documentService) {
      documentService.clearAll();
    }
    if (dbContainer) {
      dbContainer.close();
    }
    if (shortcutManager) {
      shortcutManager.unregisterAll();
    }
    if (trayManager) {
      trayManager.destroy();
    }
  });
}
