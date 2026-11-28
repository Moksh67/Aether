import { createToolRegistry } from './toolRegistry.js';
import { createToolExecutor } from './toolExecutor.js';
import { createDateTimeTool } from './tools/dateTimeTool.js';
import { createNotesTools } from './tools/notesTools.js';
import { createTasksTools } from './tools/tasksTools.js';
import { createRemindersTools } from './tools/remindersTools.js';
import { createDesktopTools } from './tools/desktopTools.js';
import { createMusicTools } from './tools/musicTools.js';
import { createMemoryTools } from './tools/memoryTools.js';

export function createActionEngine({
  tasksStore,
  remindersStore,
  notesStore,
  memoryStore = null,
  reminderService = null,
  appLauncherService = null,
  websiteLauncherService = null,
  folderShortcutsService = null,
  quickActionsService = null,
  musicLibraryService = null,
  musicPlaybackService = null,
  onActionUpdated,
  onProductivityChanged,
  onMemoryChanged,
} = {}) {
  const toolRegistry = createToolRegistry();

  toolRegistry.registerTool(createDateTimeTool());

  if (notesStore) {
    for (const noteTool of createNotesTools(notesStore, { onChanged: onProductivityChanged })) {
      toolRegistry.registerTool(noteTool);
    }
  }

  if (tasksStore) {
    for (const taskTool of createTasksTools(tasksStore, { onChanged: onProductivityChanged })) {
      toolRegistry.registerTool(taskTool);
    }
  }

  if (remindersStore) {
    for (const reminderTool of createRemindersTools(remindersStore, {
      reminderService,
      onChanged: onProductivityChanged,
    })) {
      toolRegistry.registerTool(reminderTool);
    }
  }

  for (const desktopTool of createDesktopTools({
    appLauncherService,
    websiteLauncherService,
    folderShortcutsService,
    quickActionsService,
  })) {
    toolRegistry.registerTool(desktopTool);
  }

  if (musicLibraryService && musicPlaybackService) {
    for (const musicTool of createMusicTools({
      libraryService: musicLibraryService,
      playbackService: musicPlaybackService,
    })) {
      toolRegistry.registerTool(musicTool);
    }
  }

  if (memoryStore) {
    for (const memTool of createMemoryTools(memoryStore, { onChanged: onMemoryChanged })) {
      toolRegistry.registerTool(memTool);
    }
  }

  const toolExecutor = createToolExecutor({
    toolRegistry,
    onActionUpdated,
  });

  return {
    toolRegistry,
    toolExecutor,
  };
}
