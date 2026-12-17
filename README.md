<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/notex-readme-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset=".github/assets/notex-readme-light.svg">
    <img src=".github/assets/notex-readme-light.svg" alt="NoteX" width="360" height="352">
  </picture>
</p>

NoteX is a place to write, organize, and find the information you want to keep.
Use it for project references, study notes, useful links, ideas, and everyday
knowledge, with text, images, and files together in each note.

Your notes are saved locally as you edit. The desktop app works offline and
does not require an account. You can also connect your Google account for
automatic backups to your own Google Drive and access your library in the browser.

[Website](https://notex.mapherez.com/) ·
[Download](https://notex.mapherez.com/download) ·
[User guides](Documentation/README.md)

## Write notes with structure

A note can have a title, a short description, and multiple content blocks.
Give each block its own heading and reorder sections as your note grows.

The editor supports formatting, lists, checklists, tables, code, images, and
file attachments. [Add an image](landing/docs/content/rich-content.md#images-and-attachments)
from a file, the clipboard, or a direct URL. You can also
[extract text from an article or YouTube captions](landing/docs/content/extract-content.md)
and edit it alongside your own notes.

## Keep your library organized

Group notes into collections and use tags for topics that cross between them.
Browse your library as a list or a grid, filter by collection or tag, and
search when you know what you are looking for.

Pin a collection or tag to [Quick access](landing/docs/content/collections-tags.md#pin-a-collection-or-tag)
in the sidebar. Favorites, pinned notes, and Quick pins keep individual notes close.
The Home screen brings together recent notes, library shortcuts, and quick
capture for ideas you want to save before returning to your work.

## Work locally, back up to your Drive

On desktop, you can keep using NoteX without signing in. Connecting Google
adds automatic backups of your notes, organization, and attachments to your
own Drive. Each Google account has its own library.

Browser mode requires a Google account. Sign in with the same account to
continue with your backed-up library. Once the app and notes have been
downloaded, you can edit those notes offline; pending backups resume when
you reconnect and Google authorization is valid.

Let backups finish before switching devices. If local and cloud changes
conflict, NoteX lets you choose which version to keep.

Desktop exports are also available: save a full library as a `.notex` package
or share one note, including its attachments, as a `.notex-note` package.

Read the [Google Drive and browser guide](landing/docs/content/google-drive-web.md)
or the [import and export guide](landing/docs/content/import-export.md) for details.

## Connect an AI assistant

The desktop app can connect to compatible AI clients through its local MCP
integration. Ask your assistant to find information in your notes, summarize
references, create a structured note, [insert a diagram from a URL](Documentation/MCP_LOCAL_USER_GUIDE.md#insert-an-image),
or help organize your library.

The AI runs in the client you connect; NoteX does not include its own AI model.
You choose when to start or stop the connection in Profile.

See the [local MCP guide](Documentation/MCP_LOCAL_USER_GUIDE.md) for setup.

## Make it comfortable to use

NoteX includes light and dark themes, English and Portuguese interfaces, and
keyboard shortcuts for writing and navigating your library.

## Get started

1. [Download NoteX](https://notex.mapherez.com/download) for Windows x64 or
   macOS on Apple silicon, or [open NoteX Web](https://notex.mapherez.com/app/)
   and sign in with Google. Create your first note.
2. Add a collection or a few tags so you can find it again.
3. On desktop, sign in with Google in **Profile** if you want automatic Drive backups.

The [first-note guide](landing/docs/content/quickstart.md) walks through the
basics. Explore the [user documentation](Documentation/README.md) for more,
including [keyboard shortcuts](landing/docs/content/keyboard.md).

## Development

For setup, commands, architecture, and implementation plans, see the
[development guide](Documentation/Developer/DEVELOPMENT.md) and
[developer documentation](Documentation/Developer/README.md).
