import { open } from "@tauri-apps/plugin-dialog";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { createDir, createFile, deletePath, listDir, renamePath, type DirEntry } from "./tauri";
import { confirmAction, promptText } from "./dialogs";
import { openMenu, type MenuItem } from "./menus";
import { dirname, joinPath } from "./utils";

export interface SidebarOptions {
  onOpenFile: (path: string, newWindow: boolean) => void;
  onPathRenamed: (from: string, to: string) => void;
  onPathDeleted: (path: string) => void;
  flashStatus: (message: string, isError?: boolean) => void;
}

export interface SidebarHandle {
  refresh(): Promise<void>;
  openFolder(): Promise<void>;
  getWorkspaceRoot(): string | null;
  selectInTree(path: string | null): void;
}

const WORKSPACE_KEY = "ostracon.workspace";

export function setupSidebar(options: SidebarOptions): SidebarHandle {
  const treeEl = document.querySelector<HTMLElement>("#tree")!;
  const openFolderBtn = document.querySelector<HTMLButtonElement>("#open-folder-btn")!;
  const refreshBtn = document.querySelector<HTMLButtonElement>("#refresh-btn")!;

  let workspaceRoot: string | null = localStorage.getItem(WORKSPACE_KEY);
  const expanded = new Set<string>();
  let refreshGeneration = 0;

  function errorMessage(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
  }

  function emptyState(message: string, withButton = false) {
    treeEl.innerHTML = "";
    const wrap = document.createElement("div");
    wrap.className = "tree-empty";
    const p = document.createElement("p");
    p.textContent = message;
    wrap.appendChild(p);
    if (withButton) {
      const button = document.createElement("button");
      button.className = "btn";
      button.textContent = "Open folder";
      button.addEventListener("click", () => void openFolder());
      wrap.appendChild(button);
    }
    treeEl.appendChild(wrap);
  }

  async function openFolder() {
    const picked = await open({ directory: true, multiple: false });
    if (!picked) return;
    workspaceRoot = picked as string;
    localStorage.setItem(WORKSPACE_KEY, workspaceRoot);
    expanded.clear();
    await refresh();
  }

  async function refresh() {
    const generation = ++refreshGeneration;
    if (!workspaceRoot) {
      emptyState("Open a folder to browse your Markdown files.", true);
      return;
    }
    treeEl.innerHTML = "";
    try {
      const entries = await listDir(workspaceRoot);
      if (generation !== refreshGeneration) return;
      if (!entries.length) {
        emptyState("No Markdown files in this folder.");
        return;
      }
      const ul = document.createElement("ul");
      for (const entry of entries) {
        ul.appendChild(await createNode(entry));
        if (generation !== refreshGeneration) return;
      }
      treeEl.appendChild(ul);
    } catch (error) {
      console.error(error);
      emptyState("Could not read this folder. Open another one.", true);
    }
  }

  async function createNode(entry: DirEntry): Promise<HTMLLIElement> {
    const li = document.createElement("li");
    const row = document.createElement("button");
    row.type = "button";
    row.className = "tree-row";
    row.dataset.path = entry.path;
    row.title = entry.path;

    const icon = document.createElement("i");
    icon.setAttribute("aria-hidden", "true");
    const label = document.createElement("span");
    label.textContent = entry.name;

    if (entry.is_dir) {
      const isExpanded = expanded.has(entry.path);
      icon.className = isExpanded ? "ph ph-caret-down" : "ph ph-caret-right";
      row.append(icon, label);
      li.appendChild(row);

      const children = document.createElement("ul");
      children.className = "tree-children";
      children.hidden = !isExpanded;
      li.appendChild(children);

      row.addEventListener("click", () => {
        if (children.hidden) {
          expanded.add(entry.path);
          children.hidden = false;
          icon.className = "ph ph-caret-down";
          void loadChildren(entry, children);
        } else {
          expanded.delete(entry.path);
          children.hidden = true;
          icon.className = "ph ph-caret-right";
        }
      });

      if (isExpanded) await loadChildren(entry, children);
    } else {
      icon.className = "ph ph-file-md";
      row.append(icon, label);
      li.appendChild(row);
      row.addEventListener("click", (event) => {
        if (event.ctrlKey || event.metaKey) {
          options.onOpenFile(entry.path, true);
        } else {
          selectInTree(entry.path);
          options.onOpenFile(entry.path, false);
        }
      });
    }

    row.addEventListener("contextmenu", (event) => {
      event.preventDefault();
      openNodeMenu(event, entry);
    });

    return li;
  }

  async function loadChildren(entry: DirEntry, children: HTMLUListElement) {
    if (children.dataset.loaded || children.dataset.loading) return;
    children.dataset.loading = "1";
    try {
      const subs = await listDir(entry.path);
      for (const sub of subs) {
        children.appendChild(await createNode(sub));
      }
      if (!subs.length) {
        const note = document.createElement("li");
        note.className = "tree-note";
        note.textContent = "Empty";
        children.appendChild(note);
      }
      children.dataset.loaded = "1";
    } catch (error) {
      console.error(error);
      options.flashStatus("Could not read that folder.", true);
    } finally {
      delete children.dataset.loading;
    }
  }

  function selectInTree(path: string | null) {
    treeEl.querySelectorAll(".tree-row.selected").forEach((el) => el.classList.remove("selected"));
    if (!path) return;
    const row = treeEl.querySelector<HTMLElement>(`.tree-row[data-path="${CSS.escape(path)}"]`);
    row?.classList.add("selected");
    row?.scrollIntoView({ block: "nearest" });
  }

  function openNodeMenu(event: MouseEvent, entry: DirEntry) {
    const targetDir = entry.is_dir ? entry.path : dirname(entry.path);
    const items: MenuItem[] = [];
    if (entry.is_dir) {
      items.push(
        { label: "New file…", icon: "ph ph-file-plus", action: () => void newFile(targetDir) },
        { label: "New folder…", icon: "ph ph-folder-plus", action: () => void newFolder(targetDir) },
        { separator: true },
      );
    }
    items.push(
      { label: "Rename…", icon: "ph ph-pencil-simple", action: () => void renameNode(entry) },
      { label: "Delete", icon: "ph ph-trash", action: () => void deleteNode(entry) },
      { separator: true },
      { label: "Reveal in Explorer", icon: "ph ph-folder-open", action: () => void revealItemInDir(entry.path) },
    );
    openMenu(items, { x: event.clientX, y: event.clientY });
  }

  async function newFile(dir: string) {
    const name = await promptText("New file", "note.md", "File name");
    if (!name) return;
    try {
      await createFile(joinPath(dir, name));
      await refresh();
    } catch (error) {
      options.flashStatus(errorMessage(error), true);
    }
  }

  async function newFolder(dir: string) {
    const name = await promptText("New folder", "folder", "Folder name");
    if (!name) return;
    try {
      await createDir(joinPath(dir, name));
      await refresh();
    } catch (error) {
      options.flashStatus(errorMessage(error), true);
    }
  }

  async function renameNode(entry: DirEntry) {
    const name = await promptText("Rename", entry.name, "New name");
    if (!name || name === entry.name) return;
    const target = joinPath(dirname(entry.path), name);
    try {
      await renamePath(entry.path, target);
      options.onPathRenamed(entry.path, target);
      await refresh();
    } catch (error) {
      options.flashStatus(errorMessage(error), true);
    }
  }

  async function deleteNode(entry: DirEntry) {
    const choice = await confirmAction("Delete?", `"${entry.name}" will be permanently deleted.`, [
      { label: "Cancel", value: "cancel" },
      { label: "Delete", value: "delete", kind: "danger" },
    ]);
    if (choice !== "delete") return;
    try {
      await deletePath(entry.path);
      options.onPathDeleted(entry.path);
      await refresh();
    } catch (error) {
      options.flashStatus(errorMessage(error), true);
    }
  }

  openFolderBtn.addEventListener("click", () => void openFolder());
  refreshBtn.addEventListener("click", () => void refresh());

  treeEl.addEventListener("contextmenu", (event) => {
    if ((event.target as HTMLElement).closest(".tree-row")) return;
    event.preventDefault();
    const items: MenuItem[] = [
      { label: "Open folder…", icon: "ph ph-folder-open", action: () => void openFolder() },
    ];
    if (workspaceRoot) {
      items.push(
        { separator: true },
        { label: "New file…", icon: "ph ph-file-plus", action: () => void newFile(workspaceRoot!) },
        { label: "New folder…", icon: "ph ph-folder-plus", action: () => void newFolder(workspaceRoot!) },
        { separator: true },
        { label: "Refresh", icon: "ph ph-arrow-clockwise", action: () => void refresh() },
      );
    }
    openMenu(items, { x: event.clientX, y: event.clientY });
  });

  return {
    refresh,
    openFolder,
    getWorkspaceRoot: () => workspaceRoot,
    selectInTree,
  };
}
