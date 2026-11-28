import assert from 'node:assert/strict';
import test from 'node:test';
import { canGrantMicrophonePermission } from '../electron/main/microphonePermissions.js';

const allowedRequest = {
  permission: 'media',
  mediaTypes: ['audio'],
  isMainFrame: true,
  requestingUrl: 'http://127.0.0.1:5173/',
  applicationUrl: 'http://127.0.0.1:5173/',
  isApplicationWindow: true,
  isExpanded: true,
};

test('only the expanded application main frame can request audio capture', () => {
  assert.equal(canGrantMicrophonePermission(allowedRequest), true);
  assert.equal(
    canGrantMicrophonePermission({ ...allowedRequest, mediaTypes: ['audio', 'video'] }),
    false
  );
  assert.equal(canGrantMicrophonePermission({ ...allowedRequest, isMainFrame: false }), false);
  assert.equal(canGrantMicrophonePermission({ ...allowedRequest, isExpanded: false }), false);
  assert.equal(canGrantMicrophonePermission({ ...allowedRequest, isApplicationWindow: false }), false);
  assert.equal(
    canGrantMicrophonePermission({
      ...allowedRequest,
      requestingUrl: 'https://example.invalid/',
    }),
    false
  );
});

test('file builds require the exact loaded application document', () => {
  const fileRequest = {
    ...allowedRequest,
    requestingUrl: 'file:///app/dist/index.html',
    applicationUrl: 'file:///app/dist/index.html',
  };
  assert.equal(canGrantMicrophonePermission(fileRequest), true);
  assert.equal(
    canGrantMicrophonePermission({
      ...fileRequest,
      requestingUrl: 'file:///app/other.html',
    }),
    false
  );
});
