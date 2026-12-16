import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { imageFromBase64, imageFromUrl } from "./noteImages";

const { invoke, isTauri } = vi.hoisted(() => ({ invoke: vi.fn(), isTauri: vi.fn() }));
vi.mock("@tauri-apps/api/core", () => ({ invoke, isTauri }));

const url = "https://example.org/picture?token=private";
const png = Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10);
const decode = vi.fn();
const revoke = vi.fn();
beforeEach(() => {
  isTauri.mockReturnValue(false);
  vi.stubGlobal(
    "URL",
    class extends URL {
      static createObjectURL = () => "blob:preview";
      static revokeObjectURL = revoke;
    },
  );
  vi.stubGlobal(
    "Image",
    class {
      naturalWidth = 3;
      naturalHeight = 2;
      decode = decode;
    },
  );
});
afterEach(() => vi.unstubAllGlobals());

it("downloads once in the browser without credentials or referrer and names the copy from its bytes", async () => {
  const fetchImage = vi
    .fn()
    .mockResolvedValue(new Response(png, { headers: { "content-type": "image/png" } }));
  vi.stubGlobal("fetch", fetchImage);
  const image = await imageFromUrl(url);
  expect(fetchImage).toHaveBeenCalledExactlyOnceWith(
    url,
    expect.objectContaining({ credentials: "omit", referrerPolicy: "no-referrer" }),
  );
  expect([image.name, image.type, image.size]).toEqual(["image.png", "image/png", png.length]);
  expect(revoke).toHaveBeenCalledWith("blob:preview");
});

it("uses the native public URL downloader on desktop and reports its validation failures", async () => {
  isTauri.mockReturnValue(true);
  invoke.mockResolvedValueOnce(png.buffer).mockRejectedValueOnce("invalidUrl");
  expect((await imageFromUrl(url)).type).toBe("image/png");
  expect(invoke).toHaveBeenCalledWith("notex_fetch_image", { url });
  await expect(imageFromUrl("http://localhost/private")).rejects.toMatchObject({
    code: "invalidUrl",
  });
});

it("distinguishes browser access failures, invalid URLs, oversized files and unsupported data", async () => {
  const fetchImage = vi
    .fn()
    .mockRejectedValueOnce(new TypeError("blocked"))
    .mockResolvedValueOnce(new Response(new Uint8Array(10 * 1024 * 1024 + 1)))
    .mockResolvedValueOnce(new Response("<svg/>", { headers: { "content-type": "image/svg+xml" } }))
    .mockResolvedValueOnce(new Response("<html/>", { headers: { "content-type": "image/png" } }));
  vi.stubGlobal("fetch", fetchImage);
  for (const invalid of [
    "file:///etc/passwd",
    "data:image/png;base64,xxx",
    "https://me:password@example.org/",
    "not a URL",
  ]) {
    await expect(imageFromUrl(invalid)).rejects.toMatchObject({ code: "invalidUrl" });
  }
  expect(fetchImage).not.toHaveBeenCalled();
  for (const code of [
    "browserFetchFailed",
    "sourceTooLarge",
    "unsupportedContent",
    "unsupportedContent",
  ]) {
    await expect(imageFromUrl(url)).rejects.toMatchObject({ code });
  }
});

it("accepts bounded Base64 and rejects broken images even when the file signature matches", async () => {
  const encoded = btoa(String.fromCharCode(...png));
  expect((await imageFromBase64(encoded)).type).toBe("image/png");
  decode.mockRejectedValueOnce(new Error("broken"));
  await expect(imageFromBase64(encoded)).rejects.toMatchObject({ code: "unsupportedContent" });
  expect(revoke).toHaveBeenCalledTimes(2);
  expect(() => imageFromBase64("invalid!")).toThrow("invalidBase64");
  expect(() => imageFromBase64("A".repeat(1398104))).toThrow("sourceTooLarge");
});
