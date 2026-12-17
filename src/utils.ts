export function basename(path: string): string {
  const match = /[^\\/]+$/.exec(path);
  return match ? match[0] : path;
}

export function dirname(path: string): string {
  const index = Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\"));
  if (index < 0) return path;
  if (index === 0) return path.slice(0, 1);
  return path.slice(0, index);
}

export function joinPath(dir: string, name: string): string {
  const sep = dir.includes("\\") ? "\\" : "/";
  return dir.endsWith(sep) ? `${dir}${name}` : `${dir}${sep}${name}`;
}

export function fuzzyScore(query: string, text: string): number {
  if (!query) return 1;
  const q = query.toLowerCase();
  const t = text.toLowerCase();
  let qi = 0;
  let score = 0;
  let streak = 0;
  for (let ti = 0; ti < t.length && qi < q.length; ti++) {
    if (t[ti] === q[qi]) {
      streak += 1;
      score += 1 + streak * 2 + (ti === 0 || /[\\/_\-. ]/.test(t[ti - 1]) ? 4 : 0);
      qi += 1;
    } else {
      streak = 0;
    }
  }
  return qi === q.length ? score : -1;
}

// Task items as the preview renders them: optional blockquote prefix, then a
// list marker, then the checkbox. Fenced code is skipped by the caller loop.
const TASK_LINE = /^(\s*(?:>\s*)*(?:[-*+]|\d+\.)\s+\[)( |x|X)(\])/;
const FENCE_LINE = /^\s*(?:>\s*)*(?:`{3,}|~{3,})/;

export function toggleTaskAt(text: string, index: number): string {
  let seen = 0;
  let inFence = false;
  const lines = text.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (FENCE_LINE.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    const match = TASK_LINE.exec(line);
    if (!match) continue;
    if (seen === index) {
      const checked = match[2].toLowerCase() === "x";
      lines[i] = line.replace(TASK_LINE, (_m, pre: string, _mark: string, post: string) => `${pre}${checked ? " " : "x"}${post}`);
      return lines.join("\n");
    }
    seen += 1;
  }
  return text;
}

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
