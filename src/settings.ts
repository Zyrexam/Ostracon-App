import { showDialog } from "./dialogs";

export type ThemeMode = "system" | "light" | "ocean" | "dark";
export type EditorFont = "sf-mono" | "jetbrains-mono" | "inter";

export interface Settings {
  theme: ThemeMode;
  editorFont: EditorFont;
}

const KEY = "ostracon.settings";

export function loadSettings(): Settings {
  const settings: Settings = { theme: "system", editorFont: "jetbrains-mono" };
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Settings>;
    if (raw.theme === "light" || raw.theme === "ocean" || raw.theme === "dark" || raw.theme === "system") {
      settings.theme = raw.theme;
    }
    if (raw.editorFont === "sf-mono" || raw.editorFont === "jetbrains-mono" || raw.editorFont === "inter") {
      settings.editorFont = raw.editorFont;
    }
  } catch {
    // keep defaults
  }
  return settings;
}

export function saveSettings(settings: Settings) {
  localStorage.setItem(KEY, JSON.stringify(settings));
}

export function applySettings(settings: Settings) {
  const root = document.documentElement;
  if (settings.theme === "system") root.removeAttribute("data-theme");
  else root.dataset.theme = settings.theme;
  root.dataset.editorFont = settings.editorFont;
  window.dispatchEvent(new CustomEvent("ostracon:settings-changed"));
}

function section(labelText: string, control: HTMLElement): HTMLDivElement {
  const wrap = document.createElement("div");
  wrap.className = "settings-section";
  const label = document.createElement("div");
  label.className = "settings-label";
  label.textContent = labelText;
  wrap.append(label, control);
  return wrap;
}

function segmented<T extends string>(
  options: Array<{ value: T; label: string }>,
  current: T,
  onPick: (value: T) => void,
): HTMLDivElement {
  const wrap = document.createElement("div");
  wrap.className = "segmented segmented-wide";
  const buttons: HTMLButtonElement[] = [];
  for (const option of options) {
    const button = document.createElement("button");
    button.textContent = option.label;
    button.classList.toggle("active", option.value === current);
    button.addEventListener("click", () => {
      onPick(option.value);
      for (const other of buttons) other.classList.toggle("active", other === button);
    });
    buttons.push(button);
    wrap.appendChild(button);
  }
  return wrap;
}

export function openSettingsDialog() {
  const settings = loadSettings();
  const persist = () => {
    saveSettings(settings);
    applySettings(settings);
  };

  const body = document.createElement("div");
  body.className = "settings";
  body.append(
    section(
      "Theme",
      segmented<ThemeMode>(
        [
          { value: "system", label: "System" },
          { value: "light", label: "Light" },
          { value: "ocean", label: "Ocean" },
          { value: "dark", label: "Dark" },
        ],
        settings.theme,
        (value) => {
          settings.theme = value;
          persist();
        },
      ),
    ),
    section(
      "Font",
      segmented<EditorFont>(
        [
          { value: "sf-mono", label: "SF Mono" },
          { value: "jetbrains-mono", label: "JetBrains Mono" },
          { value: "inter", label: "Inter" },
        ],
        settings.editorFont,
        (value) => {
          settings.editorFont = value;
          persist();
        },
      ),
    ),
  );

  void showDialog({
    title: "Settings",
    body,
    buttons: [{ label: "Done", value: "done", kind: "primary" }],
  });
}
