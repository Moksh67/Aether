import assert from 'node:assert/strict';
import test from 'node:test';
import { getOrbState } from '../src/orbState.js';

test('orb state follows actual composer and assistant generation states', () => {
  assert.equal(
    getOrbState({ isGenerating: false, isListening: false, lastMessage: null }),
    'idle'
  );
  assert.equal(
    getOrbState({ isGenerating: false, isListening: true, lastMessage: null }),
    'listening'
  );
  assert.equal(
    getOrbState({
      isGenerating: true,
      isListening: false,
      lastMessage: { streaming: true, content: '' },
    }),
    'thinking'
  );
  assert.equal(
    getOrbState({
      isGenerating: true,
      isListening: false,
      isRecording: true,
      isTranscribing: true,
      lastMessage: { streaming: true, content: 'Aether is responding.' },
    }),
    'listening'
  );
  assert.equal(
    getOrbState({
      isGenerating: false,
      isListening: false,
      isRecording: false,
      isTranscribing: true,
      lastMessage: null,
    }),
    'thinking'
  );
  assert.equal(
    getOrbState({
      isGenerating: true,
      isListening: false,
      lastMessage: { streaming: true, content: 'Aether is responding.' },
    }),
    'speaking'
  );
});
