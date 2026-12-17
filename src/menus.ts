export interface MenuActionItem {
  label: string;
  icon?: string;
  action?: () => void;
  disabled?: boolean;
  separator?: false;
}

export interface MenuSeparator {
  separator: true;
}

export type MenuItem = MenuActionItem | MenuSeparator;

let currentMenu: HTMLElement | null = null;
let currentCleanup: (() => void) | null = null;

function closeMenu() {
  currentMenu?.remove();
  currentMenu = null;
  currentCleanup?.();
  currentCleanup = null;
}

export function openMenu(items: MenuItem[], position: { x: number; y: number }) {
  closeMenu();

  const menu = document.createElement("div");
  menu.className = "menu";
  menu.setAttribute("role", "menu");

  for (const item of items) {
    if (item.separator) {
      const sep = document.createElement("div");
      sep.className = "menu-sep";
      menu.appendChild(sep);
      continue;
    }
    const button = document.createElement("button");
    button.className = "menu-item";
    button.setAttribute("role", "menuitem");
    button.disabled = !!item.disabled;
    if (item.icon) {
      const icon = document.createElement("i");
      icon.className = item.icon;
      icon.setAttribute("aria-hidden", "true");
      button.appendChild(icon);
    }
    const label = document.createElement("span");
    label.textContent = item.label;
    button.appendChild(label);
    button.addEventListener("click", () => {
      closeMenu();
      item.action?.();
    });
    menu.appendChild(button);
  }

  menu.style.left = `${position.x}px`;
  menu.style.top = `${position.y}px`;
  document.body.appendChild(menu);
  currentMenu = menu;

  const rect = menu.getBoundingClientRect();
  if (rect.right > window.innerWidth - 8) menu.style.left = `${window.innerWidth - rect.width - 8}px`;
  if (rect.bottom > window.innerHeight - 8) menu.style.top = `${window.innerHeight - rect.height - 8}px`;

  const onPointerDown = (event: MouseEvent) => {
    if (menu.contains(event.target as Node)) return;
    closeMenu();
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape") closeMenu();
  };

  currentCleanup = () => {
    document.removeEventListener("mousedown", onPointerDown, true);
    document.removeEventListener("keydown", onKeyDown, true);
  };

  window.setTimeout(() => {
    // The menu may have been closed before the listeners were attached.
    if (currentMenu !== menu) return;
    document.addEventListener("mousedown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown, true);
  });
}

export function openMenuAt(anchor: HTMLElement, items: MenuItem[]) {
  const rect = anchor.getBoundingClientRect();
  openMenu(items, { x: rect.left, y: rect.bottom + 4 });
}
