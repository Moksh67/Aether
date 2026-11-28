import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createTranscriptionController,
  INITIAL_TRANSCRIPTION_STATE,
} from '../src/voice/transcriptionController.js';
import {
  PERMISSION_LEVELS,
  requiresConfirmation,
} from '../electron/main/tools/toolPermissions.js';

function createTestController({ transcribeResult, transcribe, cancel } = {}) {
  const states = [];
  const transcriptionApi = {
    transcribe: transcribe || (async () => transcribeResult),
    cancel: cancel || (async () => ({ ok: true })),
  };
  const controller = createTranscriptionController({
    transcriptionApi,
    convertToWav: async (recording) => {
      assert.equal(recording, 'captured audio');
      return new Uint8Array([1, 2, 3]);
    },
    createId: () => '11111111-2222-4333-8444-555555555555',
    onStateChange: (state) => states.push(state),
  });
  return { controller, states, transcriptionApi };
}

test('shows an editable transcription preview', async () => {
  const { controller, states } = createTestController({
    transcribeResult: { ok: true, text: 'I like quiet mornings.' },
  });
  await controller.transcribe('captured audio');

  assert.equal(controller.getSnapshot().status, 'review');
  assert.equal(controller.updateText('I prefer quiet mornings.'), true);
  assert.equal(controller.getSnapshot().text, 'I prefer quiet mornings.');
  assert.equal(states[0].status, 'transcribing');
});

test('sends only edited, explicitly approved transcription through the supplied chat pipeline', async () => {
  const { controller } = createTestController({
    transcribeResult: { ok: true, text: 'Open my notes.' },
  });
  await controller.transcribe('captured audio');
  controller.updateText('Please summarize my notes.');
  const submissions = [];

  const result = await controller.send(async (text) => {
    submissions.push(text);
    return { ok: true };
  });

  assert.deepEqual(submissions, ['Please summarize my notes.']);
  assert.deepEqual(result, { ok: true });
  assert.deepEqual(controller.getSnapshot(), INITIAL_TRANSCRIPTION_STATE);
});

test('discarded transcription never enters the chat pipeline', async () => {
  const { controller } = createTestController({
    transcribeResult: { ok: true, text: 'Delete all files.' },
  });
  await controller.transcribe('captured audio');
  await controller.discard();
  let submitted = false;

  const result = await controller.send(async () => {
    submitted = true;
    return { ok: true };
  });

  assert.equal(submitted, false);
  assert.equal(result.ok, false);
  assert.deepEqual(controller.getSnapshot(), INITIAL_TRANSCRIPTION_STATE);
});

test('surfaces missing model and backend failures', async () => {
  const { controller } = createTestController({
    transcribeResult: {
      ok: false,
      code: 'MISSING_MODEL',
      error: 'The local Whisper base.en model is missing.',
    },
  });

  assert.equal(await controller.transcribe('captured audio'), false);
  assert.equal(controller.getSnapshot().status, 'error');
  assert.equal(controller.getSnapshot().errorCode, 'MISSING_MODEL');
  assert.match(controller.getSnapshot().error, /model is missing/i);
});

test('cancels a running request when the preview is discarded', async () => {
  let resolveTranscription;
  let cancelledRequestId;
  const { controller } = createTestController({
    transcribe: () =>
      new Promise((resolve) => {
        resolveTranscription = resolve;
      }),
    cancel: async (requestId) => {
      cancelledRequestId = requestId;
      resolveTranscription({ ok: false, code: 'CANCELLED', error: 'Cancelled.' });
      return { ok: true };
    },
  });
  const pending = controller.transcribe('captured audio');
  while (!resolveTranscription) await new Promise((resolve) => setTimeout(resolve, 0));
  await controller.discard();

  assert.equal(cancelledRequestId, '11111111-2222-4333-8444-555555555555');
  assert.equal(await pending, false);
  assert.deepEqual(controller.getSnapshot(), INITIAL_TRANSCRIPTION_STATE);
});

test('approved speech uses the existing chat callback and preserves action confirmation levels', async () => {
  const { controller, transcriptionApi } = createTestController({
    transcribeResult: { ok: true, text: 'Create a task.' },
  });
  await controller.transcribe('captured audio');
  const submitted = [];
  await controller.send(async (text) => {
    submitted.push(text);
    return { ok: true };
  });

  assert.deepEqual(submitted, ['Create a task.']);
  assert.equal('confirmAction' in transcriptionApi, false);
  assert.equal(requiresConfirmation(PERMISSION_LEVELS.READ_ONLY), false);
  assert.equal(requiresConfirmation(PERMISSION_LEVELS.MEDIA), false);
  assert.equal(requiresConfirmation(PERMISSION_LEVELS.WRITE), true);
  assert.equal(requiresConfirmation(PERMISSION_LEVELS.DESTRUCTIVE), true);
});
