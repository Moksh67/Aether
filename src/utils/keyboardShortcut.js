export const DEFAULT_PUSH_TO_TALK_SHORTCUT = 'CommandOrControl+Alt+R';
export const DEFAULT_SELECTED_TEXT_SHORTCUT = 'CommandOrControl+Alt+Space';
export const FALLBACK_SELECTED_TEXT_SHORTCUT = 'CommandOrControl+Alt+Shift+S';

export function keyEventToAccelerator(event) {
  const modifiers = [];
  if (event.ctrlKey || event.metaKey) modifiers.push('CommandOrControl');
  if (event.altKey) modifiers.push('Alt');
  if (event.shiftKey) modifiers.push('Shift');

  const rawKey = event.key;
  if (['Control', 'Shift', 'Alt', 'Meta'].includes(rawKey)) return null;

  let keyName = rawKey;
  if (rawKey === ' ') keyName = 'Space';
  else if (rawKey === 'ArrowUp') keyName = 'Up';
  else if (rawKey === 'ArrowDown') keyName = 'Down';
  else if (rawKey === 'ArrowLeft') keyName = 'Left';
  else if (rawKey === 'ArrowRight') keyName = 'Right';
  else if (rawKey.length === 1) keyName = rawKey.toUpperCase();

  return modifiers.length > 0 ? [...modifiers, keyName].join('+') : null;
}

export function isValidKeyboardAccelerator(value) {
  if (typeof value !== 'string' || value.length > 64) return false;
  const parts = value.split('+');
  if (parts.length < 2 || parts.some((part) => !part)) return false;
  const modifiers = parts.slice(0, -1);
  const allowedModifiers = new Set(['CommandOrControl', 'Alt', 'Shift']);
  return (
    modifiers.every((part) => allowedModifiers.has(part)) &&
    new Set(modifiers).size === modifiers.length &&
    !allowedModifiers.has(parts[parts.length - 1])
  );
}

export function acceleratorsMatch(left, right) {
  if (typeof left !== 'string' || typeof right !== 'string' || !left || !right) return false;
  function canonicalize(value) {
    return value
      .split('+')
      .map((part) => {
        const normalized = part.trim().toLowerCase();
        if (['ctrl', 'control', 'commandorcontrol', 'cmdorctrl'].includes(normalized)) {
          return 'cmdorctrl';
        }
        if (normalized === 'option') return 'alt';
        if (normalized.startsWith('arrow')) return normalized.slice(5);
        return normalized;
      })
      .sort()
      .join('+');
  }
  return canonicalize(left) === canonicalize(right);
}

export function isShortcutComponentKey(event, accelerator) {
  if (!accelerator) return false;
  const parts = accelerator.split('+');
  const mainKey = parts[parts.length - 1];
  if (keyEventToAccelerator(event) === accelerator) return true;

  if (parts.includes('Alt') && event.key === 'Alt') return true;
  if (parts.includes('Shift') && event.key === 'Shift') return true;
  if (
    parts.includes('CommandOrControl') &&
    (event.key === 'Control' || event.key === 'Meta')
  ) {
    return true;
  }

  const releasedKey = event.key === ' ' ? 'Space' : event.key.toUpperCase();
  return releasedKey === mainKey;
}

export function formatShortcutDisplay(accelerator) {
  if (!accelerator) return 'Not set';
  return accelerator
    .replace(/CommandOrControl/g, 'Ctrl')
    .replace(/Control/g, 'Ctrl');
}
