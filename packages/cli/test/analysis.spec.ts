// References, test coverage, test runs, and architecture rules, against a copy of the tutorial app.
import { cpSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runCli, type Envelope } from "../src/cli.js";

const tutorial = fileURLToPath(new URL("../../../examples/tutorial/", import.meta.url));
const work = fileURLToPath(new URL("./.tmp-analysis/", import.meta.url));
const project = path.join(work, "app");

function json(...argv: string[]): { code: number; envelope: Envelope } {
  let output = "";
  const code = runCli([...argv, "--json"], { cwd: project, write: (text) => (output += text) });
  return { code, envelope: JSON.parse(output) as Envelope };
}

function result<T>(...argv: string[]): T {
  const { envelope } = json(...argv);
  expect(envelope.ok, JSON.stringify(envelope.error)).toBe(true);
  return envelope.result as T;
}

beforeAll(() => {
  rmSync(work, { recursive: true, force: true });
  mkdirSync(work, { recursive: true });
  cpSync(tutorial, project, { recursive: true, filter: (source) => !/[\\/](node_modules|dist|\.midas)([\\/]|$)/.test(source) });
});
afterAll(() => rmSync(work, { recursive: true, force: true }));

interface Reference {
  kind: string;
  file: string;
  line: number;
  text: string;
}

describe("references", () => {
  it("lists every use of a service by kind", { timeout: 60_000 }, () => {
    const { references, counts } = result<{ references: Reference[]; counts: Record<string, number> }>("service", "references", "BookService");
    expect(counts).toMatchObject({ registration: 1, injection: 5, test: 3 });
    expect(references.find((reference) => reference.kind === "registration")).toMatchObject({ file: "src/app.module.ts", text: "services: [BookService]," });
    expect(references.filter((reference) => reference.kind === "injection").map((reference) => reference.file)).toContain("src/stats/has-books.guard.ts");
  });

  it("finds components in views, pipes by name, and routes once", { timeout: 60_000 }, () => {
    const card = result<{ references: Reference[] }>("component", "references", "BookCard").references;
    expect(card.filter((reference) => reference.kind === "view")).toEqual([expect.objectContaining({ file: "src/books/book-list.page.html", line: 14 })]);
    const stars = result<{ references: Reference[] }>("pipe", "references", "Stars").references;
    expect(stars.filter((reference) => reference.kind === "view")).toHaveLength(2);
    const detail = result<{ references: Reference[] }>("page", "references", "BookDetail").references;
    expect(detail.filter((reference) => reference.kind === "route")).toHaveLength(1);
    const partial = result<{ references: Reference[] }>("partial", "references", "status-badge").references;
    expect(partial.map((reference) => reference.kind).sort()).toEqual(["registration", "view"]);
  });
});

describe("tests", () => {
  it("reports which entities tests reach, and suggests a test to write", { timeout: 60_000 }, () => {
    const { envelope } = json("test", "coverage");
    const coverage = envelope.result as { entities: Array<{ id: string; status: string }>; summary: Record<string, number> };
    expect(coverage.entities.find((entry) => entry.id === "service:BookService")?.status).toBe("direct");
    expect(coverage.entities.find((entry) => entry.id === "component:BookCardComponent")?.status).toBe("none");
    expect(coverage.summary.direct).toBe(1);
    expect(envelope.next[0]).toMatch(/^mds test create (?!ConfirmRemove)/);
  });

  it("runs the relevant tests and reports failures", () => {
    const passing = result<{ passed: boolean; total: number; failed: number }>("test", "run", "--for", "BookService");
    expect(passing).toMatchObject({ passed: true, total: 3, failed: 0 });

    writeFileSync(
      path.join(project, "src/books/wrong.spec.ts"),
      `import { expect, it } from "vitest";\nimport { BookService } from "./book.service.js";\n\nit("is wrong", () => {\n  expect(new BookService().all()).toHaveLength(999);\n});\n`,
    );
    const { code, envelope } = json("test", "run", "--for", "BookService", "--direct");
    expect(code).toBe(1);
    expect(envelope.result).toMatchObject({ passed: false, failed: 1, failures: [{ file: "src/books/wrong.spec.ts", test: "is wrong" }] });
    const message = (envelope.result as { failures: Array<{ message: string }> }).failures[0]!.message;
    expect(message).not.toContain("node_modules");
    expect(message).toContain("at src/books/wrong.spec.ts:5:");
    rmSync(path.join(project, "src/books/wrong.spec.ts"));
  }, 120_000);
});

describe("architecture rules", () => {
  it("reports violations of each rule kind in verify and rule list", { timeout: 60_000 }, () => {
    expect(json("module", "create", "Shared").code).toBe(0);
    expect(json("module", "import", "Books", "Shared").code).toBe(0);
    mkdirSync(path.join(project, "src/misc"));
    renameSync(path.join(project, "src/books/stars.pipe.ts"), path.join(project, "src/misc/stars.pipe.ts"));
    const moduleFile = path.join(project, "src/books/books.module.ts");
    writeFileSync(moduleFile, readText(moduleFile).replace('"./stars.pipe.js"', '"../misc/stars.pipe.js"'));
    writeFileSync(
      path.join(project, "midas.config.json"),
      JSON.stringify({
        rules: [
          { name: "books-stands-alone", description: "Books shares nothing.", modules: "src/books/**", mayNotImport: ["*"] },
          { name: "guards-read-only-books", entities: "guard:*", mayInject: ["Library*"], severity: "warning" },
          { name: "colocated", colocate: true },
        ],
      }),
    );

    const { envelope } = json("verify");
    const violations = envelope.diagnostics.filter((diagnostic) => diagnostic.code === "ARCHITECTURE_RULE");
    expect(violations.map((diagnostic) => [diagnostic.data?.["rule"], diagnostic.severity, diagnostic.entity])).toEqual(
      expect.arrayContaining([
        ["books-stands-alone", "error", "module:BooksModule"],
        ["guards-read-only-books", "warning", "guard:HasBooksGuard"],
        ["colocated", "error", "pipe:StarsPipe"],
      ]),
    );
    expect(violations).toHaveLength(3);
    expect(violations[0]!.message).toContain("Books shares nothing.");

    const rules = result<{ rules: Array<{ name: string; kind: string; violations: number }> }>("rule", "list").rules;
    expect(rules).toEqual([
      expect.objectContaining({ name: "books-stands-alone", kind: "imports", violations: 1 }),
      expect.objectContaining({ name: "guards-read-only-books", kind: "injections", violations: 1 }),
      expect.objectContaining({ name: "colocated", kind: "colocation", violations: 1 }),
    ]);
  });

  it("reports an invalid config without stopping other checks", { timeout: 60_000 }, () => {
    writeFileSync(path.join(project, "midas.config.json"), JSON.stringify({ rules: [{ name: "half", modules: "*" }, { name: "typo", colocate: true, colour: "red" }], extra: 1 }));
    const problems = json("verify").envelope.diagnostics.filter((diagnostic) => diagnostic.code === "CONFIG_INVALID").map((diagnostic) => diagnostic.message);
    expect(problems).toEqual([
      expect.stringContaining("unknown option 'extra'"),
      expect.stringContaining("rules[0] ('half') must have exactly one of"),
      expect.stringContaining("rules[1] ('typo') unknown key 'colour'"),
    ]);
    writeFileSync(path.join(project, "midas.config.json"), "{ not json");
    expect(json("verify").envelope.diagnostics.find((diagnostic) => diagnostic.code === "CONFIG_INVALID")?.message).toContain("not valid JSON");
  });
});

function readText(file: string): string {
  return readFileSync(file, "utf8");
}
