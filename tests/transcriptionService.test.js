import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  createTranscriptionService,
  validateTranscriptionWav,
} from '../electron/main/transcriptionService.js';

function createWav(samples = [1200, -1200]) {
  const dataLength = samples.length * 2;
  const wav = Buffer.alloc(44 + dataLength);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write('WAVE', 8);
  wav.write('fmt ', 12);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(16_000, 24);
  wav.writeUInt32LE(32_000, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(dataLength, 40);
  samples.forEach((sample, index) => wav.writeInt16LE(sample, 44 + index * 2));
  return wav;
}

async function createServiceDirectories(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'aether-transcription-test-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const userDataPath = path.join(root, 'user-data');
  const setupDirectory = path.join(userDataPath, 'whisper');
  const temporaryPath = path.join(root, 'temporary');
  await fs.mkdir(setupDirectory, { recursive: true });
  await fs.mkdir(temporaryPath);
  return { root, userDataPath, setupDirectory, temporaryPath };
}

async function installTestAssets(setupDirectory, { executable = true, model = true } = {}) {
  if (executable) {
    await fs.writeFile(path.join(setupDirectory, 'whisper-cli.exe'), 'test executable');
  }
  if (model) {
    await fs.writeFile(path.join(setupDirectory, 'ggml-base.en.bin'), 'test model');
  }
}

test('reports a missing local Whisper model without attempting transcription', async (t) => {
  const { userDataPath, setupDirectory, temporaryPath } = await createServiceDirectories(t);
  await installTestAssets(setupDirectory, { model: false });
  const service = createTranscriptionService({
    userDataPath,
    temporaryPath,
    runWhisper: async () => assert.fail('Whisper must not run without the model'),
  });

  assert.deepEqual(await service.getStatus(), {
    ready: false,
    executableAvailable: true,
    modelAvailable: false,
    model: 'base.en',
    modelSize: 'about 142 MiB',
  });
  await assert.rejects(service.transcribe(createWav()), {
    code: 'MISSING_MODEL',
    message: /base\.en model is missing/i,
  });
});

test('rejects empty and malformed audio before running Whisper', async () => {
  assert.throws(() => validateTranscriptionWav(Buffer.alloc(0)), {
    code: 'EMPTY_AUDIO',
  });
  assert.throws(() => validateTranscriptionWav(Buffer.from('not audio')), {
    code: 'INVALID_AUDIO',
  });
  assert.throws(() => validateTranscriptionWav(createWav().subarray(0, 45)), {
    code: 'INVALID_AUDIO',
  });
});

test('transcribes valid WAV data through the local backend and removes temporary audio', async (t) => {
  const { userDataPath, setupDirectory, temporaryPath } = await createServiceDirectories(t);
  await installTestAssets(setupDirectory);
  let audioPath;
  const service = createTranscriptionService({
    userDataPath,
    temporaryPath,
    runWhisper: async (request) => {
      audioPath = request.audioPath;
      assert.equal(path.dirname(request.audioPath).startsWith(temporaryPath), true);
      assert.deepEqual(validateTranscriptionWav(await fs.readFile(request.audioPath)), createWav());
      assert.equal(request.executablePath, path.join(setupDirectory, 'whisper-cli.exe'));
      assert.equal(request.modelPath, path.join(setupDirectory, 'ggml-base.en.bin'));
      return '  hello from local Whisper  ';
    },
  });

  assert.deepEqual(await service.transcribe(createWav()), {
    ok: true,
    text: 'hello from local Whisper',
  });
  await assert.rejects(fs.stat(audioPath), { code: 'ENOENT' });
  assert.deepEqual(await fs.readdir(temporaryPath), []);
});

test('removes temporary audio when the backend fails', async (t) => {
  const { userDataPath, setupDirectory, temporaryPath } = await createServiceDirectories(t);
  await installTestAssets(setupDirectory);
  const service = createTranscriptionService({
    userDataPath,
    temporaryPath,
    runWhisper: async () => {
      throw new Error('backend failure');
    },
  });

  await assert.rejects(service.transcribe(createWav()), /backend failure/);
  assert.deepEqual(await fs.readdir(temporaryPath), []);
});

test('cancels transcription and cleans temporary audio', async (t) => {
  const { userDataPath, setupDirectory, temporaryPath } = await createServiceDirectories(t);
  await installTestAssets(setupDirectory);
  let markStarted;
  const transcriptionStarted = new Promise((resolve) => {
    markStarted = resolve;
  });
  const service = createTranscriptionService({
    userDataPath,
    temporaryPath,
    runWhisper: ({ signal, audioPath }) =>
      new Promise((resolve, reject) => {
        void fs.stat(audioPath).then(() => {
          markStarted();
        });
        signal.addEventListener(
          'abort',
          () => {
            const error = new Error('cancelled');
            error.name = 'AbortError';
            reject(error);
          },
          { once: true }
        );
      }),
  });
  const controller = new AbortController();
  const pending = service.transcribe(createWav(), { signal: controller.signal });

  await transcriptionStarted;
  controller.abort();

  await assert.rejects(pending, { name: 'AbortError', code: 'CANCELLED' });
  assert.deepEqual(await fs.readdir(temporaryPath), []);
});
