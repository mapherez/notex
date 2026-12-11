import type { Editor } from "@tiptap/core";
import { act, createElement, Fragment, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vite-plus/test";
import type { NoteFile, TiptapDocument } from "../../core/models/models";
import { I18nProvider, useI18n } from "../../i18n/I18nProvider";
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

async function openEditor(onRequestFileUpload: RequestNoteFileUpload, withToolbar = false) {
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
