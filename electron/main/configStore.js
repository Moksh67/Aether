import fs from 'node:fs';
import path from 'node:path';
import { app } from 'electron';
import {
  DEFAULT_SELECTED_TEXT_SHORTCUT,
  DEFAULT_SHORTCUT,
} from './constants.js';

const CONFIG_FILENAME = 'assistant-config.json';

function getConfigPath() {
  return path.join(app.getPath('userData'), CONFIG_FILENAME);
}

function isValidPoint(value) {
  return (
    value !== null &&
    typeof value === 'object' &&
    typeof value.x === 'number' &&
    typeof value.y === 'number' &&
    Number.isFinite(value.x) &&
    Number.isFinite(value.y)
  );
}

function sanitizeConfig(raw) {
  const defaults = {
    shortcut: DEFAULT_SHORTCUT,
    selectedTextShortcut: DEFAULT_SELECTED_TEXT_SHORTCUT,
    orbPosition: null,
  };

  if (!raw || typeof raw !== 'object') {
    return defaults;
  }

  const shortcut =
    typeof raw.shortcut === 'string' && raw.shortcut.trim().length > 0 && raw.shortcut.length <= 64
      ? raw.shortcut.trim()
      : DEFAULT_SHORTCUT;
  const selectedTextShortcut =
    typeof raw.selectedTextShortcut === 'string' &&
    raw.selectedTextShortcut.trim().length > 0 &&
    raw.selectedTextShortcut.length <= 64
      ? raw.selectedTextShortcut.trim()
      : DEFAULT_SELECTED_TEXT_SHORTCUT;

  const orbPosition = isValidPoint(raw.orbPosition)
    ? { x: Math.round(raw.orbPosition.x), y: Math.round(raw.orbPosition.y) }
    : null;

  return { shortcut, selectedTextShortcut, orbPosition };
}

export function createConfigStore() {
  let state = {
    shortcut: DEFAULT_SHORTCUT,
    selectedTextShortcut: DEFAULT_SELECTED_TEXT_SHORTCUT,
    orbPosition: null,
  };

  function load() {
    try {
      const configPath = getConfigPath();
      if (!fs.existsSync(configPath)) {
        return { ...state };
      }
      const rawText = fs.readFileSync(configPath, 'utf8');
      const parsed = JSON.parse(rawText);
      state = sanitizeConfig(parsed);
    } catch (error) {
      console.warn('[configStore] Failed to load config, using defaults:', error.message);
      state = sanitizeConfig(null);
    }
    return { ...state };
  }

  function save() {
    try {
      const configPath = getConfigPath();
      fs.mkdirSync(path.dirname(configPath), { recursive: true });
      fs.writeFileSync(configPath, JSON.stringify(state, null, 2), 'utf8');
      return true;
    } catch (error) {
      console.error('[configStore] Failed to save config:', error.message);
      return false;
    }
  }

  function get() {
    return {
      shortcut: state.shortcut,
      selectedTextShortcut: state.selectedTextShortcut,
      orbPosition: state.orbPosition ? { ...state.orbPosition } : null,
    };
  }

  function setShortcut(shortcut) {
    state.shortcut = shortcut;
    save();
  }

  function setSelectedTextShortcut(shortcut) {
    state.selectedTextShortcut = shortcut;
    save();
  }

  function setOrbPosition(point) {
    state.orbPosition = isValidPoint(point)
      ? { x: Math.round(point.x), y: Math.round(point.y) }
      : null;
    save();
  }

  return {
    load,
    get,
    setShortcut,
    setSelectedTextShortcut,
    setOrbPosition,
  };
}
