import { PERMISSION_LEVELS } from '../toolPermissions.js';
import { MEMORY_CATEGORIES } from '../../memory/memoryPrivacy.js';

export function createMemoryTools(memoryStore, { onChanged } = {}) {
  function notifyChanged() {
    if (typeof onChanged === 'function') onChanged();
  }

  const listMemoriesTool = {
    id: 'list_memories',
    name: 'List Persistent Memories',
    description:
      'List saved persistent memories, optionally filtered by category or pinnedOnly boolean.',
    permission: PERMISSION_LEVELS.READ_ONLY,
    inputSchema: {
      properties: {
        category: { type: 'string', minLength: 1, maxLength: 40 },
        pinnedOnly: { type: 'boolean' },
        limit: { type: 'number' },
      },
      required: [],
    },
    async handler(args) {
      const memories = memoryStore.listMemories({
        category: args.category || null,
        pinnedOnly: Boolean(args.pinnedOnly),
        limit: typeof args.limit === 'number' ? args.limit : 50,
      });
      return {
        ok: true,
        data: {
          count: memories.length,
          memories,
        },
      };
    },
  };

  const searchMemoriesTool = {
    id: 'search_memories',
    name: 'Search Persistent Memories',
    description: 'Search saved memories by keyword across title, content, and category.',
    permission: PERMISSION_LEVELS.READ_ONLY,
    inputSchema: {
      properties: {
        query: { type: 'string', minLength: 1, maxLength: 120 },
        category: { type: 'string', minLength: 1, maxLength: 40 },
      },
      required: ['query'],
    },
    async handler(args) {
      const memories = memoryStore.searchMemories({
        query: args.query,
        category: args.category || null,
        limit: 30,
      });
      return {
        ok: true,
        data: {
          query: args.query,
          count: memories.length,
          memories,
        },
      };
    },
  };

  const readMemoryTool = {
    id: 'read_memory',
    name: 'Read Persistent Memory',
    description: 'Read a specific saved memory by ID or exact/partial title.',
    permission: PERMISSION_LEVELS.READ_ONLY,
    inputSchema: {
      properties: {
        idOrTitle: { type: 'string', minLength: 1, maxLength: 120 },
      },
      required: ['idOrTitle'],
    },
    async handler(args) {
      const res = memoryStore.readMemory(args.idOrTitle, { touchAccess: true });
      if (!res.ok) return { ok: false, error: res.error };
      return { ok: true, data: res.memory };
    },
  };

  const rememberInformationTool = {
    id: 'remember_information',
    name: 'Save Persistent Memory',
    description: `Save a durable preference, project detail, goal, or fact to persistent memory. Allowed categories: ${MEMORY_CATEGORIES.join(', ')}. Never store passwords, tokens, or secrets.`,
    permission: PERMISSION_LEVELS.WRITE,
    inputSchema: {
      properties: {
        title: { type: 'string', minLength: 1, maxLength: 120 },
        content: { type: 'string', minLength: 1, maxLength: 1000 },
        category: { type: 'string', minLength: 1, maxLength: 40 },
        pinned: { type: 'boolean' },
      },
      required: ['title', 'content'],
    },
    async prepareProposal(args) {
      return {
        ok: true,
        args: {
          title: args.title,
          content: args.content,
          category: args.category || 'General',
          pinned: Boolean(args.pinned),
        },
      };
    },
    async handler(args) {
      const res = memoryStore.createMemory({
        title: args.title,
        content: args.content,
        category: args.category || 'General',
        source: 'explicit_ai',
        pinned: Boolean(args.pinned),
      });
      if (!res.ok) return { ok: false, error: res.error };
      notifyChanged();
      return { ok: true, data: res.memory };
    },
  };

  const updateMemoryTool = {
    id: 'update_memory',
    name: 'Update Persistent Memory',
    description: 'Update the title, content, or category of an existing memory identified by idOrTitle.',
    permission: PERMISSION_LEVELS.WRITE,
    inputSchema: {
      properties: {
        idOrTitle: { type: 'string', minLength: 1, maxLength: 120 },
        title: { type: 'string', minLength: 1, maxLength: 120 },
        content: { type: 'string', minLength: 1, maxLength: 1000 },
        category: { type: 'string', minLength: 1, maxLength: 40 },
      },
      required: ['idOrTitle'],
    },
    async prepareProposal(args) {
      const existing = memoryStore.resolveTarget(args.idOrTitle);
      if (!existing.ok) return { ok: false, error: existing.error };
      if (
        args.title === undefined &&
        args.content === undefined &&
        args.category === undefined
      ) {
        return { ok: false, error: 'Provide a new title, content, or category to update.' };
      }
      return {
        ok: true,
        args: {
          ...args,
          idOrTitle: existing.memory.id,
          currentTitle: existing.memory.title,
        },
      };
    },
    async handler(args) {
      const res = memoryStore.updateMemory(args);
      if (!res.ok) return { ok: false, error: res.error };
      notifyChanged();
      return { ok: true, data: res.memory };
    },
  };

  const pinMemoryTool = {
    id: 'pin_memory',
    name: 'Pin Persistent Memory',
    description: 'Pin an important saved memory so it stands out in the Memory list.',
    permission: PERMISSION_LEVELS.WRITE,
    inputSchema: {
      properties: {
        idOrTitle: { type: 'string', minLength: 1, maxLength: 120 },
      },
      required: ['idOrTitle'],
    },
    async prepareProposal(args) {
      const existing = memoryStore.resolveTarget(args.idOrTitle);
      if (!existing.ok) return { ok: false, error: existing.error };
      return {
        ok: true,
        args: {
          idOrTitle: existing.memory.id,
          title: existing.memory.title,
        },
      };
    },
    async handler(args) {
      const res = memoryStore.pinMemory(args.idOrTitle, true);
      if (!res.ok) return { ok: false, error: res.error };
      notifyChanged();
      return { ok: true, data: res.memory };
    },
  };

  const unpinMemoryTool = {
    id: 'unpin_memory',
    name: 'Unpin Persistent Memory',
    description: 'Unpin a previously pinned memory.',
    permission: PERMISSION_LEVELS.WRITE,
    inputSchema: {
      properties: {
        idOrTitle: { type: 'string', minLength: 1, maxLength: 120 },
      },
      required: ['idOrTitle'],
    },
    async prepareProposal(args) {
      const existing = memoryStore.resolveTarget(args.idOrTitle);
      if (!existing.ok) return { ok: false, error: existing.error };
      return {
        ok: true,
        args: {
          idOrTitle: existing.memory.id,
          title: existing.memory.title,
        },
      };
    },
    async handler(args) {
      const res = memoryStore.unpinMemory(args.idOrTitle);
      if (!res.ok) return { ok: false, error: res.error };
      notifyChanged();
      return { ok: true, data: res.memory };
    },
  };

  const deleteMemoryTool = {
    id: 'delete_memory',
    name: 'Delete Persistent Memory',
    description: 'Permanently delete a saved memory identified by idOrTitle after user confirmation.',
    permission: PERMISSION_LEVELS.DESTRUCTIVE,
    inputSchema: {
      properties: {
        idOrTitle: { type: 'string', minLength: 1, maxLength: 120 },
      },
      required: ['idOrTitle'],
    },
    async prepareProposal(args) {
      const existing = memoryStore.resolveTarget(args.idOrTitle);
      if (!existing.ok) return { ok: false, error: existing.error };
      return {
        ok: true,
        args: {
          idOrTitle: existing.memory.id,
          title: existing.memory.title,
          category: existing.memory.category,
        },
      };
    },
    async handler(args) {
      const res = memoryStore.deleteMemory(args.idOrTitle);
      if (!res.ok) return { ok: false, error: res.error };
      notifyChanged();
      return { ok: true, data: res.deleted };
    },
  };

  return [
    listMemoriesTool,
    searchMemoriesTool,
    readMemoryTool,
    rememberInformationTool,
    updateMemoryTool,
    pinMemoryTool,
    unpinMemoryTool,
    deleteMemoryTool,
  ];
}
