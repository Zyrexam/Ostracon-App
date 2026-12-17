export interface DialogButton {
  label: string;
  value: string;
  kind?: "primary" | "danger";
}

export interface DialogResult {
  value: string;
  input: string;
}

export interface DialogOptions {
  title: string;
  body?: string | HTMLElement;
  input?: { value: string; placeholder?: string };
  buttons: DialogButton[];
}

export function showDialog(options: DialogOptions): Promise<DialogResult | null> {
  return new Promise((resolve) => {
    const backdrop = document.createElement("div");
    backdrop.className = "dialog-backdrop";

    const dialog = document.createElement("div");
    dialog.className = "dialog";
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-modal", "true");

    const title = document.createElement("h2");
    title.className = "dialog-title";
    title.textContent = options.title;
    dialog.appendChild(title);

    if (typeof options.body === "string") {
      const p = document.createElement("p");
      p.className = "dialog-body";
      p.textContent = options.body;
      dialog.appendChild(p);
    } else if (options.body) {
      dialog.appendChild(options.body);
    }

    let inputEl: HTMLInputElement | null = null;
    if (options.input) {
      inputEl = document.createElement("input");
      inputEl.className = "dialog-input";
      inputEl.value = options.input.value;
      if (options.input.placeholder) inputEl.placeholder = options.input.placeholder;
      dialog.appendChild(inputEl);
    }

    const actions = document.createElement("div");
    actions.className = "dialog-actions";

    const finish = (value: string | null) => {
      document.removeEventListener("keydown", onKey);
      backdrop.remove();
      resolve(value === null ? null : { value, input: inputEl?.value ?? "" });
    };

    for (const button of options.buttons) {
      const btn = document.createElement("button");
      btn.className = ["btn", button.kind === "primary" ? "btn-primary" : "", button.kind === "danger" ? "btn-danger" : ""]
        .filter(Boolean)
        .join(" ");
      btn.textContent = button.label;
      btn.addEventListener("click", () => finish(button.value));
      actions.appendChild(btn);
    }
    dialog.appendChild(actions);

    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        finish(null);
      }
    };
    document.addEventListener("keydown", onKey);

    inputEl?.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        finish("ok");
      }
    });

    backdrop.addEventListener("mousedown", (event) => {
      if (event.target === backdrop) finish(null);
    });

    backdrop.appendChild(dialog);
    document.body.appendChild(backdrop);

    if (inputEl) {
      inputEl.focus();
      inputEl.select();
    } else {
      actions.querySelector<HTMLButtonElement>("button")?.focus();
    }
  });
}

export async function promptText(title: string, initial = "", placeholder = ""): Promise<string | null> {
  const result = await showDialog({
    title,
    input: { value: initial, placeholder },
    buttons: [
      { label: "Cancel", value: "cancel" },
      { label: "OK", value: "ok", kind: "primary" },
    ],
  });
  if (!result || result.value !== "ok") return null;
  const value = result.input.trim();
  return value || null;
}

export async function confirmAction(
  title: string,
  body: string,
  buttons: DialogButton[] = [
    { label: "Cancel", value: "cancel" },
    { label: "OK", value: "ok", kind: "primary" },
  ],
): Promise<string | null> {
  const result = await showDialog({ title, body, buttons });
  return result?.value ?? null;
}
