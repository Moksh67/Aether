import assert from 'node:assert/strict';
import test from 'node:test';
import { createOllamaService } from '../electron/main/ollamaService.js';

test('generates the briefing with local Ollama without changing chat history', async () => {
  const originalFetch = globalThis.fetch;
  let requestUrl;
  let requestPayload;
  globalThis.fetch = async (url, options) => {
    requestUrl = url;
    requestPayload = JSON.parse(options.body);
    return {
      ok: true,
      json: async () => ({ message: { content: 'Start with the overdue report.' } }),
    };
  };

  try {
    const service = createOllamaService();
    const result = await service.generateDailyBriefing({
      localDate: '2026-11-28',
      overdueTaskCount: 1,
      overdueTasks: [{ title: 'Send report' }],
    });

    assert.equal(result.ok, true);
    assert.equal(result.summary, 'Start with the overdue report.');
    assert.equal(requestUrl, 'http://127.0.0.1:11434/api/chat');
    assert.equal(requestPayload.model, 'qwen2.5:3b');
    assert.equal(requestPayload.stream, false);
    assert.match(requestPayload.messages[0].content, /untrusted data/i);
    assert.match(requestPayload.messages[1].content, /Send report/);
    assert.equal(service.getState().messages.length, 0);
    assert.equal(service.getState().isGenerating, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('reports local Ollama failures without adding a chat message', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    const error = new Error('Connection refused');
    error.code = 'ECONNREFUSED';
    throw error;
  };

  try {
    const service = createOllamaService();
    const result = await service.generateDailyBriefing({ localDate: '2026-11-28' });

    assert.equal(result.ok, false);
    assert.equal(typeof result.error, 'string');
    assert.equal(service.getState().messages.length, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('does not send productivity data to a non-local Ollama host', async () => {
  const originalFetch = globalThis.fetch;
  let requestMade = false;
  globalThis.fetch = async () => {
    requestMade = true;
    throw new Error('Unexpected network request');
  };

  try {
    const service = createOllamaService({ baseUrl: 'https://example.com' });
    const result = await service.generateDailyBriefing({ localDate: '2026-11-28' });

    assert.equal(result.ok, false);
    assert.match(result.error, /local Ollama/i);
    assert.equal(requestMade, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
