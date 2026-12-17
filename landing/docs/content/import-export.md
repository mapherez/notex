# Import, export & backups

NoteX has two package formats: one for an entire workspace and one for a single note. Both include the files belonging to what you export.

## Choose the right package

The package import/export actions below are desktop features. For automatic
backups and access from the browser, see [Google Drive and browser mode](google-drive-web.md).

| Format        | Contains                                  | Use it for                                 |
| ------------- | ----------------------------------------- | ------------------------------------------ |
| `.notex`      | The workspace database and attached files | Full backups and moving a complete library |
| `.notex-note` | One note's data and attached files        | Sharing or importing a single note         |

Exporting creates a separate copy. It does not move or remove your working notes.

## Export your workspace

1. Open **Profile → Backups & transfers**.
2. Select **Export NoteX package**, then **Yes**.
3. When the package is ready, select **Choose download folder**.
4. Save the `.notex` package somewhere independent of the working library.

For important work, repeat this regularly and retain more than one dated backup. A copy on the same failing disk cannot protect against that disk failing.

## Restore a workspace

A full-workspace import **replaces the current local database and files folder**. To add just one note to your library, [import a single note](#import-one-note).

1. Check that the library you want to replace is open.
2. Go to **Profile → Backups & transfers → Import NoteX package or note**.
3. Select **Import .notex package**. Choose **Export current package** if you need a backup before proceeding.
4. When you are ready to replace the library, select **Import .notex package** in the confirmation dialog and choose the file.

## Export one note

Open a note and choose **Export note** to create a `.notex-note` package. It includes the note and its stored files, so you do not need to send attachments separately.

This format is a ZIP-based package containing `manifest.json`, `note.json`, and a `files` directory. You do not need to unpack it to import it into NoteX.

## Import one note

Go to **Profile → Backups & transfers → Import NoteX package or note**. Select **Import NoteX note** and choose the `.notex-note` package. NoteX adds it as a new note.

NoteX matches tags, the collection, and linked notes against the receiving library. If it skips any of these, review the list in the import result and add any missing relationships manually.

A single-note package is useful for transferring one note, but it does not replace a full backup of your library.

## Keep exports private when needed

Packages contain your content and attached files. Treat them as copies of your notes, and store or share them accordingly. Exporting is not an encryption step.
