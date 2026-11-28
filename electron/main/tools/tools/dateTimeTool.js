import { PERMISSION_LEVELS } from '../toolPermissions.js';

export function createDateTimeTool() {
  return {
    id: 'get_datetime',
    name: 'Get Current Date & Time',
    description: 'Returns the current local date, time, day of week, and timezone.',
    permission: PERMISSION_LEVELS.READ_ONLY,
    inputSchema: {
      properties: {},
      required: [],
    },
    async handler() {
      const now = new Date();
      const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Local';
      const formattedDate = now.toLocaleDateString('en-US', {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      });
      const formattedTime = now.toLocaleTimeString('en-US', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });

      return {
        ok: true,
        data: {
          date: formattedDate,
          time: formattedTime,
          timeZone,
          iso: now.toISOString(),
        },
      };
    },
  };
}
