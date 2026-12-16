import { invoke, isTauri } from "@tauri-apps/api/core";
import { MAX_IMAGE_BASE64_BYTES } from "@notex/mcp-contract";

const maxUrlBytes = 10 * 1024 * 1024;
type ImageErrorCode =
  | "invalidUrl"
  | "unsupportedContent"
  | "sourceTooLarge"
  | "fetchFailed"
  | "browserFetchFailed"
  | "invalidBase64";

export class NoteImageError extends Error {
  constructor(readonly code: ImageErrorCode) {
    super(code);
  }
}

// Never derive the stored extension from an untrusted URL or from a response header.
function imageFormat(bytes: Uint8Array) {
  const starts = (...prefix: number[]) => prefix.every((byte, i) => bytes[i] === byte);
  const header = String.fromCharCode(...bytes.subarray(0, 12));
  if (starts(137, 80, 78, 71, 13, 10, 26, 10)) return "png";
  if (starts(0xff, 0xd8, 0xff)) return "jpeg";
  if (/^GIF8[79]a/.test(header)) return "gif";
  if (header.startsWith("RIFF") && header.endsWith("WEBP")) return "webp";
  if (header.startsWith("BM")) return "bmp";
  if (/^ftypavi[fs]$/.test(header.slice(4))) return "avif";
  throw new NoteImageError("unsupportedContent");
}

async function validatedImage(bytes: Uint8Array<ArrayBuffer>) {
  const format = imageFormat(bytes);
  const file = new File([bytes], `image.${format}`, { type: `image/${format}` });
  const image = new Image();
  const src = URL.createObjectURL(file);
  try {
    image.src = src;
    await image.decode();
    if (!image.naturalWidth || !image.naturalHeight) throw new NoteImageError("unsupportedContent");
    return file;
  } catch {
    throw new NoteImageError("unsupportedContent");
  } finally {
    URL.revokeObjectURL(src);
  }
}

export function imageFromBase64(value: string) {
  let binary: string;
  try {
    binary = atob(value);
  } catch {
    throw new NoteImageError("invalidBase64");
  }
  if (binary.length > MAX_IMAGE_BASE64_BYTES) throw new NoteImageError("sourceTooLarge");
  return validatedImage(Uint8Array.from(binary, (char) => char.charCodeAt(0)));
}

export async function imageFromUrl(value: string): Promise<File> {
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    throw new NoteImageError("invalidUrl");
  }
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.port) {
    throw new NoteImageError("invalidUrl");
  }
  let bytes: Uint8Array<ArrayBuffer>;
  if (isTauri()) {
    try {
      bytes = new Uint8Array(await invoke<ArrayBuffer>("notex_fetch_image", { url: url.href }));
    } catch (error) {
      if (error === "invalidUrl" || error === "sourceTooLarge" || error === "unsupportedContent") {
        throw new NoteImageError(error);
      }
      throw new NoteImageError("fetchFailed");
    }
  } else {
    bytes = await downloadBrowserImage(url);
  }
  if (bytes.length > maxUrlBytes) throw new NoteImageError("sourceTooLarge");
  return validatedImage(bytes);
}

async function downloadBrowserImage(url: URL) {
  try {
    const response = await fetch(url.href, {
      credentials: "omit",
      referrerPolicy: "no-referrer",
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok || !response.body) throw new NoteImageError("fetchFailed");
    if (Number(response.headers.get("content-length")) > maxUrlBytes) {
      await response.body.cancel();
      throw new NoteImageError("sourceTooLarge");
    }
    const mime = response.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
    if (mime && !mime.startsWith("image/") && mime !== "application/octet-stream") {
      throw new NoteImageError("unsupportedContent");
    }
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let length = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > maxUrlBytes) {
        await reader.cancel();
        throw new NoteImageError("sourceTooLarge");
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(length);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return bytes;
  } catch (error) {
    if (error instanceof NoteImageError) throw error;
    throw new NoteImageError("browserFetchFailed");
  }
}
