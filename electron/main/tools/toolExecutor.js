import {
  ACTION_STATUS,
  PERMISSION_LEVELS,
  getPermissionLabel,
  requiresConfirmation,
} from './toolPermissions.js';

function createActionId() {
  return `act-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function summarizeArgsForLog(args) {
  if (!args || typeof args !== 'object') return {};
  const summary = {};
  for (const [k, v] of Object.entries(args)) {
    if (typeof v === 'string') {
      summary[k] = `<string:${v.length}>`;
    } else {
      summary[k] = typeof v;
    }
  }
  return summary;
}

export function createToolExecutor({ toolRegistry, onActionUpdated }) {
  const actions = new Map();
  const executionLog = [];

  function formatPublicAction(record) {
    return {
      actionId: record.actionId,
      messageId: record.messageId,
      toolId: record.toolId,
      toolName: record.toolName,
      description: record.description,
      arguments: { ...record.arguments },
      permission: record.permission,
      permissionLabel: record.permissionLabel,
      status: record.status,
      result: record.result ? { ...record.result } : null,
      error: record.error || null,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    };
  }

  function recordAudit({ actionId, toolId, permission, status, durationMs = 0, args, error }) {
    const entry = {
      timestamp: Date.now(),
      actionId: actionId || null,
      toolId,
      permission,
      status,
      durationMs,
      argShape: summarizeArgsForLog(args),
      error: error || null,
    };
    executionLog.push(entry);
    if (executionLog.length > 200) {
      executionLog.shift();
    }
    console.info(
      `[toolExecutor] tool=${toolId} perm=${permission} status=${status} ms=${durationMs}${error ? ` err="${error}"` : ''}`
    );
  }

  function notifyAction(record) {
    if (typeof onActionUpdated === 'function') {
      onActionUpdated(formatPublicAction(record));
    }
  }

  async function executeReadOnly(toolId, rawArgs) {
    const started = Date.now();
    const validation = toolRegistry.validateToolCall(toolId, rawArgs);
    if (!validation.ok) {
      recordAudit({
        toolId: String(toolId || ''),
        permission: 'unknown',
        status: 'rejected',
        durationMs: Date.now() - started,
        args: rawArgs,
        error: validation.error,
      });
      return { ok: false, error: validation.error };
    }

    const { tool, args } = validation;
    if (requiresConfirmation(tool.permission)) {
      const msg = `Permission denied: "${tool.id}" requires explicit user confirmation.`;
      recordAudit({
        toolId: tool.id,
        permission: tool.permission,
        status: 'blocked_permission',
        durationMs: Date.now() - started,
        args,
        error: msg,
      });
      return { ok: false, error: msg };
    }

    try {
      const execResult = await tool.handler(args);
      const durationMs = Date.now() - started;

      if (!execResult || execResult.ok !== true) {
        const errMsg = execResult?.error || `Tool "${tool.name}" failed.`;
        recordAudit({
          toolId: tool.id,
          permission: tool.permission,
          status: ACTION_STATUS.FAILED,
          durationMs,
          args,
          error: errMsg,
        });
        return {
          ok: false,
          toolId: tool.id,
          toolName: tool.name,
          permission: tool.permission,
          error: errMsg,
        };
      }

      recordAudit({
        toolId: tool.id,
        permission: tool.permission,
        status: ACTION_STATUS.COMPLETED,
        durationMs,
        args,
      });

      return {
        ok: true,
        toolId: tool.id,
        toolName: tool.name,
        permission: tool.permission,
        data: execResult.data,
      };
    } catch (error) {
      const errMsg = error?.message || `Tool "${tool.name}" threw an unexpected error.`;
      recordAudit({
        toolId: tool.id,
        permission: tool.permission,
        status: ACTION_STATUS.FAILED,
        durationMs: Date.now() - started,
        args,
        error: errMsg,
      });
      return {
        ok: false,
        toolId: tool.id,
        toolName: tool.name,
        permission: tool.permission,
        error: errMsg,
      };
    }
  }

  async function createPendingAction({ toolId, rawArgs, messageId = null }) {
    const validation = toolRegistry.validateToolCall(toolId, rawArgs);
    if (!validation.ok) {
      return { ok: false, error: validation.error };
    }

    const { tool } = validation;
    let finalArgs = validation.args;

    if (tool.prepareProposal) {
      const prep = await tool.prepareProposal(finalArgs);
      if (!prep || !prep.ok) {
        return { ok: false, error: prep?.error || 'Action cannot be prepared.' };
      }
      if (prep.args && typeof prep.args === 'object') {
        finalArgs = prep.args;
      }
    }

    const now = Date.now();
    const record = {
      actionId: createActionId(),
      messageId,
      toolId: tool.id,
      toolName: tool.name,
      description: tool.description,
      arguments: finalArgs,
      permission: tool.permission,
      permissionLabel: getPermissionLabel(tool.permission),
      status: ACTION_STATUS.PENDING,
      result: null,
      error: null,
      createdAt: now,
      updatedAt: now,
    };

    actions.set(record.actionId, record);
    return {
      ok: true,
      action: formatPublicAction(record),
    };
  }

  async function confirmAction(actionId) {
    if (typeof actionId !== 'string' || !actions.has(actionId)) {
      return { ok: false, error: 'Requested action was not found.' };
    }

    const record = actions.get(actionId);
    if (record.status !== ACTION_STATUS.PENDING) {
      return {
        ok: false,
        error: `Action cannot be executed (current status: ${record.status}).`,
        action: formatPublicAction(record),
      };
    }

    // Lock synchronously to prevent duplicate execution
    record.status = ACTION_STATUS.EXECUTING;
    record.updatedAt = Date.now();
    notifyAction(record);

    const started = Date.now();
    const validation = toolRegistry.validateToolCall(record.toolId, record.arguments);
    if (!validation.ok) {
      record.status = ACTION_STATUS.FAILED;
      record.error = validation.error;
      record.updatedAt = Date.now();
      recordAudit({
        actionId: record.actionId,
        toolId: record.toolId,
        permission: record.permission,
        status: ACTION_STATUS.FAILED,
        durationMs: Date.now() - started,
        args: record.arguments,
        error: validation.error,
      });
      notifyAction(record);
      return { ok: false, error: validation.error, action: formatPublicAction(record) };
    }

    try {
      const execResult = await validation.tool.handler(validation.args);
      const durationMs = Date.now() - started;

      if (!execResult || execResult.ok !== true) {
        const errMsg = execResult?.error || 'Tool execution failed.';
        record.status = ACTION_STATUS.FAILED;
        record.error = errMsg;
        record.updatedAt = Date.now();
        recordAudit({
          actionId: record.actionId,
          toolId: record.toolId,
          permission: record.permission,
          status: ACTION_STATUS.FAILED,
          durationMs,
          args: validation.args,
          error: errMsg,
        });
        notifyAction(record);
        return { ok: false, error: errMsg, action: formatPublicAction(record) };
      }

      record.status = ACTION_STATUS.COMPLETED;
      record.result = execResult.data || {};
      record.error = null;
      record.updatedAt = Date.now();
      recordAudit({
        actionId: record.actionId,
        toolId: record.toolId,
        permission: record.permission,
        status: ACTION_STATUS.COMPLETED,
        durationMs,
        args: validation.args,
      });
      notifyAction(record);
      return { ok: true, action: formatPublicAction(record) };
    } catch (error) {
      const errMsg = error?.message || 'Unexpected tool execution error.';
      record.status = ACTION_STATUS.FAILED;
      record.error = errMsg;
      record.updatedAt = Date.now();
      recordAudit({
        actionId: record.actionId,
        toolId: record.toolId,
        permission: record.permission,
        status: ACTION_STATUS.FAILED,
        durationMs: Date.now() - started,
        args: record.arguments,
        error: errMsg,
      });
      notifyAction(record);
      return { ok: false, error: errMsg, action: formatPublicAction(record) };
    }
  }

  function cancelAction(actionId) {
    if (typeof actionId !== 'string' || !actions.has(actionId)) {
      return { ok: false, error: 'Requested action was not found.' };
    }

    const record = actions.get(actionId);
    if (record.status !== ACTION_STATUS.PENDING) {
      return {
        ok: false,
        error: `Action cannot be cancelled (current status: ${record.status}).`,
        action: formatPublicAction(record),
      };
    }

    record.status = ACTION_STATUS.CANCELLED;
    record.updatedAt = Date.now();
    recordAudit({
      actionId: record.actionId,
      toolId: record.toolId,
      permission: record.permission,
      status: ACTION_STATUS.CANCELLED,
      args: record.arguments,
    });
    notifyAction(record);
    return { ok: true, action: formatPublicAction(record) };
  }

  function getAction(actionId) {
    const record = actions.get(actionId);
    return record ? formatPublicAction(record) : null;
  }

  function getAuditLog() {
    return executionLog.map((e) => ({ ...e }));
  }

  function clearPendingActions() {
    for (const record of actions.values()) {
      if (record.status === ACTION_STATUS.PENDING) {
        record.status = ACTION_STATUS.CANCELLED;
        record.updatedAt = Date.now();
      }
    }
  }

  return {
    executeReadOnly,
    createPendingAction,
    confirmAction,
    cancelAction,
    getAction,
    getAuditLog,
    clearPendingActions,
  };
}
