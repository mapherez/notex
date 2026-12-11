import { afterEach, expect, it, vi } from "vite-plus/test";
import { extractYouTubeCaption, prepareContentExtraction } from "./extractContent";

function source(url: string, text: string, contentType = "text/html") {
  const response = new Response(text, { headers: { "content-type": contentType } });
  Object.defineProperty(response, "url", { value: url });
  return response;
}

afterEach(() => vi.unstubAllGlobals());

it("keeps article formatting and relative links while dropping embedded media and unsafe markup", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(
      source(
        "https://example.org/article/",
        `<html><head><title>A short article</title></head><body>
          <nav>Website menu</nav>
          <article>
            <h1>A short article</h1>
            <video src="/video.mp4"></video>
            <p>This short article has <strong>bold text</strong> and <em>italics</em>.
              It also has <a href="../reference" onclick="alert(1)">a reference</a>
              and <a href="javascript:alert(1)">an unsafe link</a>.</p>
            <h2>Key points</h2>
            <ul><li>The first point.</li><li>The second point.</li></ul>
          </article>
          <footer>Website footer</footer>
        </body></html>`,
      ),
    ),
  );
  const result = await prepareContentExtraction("https://example.org/article/");
  if (result.kind !== "content") throw new Error("Expected article content");
  const page = new DOMParser().parseFromString(result.html, "text/html");
  expect(Array.from(page.querySelectorAll("h1"), (element) => element.textContent)).toEqual([
    "A short article",
  ]);
  expect(page.querySelector("h2")?.textContent).toBe("Key points");
  expect(page.querySelector("strong")?.textContent).toBe("bold text");
  expect(page.querySelector("em")?.textContent).toBe("italics");
  expect(page.querySelectorAll("li")).toHaveLength(2);
  expect(Array.from(page.querySelectorAll("a"), (element) => element.href)).toEqual([
    "https://example.org/reference",
  ]);
  expect(result.html).not.toMatch(/Website menu|Website footer|<video|onclick=|javascript:/i);
});

it("lists published languages and fetches only the requested caption track URL", async () => {
  const watch = "https://www.youtube.com/watch?v=Xdv9mG7ONB0";
  const player = {
    videoDetails: { title: "Short <video>" },
    captions: {
      playerCaptionsTracklistRenderer: {
        defaultAudioTrackIndex: 0,
        captionTracks: [
          {
            baseUrl: "/api/timedtext?lang=en",
            languageCode: "en",
            name: { simpleText: "English" },
          },
          {
            baseUrl: "/api/timedtext?lang=pt",
            languageCode: "pt",
            name: { simpleText: "Português" },
          },
        ],
      },
    },
  };
  const captions = {
    events: [
      { tStartMs: 0, dDurationMs: 2000, segs: [{ utf8: "Primeira frase." }] },
      { tStartMs: 4000, dDurationMs: 1000, segs: [{ utf8: "Segunda frase." }] },
    ],
  };
  const timedText = "https://www.youtube.com/api/timedtext?lang=pt&fmt=json3";
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(
      source(watch, `<script>var ytInitialPlayerResponse = ${JSON.stringify(player)};</script>`),
    )
    .mockResolvedValueOnce(source(timedText, JSON.stringify(captions), "application/json"));
  vi.stubGlobal("fetch", fetch);
  const video = await prepareContentExtraction("https://youtu.be/Xdv9mG7ONB0");
  if (video.kind !== "youtube") throw new Error("Expected YouTube captions");
  expect(video.languages.map(({ language, label }) => ({ language, label }))).toEqual([
    { language: "en", label: "English" },
    { language: "pt", label: "Português" },
  ]);
  expect(fetch).toHaveBeenCalledTimes(1);
  const result = await extractYouTubeCaption(video, "pt");
  expect(fetch.mock.calls.map(([url]) => url)).toEqual([watch, timedText]);
  expect(result).toBe("<h1>Short &lt;video&gt;</h1><p>Primeira frase.</p><p>Segunda frase.</p>");
});

it.each([
  {
    command: "showEngagementPanelEndpoint",
    identifier: "identifier",
    language: "en",
  },
  {
    command: "updateEngagementPanelContentCommand",
    identifier: "contentSourcePanelIdentifier",
    language: "fr-CA",
  },
])(
  "requests $language from the transcript panel published in $command",
  async ({ command, identifier, language }) => {
    const watch = "https://www.youtube.com/watch?v=2Infcq5k794";
    const panel = "https://www.youtube.com/youtubei/v1/get_panel?prettyPrint=false";
    const player = {
      videoDetails: { title: "Short video" },
      captions: {
        playerCaptionsTracklistRenderer: {
          captionTracks: [
            { languageCode: "pt-PT" },
            { languageCode: "en" },
            { languageCode: "fr-CA" },
          ],
        },
      },
    };
    const watchData = {
      contents: [
        {
          [command]: {
            [identifier]: { tag: "PAmodern_transcript_view" },
            globalConfiguration: { params: "panel-params-from-watch-page" },
          },
        },
      ],
    };
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(
        source(
          watch,
          `<script>ytcfg.set({"INNERTUBE_CLIENT_VERSION":"2.20261208.11.00","INNERTUBE_CONTEXT_HL":"pt-PT"});</script>
        <script>var ytInitialPlayerResponse = ${JSON.stringify(player)};</script>
        <script>var ytInitialData = ${JSON.stringify(watchData)};</script>`,
        ),
      )
      .mockResolvedValueOnce(
        source(
          panel,
          JSON.stringify({
            content: {
              panelItems: [
                { transcriptSegmentViewModel: { simpleText: "Primeira fala." } },
                { transcriptSegmentViewModel: { simpleText: "Segunda fala." } },
              ],
            },
          }),
          "application/json",
        ),
      );
    vi.stubGlobal("fetch", fetch);

    const video = await prepareContentExtraction(watch);
    if (video.kind !== "youtube") throw new Error("Expected YouTube captions");
    const result = await extractYouTubeCaption(video, language);

    expect(result).toBe("<h1>Short video</h1><p>Primeira fala.</p><p>Segunda fala.</p>");
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([watch, panel]);
    expect(fetch.mock.calls[1][1]).toMatchObject({
      method: "POST",
      credentials: "omit",
      body: JSON.stringify({
        panelId: "PAmodern_transcript_view",
        params: "panel-params-from-watch-page",
        context: { client: { clientName: "WEB", clientVersion: "2.20261208.11.00", hl: language } },
      }),
    });
  },
);
