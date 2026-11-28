import { PERMISSION_LEVELS } from '../toolPermissions.js';

export function createDesktopTools({
  appLauncherService,
  websiteLauncherService,
  folderShortcutsService,
  quickActionsService,
} = {}) {
  const tools = [];

  if (appLauncherService) {
    tools.push({
      id: 'launch_app',
      name: 'Launch Registered Application',
      description:
        'Launch a pre-registered Windows application by registered ID or name (never accepts arbitrary paths).',
      permission: PERMISSION_LEVELS.WRITE,
      inputSchema: {
        properties: {
          appIdOrName: { type: 'string', minLength: 1, maxLength: 80 },
        },
        required: ['appIdOrName'],
      },
      async prepareProposal(args) {
        const res = appLauncherService.getApp(args.appIdOrName);
        if (!res.ok) return { ok: false, error: res.error };
        return {
          ok: true,
          args: {
            appIdOrName: res.app.id,
            applicationName: res.app.name,
          },
        };
      },
      async handler(args) {
        const res = await appLauncherService.launchApp(args.appIdOrName);
        if (!res.ok) return { ok: false, error: res.error };
        return { ok: true, data: res.launched };
      },
    });
  }

  if (websiteLauncherService) {
    tools.push({
      id: 'open_website',
      name: 'Open Website',
      description:
        'Open a registered website shortcut by name/ID or a validated HTTP/HTTPS URL in the default browser.',
      permission: PERMISSION_LEVELS.WRITE,
      inputSchema: {
        properties: {
          websiteIdOrUrl: { type: 'string', minLength: 1, maxLength: 2048 },
        },
        required: ['websiteIdOrUrl'],
      },
      async prepareProposal(args) {
        const resolved = websiteLauncherService.resolveDestination(args.websiteIdOrUrl);
        if (!resolved.ok) return { ok: false, error: resolved.error };
        return {
          ok: true,
          args: {
            websiteIdOrUrl: resolved.id || resolved.url,
            destinationName: resolved.name,
            destinationUrl: resolved.url,
          },
        };
      },
      async handler(args) {
        const res = await websiteLauncherService.openWebsite(args.websiteIdOrUrl);
        if (!res.ok) return { ok: false, error: res.error };
        return { ok: true, data: res.opened };
      },
    });
  }

  if (folderShortcutsService) {
    tools.push({
      id: 'open_folder',
      name: 'Open Registered Folder',
      description:
        'Open a pre-registered folder shortcut by ID or display name in Windows File Explorer.',
      permission: PERMISSION_LEVELS.WRITE,
      inputSchema: {
        properties: {
          folderIdOrName: { type: 'string', minLength: 1, maxLength: 80 },
        },
        required: ['folderIdOrName'],
      },
      async prepareProposal(args) {
        const res = folderShortcutsService.getFolder(args.folderIdOrName);
        if (!res.ok) return { ok: false, error: res.error };
        return {
          ok: true,
          args: {
            folderIdOrName: res.folder.id,
            folderName: res.folder.name,
          },
        };
      },
      async handler(args) {
        const res = await folderShortcutsService.openFolder(args.folderIdOrName);
        if (!res.ok) return { ok: false, error: res.error };
        return { ok: true, data: res.opened };
      },
    });
  }

  if (quickActionsService) {
    tools.push({
      id: 'run_quick_action',
      name: 'Run Quick Action',
      description:
        'Execute an existing saved Quick Action workflow by ID or name after user confirmation.',
      permission: PERMISSION_LEVELS.WRITE,
      inputSchema: {
        properties: {
          actionIdOrName: { type: 'string', minLength: 1, maxLength: 80 },
        },
        required: ['actionIdOrName'],
      },
      async prepareProposal(args) {
        const res = quickActionsService.getQuickAction(args.actionIdOrName);
        if (!res.ok) return { ok: false, error: res.error };
        return {
          ok: true,
          args: {
            actionIdOrName: res.quickAction.id,
            workflowName: res.quickAction.name,
            stepsSummary: res.quickAction.steps.map((s) => s.label || s.type).join(' → '),
          },
        };
      },
      async handler(args) {
        const res = await quickActionsService.executeQuickAction(args.actionIdOrName);
        if (!res.ok) return { ok: false, error: res.error };
        return {
          ok: true,
          data: {
            name: res.run.name,
            completedSteps: res.run.steps.filter((s) => s.status === 'completed').length,
          },
        };
      },
    });
  }

  return tools;
}
