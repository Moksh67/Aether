import { acceleratorsMatch } from '../../src/utils/keyboardShortcut.js';
import {
  DEFAULT_SELECTED_TEXT_SHORTCUT,
  DEFAULT_SHORTCUT,
} from './constants.js';

export function createShortcutManager({
  configStore,
  globalShortcutApi,
  onTrigger,
  onSelectedTextTrigger,
  onStatusChange,
  isDevelopment = false,
}) {
  let status = {
    accelerator: DEFAULT_SHORTCUT,
    registered: false,
    error: null,
  };
  let selectedTextStatus = {
    accelerator: DEFAULT_SELECTED_TEXT_SHORTCUT,
    registered: false,
    error: null,
  };

  function attemptRegister(label, accelerator, callback) {
    if (isDevelopment) {
      console.info(`[shortcutManager] Registering ${label} shortcut: ${accelerator}`);
    }
    try {
      if (!globalShortcutApi?.register) {
        const error = 'Global shortcuts are unavailable.';
        if (isDevelopment) console.error(`[shortcutManager] ${label} registration failed: ${error}`);
        return { ok: false, error };
      }
      const ok = globalShortcutApi.register(accelerator, callback);
      if (!ok) {
        const error = `Shortcut "${accelerator}" could not be registered (it may already be in use by another application).`;
        if (isDevelopment) console.error(`[shortcutManager] ${label} registration failed: ${error}`);
        return {
          ok: false,
          error,
        };
      }
      if (isDevelopment) {
        console.info(`[shortcutManager] ${label} shortcut registered: ${accelerator}`);
      }
      return { ok: true, error: null };
    } catch (error) {
      if (isDevelopment) {
        console.error(`[shortcutManager] ${label} registration failed: ${error.message}`);
      }
      return {
        ok: false,
        error: `Invalid shortcut "${accelerator}": ${error.message}`,
      };
    }
  }

  function init() {
    const config = configStore.get();
    const configured = config.shortcut || DEFAULT_SHORTCUT;
    const selectedConfigured =
      config.selectedTextShortcut || DEFAULT_SELECTED_TEXT_SHORTCUT;
    const result = attemptRegister('orb toggle', configured, () => {
      if (isDevelopment) console.info('[shortcutManager] Orb toggle callback fired.');
      if (typeof onTrigger === 'function') onTrigger();
    });
    status = {
      accelerator: configured,
      registered: result.ok,
      error: result.error,
    };
    const selectedConflict = acceleratorsMatch(configured, selectedConfigured);
    if (selectedConflict && isDevelopment) {
      console.error(
        '[shortcutManager] Selected Text registration failed: it conflicts with the global toggle shortcut.'
      );
    }
    const selectedResult = selectedConflict
      ? { ok: false, error: 'Selected Text shortcut conflicts with the global toggle shortcut.' }
      : attemptRegister('Selected Text', selectedConfigured, () => {
          if (isDevelopment) console.info('[shortcutManager] Selected Text callback fired.');
          if (typeof onSelectedTextTrigger === 'function') onSelectedTextTrigger();
        });
    selectedTextStatus = {
      accelerator: selectedConfigured,
      registered: selectedResult.ok,
      error: selectedResult.error,
    };
    if (!result.ok && !isDevelopment) {
      console.warn('[shortcutManager] Orb toggle shortcut unavailable:', result.error);
    }
    if (!selectedResult.ok && !isDevelopment) {
      console.warn('[shortcutManager] Selected Text shortcut unavailable:', selectedResult.error);
    }
    return getStatus();
  }

  function updateShortcut(nextAccelerator) {
    if (typeof nextAccelerator !== 'string' || !nextAccelerator.trim()) {
      return {
        ok: false,
        ...getStatus(),
        error: 'Shortcut cannot be empty.',
      };
    }

    const candidate = nextAccelerator.trim();
    if (candidate.length > 64) {
      return {
        ok: false,
        ...getStatus(),
        error: 'Shortcut string is too long.',
      };
    }

    if (acceleratorsMatch(candidate, selectedTextStatus.accelerator)) {
      return {
        ok: false,
        ...getStatus(),
        error: 'The global toggle and Selected Text shortcuts must be different.',
      };
    }

    const previous = { ...status };

    if (previous.registered && previous.accelerator === candidate) {
      return { ok: true, ...getStatus() };
    }

    if (previous.registered) {
      globalShortcutApi.unregister(previous.accelerator);
    }

    const result = attemptRegister('orb toggle', candidate, () => {
      if (isDevelopment) console.info('[shortcutManager] Orb toggle callback fired.');
      if (typeof onTrigger === 'function') onTrigger();
    });
    if (!result.ok) {
      // Restore previous working shortcut if one existed
      if (previous.registered && previous.accelerator !== candidate) {
        const restored = attemptRegister('orb toggle restore', previous.accelerator, () => {
          if (isDevelopment) console.info('[shortcutManager] Orb toggle callback fired.');
          if (typeof onTrigger === 'function') onTrigger();
        });
        status = {
          accelerator: previous.accelerator,
          registered: restored.ok,
          error: result.error,
        };
      } else {
        status = {
          accelerator: candidate,
          registered: false,
          error: result.error,
        };
      }
      if (typeof onStatusChange === 'function') {
        onStatusChange(getStatus());
      }
      return {
        ok: false,
        ...getStatus(),
        error: result.error,
      };
    }

    configStore.setShortcut(candidate);
    status = {
      accelerator: candidate,
      registered: true,
      error: null,
    };
    if (typeof onStatusChange === 'function') {
      onStatusChange(getStatus());
    }
    return {
      ok: true,
      ...getStatus(),
    };
  }

  function resetShortcut() {
    return updateShortcut(DEFAULT_SHORTCUT);
  }

  function updateSelectedTextShortcut(nextAccelerator) {
    if (typeof nextAccelerator !== 'string' || !nextAccelerator.trim()) {
      return {
        ok: false,
        ...getSelectedTextShortcutStatus(),
        error: 'Selected Text shortcut cannot be empty.',
      };
    }

    const candidate = nextAccelerator.trim();
    if (candidate.length > 64) {
      return {
        ok: false,
        ...getSelectedTextShortcutStatus(),
        error: 'Shortcut string is too long.',
      };
    }
    if (acceleratorsMatch(candidate, status.accelerator)) {
      return {
        ok: false,
        ...getSelectedTextShortcutStatus(),
        error: 'The global toggle and Selected Text shortcuts must be different.',
      };
    }
    if (
      selectedTextStatus.registered &&
      selectedTextStatus.accelerator === candidate
    ) {
      return { ok: true, ...getSelectedTextShortcutStatus() };
    }

    const previous = { ...selectedTextStatus };
    if (previous.registered) {
      globalShortcutApi.unregister(previous.accelerator);
    }

    const result = attemptRegister('Selected Text', candidate, () => {
      if (isDevelopment) console.info('[shortcutManager] Selected Text callback fired.');
      if (typeof onSelectedTextTrigger === 'function') onSelectedTextTrigger();
    });
    if (!result.ok) {
      if (previous.registered) {
        const restored = attemptRegister(
          'Selected Text restore',
          previous.accelerator,
          () => {
            if (isDevelopment) console.info('[shortcutManager] Selected Text callback fired.');
            if (typeof onSelectedTextTrigger === 'function') onSelectedTextTrigger();
          }
        );
        selectedTextStatus = {
          accelerator: previous.accelerator,
          registered: restored.ok,
          error: result.error,
        };
      } else {
        selectedTextStatus = {
          accelerator: candidate,
          registered: false,
          error: result.error,
        };
      }
      if (typeof onStatusChange === 'function') onStatusChange(getStatus());
      return { ok: false, ...getSelectedTextShortcutStatus(), error: result.error };
    }

    configStore.setSelectedTextShortcut(candidate);
    selectedTextStatus = { accelerator: candidate, registered: true, error: null };
    if (typeof onStatusChange === 'function') onStatusChange(getStatus());
    return { ok: true, ...getSelectedTextShortcutStatus() };
  }

  function resetSelectedTextShortcut() {
    return updateSelectedTextShortcut(DEFAULT_SELECTED_TEXT_SHORTCUT);
  }

  function getStatus() {
    return { ...status };
  }

  function getSelectedTextShortcutStatus() {
    return { ...selectedTextStatus };
  }

  function unregisterAll() {
    globalShortcutApi?.unregisterAll?.();
    status = {
      ...status,
      registered: false,
    };
    selectedTextStatus = {
      ...selectedTextStatus,
      registered: false,
    };
  }

  return {
    init,
    updateShortcut,
    resetShortcut,
    updateSelectedTextShortcut,
    resetSelectedTextShortcut,
    getStatus,
    getSelectedTextShortcutStatus,
    unregisterAll,
  };
}
