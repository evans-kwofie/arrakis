# Arrakis

Arrakis is an EPUB-first desktop reader for macOS and Windows. It is currently an early product build: the library, local import, dimensional shelf, book rendering, table of contents, pagination, and reading-progress persistence are functional.

## Run locally

```sh
npm install
npm run tauri dev
```

For browser-only interface work, use `npm run dev`.

## Verify

```sh
npm run check
npm run build
cargo check --manifest-path src-tauri/Cargo.toml
```

## Desktop installers

Every push to `main` builds two installers in GitHub Actions:

- `Arrakis-Windows-x64` contains a 64-bit Windows `*-setup.exe`.
- `Arrakis-macOS-universal` contains a `.dmg` for both Apple Silicon and Intel Macs.

Open the latest **Build desktop installers** run and download the appropriate
artifact. The extracted installer can be sent directly to testers; they do not
need developer tools installed.

## Architecture

- Tauri 2 desktop shell
- React, TypeScript, and Vite interface
- Foliate.js book parsing and rendering
- IndexedDB for the local library, covers, and reading position

Books remain local. Reader content runs under a restrictive content security policy that blocks scripts and remote resources embedded in books.

## Current scope

EPUB is the primary format. Reading themes, typography, page layout, highlights, and notes are functional. PDF is planned as a separate rendering path.
