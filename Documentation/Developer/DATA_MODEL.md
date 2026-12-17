# Data Model

The authoritative model definitions live in `src/core/models/models.ts`.

## Core Entities

- `Note` stores the note header, subtitle, tags, collection membership, favorite/pin/trash state, thumbnail variant, statistics, related links, and ordered block/file relations.
- `NoteBlock` stores an ordered block with an inline-formatted title, optional Tiptap JSON content and a plain text representation.
- `NoteFile` stores metadata for a copy in the desktop library's `files` folder or the browser's IndexedDB. Inline images reference their block through `blockId`. Documents attached to the whole note use a null `blockId`.
- `Tag` stores a name, optional color, Quick access pin state and an optional count for display.
- `Collection` stores a name, icon, optional color and Quick access pin state.
- `User` stores local account identity, including optional first name, handle, email, avatar URL, and last login.
- `UserSettings` stores theme, language, layout, startup page, MCP port, primary collection, favorite tags, pinned notes, quick pins, hidden note panels and the note export confirmation preference.

Keep this document high-level. Update `src/core/models/models.ts` first when the schema changes.

## Local Packages

Desktop `.notex` exports bundle the SQLite database and the library's `files` folder.
Importing a workspace replaces both. A `.notex-note` package contains a manifest,
one note and its files. Importing it adds a note to the existing library.
