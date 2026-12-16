import { convertFileSrc, isTauri } from "@tauri-apps/api/core";
import { db } from "../db/notexDb";
import {
  browserFileUrl,
  currentBrowserStorage,
  releaseBrowserFileUrl,
} from "../storage/storageRuntime";
import {
  currentDesktopLibrary,
  desktopInvoke as invoke,
  writeDesktopBlob,
} from "../storage/desktopInvoke";
import { open, save } from "@tauri-apps/plugin-dialog";
import type { NoteFile, NoteFileKind } from "../models/models";
import { createUuid } from "../utils/createUuid";

type FileImportInfo = NoteFile & {
  absolutePath: string;
  kind: NoteFileKind;
};

export type NoteFileSource = string | File | { fileId: string };

const imageExtensions = ["apng", "avif", "bmp", "gif", "jpeg", "jpg", "png", "svg", "webp"];
const fileExtensions = ["csv", "doc", "docx", "md", "pdf", "txt", "xls", "xlsx"];

export function isNoteImagePath(path: string) {
  const extension = path.match(/\.([a-z0-9]+)$/i)?.[1].toLowerCase();
  return Boolean(extension && imageExtensions.includes(extension));
}

export function noteImageMimeType(file: File) {
  if (file.type.startsWith("image/")) return file.type;
  if (file.type && file.type !== "application/octet-stream") return undefined;
  const extension = file.name.match(/\.([a-z0-9]+)$/i)?.[1].toLowerCase();
  if (!extension || !imageExtensions.includes(extension)) return undefined;
  if (extension === "svg") return "image/svg+xml";
  return `image/${extension === "jpg" ? "jpeg" : extension}`;
}

function attachmentFilter(kind: NoteFileKind | "any") {
  return {
    name: kind === "image" ? "Images" : kind === "attachment" ? "Documents" : "Supported files",
    extensions:
      kind === "image"
        ? imageExtensions
        : kind === "attachment"
          ? fileExtensions
          : [...imageExtensions, ...fileExtensions],
  };
}

export async function chooseNoteAttachment(
  kind: NoteFileKind | "any" = "any",
): Promise<string | File | null> {
  const filter = attachmentFilter(kind);
  if (!isTauri()) {
    return new Promise((resolve) => {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = filter.extensions.map((extension) => `.${extension}`).join(",");
      input.addEventListener("change", () => resolve(input.files?.[0] ?? null), { once: true });
      input.addEventListener("cancel", () => resolve(null), { once: true });
      input.click();
    });
  }
  const selected = await open({
    multiple: false,
    filters: [filter],
  });

  return typeof selected === "string" ? selected : null;
}

export async function importNoteAttachment(
  source: NoteFileSource,
  noteId: string,
  blockId?: string | null,
): Promise<FileImportInfo> {
  if (typeof source === "string") {
    if (!isTauri()) throw new Error("Select a file from this device");
    return invoke<FileImportInfo>("notex_note_file_import", {
      sourcePath: source,
      noteId,
      blockId: blockId ?? null,
    });
  }

  const storage = isTauri() ? null : currentBrowserStorage();
  const libraryId = currentDesktopLibrary();
  const file = "fileId" in source ? await readNoteImageFile(source.fileId) : source;
  const bytes = new Uint8Array(await file.arrayBuffer());
  let checksum = 0xcbf29ce484222325n;
  for (const byte of bytes)
    checksum = BigInt.asUintN(64, (checksum ^ BigInt(byte)) * 0x100000001b3n);
  const id = createUuid();
  const imageType = noteImageMimeType(file);
  const imageFormat = imageType?.match(/^image\/([a-z0-9-]+)/i)?.[1];
  const originalName = file.name || (imageFormat ? `image.${imageFormat}` : "attachment");
  const extension =
    originalName.match(/\.[a-z0-9]+$/i)?.[0] ?? (imageFormat ? `.${imageFormat}` : "");
  const relativePath = storage
    ? `${noteId}/${id}/${encodeURIComponent(originalName).replace(/%/g, "_")}`
    : `${noteId}/${id}${extension}`;
  if (storage)
    await storage.writeBlob(
      relativePath,
      imageType && imageType !== file.type ? file.slice(0, file.size, imageType) : file,
    );
  else await writeDesktopBlob(libraryId, relativePath, file);
  return {
    id,
    noteId,
    blockId: blockId ?? null,
    kind: imageType ? "image" : "attachment",
    originalName,
    mimeType: imageType || file.type || "application/octet-stream",
    sizeBytes: file.size,
    checksum: checksum.toString(16).padStart(16, "0"),
    relativePath,
    absolutePath: "",
    createdAt: new Date().toISOString(),
  };
}

// The editor's own clipboard contains a noteFile ID. Copy its stored image so
// deleting either occurrence can never remove the other one's file.
async function readNoteImageFile(id: string): Promise<File> {
  const file = await db.noteFiles.get(id);
  if (file?.kind !== "image") throw new Error("Image is no longer available");
  const response = await fetch(await resolveNoteFileSrc(file.relativePath));
  if (!response.ok) throw new Error("Image is no longer available");
  return new File([await response.blob()], file.originalName, { type: file.mimeType });
}

export async function resolveNoteFileSrc(relativePath: string) {
  if (!isTauri()) return browserFileUrl(relativePath);
  const absolutePath = await invoke<string>("notex_note_file_absolute_path", { relativePath });
  return convertFileSrc(absolutePath);
}

export async function openNoteAttachment(relativePath: string) {
  if (!isTauri()) {
    const url = await browserFileUrl(relativePath);
    const file = (
      await currentBrowserStorage()
        .db.noteFiles.where("relativePath")
        .equals(relativePath)
        .toArray()
    )[0];
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.target = "_blank";
    anchor.rel = "noopener noreferrer";
    if (
      !file ||
      ![
        "application/pdf",
        "image/png",
        "image/jpeg",
        "image/gif",
        "image/webp",
        "image/avif",
      ].includes(file.mimeType)
    )
      anchor.download = file?.originalName ?? "attachment";
    anchor.click();
    return;
  }
  return invoke<void>("notex_note_file_open", { relativePath });
}

export function deleteNoteAttachment(relativePath: string) {
  if (!isTauri()) {
    releaseBrowserFileUrl(relativePath);
    return currentBrowserStorage().deleteBlob(relativePath);
  }
  return invoke<void>("notex_note_file_delete", { relativePath });
}

export async function exportNoteAttachment(file: NoteFile) {
  if (!isTauri()) {
    const url = await browserFileUrl(file.relativePath);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = file.originalName;
    anchor.click();
    return file.originalName;
  }
  const destinationPath = await save({
    defaultPath: file.originalName,
  });

  if (!destinationPath) {
    return null;
  }

  return invoke<string>("notex_note_file_copy_to", {
    relativePath: file.relativePath,
    destinationPath,
  });
}
