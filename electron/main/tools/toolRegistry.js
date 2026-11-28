import { isValidPermissionLevel } from './toolPermissions.js';

function validateAgainstSchema(schema, rawArgs) {
  if (rawArgs !== undefined && rawArgs !== null && (typeof rawArgs !== 'object' || Array.isArray(rawArgs))) {
    return { ok: false, error: 'Tool arguments must be a JSON object.' };
  }

  const input = rawArgs && typeof rawArgs === 'object' ? rawArgs : {};
  const properties = schema?.properties || {};
  const required = Array.isArray(schema?.required) ? schema.required : [];
  const sanitized = {};

  for (const field of required) {
    const val = input[field];
    if (val === undefined || val === null || (typeof val === 'string' && !val.trim())) {
      return { ok: false, error: `Missing required argument "${field}".` };
    }
  }

  for (const [key, spec] of Object.entries(properties)) {
    const val = input[key];
    if (val === undefined || val === null) {
      continue;
    }

    if (spec.type === 'string') {
      if (typeof val !== 'string') {
        return { ok: false, error: `Argument "${key}" must be a string.` };
      }
      const trimmed = val.trim();
      if (typeof spec.minLength === 'number' && trimmed.length < spec.minLength) {
        return {
          ok: false,
          error: `Argument "${key}" must be at least ${spec.minLength} character(s).`,
        };
      }
      if (typeof spec.maxLength === 'number' && trimmed.length > spec.maxLength) {
        return {
          ok: false,
          error: `Argument "${key}" exceeds ${spec.maxLength} characters.`,
        };
      }
      sanitized[key] = trimmed;
    } else if (spec.type === 'number') {
      if (typeof val !== 'number' || !Number.isFinite(val)) {
        return { ok: false, error: `Argument "${key}" must be a finite number.` };
      }
      sanitized[key] = val;
    } else if (spec.type === 'boolean') {
      if (typeof val !== 'boolean') {
        return { ok: false, error: `Argument "${key}" must be a boolean.` };
      }
      sanitized[key] = val;
    }
  }

  return { ok: true, args: sanitized };
}

export function createToolRegistry() {
  const tools = new Map();

  function registerTool(definition) {
    if (!definition || typeof definition !== 'object') {
      throw new Error('Tool definition must be an object.');
    }
    if (typeof definition.id !== 'string' || !definition.id.trim()) {
      throw new Error('Tool must have a non-empty string id.');
    }
    if (tools.has(definition.id)) {
      throw new Error(`Duplicate tool id: ${definition.id}`);
    }
    if (typeof definition.name !== 'string' || typeof definition.description !== 'string') {
      throw new Error(`Tool "${definition.id}" must define name and description.`);
    }
    if (!isValidPermissionLevel(definition.permission)) {
      throw new Error(`Tool "${definition.id}" has invalid permission level.`);
    }
    if (typeof definition.handler !== 'function') {
      throw new Error(`Tool "${definition.id}" must define an execution handler.`);
    }

    const normalized = Object.freeze({
      id: definition.id.trim(),
      name: definition.name.trim(),
      description: definition.description.trim(),
      permission: definition.permission,
      inputSchema: definition.inputSchema || { properties: {}, required: [] },
      validate: (rawArgs) => {
        const schemaRes = validateAgainstSchema(definition.inputSchema, rawArgs);
        if (!schemaRes.ok) return schemaRes;
        if (typeof definition.validate === 'function') {
          return definition.validate(schemaRes.args);
        }
        return schemaRes;
      },
      prepareProposal:
        typeof definition.prepareProposal === 'function' ? definition.prepareProposal : null,
      handler: definition.handler,
    });

    tools.set(normalized.id, normalized);
    return normalized;
  }

  function getTool(toolId) {
    if (typeof toolId !== 'string') return null;
    return tools.get(toolId.trim()) || null;
  }

  function listTools() {
    return Array.from(tools.values()).map((t) => ({
      id: t.id,
      name: t.name,
      description: t.description,
      permission: t.permission,
      inputSchema: t.inputSchema,
    }));
  }

  function validateToolCall(toolId, rawArgs) {
    const tool = getTool(toolId);
    if (!tool) {
      return { ok: false, error: `Unknown tool "${toolId}".` };
    }
    const validation = tool.validate(rawArgs);
    if (!validation.ok) {
      return { ok: false, error: validation.error, tool };
    }
    return { ok: true, tool, args: validation.args };
  }

  function getToolCatalogPrompt() {
    return Array.from(tools.values())
      .map((tool) => {
        const props = tool.inputSchema?.properties || {};
        const req = new Set(tool.inputSchema?.required || []);
        const argDesc = Object.entries(props)
          .map(([k, spec]) => `"${k}": ${spec.type}${req.has(k) ? ' (required)' : ''}`)
          .join(', ');
        return `- ${tool.id} (${tool.permission}): ${tool.description} Args: {${argDesc}}`;
      })
      .join('\n');
  }

  return {
    registerTool,
    getTool,
    listTools,
    validateToolCall,
    getToolCatalogPrompt,
  };
}
