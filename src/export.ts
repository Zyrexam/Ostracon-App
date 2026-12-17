import { save } from "@tauri-apps/plugin-dialog";
import katexCss from "katex/dist/katex.min.css?inline";
import { readImageDataUrl, writeFile } from "./tauri";
import { basename, escapeHtml } from "./utils";

const EXPORT_CSS = `
body { margin: 0; background: #ffffff; color: #1f2328; }
.preview { max-width: 74ch; margin: 0 auto; padding: 40px 24px;
  font-family: Georgia, "Times New Roman", serif; font-size: 16px; line-height: 1.7; }
.preview h1, .preview h2, .preview h3, .preview h4 { font-family: "Segoe UI", system-ui, sans-serif; line-height: 1.25; margin: 1.6em 0 0.5em; }
.preview > :first-child { margin-top: 0; }
.preview h1 { font-size: 1.9em; } .preview h2 { font-size: 1.45em; } .preview h3 { font-size: 1.18em; }
.preview a { color: #0969da; }
.preview code, .preview pre { font-family: Consolas, "Courier New", monospace; font-size: 0.9em; }
.preview pre { background: #f6f8fa; border: 1px solid #e1e4e8; border-radius: 6px; padding: 14px 16px; overflow: auto; }
.preview :not(pre) > code { background: #f0f1f3; border-radius: 4px; padding: 0.15em 0.4em; }
.preview blockquote { margin: 1.2em 0; padding-left: 16px; border-left: 3px solid #d0d7de; color: #555; font-style: italic; }
.preview table { border-collapse: collapse; }
.preview th, .preview td { border: 1px solid #d0d7de; padding: 6px 12px; text-align: left; }
.preview img { max-width: 100%; }
.preview ul.contains-task-list { list-style: none; padding-left: 0.4em; }
.preview input[type="checkbox"] { margin-right: 0.5em; }
.preview .swatch { display: none; }
@media print { .preview { padding: 0; } }
`;

async function inlineLocalImages(html: string): Promise<string> {
  const root = document.createElement("div");
  root.innerHTML = html;
  for (const img of root.querySelectorAll<HTMLImageElement>("img")) {
    const src = img.getAttribute("src") ?? "";
    const match = /^(?:https?:\/\/asset\.localhost\/|asset:\/\/localhost\/)(.*)$/i.exec(src);
    if (!match) continue;
    try {
      img.setAttribute("src", await readImageDataUrl(decodeURIComponent(match[1].split(/[?#]/)[0])));
    } catch {
      // Keep the original src if the image file can no longer be read.
    }
  }
  return root.innerHTML;
}

export async function exportHtml(html: string, sourcePath: string | null): Promise<boolean> {
  const defaultPath = `${sourcePath ? sourcePath.replace(/\.[^.\\/]+$/, "") : "untitled"}.html`;
  const path = await save({ defaultPath, filters: [{ name: "HTML", extensions: ["html"] }] });
  if (!path) return false;

  const embedded = await inlineLocalImages(html);
  const title = escapeHtml(sourcePath ? basename(sourcePath) : "Untitled");
  const doc = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<style>
${katexCss}
${EXPORT_CSS}
</style>
</head>
<body>
<article class="preview">
${embedded}
</article>
</body>
</html>
`;
  await writeFile(path, doc);
  return true;
}

export function exportPdf(html: string) {
  let root = document.querySelector<HTMLElement>("#print-root");
  if (!root) {
    root = document.createElement("div");
    root.id = "print-root";
    document.body.appendChild(root);
  }
  root.innerHTML = html;
  window.print();
}
