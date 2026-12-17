# Local storage & privacy

The NoteX desktop app stores your library locally. It does not require an account to create, edit, organize, or export notes. Browser mode requires a Google account and stores each account's downloaded library in IndexedDB.

## Where your library lives

On desktop, NoteX saves your notes and their organization in a SQLite database. Imported images and attachments go in the library's `files` folder. Open **Profile → Database Management** to find **Current database**, **Local app data**, and **Files folder**. Each row has a button to open the corresponding folder.

In the browser, IndexedDB holds the downloaded notes and files for each account. Clearing site data can remove changes that have yet to reach Drive.

## Autosave

Edits are saved locally as you work. Autosave helps you continue where you left off, but it does not create an independent copy of your data elsewhere.

A disk failure or loss of the computer can also affect the local library. On desktop, use **Profile → Backups & transfers** to save an [exported backup](import-export.md) in a separate location.

## Importing from URLs

When you [extract text](extract-content.md) or [preview an image from a link](rich-content.md#images-and-attachments), NoteX contacts the source website. The request happens before you confirm an image preview. Cancelling leaves the image out of your library.

An AI client can also ask the desktop app to fetch an image through [local MCP](mcp-workflows.md#add-an-image). Review the address before approving a URL import. The source receives the request, including any query parameters in the URL.

## Database compatibility

NoteX migrates supported database versions without resetting your notes, creating a consistent backup before migration. Unsupported, invalid, or missing schema versions in an existing database produce an error instead of deleting data.

If you see a compatibility error, keep the database and files intact. Do not delete them to dismiss the message. See [troubleshooting](troubleshooting.md#database-compatibility-errors).

## Optional AI access

Local MCP is stopped when NoteX starts. Enabling it lets compatible local clients access the supported tools while NoteX and MCP are running.

The server listens on your computer's loopback address. It is not a public internet endpoint. It does not use an authentication token, so other local processes able to connect can use it while it is enabled.

An AI client may send the information it reads to its own online service. Local NoteX storage does not determine that client's data handling. Review the client and provider's settings before using sensitive notes.

## Google Drive and the website

Google sign-in is optional on desktop and required in the browser. Signing in
starts automatic backups. NoteX uploads note
JSON and attachments directly to the application's area of your personal
Google Drive. Account libraries remain separate. Browser notes are stored
locally and backed up to that same Drive area; the NoteX host does not store
the library. See [Google Drive and browser mode](google-drive-web.md).

Reading this documentation does not give the website access to your desktop library. Downloads, release checks, and an online AI client are separate from editing notes offline.

Read the full [Privacy Policy](../../privacy.html) for more information.
