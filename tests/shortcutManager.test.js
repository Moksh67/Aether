import assert from 'node:assert/strict';
import test from 'node:test';
import { createShortcutManager } from '../electron/main/shortcutManager.js';
import {
  DEFAULT_SELECTED_TEXT_SHORTCUT,
  DEFAULT_SHORTCUT,
} from '../electron/main/constants.js';
import {
  acceleratorsMatch,
  FALLBACK_SELECTED_TEXT_SHORTCUT,
} from '../src/utils/keyboardShortcut.js';

function createHarness({
  shortcut = DEFAULT_SHORTCUT,
  selectedTextShortcut = DEFAULT_SELECTED_TEXT_SHORTCUT,
  blocked = [],
  onTrigger = () => {},
  onSelectedTextTrigger = () => {},
} = {}) {
  const registered = new Map();
  const config = { shortcut, selectedTextShortcut };
  const globalShortcutApi = {
    register(accelerator, callback) {
      if (
        blocked.some((item) => acceleratorsMatch(item, accelerator)) ||
        [...registered.keys()].some((item) => acceleratorsMatch(item, accelerator))
      ) {
        return false;
      }
      registered.set(accelerator, callback);
      return true;
    },
    unregister(accelerator) {
      for (const key of registered.keys()) {
        if (acceleratorsMatch(key, accelerator)) registered.delete(key);
      }
    },
    unregisterAll() {
      registered.clear();
    },
  };
  const configStore = {
    get: () => ({ ...config }),
    setShortcut: (value) => {
      config.shortcut = value;
    },
    setSelectedTextShortcut: (value) => {
      config.selectedTextShortcut = value;
    },
  };

  return {
    config,
    registered,
    manager: createShortcutManager({
      configStore,
      globalShortcutApi,
      onTrigger,
      onSelectedTextTrigger,
    }),
  };
}

test('registers the Selected Text shortcut and invokes only its handler', () => {
  let toggleCount = 0;
  let selectedTextCount = 0;
  const { registered, manager } = createHarness({
    onTrigger: () => toggleCount++,
    onSelectedTextTrigger: () => selectedTextCount++,
  });

  manager.init();
  registered.get(DEFAULT_SELECTED_TEXT_SHORTCUT)();

  assert.equal(manager.getSelectedTextShortcutStatus().registered, true);
  assert.equal(toggleCount, 0);
  assert.equal(selectedTextCount, 1);
});

test('rejects duplicate app shortcuts without unregistering the working shortcut', () => {
  const { registered, manager } = createHarness();
  manager.init();

  const result = manager.updateSelectedTextShortcut('Shift+CommandOrControl+Space');
  const reverseResult = manager.updateShortcut(DEFAULT_SELECTED_TEXT_SHORTCUT);

  assert.equal(result.ok, false);
  assert.match(result.error, /must be different/i);
  assert.equal(reverseResult.ok, false);
  assert.match(reverseResult.error, /must be different/i);
  assert.equal(registered.size, 2);
  assert.equal(manager.getSelectedTextShortcutStatus().accelerator, DEFAULT_SELECTED_TEXT_SHORTCUT);
});

test('reports startup conflicts and restores the previous shortcut after a failed change', () => {
  const { manager } = createHarness({
    blocked: ['CommandOrControl+Alt+T'],
  });
  manager.init();
  const previous = manager.getSelectedTextShortcutStatus().accelerator;

  const result = manager.updateSelectedTextShortcut('CommandOrControl+Alt+T');

  assert.equal(result.ok, false);
  assert.match(result.error, /already be in use/i);
  assert.equal(manager.getSelectedTextShortcutStatus().accelerator, previous);
  assert.equal(manager.getSelectedTextShortcutStatus().registered, true);

  const conflictingStartup = createHarness({
    selectedTextShortcut: DEFAULT_SHORTCUT,
  }).manager;
  const status = conflictingStartup.init();
  assert.equal(status.registered, true);
  assert.equal(conflictingStartup.getSelectedTextShortcutStatus().registered, false);
  assert.match(conflictingStartup.getSelectedTextShortcutStatus().error, /conflicts/i);
});

test('allows an explicit fallback when the default Selected Text shortcut is unavailable', () => {
  let selectedTextCount = 0;
  const { config, registered, manager } = createHarness({
    blocked: [DEFAULT_SELECTED_TEXT_SHORTCUT],
    onSelectedTextTrigger: () => selectedTextCount++,
  });

  manager.init();
  assert.equal(manager.getSelectedTextShortcutStatus().registered, false);
  assert.equal(config.selectedTextShortcut, DEFAULT_SELECTED_TEXT_SHORTCUT);

  const result = manager.updateSelectedTextShortcut(FALLBACK_SELECTED_TEXT_SHORTCUT);
  assert.equal(result.ok, true);
  assert.equal(config.selectedTextShortcut, FALLBACK_SELECTED_TEXT_SHORTCUT);
  registered.get(FALLBACK_SELECTED_TEXT_SHORTCUT)();
  assert.equal(selectedTextCount, 1);
});
