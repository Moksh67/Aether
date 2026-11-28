export const PERMISSION_LEVELS = Object.freeze({
  READ_ONLY: 'read_only',
  MEDIA: 'media',
  WRITE: 'write',
  DESTRUCTIVE: 'destructive',
});

export const PERMISSION_LABELS = Object.freeze({
  [PERMISSION_LEVELS.READ_ONLY]: 'Safe read-only',
  [PERMISSION_LEVELS.MEDIA]: 'In-app media playback control',
  [PERMISSION_LEVELS.WRITE]: 'Requires user confirmation',
  [PERMISSION_LEVELS.DESTRUCTIVE]: 'Destructive action — explicit confirmation required',
});

export const ACTION_STATUS = Object.freeze({
  PENDING: 'pending_approval',
  EXECUTING: 'executing',
  COMPLETED: 'completed',
  FAILED: 'failed',
  CANCELLED: 'cancelled',
});

export function isValidPermissionLevel(level) {
  return Object.values(PERMISSION_LEVELS).includes(level);
}

export function requiresConfirmation(permissionLevel) {
  return (
    permissionLevel !== PERMISSION_LEVELS.READ_ONLY &&
    permissionLevel !== PERMISSION_LEVELS.MEDIA
  );
}

export function getPermissionLabel(permissionLevel) {
  return PERMISSION_LABELS[permissionLevel] || 'Confirmation required';
}
