# Ostracon — Spec

A fast, local-first desktop app for reading and writing Markdown: a viewer first, with editing built in for when you want it.

## Platform & Stack

- Desktop app for Windows, macOS and Linux
- Shell: Tauri 2 (Rust)
- Frontend: Vue 3 + Vite, state in Pinia
- Editor: CodeMirror 6
- Markdown: `marked` (GFM) + DOMPurify sanitizing, KaTeX for math, Mermaid for diagrams, Prism for code blocks
- Package manager: Bun
- Local-first: no telemetry, no cloud, works offline

## Layout

```
┌───────────┬──────────────────────┬──────────────────────┐
│ Sidebar   │ Editor               │ Preview              │
│ (files)   │ (CodeMirror 6)       │ (rendered markdown)  │
└───────────┴──────────────────────┴──────────────────────┘
```

Three modes: **Split** (editor + preview), **Focus** (editor only), **Preview only**. Toggle from the toolbar or a keyboard shortcut.

## Core Features (v1)

1. **Open & render Markdown**
   - Open single files via dialog or drag-and-drop
   - GitHub Flavored Markdown: tables, task lists, strikethrough, autolinks
   - Task list checkboxes toggle directly in the preview
   - Local images with relative or absolute paths
   - Live, debounced preview while typing

2. **Editor**
   - Markdown syntax highlighting, smart indentation, large-document performance
   - Find & replace with match count, case-sensitive / whole-word / regex toggles, replace-all (`Ctrl+F`, `Ctrl+H`)

3. **Workspace sidebar**
   - Open a folder, browse Markdown files in a lazy-loaded tree
   - Create, rename, delete and reveal files from a context menu

4. **Multi-document**
   - Tabs for open documents; `Ctrl+Click` a file opens it in a new window
   - An already-open file focuses its existing window instead of duplicating

5. **Quick open**
   - `Ctrl+P` fuzzy-find any file in the workspace

6. **Rich rendering**
   - TeX math: inline `$...$`, display `$$...$$`, common LaTeX environments
   - Mermaid diagrams themed to the active color scheme
   - Color swatches next to `#RGB` / `#RRGGBB` values

7. **Export**
   - Current document to standalone HTML or PDF

8. **Themes & settings**
   - Light/dark variants across several color schemes
   - Dedicated settings screen; choices persist

9. **Native integration**
   - System menu with accelerators, Open Recent
   - Auto-reload when the file changes on disk
   - Unsaved-changes protection
   - Window size/position persistence
   - Document stats: words, characters, lines, reading time

## Later (not v1)

- Cloud sync or sharing
- Plugin system
- Collaboration / multi-cursor
- Mobile

## Acceptance Criteria

- A `.md` file opens from the dialog, from drag-and-drop, and from the workspace tree, and renders correctly.
- A document with tables, task lists, math, Mermaid and a code block renders all of them in the preview.
- Editing a file externally updates the open view without losing unsaved edits in the editor.
- `Ctrl+F` finds and replaces text in the editor.
- HTML and PDF export of a sample document match the preview.
- The app runs fully offline with no network requests.
