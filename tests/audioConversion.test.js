import assert from 'node:assert/strict';
import test from 'node:test';
import { convertRecordingToWav } from '../src/voice/audioConversion.js';

function createAudioContext(decodedAudio) {
  return class FakeAudioContext {
    state = 'running';
    async decodeAudioData(bytes) {
      assert.ok(bytes instanceof ArrayBuffer);
      return decodedAudio;
    }
    async close() {
      this.state = 'closed';
    }
  };
}

function createDecodedAudio({
  sampleRate = 16_000,
  channels = [[-1, 0, 1, 0.5]],
} = {}) {
  const frameCount = channels[0].length;
  return {
    sampleRate,
    numberOfChannels: channels.length,
    duration: frameCount / sampleRate,
    getChannelData: (channel) => Float32Array.from(channels[channel]),
  };
}

test('converts an in-memory recording to mono 16 kHz PCM WAV', async () => {
  const recording = new Blob([new Uint8Array([1, 2, 3])], { type: 'audio/webm;codecs=opus' });
  const wav = await convertRecordingToWav(recording, {
    AudioContextImpl: createAudioContext(createDecodedAudio()),
  });
  const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);

  assert.equal(wav.length, 52);
  assert.equal(new TextDecoder().decode(wav.subarray(0, 4)), 'RIFF');
  assert.equal(new TextDecoder().decode(wav.subarray(8, 12)), 'WAVE');
  assert.equal(view.getUint16(22, true), 1);
  assert.equal(view.getUint32(24, true), 16_000);
  assert.equal(view.getUint16(34, true), 16);
  assert.equal(view.getInt16(44, true), -32768);
  assert.equal(view.getInt16(48, true), 32767);
});

test('downmixes stereo channels while resampling to 16 kHz', async () => {
  const recording = new Blob([new Uint8Array([1])], { type: 'audio/ogg' });
  const decoded = createDecodedAudio({
    sampleRate: 32_000,
    channels: [
      [0.5, 0.5, 0.5, 0.5],
      [-0.5, -0.5, -0.5, -0.5],
    ],
  });
  const wav = await convertRecordingToWav(recording, {
    AudioContextImpl: createAudioContext(decoded),
  });

  assert.equal(wav.length, 48);
  assert.equal(new DataView(wav.buffer).getUint32(24, true), 16_000);
  assert.equal(new DataView(wav.buffer).getInt16(44, true), 0);
});

test('rejects empty, unsupported, oversized, and undecodable recordings', async () => {
  const audioContext = createAudioContext(createDecodedAudio());
  await assert.rejects(
    convertRecordingToWav(new Blob([], { type: 'audio/webm' }), {
      AudioContextImpl: audioContext,
    }),
    /empty/i
  );
  await assert.rejects(
    convertRecordingToWav(new Blob(['x'], { type: 'text/plain' }), {
      AudioContextImpl: audioContext,
    }),
    /supported audio/i
  );
  await assert.rejects(
    convertRecordingToWav(new Blob(['xx'], { type: 'audio/webm' }), {
      AudioContextImpl: audioContext,
      maxBytes: 1,
    }),
    /too large/i
  );

  class BrokenAudioContext extends audioContext {
    async decodeAudioData() {
      throw new Error('decoder details');
    }
  }
  await assert.rejects(
    convertRecordingToWav(new Blob(['x'], { type: 'audio/webm' }), {
      AudioContextImpl: BrokenAudioContext,
    }),
    /could not be decoded/i
  );
});

test('rejects decoded audio longer than the configured duration limit', async () => {
  const decoded = createDecodedAudio();
  decoded.duration = 301;
  await assert.rejects(
    convertRecordingToWav(new Blob(['x'], { type: 'audio/webm' }), {
      AudioContextImpl: createAudioContext(decoded),
    }),
    /5 minutes or shorter/i
  );
});
