import type { Editor } from "@tiptap/core";
import { act, createElement, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vite-plus/test";
import type { NoteFile, TiptapDocument } from "../../core/models/models";
import { I18nProvider } from "../../i18n/I18nProvider";
import { NoteTiptapEditor, type RequestNoteFileUpload } from "./NoteTiptapEditor";

vi.mock("../../core/services/noteFiles", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../core/services/noteFiles")>()),
  resolveNoteFileSrc: async () => "blob:test-image",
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
  vi.unstubAllGlobals();
});

async function openEditor(onRequestFileUpload: RequestNoteFileUpload) {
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
    const [value, onChange] = useState<TiptapDocument>({
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "AB" }] }],
    });
    return createElement(NoteTiptapEditor, {
      blockId: "block",
      bubbleMenuEnabled: false,
      value,
      onChange,
      onRequestFileUpload,
      onDeleteFile: vi.fn(),
      onToolbarTargetChange: vi.fn(),
    });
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
