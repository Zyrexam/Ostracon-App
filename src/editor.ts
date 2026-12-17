import { EditorView, basicSetup } from "codemirror";
import { markdown } from "@codemirror/lang-markdown";
import { EditorState } from "@codemirror/state";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { tags } from "@lezer/highlight";
import { SearchQuery, findNext, findPrevious, replaceAll, replaceNext, setSearchQuery } from "@codemirror/search";

export interface EditorHandle {
  view: EditorView;
  createState(doc: string): EditorState;
}

const cmTheme = EditorView.theme({
  "&": { backgroundColor: "transparent", color: "var(--ink)" },
  ".cm-content": { caretColor: "var(--accent)" },
  ".cm-cursor, .cm-dropCursor": { borderLeftColor: "var(--accent)" },
  ".cm-gutters": { backgroundColor: "transparent", color: "var(--cm-gutter)", border: "none" },
  ".cm-activeLine": { backgroundColor: "var(--cm-active-line)" },
  ".cm-activeLineGutter": { backgroundColor: "transparent", color: "var(--accent)" },
  "&.cm-focused .cm-selectionBackground, .cm-selectionBackground": { backgroundColor: "var(--cm-selection)" },
  ".cm-panels": { backgroundColor: "var(--surface)", color: "var(--ink)" },
  ".cm-searchMatch": { backgroundColor: "var(--cm-search-match)" },
  ".cm-searchMatch.cm-searchMatch-selected": { backgroundColor: "var(--cm-search-match-selected)" },
  ".cm-foldPlaceholder": { backgroundColor: "var(--button)", border: "none", color: "var(--muted)" },
});

const highlight = HighlightStyle.define([
  { tag: tags.heading, color: "var(--cm-heading)", fontWeight: "600" },
  { tag: tags.strong, color: "var(--cm-bold)", fontWeight: "700" },
  { tag: tags.emphasis, color: "var(--cm-italic)", fontStyle: "italic" },
  { tag: tags.link, color: "var(--cm-link)", textDecoration: "underline" },
  { tag: tags.url, color: "var(--cm-link)" },
  { tag: tags.monospace, color: "var(--cm-code)" },
  { tag: tags.quote, color: "var(--cm-quote)", fontStyle: "italic" },
  { tag: tags.list, color: "var(--cm-list)" },
  { tag: tags.strikethrough, textDecoration: "line-through" },
  { tag: tags.processingInstruction, color: "var(--cm-symbol)" },
]);

export function createEditor(parent: HTMLElement, initialDoc: string, onChange: () => void): EditorHandle {
  const extensions = [
    basicSetup,
    markdown(),
    cmTheme,
    syntaxHighlighting(highlight),
    EditorView.lineWrapping,
    EditorView.updateListener.of((update) => {
      // setState (tab switches, disk reloads) also reports docChanged; only
      // dispatched transactions are real edits.
      if (update.docChanged && update.transactions.length) onChange();
    }),
  ];

  const createState = (doc: string) => EditorState.create({ doc, extensions });
  const view = new EditorView({ parent, state: createState(initialDoc) });

  return { view, createState };
}

export function setupFindBar(view: EditorView) {
  const bar = document.querySelector<HTMLElement>("#findbar")!;
  const findInput = document.querySelector<HTMLInputElement>("#find-input")!;
  const replaceInput = document.querySelector<HTMLInputElement>("#replace-input")!;
  const countEl = document.querySelector<HTMLElement>("#find-count")!;
  const caseBtn = document.querySelector<HTMLButtonElement>("#find-case")!;
  const wordBtn = document.querySelector<HTMLButtonElement>("#find-word")!;
  const regexBtn = document.querySelector<HTMLButtonElement>("#find-regex")!;

  let caseSensitive = false;
  let wholeWord = false;
  let regexp = false;

  const query = () =>
    new SearchQuery({
      search: findInput.value,
      caseSensitive,
      wholeWord,
      regexp,
      replace: replaceInput.value,
    });

  function update() {
    view.dispatch({ effects: setSearchQuery.of(query()) });
    if (!findInput.value) {
      countEl.textContent = "";
      return;
    }
    let count = 0;
    try {
      const cursor = query().getCursor(view.state);
      while (!cursor.next().done) count += 1;
    } catch {
      count = 0;
    }
    countEl.textContent = count ? `${count} match${count === 1 ? "" : "es"}` : "No matches";
  }

  function open(focusReplace = false) {
    bar.hidden = false;
    update();
    const target = focusReplace ? replaceInput : findInput;
    target.focus();
    target.select();
  }

  function close() {
    bar.hidden = true;
    view.focus();
  }

  // Each tab has its own search state, so re-apply the bar's query after a
  // tab switch.
  function resync() {
    if (!bar.hidden) update();
  }

  function goNext() {
    if (!findInput.value) return;
    findNext(view);
    update();
  }

  function goPrevious() {
    if (!findInput.value) return;
    findPrevious(view);
    update();
  }

  function bindToggle(button: HTMLButtonElement, onChange: (value: boolean) => void) {
    let value = false;
    button.setAttribute("aria-pressed", "false");
    button.addEventListener("click", () => {
      value = !value;
      button.classList.toggle("active", value);
      button.setAttribute("aria-pressed", String(value));
      onChange(value);
      update();
    });
  }

  bindToggle(caseBtn, (value) => (caseSensitive = value));
  bindToggle(wordBtn, (value) => (wholeWord = value));
  bindToggle(regexBtn, (value) => (regexp = value));

  findInput.addEventListener("input", update);
  replaceInput.addEventListener("input", update);

  findInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      if (event.shiftKey) goPrevious();
      else goNext();
    } else if (event.key === "Escape") {
      event.preventDefault();
      close();
    }
  });

  replaceInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      if (!findInput.value) return;
      if (event.ctrlKey || event.metaKey) replaceAll(view);
      else replaceNext(view);
      update();
    } else if (event.key === "Escape") {
      event.preventDefault();
      close();
    }
  });

  document.querySelector("#find-next")!.addEventListener("click", goNext);
  document.querySelector("#find-prev")!.addEventListener("click", goPrevious);
  document.querySelector("#replace-btn")!.addEventListener("click", () => {
    if (!findInput.value) return;
    replaceNext(view);
    update();
  });
  document.querySelector("#replace-all-btn")!.addEventListener("click", () => {
    if (!findInput.value) return;
    replaceAll(view);
    update();
  });
  document.querySelector("#find-close")!.addEventListener("click", close);

  return { open, close, resync };
}
