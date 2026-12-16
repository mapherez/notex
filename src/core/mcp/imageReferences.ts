import { Node, type JSONContent } from "@tiptap/core";
import { createNoteContentExtensions } from "../editor/noteEditorExtensions";
import type { TiptapDocument } from "../models/models";
import { editorSettings } from "../../config/appSettings";

// Only a block-local ordinal crosses MCP. The file ID, path and original attributes
// always come from the version-checked document, never from client-supplied HTML.
const imageReference = Node.create({
  name: "mcpImage",
  group: "block",
  atom: true,
  addAttributes: () => ({
    ref: { default: null, parseHTML: (element: HTMLElement) => element.getAttribute("data-ref") },
  }),
  parseHTML: () => [{ tag: "notex-image" }],
  renderHTML: ({ node }) => ["notex-image", { "data-ref": node.attrs.ref }],
  renderText: ({ node }) => `[Image ${node.attrs.ref}]`,
});

export const mcpContentExtensions = createNoteContentExtensions({ fileNode: imageReference });

export function blockImages(documentValue?: TiptapDocument | null) {
  const images: { node: JSONContent; ref: string; position: number }[] = [];
  function visit(node: JSONContent, position: number) {
    if (node.type === "noteFile" && node.attrs?.kind === "image") {
      images.push({ node, ref: String(images.length + 1), position });
    }
    node.content?.forEach((child) => visit(child, position));
  }
  (documentValue as JSONContent | undefined)?.content?.forEach(visit);
  return images;
}

export function imageSummaries(documentValue: TiptapDocument | null) {
  return blockImages(documentValue).map(({ node, ref, position }) => {
    const { width, align } = node.attrs ?? {};
    return {
      ref,
      position,
      width:
        typeof width === "number" && Number.isFinite(width) && width > 0
          ? width
          : editorSettings.imageSizing.defaultWidth,
      align: align === "left" || align === "right" ? align : "center",
    };
  });
}
