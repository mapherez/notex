import type { Editor } from "@tiptap/core";
import { act, createElement, Fragment, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vite-plus/test";
import type { NoteFile, TiptapDocument } from "../../core/models/models";
import { I18nProvider, useI18n } from "../../i18n/I18nProvider";
import * as noteFiles from "../../core/services/noteFiles";
import * as noteImages from "../../core/services/noteImages";
import {
  NoteTiptapEditor,
  NoteTiptapToolbar,
  type NoteTiptapToolbarTarget,
  type RequestNoteFileUpload,
} from "./NoteTiptapEditor";

vi.mock("../../core/services/noteFiles", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../core/services/noteFiles")>()),
  resolveNoteFileSrc: async () => "blob:test-image",
}));

const { listenDrop } = vi.hoisted(() => ({ listenDrop: vi.fn() }));
vi.mock("@tauri-apps/api/webview", () => ({
  getCurrentWebview: () => ({ onDragDropEvent: listenDrop }),
}));

const image: NoteFile = {
  id: "image",
  noteId: "note",
  blockId: "block",
  kind: "image",
  originalName: "image.png",
  relativePath: "note/image.png",
  mimeType: "image/png",
  sizeBytes: 3,
  checksum: "abc",
  createdAt: "now",
};
const file = new File(["png"], "image.png", { type: "image/png" });
let unmount: () => void;
afterEach(() => {
  unmount?.();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function openEditor(
  onRequestFileUpload: RequestNoteFileUpload,
  withToolbar = false,
  onReady?: (setDocument: (value: TiptapDocument) => void) => void,
) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  unmount = () => {
    act(() => root.unmount());
    host.remove();
  };
  function Block() {
    const { t } = useI18n();
    const [target, setTarget] = useState<NoteTiptapToolbarTarget | null>(null);
    const [value, onChange] = useState<TiptapDocument>({
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "AB" }] }],
    });
    onReady?.(onChange);
    const content = createElement(NoteTiptapEditor, {
      blockId: "block",
      bubbleMenuEnabled: false,
      value,
      onChange,
      onRequestFileUpload,
      onDeleteFile: vi.fn(),
      onToolbarTargetChange: setTarget,
    });
    if (!withToolbar) return content;
    return createElement(Fragment, null, content, createElement(NoteTiptapToolbar, { t, target }));
  }
  await act(async () =>
    root.render(createElement(I18nProvider, { locale: "en" }, createElement(Block))),
  );
  const dom = host.querySelector<HTMLElement & { editor: Editor }>(".note-tiptap-prosemirror")!;
  dom.editor.view.setProps({ handleScrollToSelection: () => true });
  act(() => {
    dom.editor.view.focus();
    dom.editor.commands.setTextSelection(2);
  });
  return dom;
}

function paste(dom: HTMLElement, html = "") {
  const event = new Event("paste", { bubbles: true, cancelable: true });
  Object.defineProperty(event, "clipboardData", {
    value: {
      files: [file],
      getData: (format: string) => (format === "text/html" ? html : ""),
    },
  });
  dom.dispatchEvent(event);
}

it("keeps the caret in an empty block when using the summary menu and keeps Space out of the note", async () => {
  const dom = await openEditor(vi.fn(), true);
  act(() => {
    dom.editor.commands.clearContent();
  });
  const trigger = document.querySelector<HTMLButtonElement>(
    '[aria-label="Extract and summarize"]',
  )!;
  await act(async () => {
    trigger.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 }));
  });
  const menu = document.getElementById(trigger.getAttribute("aria-controls")!)!;
  const options = Array.from(menu.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'));
  expect(options.map((option) => [option.textContent, option.disabled])).toEqual([
    ["Extract", false],
    ["Quick Summarize", false],
    ["Summarize", true],
  ]);
  expect(document.activeElement).toBe(dom);
  act(() => options[1].click());
  expect(document.activeElement).toBe(dom);
  expect(trigger.getAttribute("aria-expanded")).toBe("false");

  const noteKeydown = vi.fn();
  window.addEventListener("keydown", noteKeydown);
  try {
    act(() => {
      trigger.focus();
      trigger.dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true }));
    });
    expect(noteKeydown).not.toHaveBeenCalled();
    expect(dom.editor.isEmpty).toBe(true);
  } finally {
    window.removeEventListener("keydown", noteKeydown);
  }
});

it("returns focus to the block after Extract opens from the keyboard", async () => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValue(
        new Response("Extracted text.", { headers: { "content-type": "text/plain" } }),
      ),
  );
  const dom = await openEditor(vi.fn(), true);
  const trigger = document.querySelector<HTMLButtonElement>(
    '[aria-label="Extract and summarize"]',
  )!;
  await act(async () => {
    trigger.focus();
    trigger.click();
  });
  const extract = document.querySelector<HTMLButtonElement>(".note-summary-menu [role=menuitem]")!;
  await act(async () => extract.click());
  const input = document.querySelector<HTMLInputElement>('.choice-modal input[type="url"]')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(
      input,
      "https://example.org/article",
    );
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });

  await act(async () => {
    input.form!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  });

  expect(document.querySelector('[role="dialog"]')).toBeNull();
  expect(dom.editor.getText()).toContain("Extracted text.");
  expect(document.activeElement).toBe(dom);
});

it("keeps an incoming MCP image when typing continues in a focused block", async () => {
  let update!: (value: TiptapDocument) => void;
  const dom = await openEditor(vi.fn(), false, (setDocument) => {
    update = setDocument;
  });
  expect(dom.editor.isFocused).toBe(true);
  await act(async () => {
    update({
      type: "doc",
      content: [
        { type: "noteFile", attrs: { ...image, width: 400 } },
        { type: "paragraph", content: [{ type: "text", text: "AB" }] },
      ],
    });
  });
  act(() => {
    dom.editor.commands.insertContentAt(3, "C");
  });
  expect(dom.editor.getJSON().content?.[0]).toMatchObject({
    type: "noteFile",
    attrs: { id: image.id, width: 400 },
  });
  expect(dom.editor.getText().trim()).toContain("ACB");
});

it("routes the image and attachment shortcuts to their own pickers", async () => {
  const upload = vi.fn().mockResolvedValue(null);
  const dom = await openEditor(upload, true);
  const shortcut = async (shiftKey: boolean) => {
    await act(async () => {
      dom.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "f",
          ctrlKey: true,
          altKey: true,
          shiftKey,
          bubbles: true,
          cancelable: true,
        }),
      );
    });
  };
  await shortcut(true);
  expect(upload).toHaveBeenCalledExactlyOnceWith("attachment", undefined);
  expect(document.querySelector(".image-picker")).toBeNull();
  await shortcut(false);
  expect(document.querySelector(".image-picker")).toBeTruthy();
  expect(upload).toHaveBeenCalledTimes(1);
});

const revokePreview = vi.fn();

async function openImagePicker() {
  revokePreview.mockClear();
  vi.stubGlobal(
    "URL",
    class extends URL {
      static createObjectURL = () => "blob:local";
      static revokeObjectURL = revokePreview;
    },
  );
  const trigger = document.querySelector<HTMLButtonElement>('[aria-label="Add image"]')!;
  await act(async () => trigger.click());
  const modal = document.querySelector<HTMLElement>(".image-picker")!;
  expect(modal.getAttribute("role")).toBe("dialog");
  return modal;
}

it("previews a pasted URL once and inserts the downloaded copy at the original cursor", async () => {
  const upload = vi.fn().mockResolvedValue(image);
  const dom = await openEditor(upload, true);
  const download = vi.spyOn(noteImages, "imageFromUrl").mockResolvedValue(file);
  const modal = await openImagePicker();
  const input = modal.querySelector("input")!;
  const pasteUrl = new Event("paste", { bubbles: true, cancelable: true });
  Object.defineProperty(pasteUrl, "clipboardData", {
    value: { getData: () => "https://example.org/a.png" },
  });
  await act(async () => {
    input.dispatchEvent(pasteUrl);
  });
  expect(modal.querySelector("img")?.src).toBe("blob:local");
  expect(upload).not.toHaveBeenCalled();
  const insert = modal.querySelector<HTMLButtonElement>('button[type="submit"]')!;
  expect(insert.disabled).toBe(true);
  await act(async () => {
    modal.querySelector("img")!.dispatchEvent(new Event("load"));
  });
  expect(document.activeElement).toBe(insert);
  await act(async () => insert.click());
  expect(download).toHaveBeenCalledExactlyOnceWith("https://example.org/a.png");
  expect(upload).toHaveBeenCalledExactlyOnceWith("image", file);
  expect(
    dom.editor
      .getJSON()
      .content?.map((node) => node.type)
      .slice(0, 3),
  ).toEqual(["paragraph", "noteFile", "paragraph"]);
  expect(document.querySelector('[role="dialog"]')).toBeNull();
  expect(document.activeElement).toBe(dom);
  expect(revokePreview).toHaveBeenCalledWith("blob:local");
});

it("offers file selection, external drop and cancellation without importing anything", async () => {
  const upload = vi.fn();
  await openEditor(upload, true);
  const picker = vi.spyOn(noteFiles, "chooseNoteAttachment").mockResolvedValue(file);
  const modal = await openImagePicker();
  const drop = modal.querySelector(".image-picker__drop")!;
  const dropFile = (files: File[]) => {
    const event = new Event("drop", { bubbles: true, cancelable: true });
    Object.defineProperty(event, "dataTransfer", { value: { files } });
    act(() => {
      drop.dispatchEvent(event);
    });
  };
  dropFile([file, file]);
  expect(modal.querySelector('[role="alert"]')?.textContent).toContain("one image");
  dropFile([new File([], "test.txt", { type: "text/plain" })]);
  expect(modal.querySelector('[role="alert"]')?.textContent).toContain("valid image");
  dropFile([file]);
  dropFile([file]);
  expect(modal.querySelector("img")).toBeTruthy();
  act(() => modal.querySelector<HTMLButtonElement>(".image-picker__clear")!.click());
  await act(async () => modal.querySelector<HTMLButtonElement>(".image-picker__choose")!.click());
  expect(picker).toHaveBeenCalledExactlyOnceWith("image");
  expect(modal.querySelector("img")).toBeTruthy();
  act(() => modal.querySelector<HTMLButtonElement>(".app-modal__close")!.click());
  expect(upload).not.toHaveBeenCalled();
  expect(revokePreview).toHaveBeenCalledTimes(2);
});

it("handles native file drops in the picker only, and unregisters on close", async () => {
  const unlisten = vi.fn();
  listenDrop.mockResolvedValue(unlisten);
  vi.stubGlobal("__TAURI_INTERNALS__", { convertFileSrc: () => "asset://localhost/dropped.png" });
  vi.stubGlobal("isTauri", true);
  const upload = vi.fn().mockResolvedValue(image);
  await openEditor(upload, true);
  const modal = await openImagePicker();
  const drop = modal.querySelector(".image-picker__drop")!;
  vi.spyOn(drop, "getBoundingClientRect").mockReturnValue(new DOMRect(10, 10, 100, 100));
  const nativeDrop = (x: number) =>
    listenDrop.mock.calls[0][0]({
      payload: { type: "drop", paths: ["/tmp/dropped.png"], position: { x, y: 30 } },
    });
  act(() => {
    nativeDrop(200);
  });
  expect(modal.querySelector("img")).toBeNull();
  act(() => {
    nativeDrop(50);
  });
  expect(modal.querySelector("img")?.src).toBe("asset://localhost/dropped.png");
  act(() => {
    modal.querySelector("img")!.dispatchEvent(new Event("load"));
  });
  await act(async () => modal.querySelector<HTMLButtonElement>('button[type="submit"]')!.click());
  expect(upload).toHaveBeenCalledExactlyOnceWith("image", "/tmp/dropped.png");
  expect(unlisten).toHaveBeenCalled();
});

it("pastes an active, resizable note image and keeps rich text with an image preview formatted", async () => {
  const upload = vi.fn().mockResolvedValue(image);
  const dom = await openEditor(upload);
  await act(async () => paste(dom));
  expect(upload).toHaveBeenCalledExactlyOnceWith("image", file);
  expect(dom.editor.getJSON().content?.map((node) => node.type)).toEqual([
    "paragraph",
    "noteFile",
    "paragraph",
  ]);
  expect(dom.querySelectorAll(".note-image-node.is-selected [role=slider]")).toHaveLength(2);
  act(() => {
    dom.editor.commands.setTextSelection(1);
  });
  await act(async () => paste(dom, "<p><strong>formatted</strong></p>"));
  expect(dom.querySelector("strong")?.textContent).toBe("formatted");
  expect(upload).toHaveBeenCalledTimes(1);
});

it("keeps a pending image at the paste position when the user types before the import finishes", async () => {
  let finish!: (file: NoteFile) => void;
  const dom = await openEditor(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  act(() => paste(dom));
  act(() => {
    dom.editor.commands.insertContent("later");
  });
  await act(async () => finish(image));
  const content = dom.editor.getJSON().content!;
  expect(content.map((node) => node.type)).toEqual(["paragraph", "noteFile", "paragraph"]);
  expect(dom.editor.state.doc.child(0).textContent).toBe("A");
  expect(dom.editor.state.doc.child(2).textContent).toBe("laterB");
  expect(dom.editor.state.selection.$from.parent.textContent).toBe("laterB");
});

it("keeps consecutive pastes in order in an empty block and activates the newest image", async () => {
  const pending: Array<(file: NoteFile) => void> = [];
  const dom = await openEditor(() => new Promise((resolve) => pending.push(resolve)));
  act(() => {
    dom.editor.commands.clearContent();
    paste(dom);
    paste(dom);
  });
  await act(async () => pending[0](image));
  await act(async () => pending[1]({ ...image, id: "second" }));
  expect(
    dom.editor
      .getJSON()
      .content?.filter((n) => n.type === "noteFile")
      .map((n) => n.attrs?.id),
  ).toEqual(["image", "second"]);
  expect(dom.editor.state.selection.from).toBe(1);
  expect(dom.querySelectorAll(".note-image-node.is-selected [role=slider]")).toHaveLength(2);
});
