import { walkFiles, type DirEntry } from "./tauri";
import { basename, dirname, fuzzyScore } from "./utils";

export interface QuickOpenOptions {
  onOpen: (path: string) => void;
  getWorkspaceRoot: () => string | null;
  getRecent: () => string[];
  focusEditor: () => void;
}

export function setupQuickOpen(options: QuickOpenOptions) {
  const overlay = document.querySelector<HTMLElement>("#palette")!;
  const input = document.querySelector<HTMLInputElement>("#palette-input")!;
  const list = document.querySelector<HTMLUListElement>("#palette-list")!;

  let items: DirEntry[] = [];
  let filtered: DirEntry[] = [];
  let index = 0;

  function close() {
    overlay.hidden = true;
    options.focusEditor();
  }

  async function open() {
    overlay.hidden = false;
    input.value = "";
    index = 0;
    list.innerHTML = "";
    input.focus();

    const root = options.getWorkspaceRoot();
    items = [];
    if (root) {
      try {
        items = await walkFiles(root);
      } catch {
        items = [];
      }
    }
    if (!items.length) {
      items = options.getRecent().map((path) => ({ name: basename(path), path, is_dir: false }));
    }
    filter();
  }

  function filter() {
    const query = input.value.trim();
    const scored = items
      .map((item) => ({ item, score: query ? fuzzyScore(query, item.path) : 1 }))
      .filter((entry) => entry.score >= 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 100);
    filtered = scored.map((entry) => entry.item);
    if (index >= filtered.length) index = Math.max(0, filtered.length - 1);
    renderList();
  }

  function renderList() {
    list.innerHTML = "";
    if (!filtered.length) {
      const li = document.createElement("li");
      li.className = "palette-empty";
      li.textContent = items.length ? "No matching files" : "No files to search yet";
      list.appendChild(li);
      return;
    }
    filtered.forEach((item, i) => {
      const li = document.createElement("li");
      li.className = `palette-item${i === index ? " selected" : ""}`;
      const name = document.createElement("span");
      name.className = "palette-name";
      name.textContent = item.name;
      const dir = document.createElement("span");
      dir.className = "palette-dir";
      dir.textContent = dirname(item.path);
      li.append(name, dir);
      li.addEventListener("mousedown", (event) => {
        event.preventDefault();
        choose(i);
      });
      list.appendChild(li);
    });
    list.querySelector(".palette-item.selected")?.scrollIntoView({ block: "nearest" });
  }

  function choose(i: number) {
    const item = filtered[i];
    if (!item) return;
    close();
    options.onOpen(item.path);
  }

  input.addEventListener("input", () => {
    index = 0;
    filter();
  });

  input.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      close();
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      index = Math.min(index + 1, filtered.length - 1);
      renderList();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      index = Math.max(index - 1, 0);
      renderList();
    } else if (event.key === "Enter") {
      event.preventDefault();
      choose(index);
    }
  });

  overlay.addEventListener("mousedown", (event) => {
    if (event.target === overlay) close();
  });

  return { open, close };
}
