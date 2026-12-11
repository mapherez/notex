import { invoke, isTauri } from "@tauri-apps/api/core";

type Source = { url: string; contentType: string; text: string };
type YouTubePanelRequest = {
  context: { client: { clientName: "WEB"; clientVersion: string; hl?: string } };
  panelId: "PAmodern_transcript_view";
  params: string;
};

const errorCodes = [
  "invalidUrl",
  "unsupportedContent",
  "sourceTooLarge",
  "fetchFailed",
  "browserFetchFailed",
  "noText",
  "noCaptions",
  "captionsUnavailable",
  "blockUnavailable",
] as const;
type ErrorCode = (typeof errorCodes)[number];

export class ExtractError extends Error {
  constructor(readonly code: ErrorCode) {
    super(code);
  }
}

const maxSourceBytes = 4 * 1024 * 1024;
const allowedTags = new Set(
  "p h1 h2 h3 h4 h5 h6 ul ol li dl dt dd blockquote pre code table thead tbody tr th td strong b em i u s del a br hr".split(
    " ",
  ),
);
const discardedTags = "script,style,template,noscript,svg,iframe,video,audio,form,nav,aside,footer";
const pageFurniture = '[hidden],[aria-hidden="true"],a[class*="related"],a[class*="veja_tambem"]';

export async function prepareContentExtraction(
  value: string,
): Promise<{ kind: "content"; html: string } | YouTubeExtraction> {
  const url = parseWebUrl(value);
  if (!url || url.username || url.password) throw new ExtractError("invalidUrl");
  if (isYouTubeHost(url.hostname)) return loadYouTubeCaptions(url);

  const source = await fetchSource(url);
  const mime = source.contentType.split(";")[0].trim();
  if (mime === "text/plain") {
    return { kind: "content", html: formatText("", source.text.trim().split(/\n\s*\n/)) };
  }
  if (mime === "text/html" || mime === "application/xhtml+xml") {
    return { kind: "content", html: await extractArticle(source) };
  }
  throw new ExtractError("unsupportedContent");
}

function parseWebUrl(value: string, base?: string) {
  try {
    const url = new URL(value.trim(), base);
    return url.protocol === "https:" || url.protocol === "http:" ? url : null;
  } catch {
    return null;
  }
}

async function fetchSource(url: URL, panelRequest?: YouTubePanelRequest): Promise<Source> {
  if (isTauri()) {
    try {
      return await invoke<Source>("notex_fetch_extraction_source", { url: url.href, panelRequest });
    } catch (error) {
      const code = errorCodes.find((code) => code === error);
      throw new ExtractError(code ?? "fetchFailed");
    }
  }

  try {
    const response = await fetch(url.href, {
      ...(panelRequest && {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(panelRequest),
      }),
      credentials: "omit",
      referrerPolicy: "no-referrer",
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok || !response.body) throw new ExtractError("fetchFailed");
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let length = 0;
    let text = "";
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > maxSourceBytes) {
        await reader.cancel();
        throw new ExtractError("sourceTooLarge");
      }
      text += decoder.decode(value, { stream: true });
    }
    return {
      url: response.url,
      contentType: response.headers.get("content-type") ?? "",
      text: text + decoder.decode(),
    };
  } catch (error) {
    if (error instanceof ExtractError) throw error;
    throw new ExtractError("browserFetchFailed");
  }
}

async function extractArticle(source: Source) {
  const { Readability } = await import("@mozilla/readability");
  const page = document.implementation.createHTMLDocument();
  page.documentElement.innerHTML = source.text;
  page.querySelectorAll(`${discardedTags},base,${pageFurniture}`).forEach((el) => {
    el.remove();
  });
  const base = page.createElement("base");
  base.href = source.url;
  page.head.append(base);
  const title = page.querySelector("article h1, main h1")?.textContent?.trim();
  const article = new Readability<Node>(page, {
    charThreshold: 140,
    maxElemsToParse: 30_000,
    serializer: (element) => element,
  }).parse();
  if (!(article?.content instanceof Element) || !article.content.textContent?.trim()) {
    throw new ExtractError("noText");
  }

  const output = document.implementation.createHTMLDocument();
  appendArticleText(article.content, output.body, source.url);
  if (!output.body.textContent?.trim()) throw new ExtractError("noText");

  const heading = title || article.title?.trim();
  const firstHeading = output.body.querySelector("h1,h2");
  if (heading && firstHeading?.textContent?.trim() !== heading) {
    const titleElement = output.createElement("h1");
    titleElement.textContent = heading;
    output.body.prepend(titleElement);
  }
  return output.body.innerHTML;
}

// Build fresh editor-compatible markup. Attributes and embedded media from the page stay out.
function appendArticleText(from: Element, into: Element, base: string) {
  for (const child of from.childNodes) {
    if (child.nodeType === Node.TEXT_NODE) {
      into.append(child.textContent ?? "");
      continue;
    }
    if (!(child instanceof Element) || child.matches(discardedTags)) continue;
    const tag = child.localName;
    const link = tag === "a" ? parseWebUrl(child.getAttribute("href") || "", base) : null;
    if (
      !allowedTags.has(tag) ||
      (tag === "a" && (!child.getAttribute("href") || !link || link.username || link.password))
    ) {
      appendArticleText(child, into, base);
      continue;
    }

    const element = into.ownerDocument.createElement(tag === "dt" || tag === "dd" ? "p" : tag);
    if (link) element.setAttribute("href", link.href);
    if (tag === "ol" || tag === "td" || tag === "th") {
      const attributes = tag === "ol" ? ["start"] : ["colspan", "rowspan"];
      for (const name of attributes) {
        const value = child.getAttribute(name);
        if (value && /^[1-9]\d{0,2}$/.test(value)) element.setAttribute(name, value);
      }
    }
    appendArticleText(child, element, base);
    if (
      element.textContent?.trim() ||
      tag === "br" ||
      tag === "hr" ||
      tag === "td" ||
      tag === "th"
    ) {
      into.append(element);
    }
  }
}

function formatText(title: string, paragraphs: string[]) {
  if (!paragraphs.some((text) => text.trim())) throw new ExtractError("noText");
  const output = document.implementation.createHTMLDocument();
  if (title) {
    const heading = output.createElement("h1");
    heading.textContent = title;
    output.body.append(heading);
  }
  for (const text of paragraphs) {
    if (!text.trim()) continue;
    const paragraph = output.createElement("p");
    paragraph.textContent = text;
    output.body.append(paragraph);
  }
  return output.body.innerHTML;
}

function isYouTubeHost(host: string) {
  return ["youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be"].includes(host);
}

type CaptionTrack = {
  baseUrl?: string;
  kind?: string;
  languageCode?: string;
  name?: { simpleText?: string; runs?: { text?: string }[] };
};

type PlayerResponse = {
  videoDetails?: { title?: string };
  captions?: { playerCaptionsTracklistRenderer?: { captionTracks?: CaptionTrack[] } };
};

type YouTubeCaption = { language: string; label: string; url: URL | null; automatic: boolean };

export type YouTubeExtraction = {
  kind: "youtube";
  title: string;
  languages: YouTubeCaption[];
  panelRequest?: YouTubePanelRequest;
};

async function loadYouTubeCaptions(url: URL): Promise<YouTubeExtraction> {
  const id =
    url.searchParams.get("v") ??
    (url.hostname === "youtu.be"
      ? url.pathname.slice(1)
      : url.pathname.match(/^\/(?:shorts|embed)\/([^/]+)/)?.[1]);
  if (!id || !/^[\w-]{11}$/.test(id)) throw new ExtractError("invalidUrl");

  const page = await fetchSource(new URL(`https://www.youtube.com/watch?v=${id}`));
  const playerJson = page.text.match(
    /\bytInitialPlayerResponse\s*=\s*(\{[^\n]*?\});\s*<\/script>/,
  )?.[1];
  if (!playerJson) throw new ExtractError("captionsUnavailable");
  const player = parseCaptionsJson<PlayerResponse>(playerJson);
  const tracks = player.captions?.playerCaptionsTracklistRenderer?.captionTracks ?? [];
  const panelRequest = readYouTubePanelRequest(page.text);
  if (!tracks.length) {
    throw new ExtractError(panelRequest ? "captionsUnavailable" : "noCaptions");
  }
  const languages = new Map<string, YouTubeCaption>();
  for (const track of tracks) {
    const language = track.languageCode;
    if (!language) continue;
    const automatic = track.kind === "asr";
    const key = language.toLowerCase();
    const existing = languages.get(key);
    if (existing && (!existing.automatic || automatic)) continue;
    const label = track.name?.simpleText ?? track.name?.runs?.map((run) => run.text).join("");
    const trackUrl = track.baseUrl ? parseWebUrl(track.baseUrl, page.url) : null;
    const validUrl =
      trackUrl?.protocol === "https:" &&
      isYouTubeHost(trackUrl.hostname) &&
      trackUrl.pathname === "/api/timedtext" &&
      !trackUrl.username &&
      !trackUrl.password;
    if (!panelRequest && !validUrl) continue;
    languages.set(key, {
      language,
      label: label?.trim() || language,
      url: validUrl ? trackUrl : null,
      automatic,
    });
  }
  if (!languages.size) throw new ExtractError("captionsUnavailable");
  return {
    kind: "youtube",
    title: player.videoDetails?.title ?? "",
    languages: [...languages.values()],
    panelRequest,
  };
}

export async function extractYouTubeCaption(video: YouTubeExtraction, language: string) {
  const track = video.languages.find((option) => option.language === language);
  if (!track) throw new ExtractError("captionsUnavailable");
  if (video.panelRequest) {
    const request = video.panelRequest;
    const paragraphs = await fetchYouTubePanel({
      ...request,
      context: { client: { ...request.context.client, hl: track.language } },
    });
    if (paragraphs.length) return formatText(video.title, paragraphs);
  }

  if (!track.url) throw new ExtractError("captionsUnavailable");
  const captionUrl = new URL(track.url);
  captionUrl.searchParams.set("fmt", "json3");
  const source = await fetchSource(captionUrl).catch((error: unknown) => {
    if (error instanceof ExtractError && error.code === "browserFetchFailed") throw error;
    throw new ExtractError("captionsUnavailable");
  });
  if (!source.text.trim()) throw new ExtractError("captionsUnavailable");

  const captionsJson = parseCaptionsJson<{
    events?: { tStartMs?: number; dDurationMs?: number; segs?: { utf8?: string }[] }[];
  }>(source.text);
  const paragraphs: string[] = [];
  let paragraph = "";
  let previous = "";
  let lastEnd = 0;
  for (const event of captionsJson.events ?? []) {
    const text = event.segs
      ?.map((segment) => segment.utf8 ?? "")
      .join("")
      .replace(/\s+/g, " ")
      .trim();
    if (!text || text === previous) continue;
    const start = event.tStartMs ?? lastEnd;
    if (paragraph && (start - lastEnd > 1800 || paragraph.length >= 500)) {
      paragraphs.push(paragraph);
      paragraph = "";
    }
    paragraph = paragraph ? `${paragraph} ${text}` : text;
    previous = text;
    lastEnd = start + (event.dDurationMs ?? 0);
  }
  if (paragraph) paragraphs.push(paragraph);
  if (!paragraphs.length) throw new ExtractError("captionsUnavailable");
  return formatText(video.title, paragraphs);
}

function readYouTubePanelRequest(html: string): YouTubePanelRequest | undefined {
  const clientVersion = html.match(/"INNERTUBE_CLIENT_VERSION"\s*:\s*"([\d.]+)"/)?.[1];
  const pageJson = html.match(/\bytInitialData\s*=\s*(\{[^\n]*?\});\s*<\/script>/)?.[1];
  if (!clientVersion || !pageJson) return;

  try {
    const pageData: unknown = JSON.parse(pageJson);
    type PanelEndpoint = {
      identifier?: { tag?: string };
      contentSourcePanelIdentifier?: { tag?: string };
      globalConfiguration?: { params?: unknown };
    };
    for (const field of ["showEngagementPanelEndpoint", "updateEngagementPanelContentCommand"]) {
      for (const endpoint of readYouTubeFields<PanelEndpoint>(pageData, field)) {
        const tag = endpoint?.identifier?.tag ?? endpoint?.contentSourcePanelIdentifier?.tag;
        const params = endpoint?.globalConfiguration?.params;
        if (tag === "PAmodern_transcript_view" && typeof params === "string" && params) {
          return {
            panelId: "PAmodern_transcript_view",
            params,
            context: { client: { clientName: "WEB", clientVersion } },
          };
        }
      }
    }
  } catch {
    // Older watch pages can still expose usable caption tracks.
  }
}

async function fetchYouTubePanel(request: YouTubePanelRequest): Promise<string[]> {
  try {
    // The watch page publishes the parameters for its "Show transcript" panel.
    const source = await fetchSource(
      new URL("https://www.youtube.com/youtubei/v1/get_panel?prettyPrint=false"),
      request,
    );
    const panel = parseCaptionsJson<unknown>(source.text);
    const segments = readYouTubeFields<{ simpleText?: unknown }>(
      panel,
      "transcriptSegmentViewModel",
    );
    return Array.from(segments, (segment) =>
      typeof segment?.simpleText === "string" ? segment.simpleText.trim() : "",
    ).filter(Boolean);
  } catch (error) {
    if (error instanceof ExtractError) return [];
    throw error;
  }
}

function* readYouTubeFields<T>(root: unknown, name: string): Generator<T> {
  const pending = [root];
  while (pending.length) {
    const value = pending.pop();
    if (!value || typeof value !== "object") continue;
    if (Object.prototype.hasOwnProperty.call(value, name)) {
      yield (value as Record<string, T>)[name];
    }
    const children = Object.values(value);
    for (let index = children.length - 1; index >= 0; index--) {
      pending.push(children[index]);
    }
  }
}

function parseCaptionsJson<T>(text: string): T {
  try {
    const value: unknown = JSON.parse(text);
    if (value && typeof value === "object" && !Array.isArray(value)) return value as T;
  } catch {
    // The video service can return an empty response or an error page instead of captions.
  }
  throw new ExtractError("captionsUnavailable");
}
