<p align="center">
  <img src="src/assets/app-icon.svg" width="88" alt="Ostracon app icon" />
</p>

<h1 align="center">Ostracon</h1>

<p align="center">A local-first Markdown editor and viewer for the desktop.</p>

Ostracon pairs a fast CodeMirror editor with a live, fully rendered preview, a workspace sidebar and native file handling - and never phones home.

The product site lives at [ostracon-two.vercel.app](https://ostracon-two.vercel.app/).

<p align="center">
  <img src="docs/screenshot.png" alt="Ostracon editing field-notes.md with the editor and rendered preview side by side" width="960" />
</p>

## Features

**Writing**

- CodeMirror 6 editor with Markdown syntax highlighting and line wrapping
- Live GitHub-Flavored Markdown preview: tables, task lists, strikethrough, autolinks
- Find & replace with match count, case / whole-word / regex toggles and replace-all
- Tabs with independent undo history, and quick open across the workspace

**Reading**

- TeX math (KaTeX), Mermaid diagrams, color swatches next to hex values
- Local images rendered inline, heading anchors, clickable task checkboxes
- Editor / Split / Preview layouts

**Workspace**

- Open a folder and browse a lazy file tree
- Create, rename, delete and reveal files from the sidebar
- Open a document in its own window with Ctrl+Click

**Desktop**

- Custom frameless titlebar with native window controls
- Auto-reload on external changes, unsaved-changes protection, window state memory
- Export to standalone HTML, or print / save as PDF
- Theme choices (System, Light, Ocean, Dark; Light by default) and a choice of editor fonts
- Fully offline: no telemetry, no cloud, no accounts

## Keyboard shortcuts

On macOS, use Cmd where Ctrl is listed.

| Shortcut | Action |
| --- | --- |
| Ctrl+O | Open file |
| Ctrl+S | Save |
| Ctrl+P | Quick open |
| Ctrl+F | Find |
| Ctrl+H | Find and replace |
| Ctrl+T | New tab |
| Ctrl+W | Close tab |
| Ctrl+Click | Open file in a new window |

## Development

Requirements: Bun, Rust and the Tauri prerequisites for your platform.

```bash
bun install
bun run tauri dev
```

## Build

```bash
bun run tauri build
```

Installers are written to `src-tauri/target/release/bundle/`.

| Platform | Bundles |
| --- | --- |
| Windows | `.msi` and NSIS `.exe` |
| macOS | `.app` and `.dmg` (`--target universal-apple-darwin` for one binary on both architectures) |
| Linux | `.deb` and `.AppImage` (needs `libwebkit2gtk-4.1-dev`) |

macOS keeps its native traffic lights over the app's titlebar via `src-tauri/tauri.macos.conf.json`. The "Build installers" workflow (`.github/workflows/release.yml`) builds Windows and Linux on GitHub Actions; pushing a `v*` tag also opens a draft release. Bundles are unsigned, so the OS may ask for confirmation on first launch.

## Tests

```bash
bun run test
```

## Stack

Tauri 2 (Rust) · TypeScript · Vite · CodeMirror 6 · marked · DOMPurify · KaTeX · Mermaid
