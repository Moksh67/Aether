import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createClipboardService,
  MAX_CLIPBOARD_TEXT_CHARS,
} from '../electron/main/desktop/clipboardService.js';

test('reports an empty clipboard without treating it as an error', async () => {
  const clipboard = createClipboardService({ clipboardAdapter: { readText: () => '' } });

  const result = await clipboard.readTextExplicit();

  assert.equal(result.ok, true);
  assert.equal(result.empty, true);
  assert.equal(result.text, '');
  assert.equal(result.charCount, 0);
});

test('truncates oversized clipboard text to the configured character limit', async () => {
  const rawText = 'a'.repeat(MAX_CLIPBOARD_TEXT_CHARS + 37);
  const clipboard = createClipboardService({ clipboardAdapter: { readText: () => rawText } });

  const result = await clipboard.readTextExplicit();

  assert.equal(result.ok, true);
  assert.equal(result.truncated, true);
  assert.equal(result.charCount, rawText.length);
  assert.equal(result.text.length, MAX_CLIPBOARD_TEXT_CHARS);
});

test('preserves Unicode, multiline content, and surrounding whitespace', async () => {
  const rawText = '  Hello, 世界 🌎\r\n\tline two\n  ';
  const clipboard = createClipboardService({ clipboardAdapter: { readText: () => rawText } });

  const result = await clipboard.readTextExplicit();

  assert.equal(result.text, rawText);
  assert.equal(result.charCount, rawText.length);
  assert.equal(result.empty, false);
});
