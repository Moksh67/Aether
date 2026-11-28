const MAX_NAME_LENGTH = 80;
const MAX_DESCRIPTION_LENGTH = 300;
const MAX_STEPS = 10;
const ALLOWED_TABS = new Set(['chat', 'tasks', 'reminders', 'notes', 'music', 'tools']);

function createQuickActionId() {
  return `qa-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

function createRunId() {
  return `run-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

function validateSteps(rawSteps) {
  if (!Array.isArray(rawSteps) || rawSteps.length === 0) {
    return { ok: false, error: 'Quick Action must contain at least one step.' };
  }
  if (rawSteps.length > MAX_STEPS) {
    return { ok: false, error: `Quick Action cannot exceed ${MAX_STEPS} steps.` };
  }

  const sanitized = [];
  for (let i = 0; i < rawSteps.length; i++) {
    const step = rawSteps[i];
    if (!step || typeof step !== 'object') {
      return { ok: false, error: `Step ${i + 1} is invalid.` };
    }

    const type = typeof step.type === 'string' ? step.type.trim() : '';
    const label = typeof step.label === 'string' ? step.label.trim().slice(0, 100) : '';

    if (
      type === 'open_app' ||
      type === 'open_website' ||
      type === 'open_folder' ||
      type === 'music_play_playlist'
    ) {
      const targetId = typeof step.targetId === 'string' ? step.targetId.trim() : '';
      if (!targetId) {
        return { ok: false, error: `Step ${i + 1} (${type}) requires a target.` };
      }
      sanitized.push({
        type,
        targetId,
        label: label || targetId,
      });
    } else if (type === 'show_tab') {
      const tab = typeof step.tab === 'string' ? step.tab.trim().toLowerCase() : '';
      if (!ALLOWED_TABS.has(tab)) {
        return { ok: false, error: `Step ${i + 1} has unsupported tab "${tab}".` };
      }
      sanitized.push({
        type,
        tab,
        label: label || `Open ${tab} view`,
      });
    } else {
      return { ok: false, error: `Unsupported Quick Action step type "${type}".` };
    }
  }

  return { ok: true, steps: sanitized };
}

function rowToQuickAction(row) {
  if (!row) return null;
  let steps = [];
  try {
    const parsed = JSON.parse(row.steps_json);
    if (Array.isArray(parsed)) steps = parsed;
  } catch {
    steps = [];
  }
  return {
    id: row.id,
    name: row.name,
    description: row.description || '',
    steps,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function createQuickActionsService(
  db,
  {
    appLauncherService,
    websiteLauncherService,
    folderShortcutsService,
    musicPlaybackService = null,
    onNavigateTab = null,
    onRunProgress = null,
  } = {}
) {
  const runs = new Map();

  function emitProgress(run) {
    if (typeof onRunProgress === 'function') {
      onRunProgress({
        ...run,
        steps: run.steps.map((s) => ({ ...s })),
      });
    }
  }

  function findRow(idOrName) {
    const query = typeof idOrName === 'string' ? idOrName.trim() : '';
    if (!query) return null;

    const byId = db.prepare('SELECT * FROM quick_actions WHERE id = ? LIMIT 1').get(query);
    if (byId) return byId;

    const exact = db
      .prepare('SELECT * FROM quick_actions WHERE LOWER(name) = LOWER(?) LIMIT 1')
      .get(query);
    if (exact) return exact;

    const partial = db
      .prepare('SELECT * FROM quick_actions WHERE LOWER(name) LIKE ? LIMIT 2')
      .all(`%${query.toLowerCase()}%`);
    if (partial.length === 1) return partial[0];

    return null;
  }

  function listQuickActions() {
    return db
      .prepare('SELECT * FROM quick_actions ORDER BY updated_at DESC, name ASC')
      .all()
      .map(rowToQuickAction);
  }

  function getQuickAction(idOrName) {
    const row = findRow(idOrName);
    if (!row) {
      return { ok: false, error: `No Quick Action matching "${idOrName}" was found.` };
    }
    return { ok: true, quickAction: rowToQuickAction(row) };
  }

  function createQuickAction({ name, description = '', steps }) {
    const cleanName = typeof name === 'string' ? name.trim() : '';
    if (!cleanName) return { ok: false, error: 'Quick Action name cannot be empty.' };
    if (cleanName.length > MAX_NAME_LENGTH) {
      return { ok: false, error: `Name cannot exceed ${MAX_NAME_LENGTH} characters.` };
    }

    const cleanDesc =
      typeof description === 'string' ? description.trim().slice(0, MAX_DESCRIPTION_LENGTH) : '';

    const stepsRes = validateSteps(steps);
    if (!stepsRes.ok) return stepsRes;

    const dup = db
      .prepare('SELECT id, name FROM quick_actions WHERE LOWER(name) = LOWER(?) LIMIT 1')
      .get(cleanName);
    if (dup) {
      return { ok: false, error: `A Quick Action named "${dup.name}" already exists.` };
    }

    const now = Date.now();
    const id = createQuickActionId();
    db.prepare(
      `INSERT INTO quick_actions (id, name, description, steps_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(id, cleanName, cleanDesc, JSON.stringify(stepsRes.steps), now, now);

    return getQuickAction(id);
  }

  function updateQuickAction({ id, name, description, steps }) {
    const row = findRow(id);
    if (!row) return { ok: false, error: 'Quick Action not found.' };

    const current = rowToQuickAction(row);
    let nextName = current.name;
    let nextDesc = current.description;
    let nextSteps = current.steps;

    if (name !== undefined) {
      const cleanName = typeof name === 'string' ? name.trim() : '';
      if (!cleanName) return { ok: false, error: 'Quick Action name cannot be empty.' };
      if (cleanName.length > MAX_NAME_LENGTH) {
        return { ok: false, error: `Name cannot exceed ${MAX_NAME_LENGTH} characters.` };
      }
      const conflict = db
        .prepare('SELECT id, name FROM quick_actions WHERE id != ? AND LOWER(name) = LOWER(?) LIMIT 1')
        .get(current.id, cleanName);
      if (conflict) {
        return { ok: false, error: `Another Quick Action named "${conflict.name}" already exists.` };
      }
      nextName = cleanName;
    }

    if (description !== undefined) {
      nextDesc =
        typeof description === 'string' ? description.trim().slice(0, MAX_DESCRIPTION_LENGTH) : '';
    }

    if (steps !== undefined) {
      const stepsRes = validateSteps(steps);
      if (!stepsRes.ok) return stepsRes;
      nextSteps = stepsRes.steps;
    }

    db.prepare(
      'UPDATE quick_actions SET name = ?, description = ?, steps_json = ?, updated_at = ? WHERE id = ?'
    ).run(nextName, nextDesc, JSON.stringify(nextSteps), Date.now(), current.id);

    return getQuickAction(current.id);
  }

  function deleteQuickAction(idOrName) {
    const row = findRow(idOrName);
    if (!row) return { ok: false, error: 'Quick Action not found.' };

    db.prepare('DELETE FROM quick_actions WHERE id = ?').run(row.id);
    return { ok: true, deleted: rowToQuickAction(row) };
  }

  async function runStep(step) {
    switch (step.type) {
      case 'open_app': {
        if (!appLauncherService) return { ok: false, error: 'Application launcher unavailable.' };
        const res = await appLauncherService.launchApp(step.targetId);
        return res.ok
          ? { ok: true, detail: `Launched ${res.launched?.name || step.targetId}` }
          : { ok: false, error: res.error };
      }
      case 'open_website': {
        if (!websiteLauncherService) return { ok: false, error: 'Website launcher unavailable.' };
        const res = await websiteLauncherService.openWebsite(step.targetId);
        return res.ok
          ? { ok: true, detail: `Opened ${res.opened?.url || step.targetId}` }
          : { ok: false, error: res.error };
      }
      case 'open_folder': {
        if (!folderShortcutsService) return { ok: false, error: 'Folder shortcuts unavailable.' };
        const res = await folderShortcutsService.openFolder(step.targetId);
        return res.ok
          ? { ok: true, detail: `Opened ${res.opened?.name || step.targetId}` }
          : { ok: false, error: res.error };
      }
      case 'show_tab': {
        if (typeof onNavigateTab === 'function') {
          onNavigateTab(step.tab);
        }
        return { ok: true, detail: `Switched view to ${step.tab}` };
      }
      case 'music_play_playlist': {
        if (!musicPlaybackService) return { ok: false, error: 'Music playback service unavailable.' };
        const res = await musicPlaybackService.playPlaylist(step.targetId);
        return res.ok
          ? { ok: true, detail: `Playing playlist ${res.playlistName || step.targetId}` }
          : { ok: false, error: res.error };
      }
      default:
        return { ok: false, error: `Unsupported step type "${step.type}".` };
    }
  }

  async function executeQuickAction(idOrName, { onStepHook = null } = {}) {
    const found = getQuickAction(idOrName);
    if (!found.ok) return found;

    const qa = found.quickAction;
    const run = {
      runId: createRunId(),
      actionId: qa.id,
      name: qa.name,
      status: 'running',
      cancelled: false,
      currentStepIndex: 0,
      steps: qa.steps.map((s, index) => ({
        index,
        type: s.type,
        label: s.label || s.targetId || s.tab,
        status: 'pending',
        detail: null,
        error: null,
      })),
      startedAt: Date.now(),
      finishedAt: null,
    };

    runs.set(run.runId, run);
    emitProgress(run);

    for (let i = 0; i < qa.steps.length; i++) {
      if (run.cancelled) {
        for (let j = i; j < run.steps.length; j++) {
          run.steps[j].status = 'cancelled';
        }
        run.status = 'cancelled';
        run.finishedAt = Date.now();
        emitProgress(run);
        return {
          ok: false,
          cancelled: true,
          error: `Quick Action "${qa.name}" was cancelled before step ${i + 1}.`,
          run: { ...run, steps: run.steps.map((s) => ({ ...s })) },
        };
      }

      run.currentStepIndex = i;
      run.steps[i].status = 'running';
      emitProgress(run);

      if (typeof onStepHook === 'function') {
        await onStepHook(i, run);
        if (run.cancelled) {
          for (let j = i; j < run.steps.length; j++) {
            run.steps[j].status = 'cancelled';
          }
          run.status = 'cancelled';
          run.finishedAt = Date.now();
          emitProgress(run);
          return {
            ok: false,
            cancelled: true,
            error: `Quick Action "${qa.name}" was cancelled.`,
            run: { ...run, steps: run.steps.map((s) => ({ ...s })) },
          };
        }
      }

      const stepRes = await runStep(qa.steps[i]);
      if (!stepRes.ok) {
        run.steps[i].status = 'failed';
        run.steps[i].error = stepRes.error || 'Step failed.';
        for (let j = i + 1; j < run.steps.length; j++) {
          run.steps[j].status = 'skipped';
        }
        run.status = 'failed';
        run.finishedAt = Date.now();
        emitProgress(run);
        return {
          ok: false,
          error: `Step ${i + 1} ("${run.steps[i].label}") failed: ${run.steps[i].error}`,
          run: { ...run, steps: run.steps.map((s) => ({ ...s })) },
        };
      }

      run.steps[i].status = 'completed';
      run.steps[i].detail = stepRes.detail || null;
      emitProgress(run);
    }

    run.status = 'completed';
    run.finishedAt = Date.now();
    emitProgress(run);
    return {
      ok: true,
      run: { ...run, steps: run.steps.map((s) => ({ ...s })) },
    };
  }

  function cancelRun(runId) {
    const run = runs.get(runId);
    if (!run) return { ok: false, error: 'Quick Action run not found.' };
    if (run.status !== 'running') {
      return { ok: false, error: `Run is already ${run.status}.` };
    }
    run.cancelled = true;
    return { ok: true, runId };
  }

  return {
    listQuickActions,
    getQuickAction,
    createQuickAction,
    updateQuickAction,
    deleteQuickAction,
    executeQuickAction,
    cancelRun,
  };
}
