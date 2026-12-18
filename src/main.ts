import "@fontsource/ibm-plex-sans/400.css";
import "@fontsource/ibm-plex-sans/500.css";
import "@fontsource/ibm-plex-sans/600.css";
import "@fontsource/ibm-plex-serif/400.css";
import "@fontsource/ibm-plex-serif/400-italic.css";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/500.css";
import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/500.css";
import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@phosphor-icons/web/regular/style.css";
import "katex/dist/katex.min.css";
import "./style.css";

import appMarkUrl from "./assets/app-icon.svg";
import { openUrl } from "@tauri-apps/plugin-opener";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { getCurrentWindow } from "@tauri-apps/api/window";
import type { EditorState } from "@codemirror/state";
import { createEditor, setupFindBar } from "./editor";
import { renderMarkdown } from "./render";
import { setupSidebar } from "./sidebar";
import { setupQuickOpen } from "./quick-open";
import { applySettings, loadSettings, openSettingsDialog } from "./settings";
import { exportHtml, exportPdf } from "./export";
import { fileMtime, openDocumentWindow, pickOpenFile, pickSaveFile, readFile, writeFile } from "./tauri";
import { confirmAction } from "./dialogs";
import { openMenuAt, type MenuItem } from "./menus";
import { basename, toggleTaskAt } from "./utils";

const isMac = navigator.userAgent.includes("Mac");
if (isMac) document.documentElement.classList.add("is-macos");
const MOD = isMac ? "Cmd" : "Ctrl";

const WELCOME = `# Welcome to Ostracon

A local-first Markdown viewer and editor.

- Open a file with **${MOD}+O**, or drag one into the window
- Open a folder in the sidebar to browse a workspace
- Quick open with **${MOD}+P**, save with **${MOD}+S**
- Toggle find & replace with **${MOD}+F** / **${MOD}+H**

## GitHub Flavored Markdown

| Feature | Supported |
| ------- | --------- |
| Tables  | yes       |
| Task lists | yes    |

- [x] Split editor / preview
- [ ] Write something here

> Everything stays on your machine. No telemetry, no cloud.
`;

interface Tab {
  id: number;
  path: string | null;
  content: string;
  dirty: boolean;
  state: EditorState;
  mtime: number | null;
  eol: "\n" | "\r\n";
}

const $ = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;

const appWindow = getCurrentWindow();
const isMainWindow = appWindow.label === "main";

const editorEl = $<HTMLDivElement>("#editor");
const previewContent = $<HTMLDivElement>("#preview-content");
const fileNameEl = $<HTMLSpanElement>("#file-name");
const dirtyEl = $<HTMLSpanElement>("#dirty");
const statusEl = $<HTMLElement>("#status");
const statusMessageEl = $<HTMLElement>("#status-message");
const sidebarEl = $<HTMLElement>("#sidebar");
const sidebarToggle = $<HTMLButtonElement>("#sidebar-toggle");
const panesEl = $<HTMLDivElement>("#panes");
const tabbarEl = $<HTMLDivElement>("#tabbar");

applySettings(loadSettings());
$<HTMLImageElement>("#app-mark").src = appMarkUrl;

let tabs: Tab[] = [];
let activeId = 0;
let nextId = 1;
let allowClose = false;
let renderTimer: number | undefined;
let statusTimer: number | undefined;
let lastTitle = "";
const opening = new Set<string>();

function flashStatus(message: string, isError = false) {
  statusMessageEl.textContent = message;
  statusMessageEl.classList.toggle("error", isError);
  window.clearTimeout(statusTimer);
  statusTimer = window.setTimeout(() => {
    statusMessageEl.textContent = "";
  }, 4000);
}

const ZOOM_KEY = "ostracon.zoom";
const ZOOM_MIN = 0.5;
const ZOOM_MAX = 2;
const ZOOM_STEP = 0.1;

function loadZoom(): number {
  const raw = Number(localStorage.getItem(ZOOM_KEY));
  return Number.isFinite(raw) && raw >= ZOOM_MIN && raw <= ZOOM_MAX ? raw : 0.9;
}

let zoomLevel = loadZoom();

function applyZoom(next: number) {
  zoomLevel = Math.round(Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, next)) * 10) / 10;
  localStorage.setItem(ZOOM_KEY, String(zoomLevel));
  void getCurrentWebview().setZoom(zoomLevel);
  flashStatus(`Zoom ${Math.round(zoomLevel * 100)}%`);
}

void getCurrentWebview().setZoom(zoomLevel);

const RECENT_KEY = "ostracon.recent";

function recentFiles(): string[] {
  try {
    return JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]") as string[];
  } catch {
    return [];
  }
}

function pushRecent(path: string) {
  const list = [path, ...recentFiles().filter((p) => p !== path)].slice(0, 10);
  localStorage.setItem(RECENT_KEY, JSON.stringify(list));
}

const OPEN_TABS_KEY = "ostracon.openTabs";

function savedOpenTabs(): string[] {
  try {
    return JSON.parse(localStorage.getItem(OPEN_TABS_KEY) ?? "[]") as string[];
  } catch {
    return [];
  }
}

function persistOpenTabs() {
  if (!isMainWindow) return;
  localStorage.setItem(OPEN_TABS_KEY, JSON.stringify(tabs.filter((tab) => tab.path).map((tab) => tab.path)));
}

const editor = createEditor(editorEl, WELCOME, () => {
  const tab = activeTab();
  if (!tab) return;
  tab.content = editor.view.state.doc.toString();
  tab.dirty = true;
  updateTabDirty(tab);
  updateStatus();
  updateTitle();
  scheduleRender();
});
const view = editor.view;
const findBar = setupFindBar(view);

const firstTab: Tab = { id: nextId++, path: null, content: WELCOME, dirty: false, state: view.state, mtime: null, eol: "\n" };
tabs = [firstTab];
activeId = firstTab.id;

function activeTab(): Tab {
  return tabs.find((tab) => tab.id === activeId) ?? tabs[0];
}

function tabLabel(tab: Tab): string {
  return tab.path ? basename(tab.path) : "Untitled";
}

function createTab(content: string, path: string | null, eol: "\n" | "\r\n" = "\n"): Tab {
  const tab: Tab = { id: nextId++, path, content, dirty: false, state: editor.createState(content), mtime: null, eol };
  tabs.push(tab);
  return tab;
}

function showTab(id: number) {
  if (id === activeId) return;
  const current = tabs.find((tab) => tab.id === activeId);
  if (current) current.state = view.state;
  activeId = id;
  view.setState(activeTab().state);
  findBar.resync();
  renderTabBar();
  renderPreview();
  updateStatus();
  updateTitle();
  void refreshMtime();
}

async function openFile(path: string) {
  const existing = tabs.find((tab) => tab.path === path);
  if (existing) {
    showTab(existing.id);
    sidebar.selectInTree(path);
    return;
  }
  if (opening.has(path)) return;
  opening.add(path);
  try {
    const text = await readFile(path);
    // Re-check: another open may have finished while we were reading.
    const again = tabs.find((tab) => tab.path === path);
    if (again) {
      showTab(again.id);
      sidebar.selectInTree(path);
      return;
    }
    const tab = createTab(text, path, text.includes("\r\n") ? "\r\n" : "\n");
    showTab(tab.id);
    pushRecent(path);
    sidebar.selectInTree(path);
  } catch (error) {
    console.error(error);
    flashStatus("Could not open that file.", true);
  } finally {
    opening.delete(path);
  }
}

async function pickAndOpen() {
  const picked = await pickOpenFile();
  if (picked) await openFile(picked);
}

async function saveActive(): Promise<boolean> {
  const tab = activeTab();
  let path = tab.path;
  if (!path) {
    path = await pickSaveFile("untitled.md", "Markdown", ["md", "markdown", "mdx", "txt"]);
    if (!path) return false;
  }
  try {
    const output = tab.eol === "\r\n" ? tab.content.replace(/\r?\n/g, "\r\n") : tab.content;
    await writeFile(path, output);
    tab.path = path;
    tab.dirty = false;
    pushRecent(path);
    renderTabBar();
    updateTitle();
    sidebar.selectInTree(path);
    tab.mtime = await fileMtime(path);
    flashStatus("Saved");
    return true;
  } catch (error) {
    console.error(error);
    flashStatus("Could not save that file.", true);
    return false;
  }
}

async function saveAllDirty(): Promise<boolean> {
  for (const tab of tabs.filter((t) => t.dirty)) {
    showTab(tab.id);
    if (!(await saveActive())) return false;
  }
  return true;
}

async function closeTab(id: number, confirm = true) {
  const tab = tabs.find((t) => t.id === id);
  if (!tab) return;

  if (confirm && tab.dirty) {
    const choice = await confirmAction("Close tab?", `${tabLabel(tab)} has unsaved changes.`, [
      { label: "Cancel", value: "cancel" },
      { label: "Discard changes", value: "discard", kind: "danger" },
    ]);
    if (choice !== "discard") return;
  }

  const wasActive = activeId === id;
  const index = tabs.findIndex((t) => t.id === id);
  tabs.splice(index, 1);
  if (!tabs.length) {
    createTab("", null);
  }
  if (wasActive) {
    const next = tabs[Math.min(index, tabs.length - 1)];
    activeId = next.id;
    view.setState(next.state);
    findBar.resync();
  }
  renderTabBar();
  renderPreview();
  updateStatus();
  updateTitle();
  if (wasActive) void refreshMtime();
}

function newUntitledTab() {
  const tab = createTab("", null);
  showTab(tab.id);
}

function renderTabBar() {
  tabbarEl.innerHTML = "";
  for (const tab of tabs) {
    const el = document.createElement("div");
    el.className = `tab${tab.id === activeId ? " active" : ""}`;
    el.dataset.tabId = String(tab.id);
    el.title = tab.path ?? "Untitled";
    el.setAttribute("role", "tab");
    el.setAttribute("aria-selected", String(tab.id === activeId));

    const name = document.createElement("span");
    name.className = "tab-name";
    name.textContent = tabLabel(tab);

    const dirty = document.createElement("span");
    dirty.className = "tab-dirty";
    dirty.textContent = "●";
    dirty.hidden = !tab.dirty;

    const close = document.createElement("button");
    close.className = "tab-close";
    close.setAttribute("aria-label", `Close ${tabLabel(tab)}`);
    close.innerHTML = `<i class="ph ph-x" aria-hidden="true"></i>`;
    close.addEventListener("click", (event) => {
      event.stopPropagation();
      void closeTab(tab.id);
    });

    el.append(name, dirty, close);
    el.addEventListener("click", (event) => {
      if ((event.ctrlKey || event.metaKey) && tab.path) void openDocumentWindow(tab.path);
      else showTab(tab.id);
    });
    el.addEventListener("auxclick", (event) => {
      if (event.button === 1) {
        event.preventDefault();
        void closeTab(tab.id);
      }
    });
    tabbarEl.appendChild(el);
  }

  const add = document.createElement("button");
  add.className = "tab-add icon-btn";
  add.title = "New tab";
  add.setAttribute("aria-label", "New tab");
  add.innerHTML = `<i class="ph ph-plus" aria-hidden="true"></i>`;
  add.addEventListener("click", newUntitledTab);
  tabbarEl.appendChild(add);

  persistOpenTabs();
}

function updateTabDirty(tab: Tab) {
  const el = tabbarEl.querySelector<HTMLElement>(`[data-tab-id="${tab.id}"] .tab-dirty`);
  if (el) el.hidden = !tab.dirty;
}

function updateTitle() {
  const tab = activeTab();
  const name = tab ? tabLabel(tab) : "Untitled";
  fileNameEl.textContent = name;
  dirtyEl.hidden = !tab?.dirty;
  const title = `${tab?.dirty ? "● " : ""}${name} - Ostracon`;
  if (title !== lastTitle) {
    lastTitle = title;
    void appWindow.setTitle(title);
  }
}

function updateStatus() {
  const content = activeTab()?.content ?? "";
  const words = content.trim().split(/\s+/).filter(Boolean).length;
  const lines = content.split("\n").length;
  statusEl.textContent = `${words} words · ${content.length} characters · ${lines} lines`;
}

function renderPreview() {
  const tab = activeTab();
  if (tab) renderMarkdown(previewContent, tab.content, tab.path);
}

function scheduleRender() {
  window.clearTimeout(renderTimer);
  renderTimer = window.setTimeout(renderPreview, 120);
}

async function refreshMtime() {
  const tab = activeTab();
  tab.mtime = tab.path ? await fileMtime(tab.path) : null;
}

async function checkDisk() {
  const tab = activeTab();
  if (!tab?.path || document.hidden) return;
  const mtime = await fileMtime(tab.path);
  if (mtime === null) return;
  if (tab.mtime === null) {
    tab.mtime = mtime;
    return;
  }
  if (mtime === tab.mtime) return;
  tab.mtime = mtime;
  if (tab.dirty) {
    flashStatus("File changed on disk. Save to overwrite it.", true);
    return;
  }
  try {
    const text = await readFile(tab.path);
    // A keystroke may have landed while reading.
    if (tab.dirty) return;
    tab.content = text;
    tab.state = editor.createState(text);
    if (tab.id === activeId) {
      view.setState(tab.state);
      findBar.resync();
      renderPreview();
      updateStatus();
    }
    flashStatus("Reloaded from disk");
  } catch {
    // The file may have been deleted; keep the tab as it is.
  }
}

const sidebar = setupSidebar({
  onOpenFile: (path, newWindow) => {
    if (newWindow) void openDocumentWindow(path);
    else void openFile(path);
  },
  onPathRenamed: (from, to) => {
    for (const tab of tabs) {
      if (tab.path === from) tab.path = to;
      else if (tab.path && (tab.path.startsWith(`${from}\\`) || tab.path.startsWith(`${from}/`))) {
        tab.path = to + tab.path.slice(from.length);
      }
    }
    renderTabBar();
    updateTitle();
  },
  onPathDeleted: (path) => {
    for (const tab of [...tabs]) {
      if (tab.path === path || (tab.path && (tab.path.startsWith(`${path}\\`) || tab.path.startsWith(`${path}/`)))) {
        void closeTab(tab.id, true);
      }
    }
  },
  flashStatus,
});

const quickOpen = setupQuickOpen({
  onOpen: (path) => void openFile(path),
  getWorkspaceRoot: () => sidebar.getWorkspaceRoot(),
  getRecent: recentFiles,
  focusEditor: () => view.focus(),
});

/* ---------- wiring ---------- */

$("#open-btn").addEventListener("click", () => void pickAndOpen());
$("#save-btn").addEventListener("click", () => void saveActive());

sidebarToggle.addEventListener("click", () => {
  const hidden = sidebarEl.classList.toggle("hidden");
  sidebarToggle.setAttribute("aria-pressed", String(!hidden));
});

const modeButtons = Array.from(document.querySelectorAll<HTMLButtonElement>(".segmented button"));
for (const button of modeButtons) {
  button.addEventListener("click", () => {
    for (const other of modeButtons) other.classList.toggle("active", other === button);
    panesEl.dataset.mode = button.dataset.mode;
    if (button.dataset.mode !== "preview") {
      requestAnimationFrame(() => view.requestMeasure());
    }
  });
}

$("#more-btn").addEventListener("click", (event) => {
  const recent = recentFiles();
  const items: MenuItem[] = [
    { label: "Settings…", icon: "ph ph-gear", action: openSettingsDialog },
    { label: "Export HTML…", icon: "ph ph-file-html", action: () => void doExportHtml() },
    { label: "Print / Save as PDF…", icon: "ph ph-printer", action: () => exportPdf(previewContent.innerHTML) },
  ];
  if (recent.length) {
    items.push({ separator: true });
    for (const path of recent.slice(0, 5)) {
      items.push({ label: basename(path), icon: "ph ph-clock-counter-clockwise", action: () => void openFile(path) });
    }
  }
  openMenuAt(event.currentTarget as HTMLElement, items);
});

async function doExportHtml() {
  try {
    if (await exportHtml(previewContent.innerHTML, activeTab().path)) flashStatus("Exported HTML");
  } catch (error) {
    console.error(error);
    flashStatus("Could not export.", true);
  }
}

previewContent.addEventListener("click", (event) => {
  const anchor = (event.target as HTMLElement).closest("a");
  if (!anchor) return;
  event.preventDefault();
  const href = anchor.getAttribute("href") ?? "";
  if (/^https?:\/\//.test(href)) {
    void openUrl(href);
  } else if (href.startsWith("#")) {
    document.getElementById(href.slice(1))?.scrollIntoView({ block: "start" });
  } else {
    flashStatus("Local links aren't supported yet.");
  }
});

previewContent.addEventListener("change", (event) => {
  const input = event.target;
  if (!(input instanceof HTMLInputElement) || input.type !== "checkbox") return;
  const boxes = Array.from(previewContent.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'));
  const index = boxes.indexOf(input);
  if (index < 0) return;
  const tab = activeTab();
  const next = toggleTaskAt(tab.content, index);
  if (next === tab.content) return;
  // Dispatch only the toggled character so the cursor stays put.
  let pos = 0;
  while (pos < tab.content.length && tab.content[pos] === next[pos]) pos += 1;
  tab.content = next;
  tab.dirty = true;
  view.dispatch({ changes: { from: pos, to: pos + 1, insert: next[pos] ?? "" } });
  updateTabDirty(tab);
  updateStatus();
  updateTitle();
  renderPreview();
});

$("#win-min").addEventListener("click", () => void appWindow.minimize());

const maxButton = $<HTMLButtonElement>("#win-max");
const maxIcon = maxButton.querySelector("i")!;

async function syncMaximizeState() {
  const maximized = await appWindow.isMaximized();
  maxIcon.className = maximized ? "ph ph-copy-simple" : "ph ph-square";
  maxButton.setAttribute("aria-label", maximized ? "Restore" : "Maximize");
  maxButton.title = maximized ? "Restore" : "Maximize";
}

maxButton.addEventListener("click", () => void appWindow.toggleMaximize());
void appWindow.onResized(() => void syncMaximizeState());
void syncMaximizeState();

$("#win-close").addEventListener("click", () => void appWindow.close());

document.querySelector(".titlebar")!.addEventListener("dblclick", (event) => {
  if ((event.target as HTMLElement).closest(".titlebar-controls")) return;
  void appWindow.toggleMaximize();
});

window.addEventListener(
  "keydown",
  (event) => {
    const mod = event.ctrlKey || event.metaKey;
    if (!mod) return;
    if (document.querySelector(".dialog-backdrop, .palette-backdrop:not([hidden])")) return;
    const key = event.key.toLowerCase();
    if (key === "f") {
      event.preventDefault();
      event.stopPropagation();
      findBar.open();
    } else if (key === "h") {
      event.preventDefault();
      event.stopPropagation();
      findBar.open(true);
    } else if (key === "o") {
      event.preventDefault();
      void pickAndOpen();
    } else if (key === "s") {
      event.preventDefault();
      void saveActive();
    } else if (key === "p") {
      event.preventDefault();
      void quickOpen.open();
    } else if (key === "w") {
      event.preventDefault();
      void closeTab(activeId);
    } else if (key === "t") {
      event.preventDefault();
      newUntitledTab();
    } else if (key === "=" || key === "+") {
      event.preventDefault();
      applyZoom(zoomLevel + ZOOM_STEP);
    } else if (key === "-" || key === "_") {
      event.preventDefault();
      applyZoom(zoomLevel - ZOOM_STEP);
    } else if (key === "0") {
      event.preventDefault();
      applyZoom(1);
    }
  },
  true,
);

window.addEventListener("ostracon:settings-changed", () => {
  view.requestMeasure();
  renderPreview();
});

void getCurrentWebview().onDragDropEvent((event) => {
  if (event.payload.type === "drop" && event.payload.paths[0]) {
    void openFile(event.payload.paths[0]);
  }
});

void appWindow.onCloseRequested(async (event) => {
  if (allowClose) return;
  if (!tabs.some((tab) => tab.dirty)) return;
  event.preventDefault();
  const choice = await confirmAction("Close Ostracon?", "There are unsaved changes.", [
    { label: "Cancel", value: "cancel" },
    { label: "Discard", value: "discard", kind: "danger" },
    { label: "Save all", value: "save", kind: "primary" },
  ]);
  if (choice === "discard") {
    allowClose = true;
    await appWindow.close();
  } else if (choice === "save" && (await saveAllDirty())) {
    allowClose = true;
    await appWindow.close();
  }
});

window.setInterval(() => void checkDisk(), 2000);

async function boot() {
  renderTabBar();
  renderPreview();
  updateStatus();
  updateTitle();
  await sidebar.refresh();

  const requested = new URLSearchParams(location.search).get("file");
  if (requested) {
    await openFile(requested);
    const welcome = tabs.find((tab) => tab.path === null && !tab.dirty && tab.id !== activeId);
    if (welcome) await closeTab(welcome.id, false);
  } else if (isMainWindow) {
    for (const path of savedOpenTabs()) await openFile(path);
    const welcome = tabs.find((tab) => tab.path === null && !tab.dirty && tab.id !== activeId);
    if (welcome) await closeTab(welcome.id, false);
  }
}

void boot();
