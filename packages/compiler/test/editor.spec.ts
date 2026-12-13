// Editor support against the tutorial app. The editor only reads files; edits are unsaved overlays.
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { cursorContext, trailingChain } from "../src/editor/context.js";
import { TemplateEditor, type TemplateCompletion } from "../src/editor/service.js";

const root = fileURLToPath(new URL("../../../examples/tutorial/", import.meta.url));
const file = (relative: string) => path.join(root, relative);
const list = file("src/books/book-list.page.html");
const card = file("src/books/book-card.component.html");
const badge = file("src/books/status-badge.partial.html");
const confirm = file("src/books/confirm-remove.behavior.html");
const original = (fileName: string) => readFileSync(fileName, "utf8");

let editor: TemplateEditor;
beforeAll(() => {
  editor = new TemplateEditor(root);
  editor.analyze();
}, 60_000);

/** Sets `fileName` to its text with `from` replaced by `to`; `‸` in `to` marks the cursor, whose offset is returned. */
function edit(fileName: string, from: string, to: string): number {
  const source = original(fileName);
  expect(source).toContain(from);
  const index = source.indexOf(from);
  const text = source.replace(from, to.replace("‸", ""));
  editor.setText(fileName, text);
  return index + to.indexOf("‸");
}

function labels(items: readonly TemplateCompletion[]): string[] {
  return items.map((item) => item.label);
}

describe("cursor context", () => {
  it("finds expressions, tag names, and attribute names", () => {
    const text = `<div *for="let item of items" [title]="item.na">{{ count + 1 }}</div><book-`;
    expect(cursorContext(text, text.indexOf("items") + 2)).toMatchObject({ kind: "expression", attribute: "*for", start: text.indexOf("items") });
    expect(cursorContext(text, text.indexOf("let") + 1)).toEqual({ kind: "none" });
    expect(cursorContext(text, text.indexOf("item.na") + 7)).toMatchObject({ kind: "expression", attribute: "[title]", mode: "binding", closed: true });
    expect(cursorContext(text, text.indexOf("count"))).toMatchObject({ kind: "expression", attribute: null, delimiter: "}}" });
    expect(cursorContext(text, text.length)).toMatchObject({ kind: "tag-name", start: text.length - 5 });
    expect(cursorContext(text, 5)).toMatchObject({ kind: "attribute-name", tag: "div", start: 5, end: 9 });
    expect(cursorContext(`<p (click)="go(`, 15)).toMatchObject({ kind: "expression", mode: "event", closed: false });
    expect(cursorContext(`<!-- {{ a`, 9)).toEqual({ kind: "none" });
  });

  it("takes the member chain that ends at the cursor", () => {
    expect(trailingChain("a + book.author.na")).toMatchObject({ chain: "book.author.na", memberAccess: true, pipe: false });
    expect(trailingChain("format(x, y)[0]?.le")).toMatchObject({ chain: "format(x, y)[0]?.le", memberAccess: true });
    expect(trailingChain("items | sl")).toMatchObject({ chain: "sl", pipe: true });
    expect(trailingChain("a || b")).toMatchObject({ chain: "b", pipe: false, memberAccess: false });
    expect(trailingChain("'a' + b").inString).toBe(false);
    expect(trailingChain("'abc").inString).toBe(true);
  });
});

describe("completions", () => {
  it("completes members of loop variables, class members, and locals", () => {
    const members = editor.completions(list, edit(list, '[book]="book"', '[book]="book.ti‸"'));
    expect(labels(members)).toEqual(expect.arrayContaining(["title", "author", "rating"]));
    expect(members.find((item) => item.label === "title")).toMatchObject({ detail: "(property) Book.title: string" });

    const names = labels(editor.completions(list, edit(list, "{{ option }}", "{{ op‸ }}")));
    expect(names).toEqual(expect.arrayContaining(["option", "$index", "filter", "books", "add"]));
    expect(names.some((name) => name.startsWith("__"))).toBe(false);
  });

  it("completes in unfinished expressions and event handlers", () => {
    expect(labels(editor.completions(list, edit(list, "<h1>Books</h1>", "<h1>{{ books.‸</h1>")))).toContain("withStatus");
    expect(labels(editor.completions(list, edit(list, '(submit)="$event.preventDefault(); add()"', '(submit)="$event.pre‸"')))).toContain("preventDefault");
  });

  it("completes pipes, tags, and attributes", () => {
    expect(labels(editor.completions(card, edit(card, "| stars", "| st‸")))).toEqual(expect.arrayContaining(["stars", "date", "upper"]));
    expect(labels(editor.completions(list, edit(list, "<book-card", "<bo‸")))).toEqual(expect.arrayContaining(["book-card", "partial-status-badge", "router-outlet"]));
    const used = labels(editor.completions(list, edit(list, "<book-card *for", "<book-card [‸ *for")));
    expect(used).toEqual(["island"]);
    const component = editor.completions(list, edit(list, '<p class="empty"', '<book-card ‸></book-card><p class="empty"'));
    expect(labels(component)).toEqual(expect.arrayContaining(["[book]", "*if", "*for", "island"]));
    expect(component.find((item) => item.label === "[book]")).toMatchObject({ insertText: '[book]="$1"', snippet: true });
    const native = labels(editor.completions(list, edit(list, '<input placeholder="Title"', '<input (‸ placeholder="Title"')));
    expect(native).toEqual(expect.arrayContaining(["(click)", "(input)", "[value]", "[field]"]));
    expect(native).not.toContain("[onclick]");
  });

  it("completes in partials and behaviors", () => {
    expect(labels(editor.completions(badge, edit(badge, "status === 'reading'", "st‸ === 'reading'")))).toContain("status");
    const partial = labels(editor.completions(card, edit(card, '[status]="book.status"', '[status]="book.status" ‸')));
    expect(partial).toContain("status");
    expect(partial).not.toContain("[status]");
    expect(labels(editor.completions(confirm, edit(confirm, "{{ label }}", "{{ pe‸ }}")))).toEqual(expect.arrayContaining(["pending", "ask", "label"]));
  });
});

describe("hover and definition", () => {
  it("describes and locates members, locals, components, and pipes", () => {
    const text = original(list);
    editor.setText(list, null);
    const filter = text.indexOf("filter === option") + 2;
    expect(editor.hover(list, filter)?.markdown).toContain('(property) BookListPage.filter: BookStatus | "all"');
    expect(editor.definition(list, filter)).toEqual([{ file: file("src/books/book-list.page.ts"), line: 8, column: 3 }]);

    const option = text.indexOf("filter === option") + 12;
    const declaration = text.indexOf("let option") + 4;
    expect(editor.definition(list, option)).toEqual([{ file: list, line: 10, column: declaration - text.lastIndexOf("\n", declaration) }]);

    expect(editor.hover(list, text.indexOf("<book-card") + 3)?.markdown).toContain("(component) <book-card>: BookCardComponent");
    expect(editor.definition(list, text.indexOf("<book-card") + 3)).toEqual([expect.objectContaining({ file: file("src/books/book-card.component.ts") })]);
    expect(editor.hover(list, text.indexOf('[book]="') + 2)?.markdown).toContain("(input) BookCardComponent.book: Book");

    const cardText = original(card);
    editor.setText(card, null);
    expect(editor.hover(card, cardText.indexOf("| stars") + 3)?.markdown).toContain("(pipe) stars: StarsPipe");
    expect(editor.definition(card, cardText.indexOf("| stars") + 3)).toEqual([expect.objectContaining({ file: file("src/books/stars.pipe.ts") })]);
  });
});

describe("diagnostics", () => {
  it("reports problems in unsaved text, as mds verify would", () => {
    edit(list, "{{ option }}", "{{ optoin‸ }}");
    const diagnostics = editor.diagnostics().get(list) ?? [];
    expect(diagnostics.map((diagnostic) => [diagnostic.code, diagnostic.message])).toEqual([["TEMPLATE_TYPE", "Property 'optoin' does not exist on type 'BookListPage'."]]);
    editor.setText(list, null);
    expect(editor.diagnostics().get(list)).toBeUndefined();
  }, 60_000);
});
