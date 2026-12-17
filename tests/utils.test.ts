import { describe, expect, test } from "bun:test";
import { basename, dirname, escapeHtml, fuzzyScore, joinPath, toggleTaskAt } from "../src/utils";

describe("path helpers", () => {
  test("basename handles windows and posix separators", () => {
    expect(basename("C:\\docs\\note.md")).toBe("note.md");
    expect(basename("/home/me/note.md")).toBe("note.md");
  });

  test("dirname keeps the parent", () => {
    expect(dirname("C:\\docs\\note.md")).toBe("C:\\docs");
    expect(dirname("/home/me/note.md")).toBe("/home/me");
  });

  test("dirname of a root-level file is the root", () => {
    expect(dirname("/file.md")).toBe("/");
    expect(dirname("file.md")).toBe("file.md");
  });

  test("joinPath follows the separator style", () => {
    expect(joinPath("C:\\docs", "img.png")).toBe("C:\\docs\\img.png");
    expect(joinPath("/docs", "img.png")).toBe("/docs/img.png");
    expect(joinPath("/", "img.png")).toBe("/img.png");
  });
});

describe("fuzzyScore", () => {
  test("matches subsequences and rejects non-matches", () => {
    expect(fuzzyScore("nt", "note.md")).toBeGreaterThan(0);
    expect(fuzzyScore("xyz", "note.md")).toBe(-1);
  });

  test("empty query matches everything", () => {
    expect(fuzzyScore("", "anything")).toBe(1);
  });
});

describe("escapeHtml", () => {
  test("escapes the characters that could close a tag or attribute", () => {
    expect(escapeHtml(`<b a="x">Tom & Jerry's</b>`)).toBe("&lt;b a=&quot;x&quot;&gt;Tom &amp; Jerry's&lt;/b&gt;");
    expect(escapeHtml("plain")).toBe("plain");
  });
});

describe("toggleTaskAt", () => {
  const source = "- [ ] one\n- [x] two\ntext\n* [ ] three";

  test("checks the nth task", () => {
    expect(toggleTaskAt(source, 0)).toBe("- [x] one\n- [x] two\ntext\n* [ ] three");
  });

  test("unchecks a checked task", () => {
    expect(toggleTaskAt(source, 1)).toBe("- [ ] one\n- [ ] two\ntext\n* [ ] three");
  });

  test("ignores non-task lines and out-of-range indexes", () => {
    expect(toggleTaskAt(source, 9)).toBe(source);
  });

  test("counts blockquote tasks, which the preview renders", () => {
    const quoted = "> - [ ] quoted\n- [ ] plain";
    expect(toggleTaskAt(quoted, 0)).toBe("> - [x] quoted\n- [ ] plain");
  });

  test("skips task-looking lines inside code fences", () => {
    const fenced = "```\n- [ ] not a task\n```\n- [ ] real";
    expect(toggleTaskAt(fenced, 0)).toBe("```\n- [ ] not a task\n```\n- [x] real");
  });
});
