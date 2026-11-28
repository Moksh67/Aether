import { PERMISSION_LEVELS } from '../toolPermissions.js';

export function createNotesTools(notesStore, { onChanged } = {}) {
  function notifyChanged() {
    if (typeof onChanged === 'function') onChanged();
  }

  const createNoteTool = {
    id: 'create_note',
    name: 'Create Local Note',
    description: 'Create and save a new local note with a title and text content.',
    permission: PERMISSION_LEVELS.WRITE,
    inputSchema: {
      properties: {
        title: { type: 'string', minLength: 1, maxLength: 120 },
        content: { type: 'string', minLength: 1, maxLength: 20000 },
      },
      required: ['title', 'content'],
    },
    async prepareProposal(args) {
      const existing = notesStore.readNote(args.title);
      if (existing.ok) {
        return {
          ok: false,
          error: `A note titled "${existing.note.title}" already exists. Choose a different title so the existing note is not overwritten.`,
        };
      }
      return { ok: true, args };
    },
    async handler(args) {
      const res = notesStore.createNote(args);
      if (!res.ok) {
        return { ok: false, error: res.error };
      }
      notifyChanged();
      return {
        ok: true,
        data: res.note,
      };
    },
  };

  const readNoteTool = {
    id: 'read_note',
    name: 'Read Local Note',
    description: 'Read the full content of a saved note by title or note ID.',
    permission: PERMISSION_LEVELS.READ_ONLY,
    inputSchema: {
      properties: {
        idOrTitle: { type: 'string', minLength: 1, maxLength: 120 },
      },
      required: ['idOrTitle'],
    },
    async handler(args) {
      const res = notesStore.readNote(args.idOrTitle);
      if (!res.ok) {
        return { ok: false, error: res.error };
      }
      return {
        ok: true,
        data: res.note,
      };
    },
  };

  const listNotesTool = {
    id: 'list_notes',
    name: 'List Saved Notes',
    description:
      'List or search saved notes created by Aether. Optional search query or pinnedOnly boolean.',
    permission: PERMISSION_LEVELS.READ_ONLY,
    inputSchema: {
      properties: {
        search: { type: 'string', minLength: 1, maxLength: 120 },
        pinnedOnly: { type: 'boolean' },
      },
      required: [],
    },
    async handler(args) {
      const list = notesStore.listNotes({
        search: args.search || null,
        pinnedOnly: Boolean(args.pinnedOnly),
      });
      return {
        ok: true,
        data: {
          count: list.length,
          notes: list,
        },
      };
    },
  };

  const updateNoteTool = {
    id: 'update_note',
    name: 'Update Local Note',
    description: 'Update the title and/or content of an existing saved note identified by idOrTitle.',
    permission: PERMISSION_LEVELS.WRITE,
    inputSchema: {
      properties: {
        idOrTitle: { type: 'string', minLength: 1, maxLength: 120 },
        title: { type: 'string', minLength: 1, maxLength: 120 },
        content: { type: 'string', minLength: 1, maxLength: 20000 },
      },
      required: ['idOrTitle'],
    },
    async prepareProposal(args) {
      const existing = notesStore.readNote(args.idOrTitle);
      if (!existing.ok) return { ok: false, error: existing.error };

      if (args.title === undefined && args.content === undefined) {
        return { ok: false, error: 'Provide a new title or content to update the note.' };
      }

      return {
        ok: true,
        args: {
          ...args,
          idOrTitle: existing.note.id,
          currentTitle: existing.note.title,
        },
      };
    },
    async handler(args) {
      const res = notesStore.updateNote(args);
      if (!res.ok) return { ok: false, error: res.error };
      notifyChanged();
      return { ok: true, data: res.note };
    },
  };

  const pinNoteTool = {
    id: 'pin_note',
    name: 'Pin / Unpin Note',
    description: 'Pin or unpin an existing note so important notes appear at the top.',
    permission: PERMISSION_LEVELS.WRITE,
    inputSchema: {
      properties: {
        idOrTitle: { type: 'string', minLength: 1, maxLength: 120 },
        pinned: { type: 'boolean' },
      },
      required: ['idOrTitle'],
    },
    async prepareProposal(args) {
      const existing = notesStore.readNote(args.idOrTitle);
      if (!existing.ok) return { ok: false, error: existing.error };

      const targetPinned = typeof args.pinned === 'boolean' ? args.pinned : true;
      return {
        ok: true,
        args: {
          idOrTitle: existing.note.id,
          noteTitle: existing.note.title,
          pinned: targetPinned,
        },
      };
    },
    async handler(args) {
      const res = notesStore.pinNote(args);
      if (!res.ok) return { ok: false, error: res.error };
      notifyChanged();
      return { ok: true, data: res.note };
    },
  };

  const deleteNoteTool = {
    id: 'delete_note',
    name: 'Delete Local Note',
    description: 'Permanently delete a saved note by title or note ID after explicit user confirmation.',
    permission: PERMISSION_LEVELS.DESTRUCTIVE,
    inputSchema: {
      properties: {
        idOrTitle: { type: 'string', minLength: 1, maxLength: 120 },
      },
      required: ['idOrTitle'],
    },
    async prepareProposal(args) {
      const existing = notesStore.readNote(args.idOrTitle);
      if (!existing.ok) {
        return { ok: false, error: existing.error };
      }
      return {
        ok: true,
        args: {
          idOrTitle: existing.note.id,
          noteTitle: existing.note.title,
        },
      };
    },
    async handler(args) {
      const res = notesStore.deleteNote(args.idOrTitle);
      if (!res.ok) {
        return { ok: false, error: res.error };
      }
      notifyChanged();
      return {
        ok: true,
        data: res.deleted,
      };
    },
  };

  return [
    createNoteTool,
    readNoteTool,
    listNotesTool,
    updateNoteTool,
    pinNoteTool,
    deleteNoteTool,
  ];
}
