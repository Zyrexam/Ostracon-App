# Ostracon

A fast, local-first desktop Markdown viewer and editor.

## Features

- CodeMirror 6 editor with live GitHub-Flavored Markdown preview
- Tabs, quick open (`Ctrl+P`), find & replace (`Ctrl+F` / `Ctrl+H`)
- Workspace sidebar: open a folder, browse the tree, create, rename, delete and reveal files
- TeX math (KaTeX), Mermaid diagrams, color swatches, local images, clickable task lists
- Export to standalone HTML, or print / save as PDF
- Open a document in its own window with `Ctrl+Click`
- Light, Ocean and Dark themes, plus a choice of editor fonts
- Auto-reload when the file changes on disk, unsaved-changes protection, window state persistence
- No telemetry, no cloud, works offline

## Development

```bash
bun install
bun run tauri dev
```

## Build

```bash
bun run tauri build
```

The installer is written under `src-tauri/target/release/bundle/`.

## Tests

```bash
bun run test
```

See [SPEC.md](SPEC.md) for the product spec.
