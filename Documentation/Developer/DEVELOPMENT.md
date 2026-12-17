# NoteX Development

This guide contains the development and repository details previously kept in
the main README. For an overview of the app, see the [project README](../../README.md).

## Requirements

- Node.js 26 to match app CI, npm, and Git for the NoX MCP dependency.
- Rust 1.88+ and the Tauri prerequisites for your platform when working on desktop.

## Local development

Install dependencies:

```bash
npm install
```

Run this once from the repository root to install the frontend, backend, shared
contract, and landing workspaces. `package-lock.json` at the root is the only
lockfile; use `npm ci` from the root for a clean, reproducible install.

NoX MCP is installed from the published `nox-mcp.tgz` GitHub release asset.
The NoteX MCP contract is linked locally by npm workspaces, remains
in `packages/notex-mcp-contract` and is built by the NoteX build scripts.
The desktop crate uses the same GitHub repository through Cargo.

To update the TypeScript dependency, run this command in the repository root:

```bash
npm run update:nox-mcp
```

The updater discovers the latest GitHub release, updates only packages that
declare `@nox/mcp`, and runs one `npm install` at the root to update the canonical
lockfile. It never installs individual workspaces. `GITHUB_TOKEN` is optional
for authenticated GitHub API requests.

To update the Rust dependency, run from the repository root:

```bash
cargo update -p nox-mcp --manifest-path src-tauri/Cargo.toml
```

Run the browser frontend:

```bash
npm run dev
```

Run the Tauri desktop app:

```bash
npm run tauri:dev
```

For Google authentication and Drive configuration, follow
[Google OAuth and build configuration](GOOGLE_DRIVE_SETUP.md). Browser mode
requires a Google account; desktop can run without one.

### Tablet layout testing without Google login

To test the browser app over your local network, add this to `.env.local`:

```dotenv
VITE_DEV_AUTH_BYPASS=true
```

Restart `npm run dev`, then open the Vite **Network** URL reachable from the
tablet on the same network (for example, `http://192.168.1.122:5173`). No Google
Console change is needed for this mode.

The bypass opens a separate local IndexedDB library, `notex-dev-layouts`, with
the existing default note, tags, collections and local profile. It reuses the
normal app and editor. Changes remain in that browser at that origin; existing
notes are not overwritten on reload. An empty library is seeded with the normal
default data. Google login and Drive operations are unavailable in this mode,
and the remembered Google account and its library are left untouched.

The flag applies only to the Vite development server in the browser. Production
builds, `npm run preview`, and Tauri keep their normal authentication. Set it to
`false` (or remove it) and restart Vite to test the real Google flow again.

## Checks and builds

```bash
npm run typecheck
npm run check:styles
npm run build
npm test
```

Build the desktop app:

```bash
npm run tauri:build
```

Installers and updater bundles are generated under
`src-tauri/target/release/bundle/`.

Apple Silicon validation uses a separate macOS CI workflow and an explicit
`aarch64-apple-darwin` target. It produces an ad hoc signed app and DMG, without
publishing a release. See [macOS validation](MACOS_VALIDATION.md) for the local
build command, isolated validation identifier and required functional smoke test.

## GitHub Actions triggers

[CI](../../.github/workflows/ci.yml) runs for branch pushes, pull requests and
manual dispatches. A normal push runs the full checks, including changes to
documentation. A recognized version-only release request reuses the approval
for its source commit. See the [release process](../../DEVELOPMENT.md) and
`scripts/ci-policy.mjs` for the precise checks.

| Workflow                     | Trigger and purpose                                                                                                                                                                              |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Local MCP and Desktop CI     | Called by CI for Windows checks and builds. Can also run manually.                                                                                                                               |
| Validate macOS Apple Silicon | Called by CI for macOS checks and an isolated validation build. Can also run manually.                                                                                                           |
| Publish NoteX Landing Image  | Manual on `main`, or a push to `main` touching landing sources, the root npm manifests, landing Docker files, image check script or workflow. Changes to `landing/README.md` alone are excluded. |
| Publish NoteX Web Image      | Manual publication after source CI approval.                                                                                                                                                     |
| Publish MCP Backend Image    | Manual workflow with a source approval check. The separate remote backend CI is disabled.                                                                                                        |
| Release Tauri App            | A `v*` tag push or a manual run. Requires approval for the exact source before building and publishing installers.                                                                               |

The [website guide](../../landing/README.md) covers the separate landing build.
A successful publish makes an image available in GHCR. The host must pull and
start that image for changes to appear on the public site. The app bundles
`src/content/patch-notes.md` independently of the website.

## Architecture overview

- React 18, TypeScript, Vite, React Router, and Zustand.
- Tauri 2 desktop shell with SQLite via Rust `rusqlite` and local attachments.
- IndexedDB storage for browser libraries, including attachments and pending transfers.
- Google Drive backups using note JSON and attachments in the user's application-data area.
- SCSS with Sass maps, theme tokens, and Stylelint guardrails.
- Static marketing site and public documentation in `landing/`.

Desktop and browser share note models and transfer logic while using separate
storage adapters. Account libraries are isolated. The web host serves the app;
it does not store users' notes or Google tokens.

See the [architecture constraints](ARCHITECTURE_CONSTRAINTS.md),
[data model](DATA_MODEL.md), and
[Google Drive implementation plan](GOOGLE_DRIVE_WEB_IMPLEMENTATION_PLAN.md).

## Local MCP

Open Profile in the desktop app and select **Start MCP**. **Configure MCP**
provides the current Streamable HTTP URL and generic client configuration.

The server listens only on the local computer and remains available only while
NoteX is open and MCP is running. It operates on the active desktop library.
See the [local MCP guide](../MCP_LOCAL_USER_GUIDE.md) for setup and access details.

## Releases

Include `src/content/patch-notes.md` in the source commit before requesting
a release. Follow the [release process](../../DEVELOPMENT.md) for version
preparation and CI approval. The signed Tauri release
workflow is defined in `.github/workflows/release.yml`, with helper logic in
`.github/scripts/tauri-release.mjs`.

Windows x86_64 and macOS Apple Silicon build separately; one final publishing
job requires both to succeed. macOS is signed ad hoc without an Apple account
or notarization; updater signatures retain the existing Tauri key. See
[desktop releases](DESKTOP_RELEASE.md) for artefacts, secrets and the required
two-version update test. The credential-free macOS validation workflow remains
independent.

The in-app updater is configured through `src-tauri/tauri.conf.json` and checks
signed GitHub release artifacts. Browser deployment is documented separately in
[web deployment and release preparation](GOOGLE_DRIVE_WEB_DEPLOYMENT.md).

## Scripts

| Command                  | Purpose                                                                                 |
| ------------------------ | --------------------------------------------------------------------------------------- |
| `npm run dev`            | Start the Vite dev server.                                                              |
| `npm run tauri:dev`      | Start the Tauri desktop app in development mode.                                        |
| `npm run tauri:build`    | Build the desktop app.                                                                  |
| `npm run tauri:icon`     | Regenerate Tauri icons from `public/assets/notex-icon.svg`.                             |
| `npm run release:tauri`  | Run the Tauri release helper.                                                           |
| `npm run test:release`   | Test collection and publishing with fixtures and mocked GitHub calls.                   |
| `npm run version:set`    | Update the version in release manifests.                                                |
| `npm run update:nox-mcp` | Update NoX MCP to the latest release across its consumers and install once at the root. |
| `npm run build`          | Typecheck and build the frontend and web worker.                                        |
| `npm run preview`        | Preview the frontend build with Vite.                                                   |
| `npm run typecheck`      | Run TypeScript checks.                                                                  |
| `npm run check:styles`   | Run SCSS Stylelint and inline-style guardrails.                                         |
| `npm test`               | Build the MCP contract and run Vitest.                                                  |

## Project structure

- `src/`: React app, stores, storage adapters, services, and UI.
- `src-tauri/`: desktop shell, SQLite commands, updater, and packaging.
- `packages/notex-mcp-contract/`: shared MCP schemas, tools, and generated manifest.
- `backend/`: preserved hosted MCP bridge for future remote access; not required by local MCP.
- `public/`: app assets.
- `landing/`: public marketing site and user documentation.
- `scripts/`: repository maintenance scripts.
- `Documentation/`: user guides and internal references under `Developer/`.
- `dist/`: generated frontend build output.

## Data and exports

Desktop libraries use SQLite and local files; browser libraries use IndexedDB.
Google Drive stores note JSON and attachments rather than a copy of the desktop database.

Desktop `.notex` packages contain a complete library and associated files. A full
import replaces the active library after confirmation. `.notex-note` packages
contain one note and its attachments. See the
[import and export guide](../../landing/docs/content/import-export.md).
