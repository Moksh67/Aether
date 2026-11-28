import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_PUSH_TO_TALK_SHORTCUT,
  DEFAULT_SELECTED_TEXT_SHORTCUT,
  FALLBACK_SELECTED_TEXT_SHORTCUT,
  acceleratorsMatch,
  isShortcutComponentKey,
  isValidKeyboardAccelerator,
  keyEventToAccelerator,
} from '../src/utils/keyboardShortcut.js';

test('push-to-talk shortcut defaults to a chord distinct from the existing toggle', () => {
  assert.equal(DEFAULT_PUSH_TO_TALK_SHORTCUT, 'CommandOrControl+Alt+R');
  assert.equal(
    keyEventToAccelerator({
      key: 'r',
      ctrlKey: true,
      metaKey: false,
      altKey: true,
      shiftKey: false,
    }),
    DEFAULT_PUSH_TO_TALK_SHORTCUT
  );
});

test('shortcut capture requires modifiers and recognizes release of any chord key', () => {
  assert.equal(
    isValidKeyboardAccelerator(DEFAULT_PUSH_TO_TALK_SHORTCUT),
    true
  );
  assert.equal(isValidKeyboardAccelerator('R'), false);
  assert.equal(
    isShortcutComponentKey({ key: 'Control', ctrlKey: false, altKey: true, shiftKey: false }, DEFAULT_PUSH_TO_TALK_SHORTCUT),
    true
  );
  assert.equal(
    isShortcutComponentKey({ key: 'x', ctrlKey: true, altKey: true, shiftKey: false }, DEFAULT_PUSH_TO_TALK_SHORTCUT),
    false
  );
});

test('shortcut conflict detection normalizes modifier aliases and ordering', () => {
  assert.equal(
    acceleratorsMatch('Ctrl+Alt+R', 'CommandOrControl+Alt+R'),
    true
  );
  assert.equal(
    acceleratorsMatch('CommandOrControl+Shift+Space', DEFAULT_PUSH_TO_TALK_SHORTCUT),
    false
  );
  assert.equal(
    acceleratorsMatch(DEFAULT_SELECTED_TEXT_SHORTCUT, 'Ctrl+Alt+Space'),
    true
  );
  assert.equal(
    acceleratorsMatch(DEFAULT_SELECTED_TEXT_SHORTCUT, 'CommandOrControl+Shift+Space'),
    false
  );
  assert.equal(isValidKeyboardAccelerator(FALLBACK_SELECTED_TEXT_SHORTCUT), true);
  assert.equal(
    acceleratorsMatch(FALLBACK_SELECTED_TEXT_SHORTCUT, DEFAULT_PUSH_TO_TALK_SHORTCUT),
    false
  );
  assert.equal(
    acceleratorsMatch(FALLBACK_SELECTED_TEXT_SHORTCUT, 'CommandOrControl+Shift+Space'),
    false
  );
});
