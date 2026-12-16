import { convertFileSrc, isTauri } from "@tauri-apps/api/core";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { ImagePlus, Loader2, X } from "lucide-react";
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  chooseNoteAttachment,
  isNoteImagePath,
  noteImageMimeType,
} from "../../core/services/noteFiles";
import { imageFromUrl, NoteImageError } from "../../core/services/noteImages";
import { useI18n } from "../../i18n/I18nProvider";
import { AppModal } from "../ui/AppModal";
import type { NoteTiptapToolbarTarget } from "./NoteTiptapEditor";

type Selection = string | File;

export function ImagePickerModal({
  target,
  onClose,
}: {
  target: Extract<NoteTiptapToolbarTarget, { kind: "content" }>;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const titleId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const submitRef = useRef<HTMLButtonElement>(null);
  const dropRef = useRef<HTMLDivElement>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const active = useRef(false);
  const [url, setUrl] = useState("");
  const [selection, setSelection] = useState<Selection | null>(null);
  const [preview, setPreview] = useState("");
  const [ready, setReady] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState<"fetching" | "saving" | null>(null);
  const [error, setError] = useState("");

  useLayoutEffect(() => {
    active.current = true;
    target.onPendingInsertChange?.(true);
    if (target.editor.isEditable) returnFocusRef.current = target.editor.view.dom;
    return () => {
      active.current = false;
      target.onPendingInsertChange?.(false);
    };
  }, [target]);

  useEffect(() => {
    if (!selection) return;
    if (typeof selection === "string") {
      // The desktop dialog and native file drop grant access to this path.
      setPreview(convertFileSrc(selection));
      return;
    }
    const src = URL.createObjectURL(selection);
    setPreview(src);
    return () => URL.revokeObjectURL(src);
  }, [selection]);

  useEffect(() => {
    if (error) inputRef.current?.focus();
    else if (ready) submitRef.current?.focus();
  }, [ready, error]);

  const reset = useCallback(() => {
    setError("");
    setSelection(null);
    setPreview("");
    setReady(false);
  }, []);

  const pickLocal = useCallback(
    (files: Selection[]) => {
      if (!active.current || busy) return;
      const file = files[0];
      if (files.length === 1 && file === selection) return;
      setUrl("");
      reset();
      if (files.length !== 1) {
        setError(t("editor.image.single"));
      } else if (typeof file === "string" ? isNoteImagePath(file) : noteImageMimeType(file)) {
        setSelection(file);
      } else {
        setError(t("editor.image.unsupportedContent"));
      }
    },
    [busy, reset, selection, t],
  );

  useEffect(() => {
    if (!isTauri() || busy) return;
    let disposed = false;
    const listener = getCurrentWebview()
      .onDragDropEvent(({ payload }) => {
        if (disposed || !dropRef.current) return;
        if (payload.type === "leave") {
          setDragging(false);
          return;
        }
        const rect = dropRef.current.getBoundingClientRect();
        const x = payload.position.x / window.devicePixelRatio;
        const y = payload.position.y / window.devicePixelRatio;
        const inside = x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
        setDragging(inside && payload.type !== "drop");
        if (inside && payload.type === "drop") pickLocal(payload.paths);
      })
      .catch(() => undefined);
    return () => {
      disposed = true;
      void listener.then((unlisten) => unlisten?.());
    };
  }, [busy, pickLocal]);

  async function chooseFile() {
    try {
      const file = await chooseNoteAttachment("image");
      if (file) pickLocal([file]);
    } catch {
      setError(t("notes.fileAddFailed"));
    }
  }

  async function loadUrl(value: string) {
    if (busy || !value.trim()) return;
    reset();
    setBusy("fetching");
    try {
      const file = await imageFromUrl(value);
      if (active.current) setSelection(file);
    } catch (reason) {
      const code = reason instanceof NoteImageError ? reason.code : "fetchFailed";
      if (active.current) setError(t(`editor.image.${code}`));
    } finally {
      if (active.current) setBusy(null);
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (!selection) return loadUrl(url);
    if (!ready) return;
    const { editor } = target;
    if (editor.isDestroyed || !editor.view.dom.isConnected) {
      setError(t("editor.image.blockUnavailable"));
      return;
    }
    setBusy("saving");
    try {
      if (await target.insertFile("image", selection, true)) {
        onClose();
        return;
      }
      setError(t("notes.fileAddFailed"));
    } catch {
      setError(t("notes.fileAddFailed"));
    } finally {
      if (active.current) setBusy(null);
    }
  }

  return (
    <AppModal
      className="choice-modal image-picker"
      initialFocusRef={inputRef}
      returnFocusRef={returnFocusRef}
      dismissible={busy !== "saving"}
      labelledBy={titleId}
      onClose={onClose}
      open
    >
      <h2 id={titleId}>{t("editor.image.title")}</h2>
      <form
        className="inline-form image-picker__form"
        onSubmit={(event) => void submit(event)}
        noValidate
      >
        <label>
          {t("editor.image.url")}
          <input
            ref={inputRef}
            type="url"
            placeholder="https://"
            autoComplete="off"
            value={url}
            disabled={Boolean(busy)}
            onChange={(event) => {
              reset();
              setUrl(event.target.value);
            }}
            onPaste={(event) => {
              const value = event.clipboardData.getData("text/plain").trim();
              if (!/^https?:\/\//i.test(value)) return;
              event.preventDefault();
              setUrl(value);
              void loadUrl(value);
            }}
          />
        </label>
        {!selection && !busy && (
          <span className="image-picker__divider">{t("editor.image.or")}</span>
        )}
        <div
          ref={dropRef}
          className={`image-picker__drop${dragging ? " is-dragging" : ""}`}
          onDragOver={(event) => {
            event.preventDefault();
            if (!busy && event.dataTransfer.types.includes("Files")) {
              setDragging(true);
              event.dataTransfer.dropEffect = "copy";
            }
          }}
          onDragLeave={(event) => {
            if (
              !(event.relatedTarget instanceof Node) ||
              !event.currentTarget.contains(event.relatedTarget)
            )
              setDragging(false);
          }}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            if (event.dataTransfer.files.length) pickLocal(Array.from(event.dataTransfer.files));
          }}
        >
          {busy === "fetching" ? (
            <div className="choice-modal-status" role="status">
              <Loader2 aria-hidden />
              {t("editor.image.fetching")}
            </div>
          ) : selection ? (
            <>
              {preview && (
                <img
                  src={preview}
                  alt={t("editor.image.preview")}
                  draggable={false}
                  onLoad={() => setReady(true)}
                  onError={() => {
                    reset();
                    setError(t("editor.image.unsupportedContent"));
                  }}
                />
              )}
              <button
                type="button"
                className="icon-button image-picker__clear"
                aria-label={t("editor.image.clear")}
                disabled={Boolean(busy)}
                onClick={() => {
                  reset();
                  setUrl("");
                  inputRef.current?.focus();
                }}
              >
                <X />
              </button>
            </>
          ) : (
            <>
              <ImagePlus aria-hidden />
              <span>{t("editor.image.drop")}</span>
              <button
                className="image-picker__choose"
                type="button"
                onClick={() => void chooseFile()}
              >
                {t("editor.image.choose")}
              </button>
            </>
          )}
        </div>
        {error && <p role="alert">{error}</p>}
        <div className="choice-modal-actions two-column-actions">
          <button type="button" disabled={busy === "saving"} onClick={onClose}>
            <span>{t("common.cancel")}</span>
          </button>
          <button
            ref={submitRef}
            type="submit"
            disabled={Boolean(busy) || (selection ? !ready : !url.trim())}
          >
            <span>
              {t(!selection && url.trim() ? "editor.image.preview" : "editor.image.insert")}
            </span>
          </button>
        </div>
      </form>
    </AppModal>
  );
}
