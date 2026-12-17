# Extract web content

Use **Extract** to bring an article, a plain text file, or a YouTube transcript into a note. You can edit the text and read it offline after saving. Changes to the original page do not update your copy.

## Import an article or text file

1. Place the cursor in the body of a note block where you want the text to appear.
2. Open **Extract and summarize** in the toolbar and choose **Extract**.
3. Paste the public HTTP or HTTPS address into **Source URL** and select **OK**.

NoteX looks for the main text of a web page. It keeps supported formatting such as headings, lists, and links, and skips embedded media. For a plain text file, it inserts the text as paragraphs.

If you also want a diagram from the article, use [Add image](rich-content.md#images-and-attachments) with the diagram's direct URL. To keep the source handy, add the article URL as a link in your note.

## Import a YouTube transcript

1. Open **Extract and summarize → Extract** in the destination block.
2. Paste the video link and select **OK** to load the available captions.
3. Choose a **Caption language** and select **OK** again to insert the transcript.

NoteX uses existing captions, including automatic captions when available. It cannot transcribe a video that has no accessible captions.

## Get a summary

**Extract** works without an AI model and inserts the source text. The **Quick Summarize** and **Summarize** menu items are not available for generating summaries. On desktop, you can [connect an AI client](mcp-setup.md) and ask it to [summarize the saved text](mcp-workflows.md#find-and-summarize).

## Check a source that will not load

Extraction requires an internet connection and contacts the source website. Use a public page or text file up to 4 MiB. A login page, a PDF, or a page that loads its article only after you interact with it may not yield readable text.

If a site blocks the browser app's request, try the same URL on desktop or paste the text into the editor. See [troubleshooting](troubleshooting.md#a-link-will-not-load) for image and caption errors.
