import { create } from "zustand";
import {
  defaultNoteThumbnailVariant,
  defaultUserSettings,
  editorSettings,
} from "../config/appSettings";
import type {
  Note,
  NoteBlock,
  NoteFile,
  NoteFileKind,
  NoteStats,
  RelatedLink,
  TiptapDocument,
} from "../core/models/models";
import { db } from "../core/storage/notexRepository";
import { richTextToPlainText } from "../core/utils/richText";
import { stableStringify } from "../core/utils/stableJson";
import { downloadCloudNote, withCloudMetadata, markCloudDeleted } from "../core/cloud/cloudView";
import { beginLocalSave } from "../core/mcp/noteMutationCoordinator";
import {
  deleteNoteAttachment,
  importNoteAttachment,
  type NoteFileSource,
} from "../core/services/noteFiles";
import { createUuid } from "../core/utils/createUuid";

type NoteInput = {
  collectionId?: string | null;
  title?: string;
};

type CreateNoteWithBlocksInput = NoteInput & {
  blocks?: BlockInput[];
  subtitle?: string;
  tagIds?: string[];
};

type HeaderInput = {
  collectionId?: string | null;
  subtitle?: string;
  title?: string;
};

type BlockInput = {
  contentJson?: TiptapDocument | null;
  contentText?: string;
  kind?: NoteBlock["kind"];
  title?: string;
};

type TiptapNodeRecord = {
  attrs?: Record<string, unknown>;
  content?: unknown[];
  type?: string;
  [key: string]: unknown;
};

type NotesStore = {
  notes: Note[];
  isReady: boolean;
  initialize: () => Promise<void>;
  refreshNotes: () => Promise<void>;
  createNote: (input?: NoteInput) => Promise<Note>;
  createNoteWithBlocks: (input?: CreateNoteWithBlocksInput) => Promise<Note>;
  markNoteOpened: (noteId: string) => Promise<void>;
  updateNoteHeader: (noteId: string, input: HeaderInput) => Promise<void>;
  updateNoteTags: (noteId: string, tagIds: string[]) => Promise<void>;
  updateNoteThumbnail: (noteId: string, thumbnail: Note["thumbnail"]) => Promise<void>;
  bulkUpdateNoteCollection: (noteIds: string[], collectionId: string | null) => Promise<void>;
  bulkUpdateNoteTag: (noteIds: string[], tagId: string, assigned: boolean) => Promise<void>;
  updateNoteLinkedNotes: (noteId: string, linkedNoteIds: string[]) => Promise<void>;
  addAdditionalExample: (noteId: string, example: string) => Promise<void>;
  updateAdditionalExample: (noteId: string, index: number, example: string) => Promise<void>;
  deleteAdditionalExample: (noteId: string, index: number) => Promise<void>;
  addRelatedLink: (noteId: string, title: string, href: string) => Promise<void>;
  deleteRelatedLink: (noteId: string, linkId: string) => Promise<void>;
  setNoteFavorite: (noteId: string, isFavorite: boolean) => Promise<void>;
  setNotePinned: (noteId: string, isPinned: boolean) => Promise<void>;
  toggleFavorite: (noteId: string) => Promise<void>;
  togglePinned: (noteId: string) => Promise<void>;
  addBlock: (noteId: string, input?: BlockInput) => Promise<NoteBlock | null>;
  updateBlock: (noteId: string, blockId: string, input: BlockInput) => Promise<void>;
  reorderBlocks: (noteId: string, blockIds: string[]) => Promise<void>;
  deleteBlock: (noteId: string, blockId: string) => Promise<void>;
  importFileForBlock: (
    source: NoteFileSource,
    noteId: string,
    blockId: string | null,
    placeImage?: (file: NoteFile) => Promise<TiptapDocument>,
  ) => Promise<NoteFile | null>;
  deleteFile: (noteId: string, fileId: string) => Promise<void>;
  moveNoteToTrash: (noteId: string) => Promise<void>;
  restoreNote: (noteId: string) => Promise<void>;
  deleteNotesPermanently: (noteIds: string[]) => Promise<void>;
  clearTrash: () => Promise<void>;
};

export const emptyTiptapDocument: TiptapDocument = {
  type: "doc",
  content: [{ type: "paragraph" }],
};

const noteContentMutationQueues = new Map<string, Promise<void>>();

async function runNoteContentMutation<T>(noteId: string, mutation: () => Promise<T>): Promise<T> {
  const previous = noteContentMutationQueues.get(noteId) ?? Promise.resolve();
  const result = previous.catch(() => undefined).then(mutation);
  const tail = result.then(
    () => undefined,
    () => undefined,
  );
  noteContentMutationQueues.set(noteId, tail);
  try {
    return await result;
  } finally {
    if (noteContentMutationQueues.get(noteId) === tail) {
      noteContentMutationQueues.delete(noteId);
    }
  }
}

export const useNotesStore = create<NotesStore>((set, get) => ({
  notes: [],
  isReady: false,
  initialize: async () => {
    const notes = await readNotes();
    set({ notes: sortNotes(notes), isReady: true });
  },
  refreshNotes: async () => {
    const notes = await readNotes();
    set({ notes: sortNotes(notes), isReady: true });
  },
  createNote: async (input = {}) => {
    const note = createNewNote(input);

    await db.notes.put(stripNoteRelations(note));
    set((state) => ({ notes: sortNotes([note, ...state.notes]), isReady: true }));
    return note;
  },
  createNoteWithBlocks: async (input = {}) => {
    const baseNote = createNewNote(input);
    const blocks = (input.blocks ?? []).map((blockInput, sortOrder): NoteBlock => ({
      id: createId(),
      noteId: baseNote.id,
      sortOrder,
      title: blockInput.title ?? "",
      kind: blockInput.kind ?? "content",
      contentJson:
        blockInput.contentJson === undefined ? emptyTiptapDocument : blockInput.contentJson,
      contentText: blockInput.contentText ?? "",
      createdAt: baseNote.createdAt,
      updatedAt: baseNote.updatedAt,
    }));
    const noteWithoutStats: Note = {
      ...baseNote,
      subtitle: input.subtitle?.trim() || "",
      tagIds: uniqueIds(input.tagIds ?? []),
      blocks,
    };
    const note = { ...noteWithoutStats, stats: calculateStats(noteWithoutStats) };

    await db.transaction("rw", [db.notes, db.noteBlocks], async (db) => {
      await db.notes.put(stripNoteRelations(note));
      await db.noteBlocks.bulkPut(blocks);
    });
    set((state) => ({ notes: sortNotes([note, ...state.notes]), isReady: true }));
    return note;
  },
  markNoteOpened: async (noteId) => {
    const note = await findAvailableNote(get().notes, noteId);
    if (!note) {
      return;
    }
    const updated = { ...note, lastOpenedAt: new Date().toISOString() };
    await db.notes.put(stripNoteRelations(updated));
    set((state) => ({ notes: state.notes.map((item) => (item.id === noteId ? updated : item)) }));
  },
  updateNoteHeader: async (noteId, input) => {
    const note = await findAvailableNote(get().notes, noteId);
    if (!note) {
      return;
    }
    if (
      (input.title === undefined || input.title === note.title) &&
      (input.subtitle === undefined || input.subtitle === note.subtitle) &&
      (input.collectionId === undefined || input.collectionId === note.collectionId)
    )
      return;
    const updated = finalizeNote({
      ...note,
      title: input.title !== undefined ? input.title : note.title,
      subtitle: input.subtitle !== undefined ? input.subtitle : note.subtitle,
      collectionId: input.collectionId !== undefined ? input.collectionId : note.collectionId,
    });
    await persistNote(updated);
    set((state) => ({
      notes: sortNotes(state.notes.map((item) => (item.id === noteId ? updated : item))),
    }));
  },
  updateNoteTags: async (noteId, tagIds) => {
    const note = await findAvailableNote(get().notes, noteId);
    if (!note) {
      return;
    }
    const nextTagIds = uniqueIds(tagIds);
    if (sameOrderedIds(note.tagIds, nextTagIds)) return;
    const updated = finalizeNote({ ...note, tagIds: nextTagIds });
    await persistNote(updated);
    set((state) => ({
      notes: sortNotes(state.notes.map((item) => (item.id === noteId ? updated : item))),
    }));
  },
  updateNoteThumbnail: async (noteId, thumbnail) => {
    const note = await findAvailableNote(get().notes, noteId);
    if (!note || !thumbnail || note.thumbnail?.variant === thumbnail.variant) {
      return;
    }
    const updated = finalizeNote({ ...note, thumbnail });
    await persistNote(updated);
    set((state) => ({
      notes: sortNotes(state.notes.map((item) => (item.id === noteId ? updated : item))),
    }));
  },
  bulkUpdateNoteCollection: async (noteIds, collectionId) => {
    for (const id of noteIds)
      if (get().notes.find((note) => note.id === id)?.cloudOnly) await downloadCloudNote(id);
    const noteIdSet = new Set(uniqueIds(noteIds));
    const noteUpdates = get()
      .notes.filter((note) => noteIdSet.has(note.id) && note.collectionId !== collectionId)
      .map((note) => finalizeNote({ ...note, collectionId }));

    if (!noteUpdates.length) {
      return;
    }

    await db.notes.bulkPut(noteUpdates.map(stripNoteRelations));
    set((state) => {
      const updateMap = new Map(noteUpdates.map((note) => [note.id, note]));
      return { notes: sortNotes(state.notes.map((note) => updateMap.get(note.id) ?? note)) };
    });
  },
  bulkUpdateNoteTag: async (noteIds, tagId, assigned) => {
    for (const id of noteIds)
      if (get().notes.find((note) => note.id === id)?.cloudOnly) await downloadCloudNote(id);
    const noteIdSet = new Set(uniqueIds(noteIds));
    const noteUpdates = get()
      .notes.filter((note) => noteIdSet.has(note.id) && note.tagIds.includes(tagId) !== assigned)
      .map((note) => {
        const nextTagIds = assigned
          ? [...note.tagIds, tagId]
          : note.tagIds.filter((id) => id !== tagId);
        return finalizeNote({ ...note, tagIds: uniqueIds(nextTagIds) });
      });

    if (!noteUpdates.length) {
      return;
    }

    await db.notes.bulkPut(noteUpdates.map(stripNoteRelations));
    set((state) => {
      const updateMap = new Map(noteUpdates.map((note) => [note.id, note]));
      return { notes: sortNotes(state.notes.map((note) => updateMap.get(note.id) ?? note)) };
    });
  },
  updateNoteLinkedNotes: async (noteId, linkedNoteIds) => {
    const note = await findAvailableNote(get().notes, noteId);
    if (!note) {
      return;
    }
    const nextLinkedNoteIds = uniqueIds(linkedNoteIds).filter((id) => id !== noteId);
    if (sameOrderedIds(note.linkedNoteIds, nextLinkedNoteIds)) {
      return;
    }
    const updated = finalizeNote({ ...note, linkedNoteIds: nextLinkedNoteIds });
    await persistNote(updated);
    set((state) => ({
      notes: sortNotes(state.notes.map((item) => (item.id === noteId ? updated : item))),
    }));
  },
  addAdditionalExample: async (noteId, example) => {
    const trimmed = example.trim();
    const note = await findAvailableNote(get().notes, noteId);
    if (!note || !trimmed) {
      return;
    }
    const updated = finalizeNote({
      ...note,
      additionalExamples: [...(note.additionalExamples ?? []), trimmed],
    });
    await persistNote(updated);
    set((state) => ({
      notes: sortNotes(state.notes.map((item) => (item.id === noteId ? updated : item))),
    }));
  },
  updateAdditionalExample: async (noteId, index, example) => {
    const trimmed = example.trim();
    const note = await findAvailableNote(get().notes, noteId);
    if (!note || !trimmed) {
      return;
    }
    const examples = [...(note.additionalExamples ?? [])];
    if (index < 0 || index >= examples.length || examples[index] === trimmed) {
      return;
    }
    examples[index] = trimmed;
    const updated = finalizeNote({ ...note, additionalExamples: examples });
    await persistNote(updated);
    set((state) => ({
      notes: sortNotes(state.notes.map((item) => (item.id === noteId ? updated : item))),
    }));
  },
  deleteAdditionalExample: async (noteId, index) => {
    const note = await findAvailableNote(get().notes, noteId);
    if (!note || index < 0 || index >= (note.additionalExamples ?? []).length) {
      return;
    }
    const updated = finalizeNote({
      ...note,
      additionalExamples: (note.additionalExamples ?? []).filter(
        (_, itemIndex) => itemIndex !== index,
      ),
    });
    await persistNote(updated);
    set((state) => ({
      notes: sortNotes(state.notes.map((item) => (item.id === noteId ? updated : item))),
    }));
  },
  addRelatedLink: async (noteId, title, href) => {
    const trimmedTitle = title.trim();
    const trimmedHref = href.trim();
    const note = await findAvailableNote(get().notes, noteId);
    if (!note || !trimmedTitle) {
      return;
    }
    const link: RelatedLink = {
      id: createId(),
      title: trimmedTitle,
      href: trimmedHref,
    };
    const updated = finalizeNote({ ...note, relatedLinks: [...(note.relatedLinks ?? []), link] });
    await persistNote(updated);
    set((state) => ({
      notes: sortNotes(state.notes.map((item) => (item.id === noteId ? updated : item))),
    }));
  },
  deleteRelatedLink: async (noteId, linkId) => {
    const note = await findAvailableNote(get().notes, noteId);
    if (!note || !(note.relatedLinks ?? []).some((link) => link.id === linkId)) {
      return;
    }
    const updated = finalizeNote({
      ...note,
      relatedLinks: (note.relatedLinks ?? []).filter((link) => link.id !== linkId),
    });
    await persistNote(updated);
    set((state) => ({
      notes: sortNotes(state.notes.map((item) => (item.id === noteId ? updated : item))),
    }));
  },
  setNoteFavorite: async (noteId, isFavorite) => {
    const note = await findAvailableNote(get().notes, noteId);
    if (!note || note.isFavorite === isFavorite) {
      return;
    }
    const updated = finalizeNote({ ...note, isFavorite });
    await persistNote(updated);
    set((state) => ({
      notes: sortNotes(state.notes.map((item) => (item.id === noteId ? updated : item))),
    }));
  },
  setNotePinned: async (noteId, isPinned) => {
    const note = await findAvailableNote(get().notes, noteId);
    if (!note || note.isPinned === isPinned) {
      return;
    }
    const updated = finalizeNote({ ...note, isPinned });
    await persistNote(updated);
    set((state) => ({
      notes: sortNotes(state.notes.map((item) => (item.id === noteId ? updated : item))),
    }));
  },
  toggleFavorite: async (noteId) => {
    const note = await findAvailableNote(get().notes, noteId);
    if (note) {
      await get().setNoteFavorite(noteId, !note.isFavorite);
    }
  },
  togglePinned: async (noteId) => {
    const note = await findAvailableNote(get().notes, noteId);
    if (note) {
      await get().setNotePinned(noteId, !note.isPinned);
    }
  },
  addBlock: async (noteId, input = {}) => {
    const note = await findAvailableNote(get().notes, noteId);
    if (!note) {
      return null;
    }
    const now = new Date().toISOString();
    const nextBlocks = note.blocks ?? [];
    const block: NoteBlock = {
      id: createId(),
      noteId,
      sortOrder: nextBlocks.length,
      title: input.title ?? "",
      kind: input.kind ?? "content",
      contentJson: input.contentJson === undefined ? emptyTiptapDocument : input.contentJson,
      contentText: input.contentText ?? "",
      createdAt: now,
      updatedAt: now,
    };
    const updated = finalizeNote({ ...note, blocks: [...nextBlocks, block] });
    await db.transaction("rw", [db.notes, db.noteBlocks], async (db) => {
      await db.noteBlocks.put(block);
      await db.notes.put(stripNoteRelations(updated));
    });
    set((state) => ({
      notes: sortNotes(state.notes.map((item) => (item.id === noteId ? updated : item))),
    }));
    return block;
  },
  updateBlock: (noteId, blockId, input) =>
    runNoteContentMutation(noteId, async () => {
      const note = await findAvailableNote(get().notes, noteId);
      if (!note) {
        return;
      }
      const blocks = note.blocks ?? [];
      const block = blocks.find((item) => item.id === blockId);
      if (!block) {
        return;
      }
      const updatedBlock: NoteBlock = {
        ...block,
        kind: input.kind ?? block.kind,
        title: input.title !== undefined ? input.title : block.title,
        contentJson: input.contentJson !== undefined ? input.contentJson : block.contentJson,
        contentText: input.contentText !== undefined ? input.contentText : block.contentText,
        updatedAt: new Date().toISOString(),
      };
      if (
        updatedBlock.kind === block.kind &&
        updatedBlock.title === block.title &&
        updatedBlock.contentText === block.contentText &&
        stableStringify(updatedBlock.contentJson) === stableStringify(block.contentJson)
      )
        return;
      const updated = finalizeNote({
        ...note,
        blocks: blocks.map((item) => (item.id === blockId ? updatedBlock : item)),
      });
      await db.transaction("rw", [db.notes, db.noteBlocks], async (db) => {
        await db.noteBlocks.put(updatedBlock);
        await db.notes.put(stripNoteRelations(updated));
      });
      set((state) => ({
        notes: sortNotes(state.notes.map((item) => (item.id === noteId ? updated : item))),
      }));
    }),
  reorderBlocks: async (noteId, blockIds) => {
    const note = await findAvailableNote(get().notes, noteId);
    if (!note) {
      return;
    }
    const currentBlockIds = [...(note.blocks ?? [])]
      .sort((left, right) => left.sortOrder - right.sortOrder)
      .map((block) => block.id);
    if (sameOrderedIds(currentBlockIds, blockIds)) {
      return;
    }
    const blockMap = new Map((note.blocks ?? []).map((block) => [block.id, block]));
    const usedIds = new Set<string>();
    const reordered = blockIds.flatMap((blockId, index) => {
      const block = blockMap.get(blockId);
      if (!block) {
        return [];
      }
      usedIds.add(blockId);
      return [{ ...block, sortOrder: index, updatedAt: new Date().toISOString() }];
    });
    const tail = (note.blocks ?? [])
      .filter((block) => !usedIds.has(block.id))
      .map((block, index) => ({ ...block, sortOrder: reordered.length + index }));
    const blocks = [...reordered, ...tail];
    const updated = finalizeNote({ ...note, blocks });
    await db.transaction("rw", [db.notes, db.noteBlocks], async (db) => {
      await db.noteBlocks.bulkPut(blocks);
      await db.notes.put(stripNoteRelations(updated));
    });
    set((state) => ({
      notes: sortNotes(state.notes.map((item) => (item.id === noteId ? updated : item))),
    }));
  },
  deleteBlock: async (noteId, blockId) => {
    const note = await findAvailableNote(get().notes, noteId);
    if (!note || !(note.blocks ?? []).some((block) => block.id === blockId)) {
      return;
    }
    const removedFiles = (note.files ?? []).filter((file) => file.blockId === blockId);
    const blocks = (note.blocks ?? [])
      .filter((block) => block.id !== blockId)
      .map((block, index) => ({ ...block, sortOrder: index }));
    const files = (note.files ?? []).filter((file) => file.blockId !== blockId);
    const updated = finalizeNote({ ...note, blocks, files });
    await Promise.all(
      uniqueIds(removedFiles.map((file) => file.relativePath)).map((relativePath) =>
        deleteNoteAttachment(relativePath),
      ),
    );
    await db.transaction("rw", [db.notes, db.noteBlocks, db.noteFiles], async (db) => {
      await db.noteBlocks.delete(blockId);
      await db.noteFiles.where("blockId").equals(blockId).delete();
      await db.noteBlocks.bulkPut(blocks);
      await db.notes.put(stripNoteRelations(updated));
    });
    set((state) => ({
      notes: sortNotes(state.notes.map((item) => (item.id === noteId ? updated : item))),
    }));
  },
  importFileForBlock: (source, noteId, blockId, placeImage) =>
    runNoteContentMutation(noteId, async () => {
      const note = await findAvailableNote(get().notes, noteId);
      if (!note) {
        return null;
      }
      // The MCP caller already holds a mutation lease. Local editing places
      // the node separately in the editor's mapped selection.
      const finishSave = placeImage ? null : beginLocalSave(noteId, "attachment-import");
      try {
        // Placement belongs to the note model, not to the physical import. Images
        // follow their editor block; ordinary attachments live only in the panel.
        const imported = await importNoteAttachment(source, noteId, null);
        const fileBlockId = imported.kind === "image" ? blockId : null;
        const file: NoteFile = {
          id: imported.id,
          noteId: imported.noteId,
          blockId: fileBlockId,
          kind: imported.kind as NoteFileKind,
          originalName: imported.originalName,
          mimeType: imported.mimeType,
          sizeBytes: imported.sizeBytes,
          checksum: imported.checksum,
          relativePath: imported.relativePath,
          createdAt: imported.createdAt,
        };
        let updated: Note;
        try {
          const contentJson = await placeImage?.(file);
          const current = findNote(get().notes, noteId);
          const block = current?.blocks?.find((item) => item.id === fileBlockId);
          if (!current || (fileBlockId && !block) || (placeImage && !block)) {
            await deleteNoteAttachment(imported.relativePath);
            return null;
          }
          const changedBlock =
            contentJson && block
              ? {
                  ...block,
                  contentJson,
                  kind: "content" as const,
                  updatedAt: new Date().toISOString(),
                }
              : null;
          updated = finalizeNote({
            ...current,
            files: [...(current.files ?? []), file],
            blocks: changedBlock
              ? current.blocks?.map((item) => (item.id === fileBlockId ? changedBlock : item))
              : current.blocks,
          });
          await db.transaction("rw", [db.notes, db.noteFiles, db.noteBlocks], async (db) => {
            await db.noteFiles.put(file);
            if (changedBlock) await db.noteBlocks.put(changedBlock);
            await db.notes.put(stripNoteRelations(updated));
          });
        } catch (error) {
          await deleteNoteAttachment(file.relativePath);
          throw error;
        }
        set((state) => ({
          notes: sortNotes(state.notes.map((item) => (item.id === noteId ? updated : item))),
        }));
        return file;
      } finally {
        finishSave?.();
      }
    }),
  deleteFile: async (noteId, fileId) => {
    const note = await findAvailableNote(get().notes, noteId);
    if (!note) {
      return;
    }
    const file = (note.files ?? []).find((item) => item.id === fileId);
    if (!file) return;
    const changedBlocks: NoteBlock[] = [];
    const blocks = (note.blocks ?? []).map((block) => {
      const nextContentJson = removeNoteFileFromDocument(block.contentJson, fileId);
      if (nextContentJson === block.contentJson) {
        return block;
      }
      const updatedBlock = {
        ...block,
        contentJson: nextContentJson,
        updatedAt: new Date().toISOString(),
      };
      changedBlocks.push(updatedBlock);
      return updatedBlock;
    });
    const updated = finalizeNote({
      ...note,
      blocks,
      files: (note.files ?? []).filter((file) => file.id !== fileId),
    });
    await deleteNoteAttachment(file.relativePath);
    await db.transaction("rw", [db.notes, db.noteBlocks, db.noteFiles], async (db) => {
      if (changedBlocks.length) {
        await db.noteBlocks.bulkPut(changedBlocks);
      }
      await db.noteFiles.delete(fileId);
      await db.notes.put(stripNoteRelations(updated));
    });
    set((state) => ({
      notes: sortNotes(state.notes.map((item) => (item.id === noteId ? updated : item))),
    }));
  },
  moveNoteToTrash: async (noteId) => {
    const note = await findAvailableNote(get().notes, noteId);
    if (!note || note.isTrashed) {
      return;
    }
    const updated = finalizeNote({ ...note, isTrashed: true });
    await persistNote(updated);
    set((state) => ({
      notes: sortNotes(state.notes.map((item) => (item.id === noteId ? updated : item))),
    }));
  },
  restoreNote: async (noteId) => {
    const note = await findAvailableNote(get().notes, noteId);
    if (!note || !note.isTrashed) {
      return;
    }
    const updated = finalizeNote({ ...note, isTrashed: false });
    await persistNote(updated);
    set((state) => ({
      notes: sortNotes(state.notes.map((item) => (item.id === noteId ? updated : item))),
    }));
  },
  deleteNotesPermanently: async (noteIds) => {
    for (const id of noteIds)
      if (get().notes.find((note) => note.id === id)?.cloudOnly) await downloadCloudNote(id);
    const ids = uniqueIds(noteIds);
    if (!ids.length) {
      return;
    }
    const idSet = new Set(ids);
    const attachmentPaths = uniqueIds(
      get()
        .notes.filter((note) => idSet.has(note.id))
        .flatMap((note) => (note.files ?? []).map((file) => file.relativePath)),
    );
    await Promise.all(attachmentPaths.map((relativePath) => deleteNoteAttachment(relativePath)));
    await db.transaction("rw", [db.notes, db.noteBlocks, db.noteFiles], async (db) => {
      await db.notes.bulkDelete(ids);
      await db.noteBlocks.where("noteId").anyOf(ids).delete();
      await db.noteFiles.where("noteId").anyOf(ids).delete();
    });
    markCloudDeleted(ids);
    set((state) => ({ notes: state.notes.filter((note) => !idSet.has(note.id)) }));
  },
  clearTrash: async () => {
    await get().deleteNotesPermanently(
      get()
        .notes.filter((note) => note.isTrashed)
        .map((note) => note.id),
    );
  },
}));

async function readNotes() {
  const [notes, blocks, files] = await Promise.all([
    db.notes.toArray(),
    db.noteBlocks.toArray(),
    db.noteFiles.toArray(),
  ]);
  const blocksByNote = groupBy(blocks, (block) => block.noteId);
  const filesByNote = groupBy(files, (file) => file.noteId);

  return withCloudMetadata(
    notes.map((note) => ({
      ...note,
      blocks: (blocksByNote.get(note.id) ?? []).sort((a, b) => a.sortOrder - b.sortOrder),
      files: filesByNote.get(note.id) ?? [],
    })),
  );
}

async function persistNote(note: Note) {
  await db.notes.put(stripNoteRelations(note));
}

function stripNoteRelations(note: Note): Note {
  const { blocks: _blocks, files: _files, ...baseNote } = note;
  return baseNote;
}

function finalizeNote(note: Note, incrementVersion = true): Note {
  const updated = {
    ...note,
    saveState: "saved",
    updatedAt: new Date().toISOString(),
    version: incrementVersion ? note.version + 1 : note.version,
  } satisfies Note;

  return {
    ...updated,
    stats: calculateStats(updated),
  };
}

function calculateStats(note: Note): NoteStats {
  const text = [
    richTextToPlainText(note.title),
    richTextToPlainText(note.subtitle),
    ...(note.additionalExamples ?? []),
    ...(note.relatedLinks?.flatMap((link) => [link.title, link.href]) ?? []),
    ...(note.blocks?.flatMap((block) => [richTextToPlainText(block.title), block.contentText]) ??
      []),
    ...(note.files?.map((file) => file.originalName) ?? []),
  ].join(" ");
  const wordCount = text.split(/\s+/).filter(Boolean).length;

  return {
    wordCount,
    characterCount: text.length,
    readingTimeMinutes: Math.max(1, Math.ceil(wordCount / editorSettings.readingWordsPerMinute)),
  };
}

function sortNotes(notes: Note[]) {
  return [...notes].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

function findNote(notes: Note[], noteId: string) {
  return notes.find((note) => note.id === noteId);
}

function createNewNote(input: NoteInput): Note {
  const now = new Date().toISOString();
  return {
    id: createId(),
    title: input.title?.trim() || "",
    subtitle: "",
    collectionId: input.collectionId ?? defaultUserSettings.primaryCollectionId,
    tagIds: [],
    linkedNoteIds: [],
    additionalExamples: [],
    relatedLinks: [],
    isFavorite: false,
    isPinned: false,
    isArchived: false,
    isTrashed: false,
    saveState: "saved",
    authorId: "user-local",
    createdAt: now,
    updatedAt: now,
    lastOpenedAt: now,
    stats: emptyStats(),
    thumbnail: { variant: defaultNoteThumbnailVariant },
    version: 1,
    blocks: [],
    files: [],
  };
}

function emptyStats(): NoteStats {
  return {
    wordCount: 0,
    characterCount: 0,
    readingTimeMinutes: 1,
  };
}

function uniqueIds(ids: string[]) {
  return [...new Set(ids)];
}

function removeNoteFileFromDocument(document: TiptapDocument | null, fileId: string) {
  if (!document?.content) {
    return document;
  }

  let changed = false;
  const content = removeNoteFileFromNodes(document.content, fileId, () => {
    changed = true;
  });

  if (!changed) {
    return document;
  }

  return {
    ...document,
    content: content.length ? content : [{ type: "paragraph" }],
  } satisfies TiptapDocument;
}

function removeNoteFileFromNodes(
  nodes: unknown[],
  fileId: string,
  onChanged: () => void,
): unknown[] {
  return nodes.flatMap((node) => {
    if (!isTiptapNodeRecord(node)) {
      return [node];
    }

    if (node.type === "noteFile" && node.attrs?.id === fileId) {
      onChanged();
      return [];
    }

    if (!Array.isArray(node.content)) {
      return [node];
    }

    const nextContent: unknown[] = removeNoteFileFromNodes(node.content, fileId, onChanged);
    if (nextContent === node.content) {
      return [node];
    }

    return [{ ...node, content: nextContent }];
  });
}

function isTiptapNodeRecord(value: unknown): value is TiptapNodeRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function groupBy<T>(items: T[], key: (item: T) => string) {
  const grouped = new Map<string, T[]>();
  items.forEach((item) => {
    const itemKey = key(item);
    grouped.set(itemKey, [...(grouped.get(itemKey) ?? []), item]);
  });
  return grouped;
}

function createId() {
  return createUuid();
}

async function findAvailableNote(notes: Note[], noteId: string) {
  const note = findNote(notes, noteId);
  if (!note?.cloudOnly) return note;
  await downloadCloudNote(noteId);
  return findNote(useNotesStore.getState().notes, noteId);
}

function sameOrderedIds(left: string[], right: string[]) {
  return left.length === right.length && left.every((id, index) => id === right[index]);
}
