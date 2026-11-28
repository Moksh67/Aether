import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

export const TRANSCRIPTION_LIMITS = Object.freeze({
  MAX_WAV_BYTES: 25 * 1024 * 1024,
  MAX_STDOUT_BYTES: 1024 * 1024,
  MAX_DURATION_SECONDS: 300,
  PROCESS_TIMEOUT_MS: 180_000,
});

const MODEL_FILENAME = 'ggml-base.en.bin';
const EXECUTABLE_FILENAME = 'whisper-cli.exe';

function createTranscriptionError(code, message, name = 'Error') {
  const error = new Error(message);
  error.code = code;
  error.name = name;
  return error;
}

function toBuffer(input) {
  if (Buffer.isBuffer(input)) return input;
  if (input instanceof Uint8Array) {
    return Buffer.from(input.buffer, input.byteOffset, input.byteLength);
  }
  if (input instanceof ArrayBuffer) return Buffer.from(input);
  throw createTranscriptionError('INVALID_AUDIO', 'Audio data must be a WAV byte array.');
}

export function validateTranscriptionWav(input) {
  const wav = toBuffer(input);
  if (wav.length === 0) {
    throw createTranscriptionError('EMPTY_AUDIO', 'The recording is empty.');
  }
  if (wav.length > TRANSCRIPTION_LIMITS.MAX_WAV_BYTES) {
    throw createTranscriptionError(
      'AUDIO_TOO_LARGE',
      'The recording is too large to transcribe. Record a shorter clip and try again.'
    );
  }
  if (
    wav.length < 44 ||
    wav.toString('ascii', 0, 4) !== 'RIFF' ||
    wav.toString('ascii', 8, 12) !== 'WAVE' ||
    wav.readUInt32LE(4) !== wav.length - 8
  ) {
    throw createTranscriptionError('INVALID_AUDIO', 'The recording is not a valid WAV file.');
  }

  let formatValid = false;
  let dataValid = false;
  let offset = 12;

  while (offset + 8 <= wav.length) {
    const chunkName = wav.toString('ascii', offset, offset + 4);
    const chunkSize = wav.readUInt32LE(offset + 4);
    const chunkStart = offset + 8;
    const chunkEnd = chunkStart + chunkSize;
    if (chunkEnd > wav.length) {
      throw createTranscriptionError('INVALID_AUDIO', 'The recording is not a valid WAV file.');
    }

    if (chunkName === 'fmt ' && chunkSize >= 16) {
      formatValid =
        wav.readUInt16LE(chunkStart) === 1 &&
        wav.readUInt16LE(chunkStart + 2) === 1 &&
        wav.readUInt32LE(chunkStart + 4) === 16_000 &&
        wav.readUInt16LE(chunkStart + 14) === 16;
    } else if (chunkName === 'data') {
      dataValid = chunkSize > 0;
    }

    offset = chunkEnd + (chunkSize % 2);
  }

  if (!formatValid || !dataValid) {
    throw createTranscriptionError(
      'INVALID_AUDIO',
      'Audio must be non-empty 16 kHz, mono, 16-bit PCM WAV.'
    );
  }
  return wav;
}

async function isFile(filePath) {
  try {
    return (await fs.stat(filePath)).isFile();
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return false;
    throw error;
  }
}

function runWhisperCli({ executablePath, modelPath, audioPath, cwd, signal }) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(createTranscriptionError('CANCELLED', 'Transcription was cancelled.', 'AbortError'));
      return;
    }

    const child = spawn(
      executablePath,
      ['-m', modelPath, '-f', audioPath, '-l', 'en', '-nt', '-np'],
      { cwd, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }
    );
    let output = '';
    let outputBytes = 0;
    let settled = false;

    const finish = (error, result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      signal?.removeEventListener('abort', abort);
      if (error) reject(error);
      else resolve(result);
    };

    const abort = () => {
      child.kill();
      finish(
        createTranscriptionError('CANCELLED', 'Transcription was cancelled.', 'AbortError')
      );
    };

    const timeout = setTimeout(() => {
      child.kill();
      finish(
        createTranscriptionError(
          'TRANSCRIPTION_TIMEOUT',
          'Local transcription took too long. Try a shorter recording.'
        )
      );
    }, TRANSCRIPTION_LIMITS.PROCESS_TIMEOUT_MS);

    signal?.addEventListener('abort', abort, { once: true });

    child.stdout.on('data', (chunk) => {
      outputBytes += chunk.length;
      if (outputBytes > TRANSCRIPTION_LIMITS.MAX_STDOUT_BYTES) {
        child.kill();
        finish(
          createTranscriptionError(
            'TRANSCRIPTION_OUTPUT_TOO_LARGE',
            'Whisper returned an unexpectedly large response.'
          )
        );
        return;
      }
      output += chunk.toString('utf8');
    });

    child.once('error', () => {
      finish(
        createTranscriptionError(
          'WHISPER_EXECUTION_FAILED',
          'Could not start whisper-cli.exe. Check the local Whisper setup.'
        )
      );
    });
    child.once('close', (code) => {
      if (settled) return;
      if (signal?.aborted) {
        finish(
          createTranscriptionError('CANCELLED', 'Transcription was cancelled.', 'AbortError')
        );
      } else if (code !== 0) {
        finish(
          createTranscriptionError(
            'TRANSCRIPTION_FAILED',
            'Whisper could not transcribe this recording. Try again with a clearer, shorter clip.'
          )
        );
      } else {
        finish(null, output.trim());
      }
    });
  });
}

export function createTranscriptionService({
  userDataPath,
  temporaryPath = os.tmpdir(),
  runWhisper = runWhisperCli,
  fileSystem = fs,
} = {}) {
  if (typeof userDataPath !== 'string' || !userDataPath.trim()) {
    throw new TypeError('A user data directory is required for local transcription.');
  }

  const setupDirectory = path.join(userDataPath, 'whisper');
  const executablePath = path.join(setupDirectory, EXECUTABLE_FILENAME);
  const modelPath = path.join(setupDirectory, MODEL_FILENAME);

  async function getStatus() {
    const [executableAvailable, modelAvailable] = await Promise.all([
      isFile(executablePath),
      isFile(modelPath),
    ]);
    return {
      ready: executableAvailable && modelAvailable,
      executableAvailable,
      modelAvailable,
      model: 'base.en',
      modelSize: 'about 142 MiB',
    };
  }

  async function transcribe(input, { signal } = {}) {
    const wav = validateTranscriptionWav(input);
    if (signal?.aborted) {
      throw createTranscriptionError('CANCELLED', 'Transcription was cancelled.', 'AbortError');
    }

    const status = await getStatus();
    if (!status.executableAvailable) {
      throw createTranscriptionError(
        'MISSING_EXECUTABLE',
        'Whisper is not set up. Add whisper-cli.exe to the Aether Whisper setup folder.'
      );
    }
    if (!status.modelAvailable) {
      throw createTranscriptionError(
        'MISSING_MODEL',
        'The local Whisper base.en model is missing. Add ggml-base.en.bin to the Aether Whisper setup folder.'
      );
    }

    const temporaryDirectory = await fileSystem.mkdtemp(
      path.join(temporaryPath, 'aether-whisper-')
    );
    let result;
    let failure;

    try {
      const audioPath = path.join(temporaryDirectory, `recording-${randomUUID()}.wav`);
      await fileSystem.writeFile(audioPath, wav, { mode: 0o600, flag: 'wx' });
      result = await runWhisper({
        executablePath,
        modelPath,
        audioPath,
        cwd: setupDirectory,
        signal,
      });
      if (typeof result !== 'string') {
        throw createTranscriptionError(
          'TRANSCRIPTION_FAILED',
          'Whisper returned an invalid response.'
        );
      }
      result = result.trim();
      if (!result) {
        throw createTranscriptionError(
          'EMPTY_TRANSCRIPT',
          'No speech was recognized. Try recording again in a quieter environment.'
        );
      }
    } catch (error) {
      failure = signal?.aborted
        ? createTranscriptionError('CANCELLED', 'Transcription was cancelled.', 'AbortError')
        : error;
    }

    let cleanupFailure = null;
    try {
      await fileSystem.rm(temporaryDirectory, { recursive: true, force: true });
    } catch (error) {
      cleanupFailure = error;
    }

    if (cleanupFailure) {
      throw createTranscriptionError(
        'TEMP_CLEANUP_FAILED',
        'Temporary audio could not be removed. Close Aether and remove its temporary transcription files.'
      );
    }
    if (failure) throw failure;
    return { ok: true, text: result };
  }

  return Object.freeze({
    getStatus,
    transcribe,
    getSetupDirectory: () => setupDirectory,
  });
}
