export const AUDIO_CONVERSION_LIMITS = Object.freeze({
  MAX_RECORDING_BYTES: 25 * 1024 * 1024,
  MAX_DURATION_SECONDS: 300,
  TARGET_SAMPLE_RATE: 16_000,
});

const ACCEPTED_AUDIO_TYPES = [
  /^audio\/webm(?:;|$)/i,
  /^audio\/ogg(?:;|$)/i,
  /^audio\/mp4(?:;|$)/i,
  /^audio\/wav(?:;|$)/i,
  /^audio\/x-wav(?:;|$)/i,
];

function writeAscii(view, offset, value) {
  for (let index = 0; index < value.length; index += 1) {
    view.setUint8(offset + index, value.charCodeAt(index));
  }
}

function toPcmSample(sample) {
  const clamped = Math.max(-1, Math.min(1, sample));
  return clamped < 0 ? Math.round(clamped * 32768) : Math.round(clamped * 32767);
}

function encodeMonoPcmWav(audioBuffer, targetSampleRate) {
  const sampleCount = Math.floor(audioBuffer.duration * targetSampleRate);
  if (sampleCount <= 0) throw new Error('The recording contains no audio samples.');

  const dataLength = sampleCount * 2;
  const bytes = new Uint8Array(44 + dataLength);
  const view = new DataView(bytes.buffer);

  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataLength, true);
  writeAscii(view, 8, 'WAVE');
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, targetSampleRate, true);
  view.setUint32(28, targetSampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeAscii(view, 36, 'data');
  view.setUint32(40, dataLength, true);

  const channelData = Array.from(
    { length: audioBuffer.numberOfChannels },
    (_, channel) => audioBuffer.getChannelData(channel)
  );
  const sourceRate = audioBuffer.sampleRate;

  for (let index = 0; index < sampleCount; index += 1) {
    const sourcePosition = (index * sourceRate) / targetSampleRate;
    const sourceIndex = Math.floor(sourcePosition);
    const fraction = sourcePosition - sourceIndex;
    let mixedSample = 0;

    for (const channel of channelData) {
      const first = channel[sourceIndex] || 0;
      const second = channel[sourceIndex + 1] || first;
      mixedSample += first + (second - first) * fraction;
    }
    mixedSample /= channelData.length;
    view.setInt16(44 + index * 2, toPcmSample(mixedSample), true);
  }

  return bytes;
}

export async function convertRecordingToWav(
  recording,
  {
    AudioContextImpl = globalThis.AudioContext,
    maxBytes = AUDIO_CONVERSION_LIMITS.MAX_RECORDING_BYTES,
    maxDurationSeconds = AUDIO_CONVERSION_LIMITS.MAX_DURATION_SECONDS,
  } = {}
) {
  if (
    !recording ||
    typeof recording.size !== 'number' ||
    typeof recording.arrayBuffer !== 'function' ||
    typeof recording.type !== 'string' ||
    !ACCEPTED_AUDIO_TYPES.some((pattern) => pattern.test(recording.type))
  ) {
    throw new TypeError('The recording must be a supported audio file.');
  }
  if (recording.size === 0) throw new Error('The recording is empty.');
  if (recording.size > maxBytes) {
    throw new Error('The recording is too large. Record a shorter clip and try again.');
  }
  if (typeof AudioContextImpl !== 'function') {
    throw new Error('Local audio conversion is not available in this window.');
  }

  const context = new AudioContextImpl();
  try {
    let decoded;
    try {
      decoded = await context.decodeAudioData(await recording.arrayBuffer());
    } catch {
      throw new Error('The audio could not be decoded. Record again and try once more.');
    }

    if (
      !decoded ||
      !Number.isFinite(decoded.duration) ||
      decoded.duration <= 0 ||
      !Number.isInteger(decoded.numberOfChannels) ||
      decoded.numberOfChannels <= 0
    ) {
      throw new Error('The recording contains no usable audio.');
    }
    if (decoded.duration > maxDurationSeconds) {
      throw new Error('Recordings must be 5 minutes or shorter.');
    }

    return encodeMonoPcmWav(decoded, AUDIO_CONVERSION_LIMITS.TARGET_SAMPLE_RATE);
  } finally {
    if (context.state !== 'closed') await context.close();
  }
}
