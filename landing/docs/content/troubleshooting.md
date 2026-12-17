# Troubleshooting

Start by checking the current app state and the message shown. If a problem involves your library, preserve the database and files before attempting recovery.

## The system cannot verify the app

Check that you downloaded NoteX from the [official download page](https://notex.mapherez.com/download) and that the installer matches your computer (Windows x64 or a Mac with Apple silicon).

On macOS, move NoteX to Applications before opening it. If you see a warning, check the exact message in [Apple's guide to opening apps safely](https://support.apple.com/en-us/102445).

If you cannot install the desktop app, [open NoteX Web](https://notex.mapherez.com/app/) and sign in with Google.

## A link will not load

- **Images** need a direct link to a supported image up to 10 MiB. A link to a gallery or article usually opens a page. Copy the image address or [paste the image directly into the editor](rich-content.md#images-and-attachments).
- **Articles** need a public web page or plain text file up to 4 MiB. If the page requires sign-in or loads its text interactively, paste the text instead.
- **YouTube** needs accessible captions. Choose one of the languages offered after loading the video URL. If one track fails, try another available language.

Some sites block requests from the web app. Try the URL in the desktop app. See [Extract web content](extract-content.md) for the steps.

## Changes are missing on another device

Check that both devices use the same Google account. On the device where you edited the note, check that it is included in backups and open **Profile → Backups & transfers**. Choose **Authorize Google again** if prompted, then **Back up now**. Wait for the upload to finish.

On the other device, expand the transfer banner and resume paused downloads. Keep the original browser data until you can see your changes. See [Google Drive and browser mode](google-drive-web.md#automatic-backups).

## MCP cannot connect

- Confirm the desktop app is open and **Start MCP** has been selected.
- Copy the current URL from **Profile → Configure MCP**.
- Confirm the client supports **Streamable HTTP**, rather than only STDIO.
- Run the client on the same computer. A remote website cannot directly reach `127.0.0.1` on your computer.
- If the port is occupied, choose another port and update the client configuration.

See [MCP setup](mcp-setup.md) for the complete connection flow.

## An AI edit was rejected

The note may have changed since the client read it, or there may be local edits waiting to save. Wait for local edits to save, then ask the client to read the note again and retry against its current version.

An AI client cannot edit the content of a note in trash. Restore it first if you want to continue writing.

If a block contains images, ask the client to [preserve each image reference](mcp-workflows.md#edit-a-block-that-contains-images) in the returned HTML. To insert a new image, use `add_note_image`. If this tool is missing, check for desktop updates and refresh the client's tool list.

## An imported note has missing labels or links

Single-note imports match organization and linked-note relationships against the receiving library. A tag, collection, or linked note that cannot be matched may be skipped.

Check the import result, then assign the desired collection or tags and recreate links in the app. The [import guide](import-export.md) explains how this differs from a full-workspace restore.

## Database compatibility errors

An unsupported or missing schema version is a compatibility problem, not a reason to delete the library. NoteX stops opening that database instead of resetting its tables.

Keep the database and attached files intact. Check whether you are opening data with an older app version. If the issue persists, [report it](https://github.com/mapherez/notex/issues) with your app version and the complete error message. Do not post your database or private notes publicly.

## A keyboard command does something unexpected

Check which control has focus. Arrow keys edit or navigate text inside an editor, while **Up** and **Down** reorder a block only when its handle has focus.

For dropdowns, press **Enter** to open first. For the thumbnail picker, navigation starts on the first thumbnail. See [shortcuts and focus](keyboard.md).

## The phone shows a rotate notice

NoteX on phones works in portrait orientation. Rotate your phone back to portrait to continue using the app. For navigation and touch controls, see the [tablet and phone guide](mobile-tablet.md).

## Report a reproducible problem

Include your NoteX version, the steps that led to the issue, and what you expected to happen. For desktop issues, include your operating system and version; for browser issues, include the device and browser. An exact error message and a screenshot with private content removed are useful.

If the issue involves data loss, avoid further edits until you have preserved a copy of the affected files.
