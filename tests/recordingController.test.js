import assert from 'node:assert/strict';
import test from 'node:test';
import { createRecordingController } from '../src/voice/recordingController.js';

function createMediaHarness() {
  const tracks = [{ stopped: false, stop() { this.stopped = true; } }];
  const stream = { getTracks: () => tracks };

  class FakeMediaRecorder {
    constructor() {
      this.state = 'inactive';
      this.mimeType = 'audio/webm';
      this.ondataavailable = null;
      this.onstop = null;
      this.onerror = null;
    }
    start() {
      this.state = 'recording';
    }
    stop() {
      if (this.state === 'inactive') return;
      this.state = 'inactive';
      this.ondataavailable?.({ data: new Blob(['sample audio'], { type: this.mimeType }) });
      this.onstop?.();
    }
  }

  return { tracks, stream, FakeMediaRecorder };
}

test('push-to-talk stops tracks and retains a completed recording in memory', async () => {
  const { tracks, stream, FakeMediaRecorder } = createMediaHarness();
  const controller = createRecordingController({
    getUserMedia: async () => stream,
    MediaRecorderImpl: FakeMediaRecorder,
  });

  assert.equal(await controller.start(), true);
  assert.equal(controller.getSnapshot().status, 'recording');
  controller.stop();

  const result = controller.getSnapshot();
  assert.equal(result.status, 'idle');
  assert.equal(result.recording.type, 'audio/webm');
  assert.equal(await result.recording.text(), 'sample audio');
  assert.equal(tracks[0].stopped, true);
});

test('cancel discards recording data and stops microphone tracks', async () => {
  const { tracks, stream, FakeMediaRecorder } = createMediaHarness();
  const controller = createRecordingController({
    getUserMedia: async () => stream,
    MediaRecorderImpl: FakeMediaRecorder,
  });

  await controller.start();
  controller.cancel();

  assert.equal(controller.getSnapshot().recording, null);
  assert.equal(tracks[0].stopped, true);
});

test('overlapping starts are rejected and a released pending request is cleaned up', async () => {
  const { tracks, stream, FakeMediaRecorder } = createMediaHarness();
  let resolvePermission;
  const controller = createRecordingController({
    getUserMedia: () => new Promise((resolve) => { resolvePermission = resolve; }),
    MediaRecorderImpl: FakeMediaRecorder,
  });

  const pendingStart = controller.start();
  assert.equal(await controller.start(), false);
  controller.stop();
  resolvePermission(stream);

  assert.equal(await pendingStart, false);
  assert.equal(controller.getSnapshot().status, 'idle');
  assert.equal(tracks[0].stopped, true);
});

test('permission denial is surfaced without retaining audio', async () => {
  const { FakeMediaRecorder } = createMediaHarness();
  const controller = createRecordingController({
    getUserMedia: async () => {
      const error = new Error('denied');
      error.name = 'NotAllowedError';
      throw error;
    },
    MediaRecorderImpl: FakeMediaRecorder,
  });

  assert.equal(await controller.start(), false);
  assert.equal(controller.getSnapshot().status, 'idle');
  assert.match(controller.getSnapshot().error, /permission was denied/i);
  assert.equal(controller.getSnapshot().recording, null);
});

test('disposing during a pending permission request stops late microphone tracks', async () => {
  const { tracks, stream, FakeMediaRecorder } = createMediaHarness();
  let resolvePermission;
  const controller = createRecordingController({
    getUserMedia: () => new Promise((resolve) => { resolvePermission = resolve; }),
    MediaRecorderImpl: FakeMediaRecorder,
  });

  const pendingStart = controller.start();
  controller.dispose();
  resolvePermission(stream);

  assert.equal(await pendingStart, false);
  assert.equal(tracks[0].stopped, true);
  assert.equal(controller.getSnapshot().recording, null);
});

test('disposing during recording stops the tracks and discards captured chunks', async () => {
  const { tracks, stream, FakeMediaRecorder } = createMediaHarness();
  const controller = createRecordingController({
    getUserMedia: async () => stream,
    MediaRecorderImpl: FakeMediaRecorder,
  });

  await controller.start();
  controller.dispose();

  assert.equal(tracks[0].stopped, true);
  assert.equal(controller.getSnapshot().recording, null);
});
