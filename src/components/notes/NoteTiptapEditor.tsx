import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Bold,
  Code,
  Delete,
  FileUp,
  Heading1,
  Heading2,
  Heading3,
  Image as ImageIcon,
  Italic,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Lightbulb,
  Link2,
  List,
  ListChecks,
  ListOrdered,
  Quote,
  ScanText,
  SquareCode,
  Strikethrough,
  Table2,
  TableColumnsSplit,
  TableRowsSplit,
  Trash2,
  Underline,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent as ReactDragEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import type { Editor, EditorEvents, JSONContent } from "@tiptap/core";
import type { Selection } from "@tiptap/pm/state";
import {
  EditorContent,
  NodeViewContent,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  useEditor,
  type ReactNodeViewProps,
} from "@tiptap/react";
import { BubbleMenu } from "@tiptap/react/menus";
import { TextStyleToolbar } from "../editing/TextStyleToolbar";
import type { InlineStyleColor, InlineStyleKind } from "../../core/utils/inlineFormatting";
import type { NoteFile, NoteFileKind, TiptapDocument } from "../../core/models/models";
import {
  exportNoteAttachment,
  noteImageMimeType,
  openNoteAttachment,
  resolveNoteFileSrc,
  type NoteFileSource,
} from "../../core/services/noteFiles";
import { openExternalUrl } from "../../core/services/externalLinks";
import { useClickOutside } from "../../core/utils/useClickOutside";
import { useMenuOptionFocus } from "../../core/utils/useMenuOptionFocus";
import { useFloatingPopover } from "../../core/utils/useFloatingPopover";
import { richTextToTiptapContent } from "../../core/utils/richText";
import { formatShortcutForDisplay } from "../../core/utils/shortcutFormatting";
import { useI18n } from "../../i18n/I18nProvider";
import { emptyTiptapDocument } from "../../store/useNotesStore";
import { useToastStore } from "../../store/useToastStore";
import { editorSettings } from "../../config/appSettings";
import { useNoteImageResize } from "./useNoteImageResize";
import { NoteImagePreview } from "./NoteImagePreview";
import { ExtractContentModal } from "./ExtractContentModal";
import { ImagePickerModal } from "./ImagePickerModal";
import {
  createNoteContentExtensions,
  createNoteInlineExtensions,
  createPermanentNoteFileRemovalExtension,
  NoteFileNode,
  NoteTipNode,
} from "../../core/editor/noteEditorExtensions";

export type RequestNoteFileUpload = (
  kind: NoteFileKind,
  source?: NoteFileSource,
) => Promise<NoteFile | null>;

type NoteTiptapEditorProps = {
  autoFocus?: boolean;
  blockId: string;
  bubbleMenuEnabled?: boolean;
  disabled?: boolean;
  insertTextRequest?: NoteTiptapInsertTextRequest | null;
  onBlur?: () => void;
  onChange: (contentJson: TiptapDocument, contentText: string) => void;
  onDeleteFile: (fileId: string) => Promise<void>;
  onFocus?: () => void;
  onPendingInsertChange?: (pending: boolean) => void;
  onRequestFileUpload: RequestNoteFileUpload;
  onTouchEditStart?: () => void;
  onToolbarTargetChange: (target: NoteTiptapToolbarTarget) => void;
  touchEditing?: boolean;
  touchMode?: boolean;
  value: TiptapDocument | null;
};

export type NoteTiptapToolbarTarget =
  | {
      blockId: string;
      editor: Editor;
      insertFile: (
        kind: NoteFileKind,
        source?: NoteFileSource,
        fromPicker?: boolean,
      ) => Promise<boolean>;
      kind: "content";
      onPendingInsertChange?: (pending: boolean) => void;
    }
  | {
      blockId?: string;
      editor: Editor;
      id: string;
      kind: "inline";
    };

export type NoteTiptapInsertTextRequest = {
  nonce: number;
  text: string;
};

type FileAttrs = NoteFile & {
  align?: "center" | "left" | "right";
  width?: number;
  wrap?: "none" | "left" | "right";
};

type ToolbarActionId =
  | "alignCenter"
  | "alignJustify"
  | "alignLeft"
  | "alignRight"
  | "bold"
  | "bulletList"
  | "codeBlock"
  | "file"
  | "header"
  | "image"
  | "inlineCode"
  | "italic"
  | "link"
  | "orderedList"
  | "quote"
  | "strike"
  | "table"
  | "taskList"
  | "tip"
  | "underline";

type ShortcutBinding = {
  alt: boolean;
  key: string;
  mod: boolean;
  shift: boolean;
};

type TableAction =
  | "column-delete"
  | "column-left"
  | "column-right"
  | "insert-table"
  | "row-above"
  | "row-below"
  | "row-delete"
  | "table-delete";

type TextAlignment = "center" | "justify" | "left" | "right";

type TouchPointer = {
  id: number;
  moved: boolean;
  passive: boolean;
  x: number;
  y: number;
};

const toolbarShortcutBindings = new Map<ToolbarActionId, ShortcutBinding>();
const toolbarShortcutLabels = new Map<ToolbarActionId, string>();
const configuredShortcutSignatures = new Set<string>();
const noteImageDragType = "application/x-notex-image";
const noteFileInsertMeta = "noteFileInsert";

for (const tool of editorSettings.noteTools) {
  const binding = parseShortcut(tool.shortcut);
  if (binding && isToolbarActionId(tool.id)) {
    toolbarShortcutBindings.set(tool.id, binding);
    toolbarShortcutLabels.set(tool.id, formatShortcutForDisplay(tool.shortcut));
    configuredShortcutSignatures.add(shortcutSignature(binding));
  }
}

const suppressedDefaultShortcutBindings = [
  "Mod+Alt+0",
  "Mod+Alt+1",
  "Mod+Alt+2",
  "Mod+Alt+3",
  "Mod+Alt+4",
  "Mod+Alt+5",
  "Mod+Alt+6",
  "Mod+Alt+C",
  "Mod+E",
  "Mod+Shift+7",
  "Mod+Shift+8",
  "Mod+Shift+9",
  "Mod+Shift+E",
  "Mod+Shift+H",
  "Mod+Shift+J",
  "Mod+Shift+R",
  "Mod+Shift+S",
]
  .map(parseShortcut)
  .filter((binding): binding is ShortcutBinding => Boolean(binding))
  .filter((binding) => !configuredShortcutSignatures.has(shortcutSignature(binding)));

const FileNode = NoteFileNode.extend({
  addNodeView() {
    return ReactNodeViewRenderer(FileNodeView);
  },
});

const TipNode = NoteTipNode.extend({
  addNodeView() {
    return ReactNodeViewRenderer(TipNodeView);
  },
});

const extensions = createNoteContentExtensions({ fileNode: FileNode, tipNode: TipNode });

export function NoteTiptapEditor({
  autoFocus = false,
  blockId,
  bubbleMenuEnabled = true,
  disabled = false,
  insertTextRequest = null,
  onBlur,
  onChange,
  onDeleteFile,
  onFocus,
  onPendingInsertChange,
  onRequestFileUpload,
  onTouchEditStart,
  onToolbarTargetChange,
  touchEditing = false,
  touchMode = false,
  value,
}: NoteTiptapEditorProps) {
  const { t } = useI18n();
  const editorShellRef = useRef<HTMLDivElement>(null);
  const onDeleteFileRef = useRef(onDeleteFile);
  onDeleteFileRef.current = onDeleteFile;
  const editorExtensions = useMemo(
    () => [
      ...extensions,
      createPermanentNoteFileRemovalExtension((fileIds) => {
        fileIds.forEach((fileId) => void onDeleteFileRef.current(fileId));
      }),
    ],
    [],
  );
  const [contentKey, setContentKey] = useState(() => JSON.stringify(value ?? emptyTiptapDocument));
  const [bubbleMenuSuppressed, setBubbleMenuSuppressed] = useState(false);
  const lastInsertTextNonceRef = useRef<number | null>(null);
  const editor: Editor | null = useEditor(
    {
      editable: !disabled && (!touchMode || touchEditing),
      extensions: editorExtensions,
      content: (value ?? emptyTiptapDocument) as JSONContent,
      immediatelyRender: false,
      onUpdate: ({ editor }) => {
        const json = editor.getJSON() as TiptapDocument;
        setContentKey(JSON.stringify(json));
        onChange(json, editor.getText({ blockSeparator: "\n" }));
      },
      onBlur,
      onFocus,
      editorProps: {
        handleClick: (_view, _pos, event) => handleEditorLinkClick(event),
        handlePaste: (view, event, slice) => {
          const data = event.clipboardData;
          if (!view.editable || !data) return false;
          // A rich-text or table selection can also supply a bitmap preview.
          if (data.getData("text/html") && slice.content.textBetween(0, slice.content.size).trim())
            return false;
          const files = data.files.length
            ? Array.from(data.files)
            : Array.from(data.items, (item) => item.getAsFile()).filter((file) => file !== null);
          if (files.length === 1 && noteImageMimeType(files[0])) {
            void insertUploadedFile("image", files[0]);
            return true;
          }
          const node = slice.content.childCount === 1 ? slice.content.firstChild : null;
          if (
            node?.type.name === "noteFile" &&
            node.attrs.kind === "image" &&
            typeof node.attrs.id === "string"
          ) {
            void insertUploadedFile("image", { fileId: node.attrs.id });
            return true;
          }
          return false;
        },
        attributes: {
          class: "note-tiptap-prosemirror",
        },
      },
    },
    [],
  );
  const touchActivation = useTouchEditorActivation({
    disabled,
    editor,
    onStart: onTouchEditStart,
    touchEditing,
    touchMode,
  });

  const handleImageDropCapture = useCallback(
    (event: ReactDragEvent<HTMLDivElement>) => {
      if (!editor || disabled) {
        return;
      }
      const draggedImageId = event.dataTransfer.getData(noteImageDragType);
      if (!draggedImageId) {
        return;
      }
      const editorBounds = editor.view.dom.getBoundingClientRect();
      const imageLayout = imageLayoutForDrop(event.clientX, editorBounds);
      requestAnimationFrame(() => applyDroppedImageLayout(editor, draggedImageId, imageLayout));
    },
    [disabled, editor],
  );

  const handleImageDragOverCapture = useCallback(
    (event: ReactDragEvent<HTMLDivElement>) => {
      if (disabled || !Array.from(event.dataTransfer.types).includes(noteImageDragType)) {
        return;
      }
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
    },
    [disabled],
  );

  const insertUploadedFile = useCallback(
    async (kind: NoteFileKind, source?: NoteFileSource, fromPicker = false) => {
      if (!editor || editor.isDestroyed) return false;
      let from = imageInsertionStart(editor.state.selection);
      let to = editor.state.selection.to;
      const mapTarget = ({ transaction, appendedTransactions }: EditorEvents["transaction"]) => {
        for (const change of [transaction, ...appendedTransactions]) {
          if (!change.docChanged) continue;
          // Keep the image before later typing and after earlier image uploads.
          const side = change.getMeta(noteFileInsertMeta) ? 1 : -1;
          const start = change.mapping.mapResult(from, from === to ? side : 1);
          const end = change.mapping.mapResult(to, -1);
          to = from === to || start.deleted || end.deleted ? start.pos : end.pos;
          from = start.pos;
        }
      };
      editor.on("transaction", mapTarget);
      onPendingInsertChange?.(true);
      try {
        const file = await onRequestFileUpload(kind, source);
        if (file?.kind !== "image") return Boolean(file) && kind === "attachment";
        if (!editor.isDestroyed && editor.view.dom.isConnected) {
          const selection = editor.state.selection;
          const activate =
            fromPicker ||
            !source ||
            (editor.view.hasFocus() &&
              from === imageInsertionStart(selection) &&
              to === selection.to);
          editor
            .chain()
            .setMeta(noteFileInsertMeta, true)
            .insertContentAt(
              { from, to },
              { type: "noteFile", attrs: file },
              { updateSelection: false },
            )
            .run();
          const image = findImageNode(editor, file.id);
          if (image) {
            if (activate) {
              editor.view.focus();
              editor.commands.setNodeSelection(image.position);
            }
            return true;
          }
        }
        await onDeleteFile(file.id);
        return false;
      } finally {
        editor.off("transaction", mapTarget);
        requestAnimationFrame(() => onPendingInsertChange?.(false));
      }
    },
    [editor, onDeleteFile, onPendingInsertChange, onRequestFileUpload],
  );

  useEffect(() => {
    if (autoFocus && editor) {
      requestAnimationFrame(() => editor.chain().focus("end").run());
    }
  }, [autoFocus, editor]);

  useEffect(() => {
    if (
      !editor ||
      !insertTextRequest ||
      lastInsertTextNonceRef.current === insertTextRequest.nonce
    ) {
      return;
    }

    lastInsertTextNonceRef.current = insertTextRequest.nonce;
    if (touchMode && !touchEditing && !disabled) {
      editor.setEditable(true);
      onTouchEditStart?.();
    }
    requestAnimationFrame(() => {
      editor.chain().focus("end").insertContent(insertTextRequest.text).run();
    });
  }, [disabled, editor, insertTextRequest, onTouchEditStart, touchEditing, touchMode]);

  useEffect(() => {
    if (!editor) return;
    const nextKey = JSON.stringify(value ?? emptyTiptapDocument);
    if (nextKey === contentKey) return;

    // An MCP edit can arrive while the editor has focus. Mount React node views
    // outside the render cycle and leave any newer local input alone.
    const previous = editor.state.doc;
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled || editor.isDestroyed || editor.state.doc !== previous) return;
      editor
        .chain()
        .setMeta("addToHistory", false)
        .setContent((value ?? emptyTiptapDocument) as JSONContent, { emitUpdate: false })
        .run();
      setContentKey(nextKey);
    });
    return () => {
      cancelled = true;
    };
  }, [contentKey, editor, value]);

  useEffect(() => {
    function handleOutsidePointerDown(event: PointerEvent) {
      const target = event.target;
      if (!(target instanceof globalThis.Node)) {
        return;
      }
      if (editorShellRef.current?.contains(target)) {
        return;
      }
      if (target instanceof Element && target.closest(".note-bubble-toolbar")) {
        return;
      }

      setBubbleMenuSuppressed(true);
    }

    document.addEventListener("pointerdown", handleOutsidePointerDown);
    return () => document.removeEventListener("pointerdown", handleOutsidePointerDown);
  }, []);

  useEffect(() => {
    if (!editor) {
      return;
    }

    const showBubbleOnSelection = () => {
      if (!editor.state.selection.empty) {
        setBubbleMenuSuppressed(false);
      }
    };

    editor.on("focus", showBubbleOnSelection);
    editor.on("selectionUpdate", showBubbleOnSelection);

    return () => {
      editor.off("focus", showBubbleOnSelection);
      editor.off("selectionUpdate", showBubbleOnSelection);
    };
  }, [editor]);

  useEffect(() => {
    if (!editor) {
      return;
    }

    const publishTarget = () => {
      onToolbarTargetChange({
        blockId,
        editor,
        insertFile: insertUploadedFile,
        kind: "content",
        onPendingInsertChange,
      });
    };

    editor.on("focus", publishTarget);
    editor.on("selectionUpdate", publishTarget);
    editor.on("update", publishTarget);

    return () => {
      editor.off("focus", publishTarget);
      editor.off("selectionUpdate", publishTarget);
      editor.off("update", publishTarget);
    };
  }, [blockId, editor, insertUploadedFile, onPendingInsertChange, onToolbarTargetChange]);

  return (
    <div
      className={`note-tiptap-editor${touchMode && !touchEditing ? " is-touch-readonly" : ""}`}
      ref={editorShellRef}
      onDragOverCapture={handleImageDragOverCapture}
      onFocusCapture={touchActivation.onFocusCapture}
      onPointerCancelCapture={touchActivation.onPointerCancelCapture}
      onPointerDownCapture={touchActivation.onPointerDownCapture}
      onPointerMoveCapture={touchActivation.onPointerMoveCapture}
      onPointerUpCapture={touchActivation.onPointerUpCapture}
      onDropCapture={handleImageDropCapture}
    >
      {editor && bubbleMenuEnabled ? (
        <BubbleMenu
          className="note-bubble-toolbar"
          editor={editor}
          shouldShow={({ editor, state }) =>
            !bubbleMenuSuppressed &&
            editor.isFocused &&
            !state.selection.empty &&
            !isNoteFileSelection(state.selection)
          }
          updateDelay={0}
        >
          <ToolbarButton
            disabled={disabled}
            label={t("editor.bold")}
            onClick={() => editor.chain().focus().toggleBold().run()}
          >
            <Bold />
          </ToolbarButton>
          <ToolbarButton
            disabled={disabled}
            label={t("editor.italic")}
            onClick={() => editor.chain().focus().toggleItalic().run()}
          >
            <Italic />
          </ToolbarButton>
          <ToolbarButton
            disabled={disabled}
            label={t("editor.link")}
            onClick={() => setLink(editor, t("editor.linkText"))}
          >
            <Link2 />
          </ToolbarButton>
        </BubbleMenu>
      ) : null}
      <EditorContent editor={editor} />
    </div>
  );
}

export function NoteInlineTiptapEditor({
  autoFocus = false,
  blockId,
  className,
  disabled = false,
  id,
  insertTextRequest = null,
  onBlur,
  onChange,
  onFocus,
  onTouchEditStart,
  onToolbarTargetChange,
  placeholder,
  touchEditing = false,
  touchMode = false,
  value,
}: {
  autoFocus?: boolean;
  blockId?: string;
  className: string;
  disabled?: boolean;
  id: string;
  insertTextRequest?: NoteTiptapInsertTextRequest | null;
  onBlur?: () => void;
  onChange: (value: string, plainText: string) => void;
  onFocus?: () => void;
  onTouchEditStart?: () => void;
  onToolbarTargetChange: (target: NoteTiptapToolbarTarget) => void;
  placeholder: string;
  touchEditing?: boolean;
  touchMode?: boolean;
  value: string;
}) {
  const [contentKey, setContentKey] = useState(() => value);
  const lastInsertTextNonceRef = useRef<number | null>(null);
  const fieldExtensions = useMemo(() => createNoteInlineExtensions(placeholder), [placeholder]);
  const editor = useEditor(
    {
      editable: !disabled && (!touchMode || touchEditing),
      extensions: fieldExtensions,
      content: richTextToTiptapContent(value),
      immediatelyRender: false,
      onUpdate: ({ editor }) => {
        const plainText = editor.getText({ blockSeparator: "\n" });
        const nextValue = plainText.trim() ? editor.getHTML() : "";
        setContentKey(nextValue);
        onChange(nextValue, plainText);
      },
      onBlur,
      onFocus,
      editorProps: {
        handleClick: (_view, _pos, event) => handleEditorLinkClick(event),
        attributes: {
          class: `${className} note-inline-prosemirror`,
        },
      },
    },
    [],
  );
  const touchActivation = useTouchEditorActivation({
    disabled,
    editor,
    onStart: onTouchEditStart,
    touchEditing,
    touchMode,
  });

  useEffect(() => {
    if (autoFocus && editor) {
      requestAnimationFrame(() => editor.chain().focus("end").run());
    }
  }, [autoFocus, editor]);

  useEffect(() => {
    if (
      !editor ||
      !insertTextRequest ||
      lastInsertTextNonceRef.current === insertTextRequest.nonce
    ) {
      return;
    }

    lastInsertTextNonceRef.current = insertTextRequest.nonce;
    if (touchMode && !touchEditing && !disabled) {
      editor.setEditable(true);
      onTouchEditStart?.();
    }
    requestAnimationFrame(() => {
      editor.chain().focus("end").insertContent(insertTextRequest.text).run();
    });
  }, [disabled, editor, insertTextRequest, onTouchEditStart, touchEditing, touchMode]);

  useEffect(() => {
    if (!editor) return;

    const syncStoredValue = () => {
      if (editor.isFocused || value === contentKey) return;
      editor.commands.setContent(richTextToTiptapContent(value), { emitUpdate: false });
      setContentKey(value);
    };
    syncStoredValue();
    // A remote value deferred during focus must also refresh when editing ends.
    editor.on("blur", syncStoredValue);
    return () => {
      editor.off("blur", syncStoredValue);
    };
  }, [contentKey, editor, value]);

  useEffect(() => {
    if (!editor) {
      return;
    }

    const publishTarget = () => {
      onToolbarTargetChange({
        blockId,
        editor,
        id,
        kind: "inline",
      });
    };

    editor.on("focus", publishTarget);
    editor.on("selectionUpdate", publishTarget);
    editor.on("update", publishTarget);

    return () => {
      editor.off("focus", publishTarget);
      editor.off("selectionUpdate", publishTarget);
      editor.off("update", publishTarget);
    };
  }, [blockId, editor, id, onToolbarTargetChange]);

  return (
    <div
      className={`note-inline-editor${touchMode && !touchEditing ? " is-touch-readonly" : ""}`}
      onFocusCapture={touchActivation.onFocusCapture}
      onPointerCancelCapture={touchActivation.onPointerCancelCapture}
      onPointerDownCapture={touchActivation.onPointerDownCapture}
      onPointerMoveCapture={touchActivation.onPointerMoveCapture}
      onPointerUpCapture={touchActivation.onPointerUpCapture}
    >
      <EditorContent editor={editor} />
    </div>
  );
}

function useTouchEditorActivation({
  disabled,
  editor,
  onStart,
  touchEditing,
  touchMode,
}: {
  disabled: boolean;
  editor: Editor | null;
  onStart?: () => void;
  touchEditing: boolean;
  touchMode: boolean;
}) {
  const pointerRef = useRef<TouchPointer | null>(null);
  const touchFocusGuardRef = useRef(false);
  const touchFocusGuardTimerRef = useRef<number | null>(null);
  const canEdit = !disabled && (!touchMode || touchEditing);

  const releaseTouchFocusGuard = useCallback(() => {
    if (touchFocusGuardTimerRef.current !== null) {
      window.clearTimeout(touchFocusGuardTimerRef.current);
    }
    touchFocusGuardTimerRef.current = window.setTimeout(() => {
      touchFocusGuardRef.current = false;
      touchFocusGuardTimerRef.current = null;
    }, 500);
  }, []);

  useEffect(() => {
    const releaseAfterPointer = () => {
      if (touchFocusGuardRef.current) releaseTouchFocusGuard();
    };
    window.addEventListener("pointerup", releaseAfterPointer, true);
    window.addEventListener("pointercancel", releaseAfterPointer, true);
    return () => {
      window.removeEventListener("pointerup", releaseAfterPointer, true);
      window.removeEventListener("pointercancel", releaseAfterPointer, true);
      if (touchFocusGuardTimerRef.current !== null) {
        window.clearTimeout(touchFocusGuardTimerRef.current);
      }
    };
  }, [releaseTouchFocusGuard]);

  useLayoutEffect(() => {
    if (!editor) return;
    editor.setEditable(canEdit);
    if (touchMode && !disabled) {
      editor.view.dom.setAttribute("tabindex", "0");
      editor.view.dom.setAttribute("aria-readonly", canEdit ? "false" : "true");
    } else {
      editor.view.dom.removeAttribute("aria-readonly");
    }
  }, [canEdit, disabled, editor, touchMode]);

  const activate = useCallback(
    (x?: number, y?: number, focus = true) => {
      if (!editor || disabled) return;
      editor.setEditable(true);
      onStart?.();
      if (!focus) return;

      if (typeof x === "number" && typeof y === "number") {
        const position = editor.view.posAtCoords({ left: x, top: y });
        if (position) editor.commands.setTextSelection(position.pos);
      }
      editor.view.focus();
    },
    [disabled, editor, onStart],
  );

  const onFocusCapture = useCallback(() => {
    if (touchMode && !touchEditing && !disabled && !touchFocusGuardRef.current) activate();
  }, [activate, disabled, touchEditing, touchMode]);

  const onPointerDownCapture = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      if (!touchMode || touchEditing || disabled || !event.isPrimary) return;
      if (event.pointerType === "mouse") {
        activate(undefined, undefined, false);
        return;
      }
      touchFocusGuardRef.current = true;
      if (touchFocusGuardTimerRef.current !== null) {
        window.clearTimeout(touchFocusGuardTimerRef.current);
        touchFocusGuardTimerRef.current = null;
      }
      const target = event.target instanceof Element ? event.target : null;
      pointerRef.current = {
        id: event.pointerId,
        moved: false,
        passive: Boolean(
          target?.closest('a, button, input, select, textarea, figure, [contenteditable="false"]'),
        ),
        x: event.clientX,
        y: event.clientY,
      };
    },
    [activate, disabled, touchEditing, touchMode],
  );

  const onPointerMoveCapture = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    const pointer = pointerRef.current;
    if (!pointer || pointer.id !== event.pointerId) return;
    if (
      Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y) >
      editorSettings.blockTouch.tapMovementTolerance
    ) {
      pointer.moved = true;
    }
  }, []);

  const onPointerUpCapture = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      const pointer = pointerRef.current;
      pointerRef.current = null;
      releaseTouchFocusGuard();
      if (!pointer || pointer.id !== event.pointerId || pointer.moved) return;
      if (!pointer.passive) event.preventDefault();
      activate(event.clientX, event.clientY, !pointer.passive);
    },
    [activate, releaseTouchFocusGuard],
  );

  const onPointerCancelCapture = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      if (pointerRef.current?.id === event.pointerId) {
        pointerRef.current = null;
        releaseTouchFocusGuard();
      }
    },
    [releaseTouchFocusGuard],
  );

  return {
    onFocusCapture,
    onPointerCancelCapture,
    onPointerDownCapture,
    onPointerMoveCapture,
    onPointerUpCapture,
  };
}

export function NoteTiptapToolbar({
  floatingMenus = false,
  menusEnabled = true,
  scrollAffordances = false,
  target,
  t,
}: {
  floatingMenus?: boolean;
  menusEnabled?: boolean;
  scrollAffordances?: boolean;
  target: NoteTiptapToolbarTarget | null;
  t: ReturnType<typeof useI18n>["t"];
}) {
  const [tableMenuOpen, setTableMenuOpen] = useState(false);
  const [imageTarget, setImageTarget] = useState<Extract<
    NoteTiptapToolbarTarget,
    { kind: "content" }
  > | null>(null);
  const [extractTarget, setExtractTarget] = useState<Extract<
    NoteTiptapToolbarTarget,
    { kind: "content" }
  > | null>(null);
  const [toolbarStateVersion, setToolbarStateVersion] = useState(0);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);
  const toolsRef = useRef<HTMLDivElement>(null);
  const tableToolRef = useRef<HTMLDivElement>(null);
  const tableMenu = useMenuOptionFocus(
    tableMenuOpen,
    () => setTableMenuOpen(false),
    1,
    0,
    !floatingMenus,
  );
  const tableModeRef = useRef(false);
  const editor = target?.editor ?? null;
  const contentTarget = target?.kind === "content" ? target : null;
  const unavailable = !target || !editor;
  const contentUnavailable = unavailable || !contentTarget;
  const tableDisabled = contentUnavailable;
  const canEditCurrentTable = Boolean(editor?.isActive("table"));
  void toolbarStateVersion;

  useClickOutside(
    tableToolRef,
    tableMenuOpen,
    () => setTableMenuOpen(false),
    floatingMenus ? tableMenu.menuRef : undefined,
  );
  useFloatingPopover(
    tableMenuOpen && floatingMenus,
    tableMenu.triggerRef,
    tableMenu.menuRef,
    "top-start",
    null,
    "fixed",
  );

  useEffect(() => {
    if (!menusEnabled) setTableMenuOpen(false);
  }, [menusEnabled]);

  useEffect(() => {
    if (!editor) {
      return undefined;
    }

    const refreshToolbarState = () => setToolbarStateVersion((version) => version + 1);

    editor.on("focus", refreshToolbarState);
    editor.on("blur", refreshToolbarState);
    editor.on("selectionUpdate", refreshToolbarState);
    editor.on("update", refreshToolbarState);

    refreshToolbarState();

    return () => {
      editor.off("focus", refreshToolbarState);
      editor.off("blur", refreshToolbarState);
      editor.off("selectionUpdate", refreshToolbarState);
      editor.off("update", refreshToolbarState);
    };
  }, [editor]);

  useEffect(() => {
    tableModeRef.current = false;
  }, [editor, target]);

  useLayoutEffect(() => {
    if (!scrollAffordances) {
      setCanScrollLeft(false);
      setCanScrollRight(false);
      return undefined;
    }

    const tools = toolsRef.current;
    if (!tools) return undefined;

    function updateScrollAffordances() {
      const maxScrollLeft = Math.max(0, tools!.scrollWidth - tools!.clientWidth);
      setCanScrollLeft(tools!.scrollLeft > 2);
      setCanScrollRight(tools!.scrollLeft < maxScrollLeft - 2);
    }

    const observer = new ResizeObserver(updateScrollAffordances);
    observer.observe(tools);
    const frame = window.requestAnimationFrame(updateScrollAffordances);
    tools.addEventListener("scroll", updateScrollAffordances, { passive: true });
    window.addEventListener("resize", updateScrollAffordances);

    return () => {
      observer.disconnect();
      window.cancelAnimationFrame(frame);
      tools.removeEventListener("scroll", updateScrollAffordances);
      window.removeEventListener("resize", updateScrollAffordances);
    };
  }, [scrollAffordances]);

  useEffect(() => {
    function handleToolbarShortcut(event: KeyboardEvent) {
      if (!editor || !target || !editor.isFocused) {
        tableModeRef.current = false;
        return;
      }

      if (tableModeRef.current) {
        const tableAction = getTableModeAction(event);
        tableModeRef.current = false;
        if (tableAction) {
          event.preventDefault();
          event.stopPropagation();
          applyTableAction(tableAction);
        }
        return;
      }

      if (event.repeat) {
        return;
      }

      const actionId = getToolbarActionForShortcut(event);
      if (actionId) {
        event.preventDefault();
        event.stopPropagation();
        void executeToolbarAction(actionId);
        return;
      }

      if (matchesSuppressedDefaultShortcut(event)) {
        event.preventDefault();
        event.stopPropagation();
      }
    }

    document.addEventListener("keydown", handleToolbarShortcut, true);
    return () => document.removeEventListener("keydown", handleToolbarShortcut, true);
  });

  function applyTextStyle(kind: InlineStyleKind, color: InlineStyleColor | null) {
    if (!editor || unavailable) {
      return;
    }

    const chain = editor.chain().focus();
    if (kind === "color") {
      if (color) {
        chain.setColor(`var(--nx-color-${color})`).run();
      } else {
        chain.unsetColor().run();
      }
      return;
    }

    if (color) {
      chain
        .setHighlight({ color: `color-mix(in srgb, var(--nx-color-${color}) 28%, transparent)` })
        .run();
    } else {
      chain.unsetHighlight().run();
    }
  }

  function applyTableAction(action: TableAction) {
    if (!editor || contentUnavailable) {
      return;
    }

    const chain = editor.chain().focus();
    if (action === "insert-table") {
      chain.insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run();
    } else if (action === "row-delete") {
      chain.deleteRow().run();
    } else if (action === "column-delete") {
      chain.deleteColumn().run();
    } else if (action === "table-delete") {
      chain.deleteTable().run();
    } else if (action === "row-above") {
      chain.addRowBefore().run();
    } else if (action === "row-below") {
      chain.addRowAfter().run();
    } else if (action === "column-left") {
      chain.addColumnBefore().run();
    } else {
      chain.addColumnAfter().run();
    }
    if (tableMenuOpen) {
      if (floatingMenus) setTableMenuOpen(false);
      else tableMenu.closeAndFocus();
    }
  }

  async function executeToolbarAction(actionId: ToolbarActionId) {
    if (!editor || unavailable) {
      return false;
    }

    if (isContentOnlyAction(actionId) && contentUnavailable) {
      return true;
    }

    if (actionId === "bold") {
      return editor.chain().focus().toggleBold().run();
    }
    if (actionId === "italic") {
      return editor.chain().focus().toggleItalic().run();
    }
    if (actionId === "underline") {
      return editor.chain().focus().toggleUnderline().run();
    }
    if (actionId === "strike") {
      return editor.chain().focus().toggleStrike().run();
    }
    if (actionId === "inlineCode") {
      return editor.chain().focus().toggleCode().run();
    }
    if (actionId === "link") {
      setLink(editor, t("editor.linkText"));
      return true;
    }
    if (actionId === "alignLeft") {
      return setTextAlignment(editor, "left");
    }
    if (actionId === "alignCenter") {
      return setTextAlignment(editor, "center");
    }
    if (actionId === "alignRight") {
      return setTextAlignment(editor, "right");
    }
    if (actionId === "alignJustify") {
      return setTextAlignment(editor, "justify");
    }
    if (actionId === "header") {
      return cycleHeading(editor);
    }
    if (actionId === "bulletList") {
      return editor.chain().focus().toggleBulletList().run();
    }
    if (actionId === "orderedList") {
      return editor.chain().focus().toggleOrderedList().run();
    }
    if (actionId === "taskList") {
      return editor.chain().focus().toggleTaskList().run();
    }
    if (actionId === "quote") {
      return editor.chain().focus().toggleBlockquote().run();
    }
    if (actionId === "tip") {
      return insertTip(editor, t("noteDetail.tip"));
    }
    if (actionId === "codeBlock") {
      return editor.chain().focus().toggleCodeBlock().run();
    }
    if (actionId === "table") {
      if (editor.isActive("table")) {
        tableModeRef.current = true;
      } else {
        applyTableAction("insert-table");
      }
      return true;
    }
    if (actionId === "image") {
      setImageTarget(contentTarget);
      return true;
    }
    if (actionId === "file") {
      await contentTarget?.insertFile("attachment");
      return true;
    }

    return false;
  }

  function isToolbarActionActive(actionId: ToolbarActionId) {
    if (!editor) {
      return false;
    }

    if (actionId === "bold") {
      return editor.isActive("bold");
    }
    if (actionId === "italic") {
      return editor.isActive("italic");
    }
    if (actionId === "underline") {
      return editor.isActive("underline");
    }
    if (actionId === "strike") {
      return editor.isActive("strike");
    }
    if (actionId === "alignLeft") {
      return editor.isActive({ textAlign: "left" });
    }
    if (actionId === "alignCenter") {
      return editor.isActive({ textAlign: "center" });
    }
    if (actionId === "alignRight") {
      return editor.isActive({ textAlign: "right" });
    }
    if (actionId === "alignJustify") {
      return editor.isActive({ textAlign: "justify" });
    }
    if (actionId === "bulletList") {
      return editor.isActive("bulletList");
    }
    if (actionId === "orderedList") {
      return editor.isActive("orderedList");
    }
    if (actionId === "taskList") {
      return editor.isActive("taskList");
    }

    return false;
  }

  const activeTextColor = Boolean(editor?.getAttributes("textStyle").color);
  const activeHighlightColor = Boolean(editor?.getAttributes("highlight").color);
  const tableMenuContent = tableMenuOpen ? (
    <div
      className={
        floatingMenus
          ? "markdown-table-menu responsive-popover note-toolbar-popover"
          : "markdown-table-menu"
      }
      ref={tableMenu.menuRef}
    >
      <ToolbarButton
        disabled={tableDisabled}
        label={t("editor.insertTable")}
        onClick={() => applyTableAction("insert-table")}
      >
        <Table2 />
      </ToolbarButton>
      <ToolbarButton
        disabled={tableDisabled || !canEditCurrentTable}
        label={t("editor.addRowAbove")}
        onClick={() => applyTableAction("row-above")}
      >
        <ArrowUp />
      </ToolbarButton>
      <ToolbarButton
        disabled={tableDisabled || !canEditCurrentTable}
        label={t("editor.addRowBelow")}
        onClick={() => applyTableAction("row-below")}
      >
        <ArrowDown />
      </ToolbarButton>
      <ToolbarButton
        disabled={tableDisabled || !canEditCurrentTable}
        label={t("editor.addColumnLeft")}
        onClick={() => applyTableAction("column-left")}
      >
        <ArrowLeft />
      </ToolbarButton>
      <ToolbarButton
        disabled={tableDisabled || !canEditCurrentTable}
        label={t("editor.addColumnRight")}
        onClick={() => applyTableAction("column-right")}
      >
        <ArrowRight />
      </ToolbarButton>
      <ToolbarButton
        disabled={tableDisabled || !canEditCurrentTable}
        label={t("editor.deleteRow")}
        onClick={() => applyTableAction("row-delete")}
      >
        <TableRowsSplit />
      </ToolbarButton>
      <ToolbarButton
        disabled={tableDisabled || !canEditCurrentTable}
        label={t("editor.deleteColumn")}
        onClick={() => applyTableAction("column-delete")}
      >
        <TableColumnsSplit />
      </ToolbarButton>
      <ToolbarButton
        disabled={tableDisabled || !canEditCurrentTable}
        label={t("editor.deleteTable")}
        onClick={() => applyTableAction("table-delete")}
      >
        <Delete />
      </ToolbarButton>
    </div>
  ) : null;

  return (
    <div
      className={`note-edit-toolbar note-tiptap-toolbar${scrollAffordances ? " note-tiptap-toolbar--scrollable" : ""}`}
      aria-label={t("editor.toolbar")}
    >
      <div
        ref={toolsRef}
        className={
          unavailable
            ? "note-edit-toolbar__tools note-edit-toolbar__tools--disabled"
            : "note-edit-toolbar__tools"
        }
      >
        <ToolbarButton
          active={isToolbarActionActive("bold")}
          disabled={unavailable}
          label={t("editor.bold")}
          onClick={() => void executeToolbarAction("bold")}
          shortcut={toolbarShortcutLabels.get("bold")}
        >
          <Bold />
        </ToolbarButton>
        <ToolbarButton
          active={isToolbarActionActive("italic")}
          disabled={unavailable}
          label={t("editor.italic")}
          onClick={() => void executeToolbarAction("italic")}
          shortcut={toolbarShortcutLabels.get("italic")}
        >
          <Italic />
        </ToolbarButton>
        <ToolbarButton
          active={isToolbarActionActive("underline")}
          disabled={unavailable}
          label={t("editor.underline")}
          onClick={() => void executeToolbarAction("underline")}
          shortcut={toolbarShortcutLabels.get("underline")}
        >
          <Underline />
        </ToolbarButton>
        <ToolbarButton
          active={isToolbarActionActive("strike")}
          disabled={unavailable}
          label={t("editor.strikethrough")}
          onClick={() => void executeToolbarAction("strike")}
          shortcut={toolbarShortcutLabels.get("strike")}
        >
          <Strikethrough />
        </ToolbarButton>
        <TextStyleToolbar
          activeBackground={activeHighlightColor}
          activeColor={activeTextColor}
          compact
          disabled={unavailable}
          floatingMenus={floatingMenus}
          menusEnabled={menusEnabled}
          onSelect={applyTextStyle}
        />

        <span className="toolbar-divider" />

        <ToolbarButton
          active={isToolbarActionActive("alignLeft")}
          disabled={contentUnavailable}
          label={t("editor.alignLeft")}
          onClick={() => void executeToolbarAction("alignLeft")}
          shortcut={toolbarShortcutLabels.get("alignLeft")}
        >
          <AlignLeft />
        </ToolbarButton>
        <ToolbarButton
          active={isToolbarActionActive("alignCenter")}
          disabled={contentUnavailable}
          label={t("editor.alignCenter")}
          onClick={() => void executeToolbarAction("alignCenter")}
          shortcut={toolbarShortcutLabels.get("alignCenter")}
        >
          <AlignCenter />
        </ToolbarButton>
        <ToolbarButton
          active={isToolbarActionActive("alignRight")}
          disabled={contentUnavailable}
          label={t("editor.alignRight")}
          onClick={() => void executeToolbarAction("alignRight")}
          shortcut={toolbarShortcutLabels.get("alignRight")}
        >
          <AlignRight />
        </ToolbarButton>
        <ToolbarButton
          active={isToolbarActionActive("alignJustify")}
          disabled={contentUnavailable}
          label={t("editor.alignJustify")}
          onClick={() => void executeToolbarAction("alignJustify")}
          shortcut={toolbarShortcutLabels.get("alignJustify")}
        >
          <AlignJustify />
        </ToolbarButton>

        <span className="toolbar-divider" />

        <ToolbarButton
          active={Boolean(editor?.isActive("heading", { level: 1 }))}
          disabled={contentUnavailable}
          label={t("editor.heading1")}
          onClick={() => editor?.chain().focus().toggleHeading({ level: 1 }).run()}
          shortcut={toolbarShortcutLabels.get("header")}
        >
          <Heading1 />
        </ToolbarButton>
        <ToolbarButton
          active={Boolean(editor?.isActive("heading", { level: 2 }))}
          disabled={contentUnavailable}
          label={t("editor.heading2")}
          onClick={() => editor?.chain().focus().toggleHeading({ level: 2 }).run()}
          shortcut={toolbarShortcutLabels.get("header")}
        >
          <Heading2 />
        </ToolbarButton>
        <ToolbarButton
          active={Boolean(editor?.isActive("heading", { level: 3 }))}
          disabled={contentUnavailable}
          label={t("editor.heading3")}
          onClick={() => editor?.chain().focus().toggleHeading({ level: 3 }).run()}
          shortcut={toolbarShortcutLabels.get("header")}
        >
          <Heading3 />
        </ToolbarButton>
        <ToolbarButton
          active={isToolbarActionActive("bulletList")}
          disabled={contentUnavailable}
          label={t("editor.bulletList")}
          onClick={() => void executeToolbarAction("bulletList")}
          shortcut={toolbarShortcutLabels.get("bulletList")}
        >
          <List />
        </ToolbarButton>
        <ToolbarButton
          active={isToolbarActionActive("orderedList")}
          disabled={contentUnavailable}
          label={t("editor.numberedList")}
          onClick={() => void executeToolbarAction("orderedList")}
          shortcut={toolbarShortcutLabels.get("orderedList")}
        >
          <ListOrdered />
        </ToolbarButton>
        <ToolbarButton
          active={isToolbarActionActive("taskList")}
          disabled={contentUnavailable}
          label={t("editor.checkList")}
          onClick={() => void executeToolbarAction("taskList")}
          shortcut={toolbarShortcutLabels.get("taskList")}
        >
          <ListChecks />
        </ToolbarButton>
        <ToolbarButton
          disabled={contentUnavailable}
          label={t("editor.quote")}
          onClick={() => void executeToolbarAction("quote")}
          shortcut={toolbarShortcutLabels.get("quote")}
        >
          <Quote />
        </ToolbarButton>
        <ToolbarButton
          disabled={contentUnavailable}
          label={t("noteDetail.tip")}
          onClick={() => void executeToolbarAction("tip")}
          shortcut={toolbarShortcutLabels.get("tip")}
        >
          <Lightbulb />
        </ToolbarButton>

        <span className="toolbar-divider" />

        <ToolbarButton
          disabled={unavailable}
          label={t("editor.inlineCode")}
          onClick={() => void executeToolbarAction("inlineCode")}
          shortcut={toolbarShortcutLabels.get("inlineCode")}
        >
          <Code />
        </ToolbarButton>
        <ToolbarButton
          disabled={contentUnavailable}
          label={t("editor.codeBlock")}
          onClick={() => void executeToolbarAction("codeBlock")}
          shortcut={toolbarShortcutLabels.get("codeBlock")}
        >
          <SquareCode />
        </ToolbarButton>
        <ToolbarButton
          disabled={unavailable}
          label={t("editor.link")}
          onClick={() => void executeToolbarAction("link")}
          shortcut={toolbarShortcutLabels.get("link")}
        >
          <Link2 />
        </ToolbarButton>
        <div className="table-tool" ref={tableToolRef} onKeyDown={tableMenu.onKeyDown}>
          <button
            className="markdown-tool-button"
            ref={tableMenu.triggerRef}
            type="button"
            disabled={tableDisabled}
            aria-expanded={tableMenuOpen}
            aria-label={t("editor.tableMenu")}
            onMouseDown={preserveToolbarSelection}
            onClick={() => {
              if (menusEnabled) setTableMenuOpen((open) => !open);
            }}
          >
            <Table2 />
            <ChevronDown />
            <ToolbarTooltip
              label={t("editor.tableMenu")}
              shortcut={toolbarShortcutLabels.get("table")}
            />
          </button>
          {tableMenuContent && floatingMenus
            ? createPortal(tableMenuContent, document.body)
            : tableMenuContent}
        </div>

        <span className="toolbar-divider" />

        <ToolbarButton
          disabled={contentUnavailable}
          label={t("notes.editor.addImage")}
          onClick={() => void executeToolbarAction("image")}
          shortcut={toolbarShortcutLabels.get("image")}
        >
          <ImageIcon />
        </ToolbarButton>
        <ToolbarButton
          disabled={contentUnavailable}
          label={t("notes.editor.addFile")}
          onClick={() => void executeToolbarAction("file")}
          shortcut={toolbarShortcutLabels.get("file")}
        >
          <FileUp />
        </ToolbarButton>
        <SummaryToolbarMenu
          disabled={contentUnavailable || !menusEnabled}
          floating={floatingMenus}
          onExtract={() => setExtractTarget(contentTarget)}
        />
      </div>
      {scrollAffordances && canScrollLeft ? (
        <span
          className="note-tiptap-toolbar__scroll-cue note-tiptap-toolbar__scroll-cue--left"
          aria-hidden="true"
        >
          <ChevronLeft />
        </span>
      ) : null}
      {scrollAffordances && canScrollRight ? (
        <span
          className="note-tiptap-toolbar__scroll-cue note-tiptap-toolbar__scroll-cue--right"
          aria-hidden="true"
        >
          <ChevronRight />
        </span>
      ) : null}
      {imageTarget && (
        <ImagePickerModal target={imageTarget} onClose={() => setImageTarget(null)} />
      )}
      {extractTarget && (
        <ExtractContentModal target={extractTarget} onClose={() => setExtractTarget(null)} />
      )}
    </div>
  );
}

function SummaryToolbarMenu({
  disabled,
  floating,
  onExtract,
}: {
  disabled: boolean;
  floating: boolean;
  onExtract: () => void;
}) {
  const { t } = useI18n();
  const [openedBy, setOpenedBy] = useState<"keyboard" | "pointer" | null>(null);
  const open = openedBy !== null;
  const id = useId();
  const label = t("editor.summary.menu");
  const close = () => setOpenedBy(null);
  const focusOptions = openedBy === "keyboard";
  const menu = useMenuOptionFocus(open, close, 1, 0, focusOptions);
  useClickOutside(menu.triggerRef, open, close, menu.menuRef);
  useFloatingPopover(
    open,
    menu.triggerRef,
    menu.menuRef,
    floating ? "top-end" : "bottom-end",
    null,
    floating ? "fixed" : "absolute",
  );

  useEffect(() => {
    if (disabled) setOpenedBy(null);
  }, [disabled]);

  useEffect(() => {
    if (openedBy !== "pointer") return;
    // Keep the caret in the block on pointer input, including in an empty editor.
    function handleEditorKey(event: KeyboardEvent) {
      if (event.key === "ArrowDown" && !event.metaKey && !event.ctrlKey && !event.altKey) {
        event.preventDefault();
        setOpenedBy("keyboard");
      } else {
        setOpenedBy(null);
      }
    }
    document.addEventListener("keydown", handleEditorKey);
    return () => document.removeEventListener("keydown", handleEditorKey);
  }, [openedBy]);

  const options = open && (
    <div
      className="floating-menu responsive-popover note-toolbar-popover note-summary-menu"
      id={id}
      ref={menu.menuRef}
      role="menu"
      aria-label={label}
      onMouseDown={preserveToolbarSelection}
    >
      <button
        type="button"
        role="menuitem"
        tabIndex={-1}
        onClick={() => {
          if (focusOptions) menu.closeAndFocus();
          else close();
          onExtract();
        }}
      >
        {t("editor.summary.extract")}
      </button>
      <button
        type="button"
        role="menuitem"
        tabIndex={-1}
        onClick={() => {
          if (focusOptions) menu.closeAndFocus();
          else close();
          useToastStore
            .getState()
            .pushToast(
              t("editor.summary.inDevelopment", { action: t("editor.summary.quickSummarize") }),
            );
        }}
      >
        {t("editor.summary.quickSummarize")}
      </button>
      <button type="button" role="menuitem" disabled title={t("editor.summary.requiresLlm")}>
        {t("editor.summary.summarize")}
      </button>
    </div>
  );

  return (
    <div
      className="note-summary-tool"
      onKeyDown={(event) => {
        if (!focusOptions && !disabled && event.key === "ArrowDown") {
          event.preventDefault();
          setOpenedBy("keyboard");
        } else {
          menu.onKeyDown(event);
        }
        // The note also handles printable keys as a shortcut to start editing.
        if (!event.metaKey && !event.ctrlKey && !event.altKey && (open || event.key === " ")) {
          event.stopPropagation();
        }
      }}
      onBlur={(event) => {
        const next = event.relatedTarget;
        if (!event.currentTarget.contains(next) && !menu.menuRef.current?.contains(next)) close();
      }}
    >
      <button
        className="markdown-tool-button"
        ref={menu.triggerRef}
        type="button"
        disabled={disabled}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onMouseDown={preserveToolbarSelection}
        onClick={(event) => {
          if (open) close();
          else setOpenedBy(event.detail === 0 ? "keyboard" : "pointer");
        }}
      >
        <ScanText />
        <ChevronDown />
        {!open && <ToolbarTooltip label={label} />}
      </button>
      {options && floating ? createPortal(options, document.body) : options}
    </div>
  );
}

function TipNodeView({ deleteNode, node }: ReactNodeViewProps) {
  const { t } = useI18n();
  const title =
    typeof node.attrs.title === "string" && node.attrs.title.trim()
      ? node.attrs.title
      : t("noteDetail.tip");

  return (
    <NodeViewWrapper className="tip-box note-tip-box" data-drag-handle>
      <Lightbulb />
      <div>
        <h2 className="section-title" contentEditable={false}>
          {title}
        </h2>
        <NodeViewContent className="note-tip-content" />
      </div>
      <button
        className="note-tip-delete icon-button danger"
        type="button"
        contentEditable={false}
        aria-label={t("common.delete")}
        title={t("common.delete")}
        onMouseDown={preserveToolbarSelection}
        onClick={deleteNode}
      >
        <Trash2 />
      </button>
    </NodeViewWrapper>
  );
}

function FileNodeView({ node, selected, updateAttributes, editor, getPos }: ReactNodeViewProps) {
  const { t } = useI18n();
  const attrs = node.attrs as FileAttrs;
  const imageNodeRef = useRef<HTMLDivElement>(null);
  const imagePointerTypeRef = useRef("mouse");
  const imagePointersRef = useRef(new Map<number, { x: number; y: number }>());
  const suppressImageTapRef = useRef(false);
  const [src, setSrc] = useState<string | null>(null);
  const [imageLoadFailed, setImageLoadFailed] = useState(false);
  const [controlsOpen, setControlsOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [availableWidth, setAvailableWidth] = useState(0);
  const isImage = attrs.kind === "image";
  const storedWidth = Number(attrs.width ?? editorSettings.imageSizing.defaultWidth);
  const imageWidth =
    Number.isFinite(storedWidth) && storedWidth > 0
      ? storedWidth
      : editorSettings.imageSizing.defaultWidth;
  const maxWidth = Math.max(1, availableWidth || imageWidth);
  const minWidth = Math.min(editorSettings.imageSizing.minWidth, maxWidth);
  const showImageControls = selected && controlsOpen;
  const imageResize = useNoteImageResize({
    rootRef: imageNodeRef,
    width: imageWidth,
    minWidth,
    maxWidth,
    enabled: isImage && showImageControls && editor.isEditable,
    onCommit: (width) => updateAttributes({ width }),
  });

  useLayoutEffect(() => {
    if (isImage)
      imageNodeRef.current?.style.setProperty("--nx-note-image-width", `${imageWidth}px`);
  }, [isImage, imageWidth]);

  useLayoutEffect(() => {
    // Observe the full node-view container, not the image's current width:
    // resizing the image must not shrink the handles' available range.
    const container = imageNodeRef.current?.parentElement;
    if (!isImage || !container) return;
    const measure = () => {
      const style = getComputedStyle(container);
      const width =
        container.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      setAvailableWidth(Math.max(1, Math.floor(width)));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(container);
    return () => observer.disconnect();
  }, [isImage]);

  useEffect(() => {
    let cancelled = false;
    if (!isImage || !attrs.relativePath) {
      setSrc(null);
      setImageLoadFailed(false);
      return;
    }

    void resolveNoteFileSrc(attrs.relativePath).then((nextSrc) => {
      if (!cancelled) {
        setImageLoadFailed(false);
        setSrc(nextSrc);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [attrs.relativePath, isImage]);

  useEffect(() => {
    if (!selected) setControlsOpen(false);
    else if (editor.isFocused) setControlsOpen(true);
  }, [editor, selected]);

  useEffect(() => {
    setPreviewOpen(false);
  }, [attrs.relativePath]);

  useEffect(() => {
    if (!controlsOpen) {
      return;
    }

    function closeControlsOnOutsidePointer(event: PointerEvent) {
      if (
        event.target instanceof globalThis.Node &&
        !imageNodeRef.current?.contains(event.target)
      ) {
        setControlsOpen(false);
      }
    }

    document.addEventListener("pointerdown", closeControlsOnOutsidePointer, true);
    return () => document.removeEventListener("pointerdown", closeControlsOnOutsidePointer, true);
  }, [controlsOpen]);

  function applyImageLayout(update: Pick<FileAttrs, "align" | "wrap">) {
    updateAttributes(update);
  }

  if (!isImage) {
    return (
      <NodeViewWrapper
        className={selected ? "note-file-card is-selected" : "note-file-card"}
        data-drag-handle
      >
        <FileUp />
        <span>
          <strong>{attrs.originalName}</strong>
          <small>{formatFileSize(attrs.sizeBytes)}</small>
        </span>
        <button type="button" onClick={() => void openNoteAttachment(attrs.relativePath)}>
          {t("common.open")}
        </button>
        <button type="button" onClick={() => void exportNoteAttachment(attrs)}>
          {t("common.export")}
        </button>
      </NodeViewWrapper>
    );
  }

  return (
    <NodeViewWrapper
      ref={imageNodeRef}
      className={[
        "note-image-node",
        selected && "is-selected",
        attrs.wrap === "left" && "wrap-left",
        attrs.wrap === "right" && "wrap-right",
        attrs.align === "left" && "align-left",
        attrs.align === "right" && "align-right",
        attrs.align === "center" && "align-center",
      ]
        .filter(Boolean)
        .join(" ")}
      onPointerDownCapture={(event: React.PointerEvent<HTMLDivElement>) => {
        if (event.target instanceof Element && event.target.closest("figure")) {
          imagePointerTypeRef.current = event.pointerType;
          if (!event.target.closest(".note-image-resize-handle")) {
            if (imagePointersRef.current.size === 0) suppressImageTapRef.current = false;
            imagePointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
            if (imagePointersRef.current.size > 1) suppressImageTapRef.current = true;
          }
          // Cancel compatibility mouse focus, while retaining native touch pan.
          if (event.pointerType === "touch" || event.pointerType === "pen") event.preventDefault();
        }
      }}
      onPointerMoveCapture={(event: React.PointerEvent<HTMLDivElement>) => {
        const start = imagePointersRef.current.get(event.pointerId);
        if (!start) return;
        suppressImageTapRef.current ||=
          Math.hypot(event.clientX - start.x, event.clientY - start.y) >
          editorSettings.imagePreview.tapMovementTolerance;
      }}
      onPointerUpCapture={(event: React.PointerEvent<HTMLDivElement>) => {
        imagePointersRef.current.delete(event.pointerId);
      }}
      onPointerCancelCapture={(event: React.PointerEvent<HTMLDivElement>) => {
        if (imagePointersRef.current.delete(event.pointerId)) suppressImageTapRef.current = true;
      }}
      onClick={(event: React.MouseEvent<HTMLDivElement>) => {
        if (event.target instanceof Element && event.target.closest(".note-image-resize-handle"))
          return;
        if (event.target instanceof Element && event.target.closest("figure")) {
          const touchInput =
            imagePointerTypeRef.current === "touch" || imagePointerTypeRef.current === "pen";
          const moved = suppressImageTapRef.current;
          if (imagePointersRef.current.size === 0) suppressImageTapRef.current = false;
          const adapted = Boolean(imageNodeRef.current?.closest(".note-document-shell--adapted"));
          if (
            touchInput &&
            adapted &&
            selected &&
            controlsOpen &&
            src &&
            !imageLoadFailed &&
            !moved
          ) {
            if (
              document.activeElement instanceof HTMLElement &&
              document.activeElement.isContentEditable
            ) {
              document.activeElement.blur();
            }
            setPreviewOpen(true);
            return;
          }
          if (moved) return;
          if (
            touchInput &&
            document.activeElement instanceof HTMLElement &&
            document.activeElement.isContentEditable
          ) {
            document.activeElement.blur();
          }
          const position = getPos();
          if (typeof position === "number") {
            editor.commands.setNodeSelection(position);
            // Sync the DOM selection even when this node was already selected.
            // A native click on a non-editable figure can put the DOM caret after it.
            if (!touchInput) editor.view.focus();
          }
          setControlsOpen(true);
        }
      }}
    >
      <figure
        data-drag-handle
        draggable
        onDragStartCapture={(event: ReactDragEvent<HTMLElement>) => {
          if (
            event.target instanceof Element &&
            event.target.closest(".note-image-resize-handle")
          ) {
            event.preventDefault();
            return;
          }
          if (attrs.id) {
            event.dataTransfer.effectAllowed = "move";
            event.dataTransfer.setData(noteImageDragType, attrs.id);
            setControlsOpen(false);
          }
        }}
      >
        {src && !imageLoadFailed ? (
          <img
            src={src}
            alt={attrs.originalName}
            draggable={false}
            onError={() => setImageLoadFailed(true)}
          />
        ) : (
          <span className="note-image-placeholder">{attrs.originalName}</span>
        )}
        {showImageControls && src && !imageLoadFailed
          ? (["top-left", "bottom-right"] as const).map((corner) => (
              <button
                key={corner}
                type="button"
                role="slider"
                aria-label={t(
                  corner === "top-left"
                    ? "notes.editor.resizeImageTopLeft"
                    : "notes.editor.resizeImageBottomRight",
                )}
                aria-valuemin={minWidth}
                aria-valuemax={maxWidth}
                aria-valuenow={Math.max(minWidth, Math.min(maxWidth, imageWidth))}
                aria-orientation="horizontal"
                className={`note-image-resize-handle note-image-resize-handle--${corner}`}
                contentEditable={false}
                draggable={false}
                disabled={!editor.isEditable}
                onPointerDown={(event) => imageResize.begin(event, corner)}
                onMouseDown={preserveToolbarSelection}
                onClick={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                }}
                onKeyDown={imageResize.keyboardResize}
              />
            ))
          : null}
      </figure>
      {showImageControls ? (
        <div className="note-image-controls" contentEditable={false}>
          <div className="note-image-controls__alignment">
            <button
              aria-label={t("notes.editor.alignImageLeft")}
              aria-pressed={attrs.wrap === "none" && attrs.align === "left"}
              className={attrs.wrap === "none" && attrs.align === "left" ? "is-active" : undefined}
              title={t("notes.editor.alignImageLeft")}
              type="button"
              onMouseDown={preserveToolbarSelection}
              onClick={() => applyImageLayout({ align: "left", wrap: "none" })}
            >
              <AlignLeft />
            </button>
            <button
              aria-label={t("notes.editor.alignImageCenter")}
              aria-pressed={attrs.wrap === "none" && attrs.align === "center"}
              className={
                attrs.wrap === "none" && attrs.align === "center" ? "is-active" : undefined
              }
              title={t("notes.editor.alignImageCenter")}
              type="button"
              onMouseDown={preserveToolbarSelection}
              onClick={() => applyImageLayout({ align: "center", wrap: "none" })}
            >
              <AlignCenter />
            </button>
            <button
              aria-label={t("notes.editor.alignImageRight")}
              aria-pressed={attrs.wrap === "none" && attrs.align === "right"}
              className={attrs.wrap === "none" && attrs.align === "right" ? "is-active" : undefined}
              title={t("notes.editor.alignImageRight")}
              type="button"
              onMouseDown={preserveToolbarSelection}
              onClick={() => applyImageLayout({ align: "right", wrap: "none" })}
            >
              <AlignRight />
            </button>
          </div>
        </div>
      ) : null}
      {src && !imageLoadFailed ? (
        <NoteImagePreview
          alt={attrs.originalName}
          onClose={() => setPreviewOpen(false)}
          open={previewOpen}
          restoreFocus={
            imagePointerTypeRef.current !== "touch" && imagePointerTypeRef.current !== "pen"
          }
          src={src}
        />
      ) : null}
    </NodeViewWrapper>
  );
}

function imageLayoutForDrop(clientX: number, bounds: DOMRect): Pick<FileAttrs, "align" | "wrap"> {
  const horizontalPosition = bounds.width > 0 ? (clientX - bounds.left) / bounds.width : 0.5;
  if (horizontalPosition < 0.38) {
    return { align: "left", wrap: "none" };
  }
  if (horizontalPosition > 0.62) {
    return { align: "right", wrap: "none" };
  }
  return { align: "center", wrap: "none" };
}

function applyDroppedImageLayout(
  editor: Editor,
  imageId: string,
  layout: Pick<FileAttrs, "align" | "wrap">,
) {
  const image = findImageNode(editor, imageId);
  if (!image) {
    return;
  }
  editor.view.dispatch(
    editor.state.tr.setNodeMarkup(image.position, undefined, { ...image.attrs, ...layout }),
  );
}

function findImageNode(
  editor: Editor,
  imageId: string,
): { attrs: Record<string, unknown>; position: number } | null {
  let image: { attrs: Record<string, unknown>; position: number } | null = null;
  editor.state.doc.descendants((documentNode, position) => {
    if (documentNode.type.name === "noteFile" && documentNode.attrs.id === imageId) {
      image = { attrs: { ...documentNode.attrs }, position };
      return false;
    }
    return true;
  });
  return image;
}

function ToolbarButton({
  active,
  children,
  disabled = false,
  label,
  onClick,
  shortcut,
}: {
  active?: boolean;
  children: ReactNode;
  disabled?: boolean;
  label: string;
  onClick: () => void;
  shortcut?: string;
}) {
  return (
    <button
      className={active ? "markdown-tool-button is-active" : "markdown-tool-button"}
      disabled={disabled}
      type="button"
      aria-label={label}
      aria-pressed={active}
      onMouseDown={preserveToolbarSelection}
      onClick={onClick}
    >
      {children}
      <ToolbarTooltip label={label} shortcut={shortcut} />
    </button>
  );
}

function ToolbarTooltip({ label, shortcut }: { label: string; shortcut?: string }) {
  return (
    <span className="markdown-tool-tooltip" role="tooltip">
      <span className="markdown-tool-tooltip__label">{label}</span>
      {shortcut ? <span className="markdown-tool-tooltip__shortcut">{shortcut}</span> : null}
    </span>
  );
}

function preserveToolbarSelection(event: ReactMouseEvent<HTMLElement>) {
  event.preventDefault();
}

function cycleHeading(editor: Editor) {
  if (editor.isActive("heading", { level: 1 })) {
    return editor.chain().focus().toggleHeading({ level: 2 }).run();
  }
  if (editor.isActive("heading", { level: 2 })) {
    return editor.chain().focus().toggleHeading({ level: 3 }).run();
  }
  if (editor.isActive("heading", { level: 3 })) {
    return editor.chain().focus().setParagraph().run();
  }

  return editor.chain().focus().toggleHeading({ level: 1 }).run();
}

function getTableModeAction(event: KeyboardEvent): TableAction | null {
  if (event.key === "ArrowLeft") {
    return "column-left";
  }
  if (event.key === "ArrowRight") {
    return "column-right";
  }
  if (event.key === "ArrowUp") {
    return "row-above";
  }
  if (event.key === "ArrowDown") {
    return "row-below";
  }

  return null;
}

function getToolbarActionForShortcut(event: KeyboardEvent) {
  for (const [actionId, binding] of toolbarShortcutBindings) {
    if (matchesShortcut(event, binding)) {
      return actionId;
    }
  }

  return null;
}

function insertTip(editor: Editor, title: string) {
  return editor
    .chain()
    .focus()
    .insertContent({
      type: "noteTip",
      attrs: { title },
      content: [{ type: "paragraph" }],
    })
    .run();
}

function isContentOnlyAction(actionId: ToolbarActionId) {
  return (
    actionId === "alignCenter" ||
    actionId === "alignJustify" ||
    actionId === "alignLeft" ||
    actionId === "alignRight" ||
    actionId === "bulletList" ||
    actionId === "codeBlock" ||
    actionId === "file" ||
    actionId === "header" ||
    actionId === "image" ||
    actionId === "orderedList" ||
    actionId === "quote" ||
    actionId === "table" ||
    actionId === "taskList" ||
    actionId === "tip"
  );
}

function isToolbarActionId(value: string): value is ToolbarActionId {
  return (
    value === "alignCenter" ||
    value === "alignJustify" ||
    value === "alignLeft" ||
    value === "alignRight" ||
    value === "bold" ||
    value === "bulletList" ||
    value === "codeBlock" ||
    value === "file" ||
    value === "header" ||
    value === "image" ||
    value === "inlineCode" ||
    value === "italic" ||
    value === "link" ||
    value === "orderedList" ||
    value === "quote" ||
    value === "strike" ||
    value === "table" ||
    value === "taskList" ||
    value === "tip" ||
    value === "underline"
  );
}

function matchesShortcut(event: KeyboardEvent, binding: ShortcutBinding) {
  const modPressed = event.ctrlKey || event.metaKey;
  return (
    binding.mod === modPressed &&
    binding.alt === event.altKey &&
    binding.shift === event.shiftKey &&
    normalizeShortcutKey(event.key) === binding.key
  );
}

function matchesSuppressedDefaultShortcut(event: KeyboardEvent) {
  return suppressedDefaultShortcutBindings.some((binding) => matchesShortcut(event, binding));
}

function parseShortcut(shortcut: string): ShortcutBinding | null {
  const parts = shortcut
    .split("+")
    .map((part) => part.trim())
    .filter(Boolean);
  const binding: ShortcutBinding = {
    alt: false,
    key: "",
    mod: false,
    shift: false,
  };

  for (const part of parts) {
    const normalizedPart = part.toLowerCase();
    if (normalizedPart === "mod") {
      binding.mod = true;
    } else if (normalizedPart === "alt" || normalizedPart === "option") {
      binding.alt = true;
    } else if (normalizedPart === "shift") {
      binding.shift = true;
    } else {
      binding.key = normalizeShortcutKey(part);
    }
  }

  return binding.key ? binding : null;
}

function setTextAlignment(editor: Editor, alignment: TextAlignment) {
  return editor.chain().focus().setTextAlign(alignment).run();
}

function shortcutSignature(binding: ShortcutBinding) {
  return `${binding.mod ? "mod+" : ""}${binding.alt ? "alt+" : ""}${binding.shift ? "shift+" : ""}${binding.key}`;
}

function normalizeShortcutKey(key: string) {
  const normalized = key.trim().toLowerCase();
  if (normalized === "arrowleft" || normalized === "left") {
    return "arrowleft";
  }
  if (normalized === "arrowright" || normalized === "right") {
    return "arrowright";
  }
  if (normalized === "arrowup" || normalized === "up" || normalized === "top") {
    return "arrowup";
  }
  if (normalized === "arrowdown" || normalized === "down") {
    return "arrowdown";
  }

  return normalized;
}

function isNoteFileSelection(selection: unknown) {
  const selectedNode = (selection as { node?: { type?: { name?: string } } }).node;
  return selectedNode?.type?.name === "noteFile";
}

function imageInsertionStart(selection: Selection) {
  // Replacing an active image would permanently delete its stored file.
  return isNoteFileSelection(selection) ? selection.to : selection.from;
}

function handleEditorLinkClick(event: globalThis.MouseEvent) {
  const target = event.target;
  if (!(target instanceof Element)) {
    return false;
  }

  const link = target.closest("a[href]");
  if (!(link instanceof HTMLAnchorElement) || !isClickInLinkLaunchZone(link, event)) {
    return false;
  }

  const href = link.href || link.getAttribute("href") || "";
  if (!href || href === "#") {
    return false;
  }

  event.preventDefault();
  event.stopPropagation();
  void openExternalUrl(href);
  return true;
}

function isClickInLinkLaunchZone(link: HTMLAnchorElement, event: globalThis.MouseEvent) {
  const launchZoneWidth = 20;
  return Array.from(link.getClientRects()).some(
    (rect) =>
      event.clientY >= rect.top &&
      event.clientY <= rect.bottom &&
      event.clientX >= rect.right - launchZoneWidth &&
      event.clientX <= rect.right + 4,
  );
}

function setLink(editor: NonNullable<ReturnType<typeof useEditor>>, fallbackLabel: string) {
  const previousUrl = editor.getAttributes("link").href as string | undefined;
  const url = window.prompt(fallbackLabel, previousUrl ?? "https://");
  if (url === null) {
    return;
  }

  if (!url.trim()) {
    editor.chain().focus().extendMarkRange("link").unsetLink().run();
    return;
  }

  editor.chain().focus().extendMarkRange("link").setLink({ href: url.trim() }).run();
}

function formatFileSize(value: number) {
  if (value < 1024) {
    return `${value} B`;
  }
  if (value < 1024 * 1024) {
    return `${Math.round(value / 1024)} KB`;
  }
  return `${(value / 1024 / 1024).toFixed(1)} MB`;
}
