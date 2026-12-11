import { Loader2 } from "lucide-react";
import { useId, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import {
  ExtractError,
  extractYouTubeCaption,
  prepareContentExtraction,
  type YouTubeExtraction,
} from "../../core/services/extractContent";
import { useI18n } from "../../i18n/I18nProvider";
import { AppModal } from "../ui/AppModal";
import { CustomSelect } from "../ui/CustomSelect";
import type { NoteTiptapToolbarTarget } from "./NoteTiptapEditor";

export function ExtractContentModal({
  target,
  onClose,
}: {
  target: Extract<NoteTiptapToolbarTarget, { kind: "content" }>;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const titleId = useId();
  const formId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const active = useRef(false);
  const [url, setUrl] = useState("");
  const [video, setVideo] = useState<YouTubeExtraction | null>(null);
  const [language, setLanguage] = useState("");
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canSubmit = !running && Boolean(url.trim()) && (!video || Boolean(language));

  useLayoutEffect(() => {
    active.current = true;
    target.onPendingInsertChange?.(true);
    return () => {
      active.current = false;
      target.onPendingInsertChange?.(false);
    };
  }, [target]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSubmit) return;
    setRunning(true);
    setError(null);
    try {
      let html: string;
      if (video) {
        html = await extractYouTubeCaption(video, language);
      } else {
        const source = await prepareContentExtraction(url);
        if (!active.current) return;
        if (source.kind === "youtube") {
          setVideo(source);
          return;
        }
        html = source.html;
      }
      if (!active.current) return;
      const { editor } = target;
      if (editor.isDestroyed || !editor.view.dom.isConnected) {
        throw new ExtractError("blockUnavailable");
      }
      if (!editor.commands.insertContentAt(editor.state.selection.to, html)) {
        throw new ExtractError("blockUnavailable");
      }
      if (editor.isEditable) returnFocusRef.current = editor.view.dom;
      onClose();
    } catch (error) {
      if (active.current) {
        const code = error instanceof ExtractError ? error.code : "fetchFailed";
        setError(
          t(
            `editor.summary.errors.${video && code === "captionsUnavailable" ? "captionLanguageUnavailable" : code}`,
          ),
        );
      }
    } finally {
      if (active.current) setRunning(false);
    }
  }

  return (
    <AppModal
      className="choice-modal"
      dismissible={!running}
      initialFocusRef={inputRef}
      returnFocusRef={returnFocusRef}
      labelledBy={titleId}
      onClose={onClose}
      open
    >
      <h2 id={titleId}>{t("editor.summary.extractTitle")}</h2>
      <form className="inline-form" id={formId} onSubmit={(event) => void submit(event)} noValidate>
        <input
          ref={inputRef}
          type="url"
          aria-label={t("editor.summary.sourceUrl")}
          placeholder="https://"
          autoComplete="url"
          value={url}
          disabled={running}
          onChange={(event) => {
            setUrl(event.target.value);
            setVideo(null);
            setLanguage("");
            setError(null);
          }}
        />
        {video && (
          <CustomSelect
            ariaLabel={t("editor.summary.captionLanguage")}
            placeholder={t("editor.summary.chooseCaptionLanguage")}
            options={video.languages.map(({ language, label }) => ({ value: language, label }))}
            value={language}
            disabled={running}
            floating
            onChange={(value) => {
              setLanguage(value);
              setError(null);
            }}
          />
        )}
      </form>
      {running ? (
        <div className="choice-modal-status" role="status">
          <Loader2 aria-hidden="true" />
          <span>{t("editor.summary.extracting")}</span>
        </div>
      ) : null}
      {error ? <p role="alert">{error}</p> : null}
      <div className="choice-modal-actions two-column-actions">
        <button type="button" disabled={running} onClick={onClose}>
          <span>{t("common.cancel")}</span>
        </button>
        <button type="submit" form={formId} disabled={!canSubmit}>
          <span>OK</span>
        </button>
      </div>
    </AppModal>
  );
}
