// The `--json` output is part of Midas's compatibility promise: within a schema
// version, fields may be added but never renamed or removed. This test records
// the shape (field names and value types, not values) of every command's
// envelope against the tutorial app. A change to the snapshot is a change to
// the output format: removing or renaming a field needs a new SCHEMA_VERSION.
//
// Update intentionally added fields with: npx vitest run packages/cli/test/json-contract.spec.ts -u
import { cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, expect, it } from "vitest";
import { runCli, SCHEMA_VERSION } from "../src/cli.js";

const tutorial = fileURLToPath(new URL("../../../examples/tutorial/", import.meta.url));
const work = fileURLToPath(new URL("./.tmp-contract/", import.meta.url));
const project = path.join(work, "app");

/**
 * One invocation per command, with arguments that exist in the tutorial app. Actions use --dry-run.
 * `test run` is covered by analysis.spec.ts instead: it starts a test runner.
 */
const INVOCATIONS: readonly (readonly string[])[] = [
  ["guide"],
  ["capabilities"],
  ["describe", "component.inspect"],
  ["docs", "list"],
  ["docs", "show", "essentials", "--section", "Classes"],
  ["docs", "search", "route guard"],
  ["project", "create", "contract-app", "--dir", "../new-app", "--dry-run"],
  ["application", "inspect"],
  ["component", "inspect", "BookCard"],
  ["component", "list"],
  ["page", "inspect", "BookList"],
  ["page", "list"],
  ["abstract-component", "list"],
  ["behavior", "inspect", "ConfirmRemove"],
  ["behavior", "list"],
  ["partial", "inspect", "status-badge"],
  ["partial", "list"],
  ["module", "inspect", "Books"],
  ["module", "list"],
  ["service", "inspect", "BookService"],
  ["service", "list"],
  ["router", "inspect", "BooksRouter"],
  ["router", "list"],
  ["guard", "inspect", "HasBooks"],
  ["guard", "list"],
  ["pipe", "inspect", "Stars"],
  ["pipe", "list"],
  ["model", "inspect", "Book"],
  ["model", "list"],
  ["route", "list"],
  ["route", "resolve", "/books/1"],
  ["component", "create", "BookTile", "--module", "Books", "--dry-run"],
  ["page", "create", "Reviews", "--module", "Books", "--route", "reviews", "--dry-run"],
  ["abstract-component", "create", "BaseCard", "--module", "Books", "--dry-run"],
  ["behavior", "create", "Expandable", "--module", "Books", "--dry-run"],
  ["partial", "create", "book-meta", "--module", "Books", "--dry-run"],
  ["service", "create", "ReviewService", "--module", "Books", "--dry-run"],
  ["pipe", "create", "Initials", "--module", "Books", "--dry-run"],
  ["model", "create", "Review", "--dry-run"],
  ["module", "create", "Reviews", "--route", "reviews", "--dry-run"],
  ["router", "create", "ExtraRouter", "--module", "Extras", "--dry-run"],
  ["guard", "create", "IsAdmin", "--dry-run"],
  ["module", "include-component", "Extras", "Loose", "--dry-run"],
  ["module", "include-service", "Stats", "BookService", "--dry-run"],
  ["module", "include-pipe", "Extras", "LoosePipe", "--dry-run"],
  ["module", "include-behavior", "Extras", "LooseBehavior", "--dry-run"],
  ["module", "include-partial", "Extras", "src/extras/loose.partial.html", "--dry-run"],
  ["module", "import", "Stats", "Extras", "--dry-run"],
  ["module", "export", "Books", "BookCard", "--dry-run"],
  ["component", "remove", "UnusedCard", "--dry-run"],
  ["component", "remove", "BookCard", "--dry-run"],
  ["component", "rename", "BookCard", "BookTile", "--dry-run"],
  ["page", "remove", "Draft", "--dry-run"],
  ["page", "rename", "Stats", "Insights", "--dry-run"],
  ["behavior", "rename", "ConfirmRemove", "ConfirmDelete", "--dry-run"],
  ["partial", "rename", "status-badge", "book-status", "--dry-run"],
  ["service", "remove", "UnusedService", "--dry-run"],
  ["service", "rename", "BookService", "LibraryService", "--dry-run"],
  ["pipe", "rename", "Stars", "Rating", "--dry-run"],
  ["guard", "rename", "HasBooks", "HasAnyBooks", "--dry-run"],
  ["model", "rename", "Book", "Volume", "--dry-run"],
  ["module", "rename", "Stats", "Insights", "--dry-run"],
  ["router", "rename", "StatsRouter", "InsightsRouter", "--dry-run"],
  ["route", "add", "reviews", "BookList", "--router", "BooksRouter", "--dry-run"],
  // Without a leading "/": Git Bash on Windows rewrites "/about" into a file path.
  ["route", "guard", "books", "HasBooks", "--dry-run"],
  ["route", "remove", "about", "--dry-run"],
  ["repair", "list"],
  ["repair", "apply", "--dry-run"],
  ["test", "create", "BookCard", "--dry-run"],
  ["test", "relevant", "BookService"],
  ["test", "coverage"],
  ["component", "references", "BookCard"],
  ["service", "references", "BookService"],
  ["rule", "list"],
  ["test", "list"],
  ["index", "status"],
  ["index", "refresh"],
  ["verify"],
  ["verify", "--for", "BookCard"],
  ["widget", "explode"],
  ["component", "inspect", "NoSuchThing"],
];

type Shape = string | Shape[] | { readonly [key: string]: Shape };

/** The structure of a JSON value: object keys (sorted) and value types; arrays merge their elements' shapes. */
function shapeOf(value: unknown): Shape {
  if (value === null) return "null";
  if (Array.isArray(value)) {
    return value.length === 0 ? [] : [value.map(shapeOf).reduce(merge)];
  }
  if (typeof value === "object") {
    const record = value as Record<string, unknown>;
    // Maps keyed by data (entity names, codes) would make the shape depend on the app's contents.
    const keys = Object.keys(record);
    if (keys.length > 0 && keys.every((key) => !/^[a-z][A-Za-z]*$/.test(key))) {
      return { "<key>": keys.map((key) => shapeOf(record[key])).reduce(merge) };
    }
    return Object.fromEntries(keys.sort().map((key) => [key, shapeOf(record[key])]));
  }
  return typeof value;
}

function merge(a: Shape, b: Shape): Shape {
  if (JSON.stringify(a) === JSON.stringify(b)) return a;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length === 0) return b;
    if (b.length === 0) return a;
    return [merge(a[0]!, b[0]!)];
  }
  if (typeof a === "object" && typeof b === "object" && !Array.isArray(a) && !Array.isArray(b)) {
    const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])].sort();
    return Object.fromEntries(
      keys.map((key) => {
        const left = a[key];
        const right = b[key];
        if (left === undefined) return [`${key}?`, right!];
        if (right === undefined) return [`${key}?`, left];
        return [key, merge(left, right)];
      }),
    );
  }
  const parts = new Set([...String(typeof a === "string" ? a : JSON.stringify(a)).split(" | "), ...String(typeof b === "string" ? b : JSON.stringify(b)).split(" | ")]);
  return [...parts].sort().join(" | ");
}

beforeAll(() => {
  rmSync(work, { recursive: true, force: true });
  mkdirSync(work, { recursive: true });
  cpSync(tutorial, project, { recursive: true, filter: (source) => !/[\\/](node_modules|dist|\.midas)([\\/]|$)/.test(source) });
  // Entities the invocations need beyond the tutorial: unused ones (so remove succeeds)
  // and undeclared ones (so include-* succeeds).
  for (const argv of [
    ["module", "create", "Extras"],
    ["component", "create", "UnusedCard", "--module", "Books"],
    ["page", "create", "Draft", "--module", "Books"],
    ["service", "create", "UnusedService", "--module", "Books"],
  ]) {
    expect(runCli(argv, { cwd: project, write: () => {} }), argv.join(" ")).toBe(0);
  }
  const extras = path.join(project, "src/extras");
  writeFileSync(path.join(extras, "loose.component.ts"), `import { Component } from "@midasjs/core";\n\n@Component({ selector: "app-loose" })\nexport class LooseComponent {}\n`);
  writeFileSync(path.join(extras, "loose.pipe.ts"), `import { Pipe, type PipeTransform } from "@midasjs/core";\n\n@Pipe()\nexport class LoosePipe implements PipeTransform {\n  transform(value: string): string {\n    return value;\n  }\n}\n`);
  writeFileSync(path.join(extras, "loose.behavior.ts"), `import { Behavior } from "@midasjs/core";\n\n@Behavior()\nexport class LooseBehavior {}\n`);
  writeFileSync(path.join(extras, "loose.partial.html"), `<span>loose</span>\n`);
}, 120_000);
afterAll(() => rmSync(work, { recursive: true, force: true }));

it("keeps the --json output format of every command", async () => {
  const shapes: Record<string, Shape> = {};
  for (const argv of INVOCATIONS) {
    let output = "";
    runCli([...argv, "--json"], { cwd: project, write: (text) => (output += text) });
    const envelope = JSON.parse(output) as { schemaVersion: number };
    expect(envelope.schemaVersion, argv.join(" ")).toBe(SCHEMA_VERSION);
    shapes[argv.join(" ")] = shapeOf(envelope);
  }
  await expect(`${JSON.stringify(shapes, null, 2)}\n`).toMatchFileSnapshot("./json-contract.snap.json");
}, 300_000);
