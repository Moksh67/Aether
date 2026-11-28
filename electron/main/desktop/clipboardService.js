export const MAX_CLIPBOARD_TEXT_CHARS = 16000;

async function getElectronClipboard() {
  const { clipboard } = await import('electron');
  return clipboard;
}

export function createClipboardService({ clipboardAdapter = null } = {}) {
  async function readTextExplicit() {
    try {
      const cb = clipboardAdapter || (await getElectronClipboard());
      const raw = cb.readText();
      const text = typeof raw === 'string' ? raw : '';
      const truncated = text.length > MAX_CLIPBOARD_TEXT_CHARS;
      const safeText = truncated ? text.slice(0, MAX_CLIPBOARD_TEXT_CHARS) : text;

      return {
        ok: true,
        text: safeText,
        charCount: text.length,
        truncated,
        empty: safeText.trim().length === 0,
      };
    } catch (error) {
      return {
        ok: false,
        error: `Failed to read clipboard: ${error.message}`,
      };
    }
  }

  async function writeTextExplicit(rawText) {
    if (typeof rawText !== 'string' || !rawText.trim()) {
      return { ok: false, error: 'Cannot copy empty text to clipboard.' };
    }

    try {
      const cb = clipboardAdapter || (await getElectronClipboard());
      cb.writeText(rawText);
      return {
        ok: true,
        charCount: rawText.length,
      };
    } catch (error) {
      return {
        ok: false,
        error: `Failed to write to clipboard: ${error.message}`,
      };
    }
  }

  return {
    readTextExplicit,
    writeTextExplicit,
  };
}
