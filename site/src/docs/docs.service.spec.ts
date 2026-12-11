import { describe, expect, it } from "vitest";
import type { Inline } from "./doc.js";
import { DocsService } from "./docs.service.js";
import { markAdded, parseMarkdown, parseInline } from "./markdown.js";

describe("parseMarkdown", () => {
  it("reads front matter, headings, paragraphs, lists, tables, and fences", () => {
    const { attributes, blocks } = parseMarkdown(
      ["---", "title: Hello", "summary: A page.", "---", "", "## Start", "", "One", "line.", "", "- a `b`", "- **c**", "", "| A | B |", "|---|---|", "| `x \\| y` | [z](/guide/z) |", "", "```file src/a.ts", "const a = 1;", "```", "", "```demo", "counter", "```"].join("\n"),
    );
    expect(attributes).toEqual({ title: "Hello", summary: "A page." });
    expect(blocks.map((block) => block.kind)).toEqual(["heading", "paragraph", "list", "table", "code", "demo"]);
    expect(blocks[1]).toEqual({ kind: "paragraph", inlines: [{ kind: "text", text: "One line." }] });
    expect(blocks[3]).toMatchObject({ header: [[{ text: "A" }], [{ text: "B" }]], rows: [[[{ kind: "code", text: "x | y" }], [{ kind: "link", text: "z", href: "/guide/z" }]]] });
    expect(blocks[4]).toMatchObject({ kind: "code", language: "file", path: "src/a.ts", lines: [{ text: "const a = 1;", added: false }] });
    expect(blocks[5]).toEqual({ kind: "demo", name: "counter" });
  });

  it("decodes entities outside code", () => {
    expect(parseInline("a &middot; `&amp;`")).toEqual([
      { kind: "text", text: "a · " },
      { kind: "code", text: "&amp;" },
    ]);
  });
});

describe("markAdded", () => {
  it("marks the lines a step adds", () => {
    expect(markAdded(["a", "b", "c"], ["a", "x", "c", "y"]).map((line) => line.added)).toEqual([false, true, false, true]);
  });
});

describe("the documentation", () => {
  const docs = new DocsService();
  const all = docs.sections.flatMap((section) => docs.inSection(section));

  it("has every section", () => {
    for (const section of docs.sections) {
      expect(docs.inSection(section).length).toBeGreaterThan(0);
    }
  });

  it("links only to pages that exist", () => {
    const pages = new Set(["/", "/about", ...docs.sections.map((section) => `/${section}`), ...all.map((doc) => `/${doc.section}/${doc.slug}`)]);
    const broken: string[] = [];
    const visit = (inlines: readonly Inline[], doc: string) => {
      for (const inline of inlines) {
        if (inline.kind === "link" && inline.href!.startsWith("/") && !pages.has(inline.href!)) {
          broken.push(`${doc} -> ${inline.href}`);
        }
      }
    };
    for (const doc of all) {
      for (const block of doc.blocks) {
        if (block.kind === "paragraph") visit(block.inlines, doc.slug);
        if (block.kind === "list") block.items.forEach((item) => visit(item, doc.slug));
        if (block.kind === "table") [block.header, ...block.rows].forEach((row) => row.forEach((cell) => visit(cell, doc.slug)));
      }
    }
    expect(broken).toEqual([]);
  });

  it("highlights changes in every tutorial file step", () => {
    for (const doc of docs.inSection("tutorial")) {
      for (const block of doc.blocks) {
        if (block.kind === "code" && block.language === "file") {
          expect(block.created || block.lines.some((line) => line.added), `${doc.slug}: ${block.path}`).toBe(true);
        }
      }
    }
  });
});
