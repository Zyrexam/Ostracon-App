import { marked } from "marked";
import DOMPurify from "dompurify";
import katex from "katex";
import { readImageDataUrl } from "./tauri";
import { dirname, joinPath } from "./utils";

let mermaidPromise: Promise<typeof import("mermaid")> | null = null;
let mermaidId = 0;

function currentThemeIsDark(): boolean {
  const attr = document.documentElement.dataset.theme;
  if (attr === "ocean") return true;
  if (attr === "light") return false;
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

async function getMermaid() {
  mermaidPromise ??= import("mermaid");
  return (await mermaidPromise).default;
}

export function renderMarkdown(container: HTMLElement, text: string, filePath: string | null) {
  container.innerHTML = DOMPurify.sanitize(marked.parse(stripFrontmatter(text)) as string);
  void resolveImages(container, filePath);
  addHeadingIds(container);
  renderMath(container);
  renderSwatches(container);
  prepareTasks(container);
  void renderMermaid(container);
}

function stripFrontmatter(text: string): string {
  return text.replace(/^---\r?\n(?:[\w-]+:.*\r?\n)+---\r?\n?/, "");
}

async function resolveImages(root: HTMLElement, filePath: string | null) {
  if (!filePath) return;
  const baseDir = dirname(filePath);
  for (const img of root.querySelectorAll<HTMLImageElement>("img")) {
    const src = img.getAttribute("src") ?? "";
    if (!src || /^(https?:|data:|blob:|asset:|file:)/i.test(src)) continue;
    const clean = decodeURI(src.split("#")[0].split("?")[0]);
    const absolute = /^[a-zA-Z]:[\\/]/.test(clean) || clean.startsWith("/") ? clean : joinPath(baseDir, clean.replace(/^\.\//, ""));
    try {
      img.src = await readImageDataUrl(absolute, filePath);
    } catch {
      // The image is outside what this document may read; keep the alt text.
    }
  }
}

function addHeadingIds(root: HTMLElement) {
  for (const heading of root.querySelectorAll<HTMLElement>("h1,h2,h3,h4,h5,h6")) {
    if (heading.id) continue;
    const slug = (heading.textContent ?? "")
      .toLowerCase()
      .trim()
      .replace(/[^\w\s-]/g, "")
      .replace(/\s+/g, "-");
    if (slug) heading.id = slug;
  }
}

function walkTextNodes(root: HTMLElement, skipSelector: string, visit: (node: Text) => void) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    const parent = node.parentElement;
    if (!parent || parent.closest(skipSelector)) continue;
    if (!node.nodeValue?.trim()) continue;
    nodes.push(node);
  }
  for (const node of nodes) visit(node);
}

const MATH_RE = /\$\$([\s\S]+?)\$\$|\$(?!\s)([^$\n]+?)(?<!\s)\$/g;

function renderMath(root: HTMLElement) {
  walkTextNodes(root, "code, pre, .katex, script, style", (node) => {
    const text = node.nodeValue ?? "";
    if (!text.includes("$")) return;
    MATH_RE.lastIndex = 0;
    if (!MATH_RE.test(text)) return;
    MATH_RE.lastIndex = 0;

    const frag = document.createDocumentFragment();
    let last = 0;
    let match: RegExpExecArray | null;
    while ((match = MATH_RE.exec(text))) {
      frag.append(text.slice(last, match.index));
      const span = document.createElement("span");
      const expression = match[1] ?? match[2] ?? "";
      try {
        span.innerHTML = katex.renderToString(expression, {
          throwOnError: false,
          displayMode: match[1] !== undefined,
        });
      } catch {
        span.textContent = match[0];
      }
      frag.append(span);
      last = match.index + match[0].length;
    }
    frag.append(text.slice(last));
    node.replaceWith(frag);
  });
}

const HEX_RE = /#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b/g;

function renderSwatches(root: HTMLElement) {
  walkTextNodes(root, "pre, .katex, script, style", (node) => {
    const text = node.nodeValue ?? "";
    HEX_RE.lastIndex = 0;
    if (!HEX_RE.test(text)) return;
    HEX_RE.lastIndex = 0;

    const frag = document.createDocumentFragment();
    let last = 0;
    let match: RegExpExecArray | null;
    while ((match = HEX_RE.exec(text))) {
      frag.append(text.slice(last, match.index));
      const swatch = document.createElement("span");
      swatch.className = "swatch";
      swatch.style.background = match[0];
      frag.append(swatch, match[0]);
      last = match.index + match[0].length;
    }
    frag.append(text.slice(last));
    node.replaceWith(frag);
  });
}

function prepareTasks(root: HTMLElement) {
  for (const input of root.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')) {
    input.disabled = false;
    input.closest("li")?.classList.add("task-item");
    input.closest("ul")?.classList.add("contains-task-list");
  }
}

async function renderMermaid(root: HTMLElement) {
  const blocks = Array.from(root.querySelectorAll<HTMLElement>("pre code.language-mermaid"));
  if (!blocks.length) return;

  const mermaid = await getMermaid();
  mermaid.initialize({
    startOnLoad: false,
    theme: currentThemeIsDark() ? "dark" : "neutral",
    securityLevel: "strict",
    fontFamily: '"IBM Plex Sans", system-ui, sans-serif',
  });

  for (const code of blocks) {
    const pre = code.closest("pre");
    if (!pre) continue;
    const source = code.textContent ?? "";
    const holder = document.createElement("div");
    holder.className = "mermaid";
    try {
      const { svg } = await mermaid.render(`mermaid-${++mermaidId}`, source);
      holder.innerHTML = DOMPurify.sanitize(svg, {
        USE_PROFILES: { svg: true, svgFilters: true },
        FORBID_TAGS: ["foreignObject", "script", "iframe", "image"],
      });
    } catch {
      holder.className = "mermaid mermaid-error";
      holder.textContent = source;
    }
    pre.replaceWith(holder);
  }
}
