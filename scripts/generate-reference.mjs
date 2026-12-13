#!/usr/bin/env node
// Generates the site's API and CLI reference pages from the source of truth:
//   site/content/reference/04-core-api.md  from @midasjs/core's exports and their doc comments
//   site/content/reference/05-cli.md       from the mds command registry
//   site/content/reference/06-error-codes.md from the error code catalog (@midasjs/core/internal)
//
//   npm run docs:reference              write the pages
//   npm run docs:reference -- --check   fail if the committed pages are out of date (CI)
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const check = process.argv.includes("--check");
const outDir = path.join(root, "site/content/reference");

/** Escapes text for a Markdown table cell. */
const cell = (text) => text.replace(/\r?\n+/g, " ").replace(/\|/g, "\\|").trim();

// ---- Core API -------------------------------------------------------------------

const CATEGORIES = [
  ["Decorators", ["Module", "Component", "Page", "AbstractComponent", "Behavior", "Service", "Router", "Guard", "Pipe", "Model", "Input", "Output"]],
  ["Application and components", ["Application", "ApplicationOptions", "ComponentRef", "ChangeDetector", "EventEmitter", "EmittedValue", "Listener", "OnInit", "OnChanges", "InputChanges", "InputChange", "OnDestroy", "Injector", "MidasError"]],
  ["Routing", ["Navigation", "RoutingOptions", "Route", "RouterOptions", "CanActivate", "GuardResult", "NavigationContext", "RouteParams", "StaticPaths"]],
  ["Head metadata", ["HasHead", "HeadDefinition"]],
  ["Forms", ["Form", "Field", "Validators", "Validator", "FormFields", "FormValue", "FieldValue"]],
  ["Pipes", ["PipeTransform", "PipeOptions", "DateFormat", "DatePipe", "NumberPipe", "CurrencyPipe", "PercentPipe", "UpperPipe", "LowerPipe", "JsonPipe"]],
  ["Options", ["ModuleOptions", "ComponentOptions", "PageOptions", "AbstractComponentOptions", "BehaviorOptions"]],
];

const TESTING_CATEGORIES = [["", ["ComponentTester", "ComponentTesterOptions", "AppTester", "AppTesterOptions", "Tester", "TesterSetup", "Replacements"]]];

function coreApi() {
  const entry = path.join(root, "packages/core/src/index.ts");
  const testingEntry = path.join(root, "packages/core/src/testing.ts");
  const program = ts.createProgram([entry, testingEntry], {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.NodeNext,
    moduleResolution: ts.ModuleResolutionKind.NodeNext,
    lib: ["lib.es2023.d.ts", "lib.dom.d.ts", "lib.esnext.decorators.d.ts"],
    strict: true,
    skipLibCheck: true,
  });
  const checker = program.getTypeChecker();
  const exportsOf = (file) => {
    const exports = new Map();
    for (const exported of checker.getExportsOfModule(checker.getSymbolAtLocation(program.getSourceFile(file)))) {
      const symbol = exported.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(exported) : exported;
      exports.set(exported.name, symbol);
    }
    return exports;
  };
  const exports = exportsOf(entry);
  const testingExports = exportsOf(testingEntry);

  const docs = (symbol) => ts.displayPartsToString(symbol.getDocumentationComment(checker)).trim();
  const isInternal = (symbol) => symbol.getJsDocTags().some((tag) => tag.name === "internal");
  const typeText = (type, node) => checker.typeToString(type, node, ts.TypeFormatFlags.NoTruncation | ts.TypeFormatFlags.UseFullyQualifiedType).replace(/import\("[^"]+"\)\./g, "");

  const section = (name, symbol) => {
    const declaration = symbol.declarations?.[0];
    const lines = [`### ${name}`, ""];
    const description = docs(symbol);
    if (ts.isFunctionDeclaration(declaration)) {
      lines.push("```ts");
      for (const signature of checker.getSignaturesOfType(checker.getTypeOfSymbolAtLocation(symbol, declaration), ts.SignatureKind.Call)) {
        lines.push(`function ${name}${checker.signatureToString(signature, declaration, ts.TypeFormatFlags.NoTruncation)}`.replace(/import\("[^"]+"\)\./g, ""));
      }
      lines.push("```", "");
      if (description) lines.push(description, "");
      return lines;
    }
    if (ts.isTypeAliasDeclaration(declaration)) {
      lines.push("```ts", `type ${name}${declaration.typeParameters ? `<${declaration.typeParameters.map((p) => p.getText()).join(", ")}>` : ""} = ${declaration.type.getText()};`, "```", "");
      if (description) lines.push(description, "");
      return lines;
    }
    if (ts.isVariableDeclaration(declaration)) {
      lines.push("```ts", `const ${name}: ${typeText(checker.getTypeOfSymbolAtLocation(symbol, declaration), declaration)};`, "```", "");
      if (description) lines.push(description, "");
      return lines;
    }
    const isClass = ts.isClassDeclaration(declaration);
    const heritage = (declaration.heritageClauses ?? []).map((clause) => clause.getText()).join(" ");
    const typeParameters = declaration.typeParameters ? `<${declaration.typeParameters.map((p) => p.getText()).join(", ")}>` : "";
    lines.push("```ts", `${isClass ? "class" : "interface"} ${name}${typeParameters}${heritage ? ` ${heritage}` : ""}`, "```", "");
    if (description) lines.push(description, "");
    const rows = [];
    const seen = new Set();
    const members = declaration.members ?? [];
    // Public constructor parameter properties (`constructor(readonly fields: F)`) are members too.
    for (const member of members) {
      if (!ts.isConstructorDeclaration(member)) continue;
      for (const parameter of member.parameters) {
        const modifiers = (ts.getModifiers(parameter) ?? []).map((m) => m.kind);
        const isProperty = modifiers.some((kind) => [ts.SyntaxKind.PublicKeyword, ts.SyntaxKind.ReadonlyKeyword].includes(kind));
        if (!isProperty || modifiers.includes(ts.SyntaxKind.PrivateKeyword) || modifiers.includes(ts.SyntaxKind.ProtectedKeyword)) continue;
        const parameterSymbol = checker.getSymbolAtLocation(parameter.name);
        if (!parameterSymbol || isInternal(parameterSymbol)) continue;
        const readonly = modifiers.includes(ts.SyntaxKind.ReadonlyKeyword) ? "readonly " : "";
        rows.push(`| \`${cell(`${readonly}${parameter.name.getText()}: ${typeText(checker.getTypeOfSymbolAtLocation(parameterSymbol, parameter), parameter)}`)}\` | ${cell(docs(parameterSymbol))} |`);
      }
    }
    for (const member of members) {
      if (!member.name || ts.isConstructorDeclaration(member)) continue;
      // A get/set pair is one writable property.
      if (ts.isGetAccessorDeclaration(member) || ts.isSetAccessorDeclaration(member)) {
        const name = member.name.getText();
        if (seen.has(name)) continue;
        seen.add(name);
        const writable = members.some((other) => ts.isSetAccessorDeclaration(other) && other.name.getText() === name);
        const memberSymbol = checker.getSymbolAtLocation(member.name);
        if (!memberSymbol || isInternal(memberSymbol)) continue;
        const accessorModifiers = ts.canHaveModifiers(member) ? (ts.getModifiers(member) ?? []).map((m) => m.kind) : [];
        if (accessorModifiers.includes(ts.SyntaxKind.PrivateKeyword) || accessorModifiers.includes(ts.SyntaxKind.ProtectedKeyword)) continue;
        let signature = `${writable ? "" : "readonly "}${name}: ${typeText(checker.getTypeOfSymbolAtLocation(memberSymbol, member), member)}`;
        if (accessorModifiers.includes(ts.SyntaxKind.StaticKeyword)) signature = `static ${signature}`;
        rows.push(`| \`${cell(signature)}\` | ${cell(docs(memberSymbol))} |`);
        continue;
      }
      const modifiers = ts.canHaveModifiers(member) ? (ts.getModifiers(member) ?? []).map((m) => m.kind) : [];
      if (modifiers.includes(ts.SyntaxKind.PrivateKeyword) || modifiers.includes(ts.SyntaxKind.ProtectedKeyword) || member.name.getText().startsWith("#")) continue;
      const memberSymbol = checker.getSymbolAtLocation(member.name);
      if (!memberSymbol || isInternal(memberSymbol)) continue;
      let signature;
      if (ts.isMethodDeclaration(member) || ts.isMethodSignature(member)) {
        const signatures = checker.getSignaturesOfType(checker.getTypeOfSymbolAtLocation(memberSymbol, member), ts.SignatureKind.Call);
        signature = signatures.map((s) => `${member.name.getText()}${checker.signatureToString(s, member, ts.TypeFormatFlags.NoTruncation)}`.replace(/import\("[^"]+"\)\./g, "")).join("; ");
      } else {
        const optional = member.questionToken ? "?" : "";
        const readonly = modifiers.includes(ts.SyntaxKind.ReadonlyKeyword) || ts.isGetAccessorDeclaration(member) ? "readonly " : "";
        signature = `${readonly}${member.name.getText()}${optional}: ${typeText(checker.getTypeOfSymbolAtLocation(memberSymbol, member), member)}`;
      }
      if (modifiers.includes(ts.SyntaxKind.StaticKeyword)) signature = `static ${signature}`;
      rows.push(`| \`${cell(signature)}\` | ${cell(docs(memberSymbol))} |`);
    }
    if (rows.length) {
      lines.push("| Member | Description |", "|---|---|", ...rows, "");
    }
    return lines;
  };

  const out = [
    "---",
    "title: Core API",
    "summary: Every export of @midasjs/core and @midasjs/core/testing, generated from the source and its doc comments.",
    "---",
    "",
    "This page is generated from `@midasjs/core`'s exports and their doc comments by `npm run docs:reference`. Imports come from `@midasjs/core`:",
    "",
    "```ts",
    'import { Component, Input, Module } from "@midasjs/core";',
    "```",
    "",
  ];
  const write = (categories, symbols, restTitle, restIntro) => {
    const used = new Set();
    for (const [title, names] of categories) {
      if (title) out.push(`## ${title}`, "");
      for (const name of names) {
        const symbol = symbols.get(name);
        if (!symbol) continue;
        used.add(name);
        out.push(...section(name, symbol));
      }
    }
    const rest = [...symbols.keys()].filter((name) => !used.has(name)).sort();
    if (rest.length) {
      out.push(`## ${restTitle}`, "", restIntro, "");
      for (const name of rest) {
        out.push(...section(name, symbols.get(name)));
      }
    }
  };
  write(CATEGORIES, exports, "Other types", "Types that appear in the signatures above.");
  out.push("## Testing", "", "From `@midasjs/core/testing`; see [testing](/guide/testing).", "", "```ts", 'import { AppTester, ComponentTester } from "@midasjs/core/testing";', "```", "");
  write(TESTING_CATEGORIES.map(([, names]) => ["", names]), testingExports, "Other testing types", "Types that appear in the testing signatures.");
  return `${out.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd()}\n`;
}

// ---- CLI ----------------------------------------------------------------------------

async function cliReference() {
  const { runCli } = await import(new URL("../packages/cli/dist/cli.js", import.meta.url).href);
  const call = (...argv) => {
    let output = "";
    runCli([...argv, "--json"], { cwd: root, write: (text) => (output += text) });
    return JSON.parse(output).result;
  };
  const capabilities = call("capabilities");
  const out = [
    "---",
    "title: CLI reference",
    "summary: Every mds command, generated from the command registry.",
    "---",
    "",
    "This page is generated from the `mds` command registry by `npm run docs:reference`. The same information is available from the CLI itself: `mds capabilities` lists every command and `mds describe <command>` explains one.",
    "",
    `Grammar: \`${capabilities.grammar}\`.`,
    "",
    "## Global options",
    "",
    "| Option | Description |",
    "|---|---|",
    ...capabilities.globalOptions.map((option) => `| \`--${option.name}\` | ${cell(option.description)} |`),
    "",
    "With `--json`, every command prints `{ ok, command, result, diagnostics, next }`; failures print `{ ok: false, error: { code, message, details } }` with exit code 2 (70 for internal errors). Actions that leave errors behind, and `verify` when it finds errors, exit with 1.",
    "",
  ];
  const groups = new Map();
  for (const command of capabilities.commands) {
    const entity = command.id.includes(".") ? command.id.split(".")[0] : "general";
    groups.set(entity, [...(groups.get(entity) ?? []), command]);
  }
  for (const [entity, commands] of groups) {
    out.push(`## ${entity === "general" ? "General" : entity}`, "");
    for (const command of commands) {
      const spec = call("describe", command.id);
      out.push(`### mds ${command.id.replace(".", " ")}`, "", spec.summary, "", "```bash", spec.usage, "```", "");
      if (spec.arguments.length) {
        out.push("| Argument | Description |", "|---|---|", ...spec.arguments.map((a) => `| \`${a.name}\` | ${cell(a.description)} |`), "");
      }
      const options = spec.options.filter((o) => !capabilities.globalOptions.some((g) => g.name === o.name));
      if (options.length) {
        out.push("| Option | Description |", "|---|---|", ...options.map((o) => `| \`--${o.name}${o.type === "string" ? " <value>" : ""}\` | ${cell(o.description)} |`), "");
      }
      out.push(`Output (\`--json\` result): \`${spec.output.replace(/`/g, "'")}\``, "", `Side effects: ${spec.sideEffects}`, "");
    }
  }
  return `${out.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd()}\n`;
}

// ---- Error codes ----------------------------------------------------------------------

const AREA_LABELS = { runtime: "at runtime", check: "in `mds verify` and the build", mds: "from `mds` commands" };

async function errorCodes() {
  const { ERROR_CODES } = await import(new URL("../packages/core/dist/internal.js", import.meta.url).href);
  // The order readers meet them in, matching ErrorCodeGroup in packages/core/src/error-codes.ts.
  const order = ["Application structure", "Classes and decorators", "Dependency injection", "Views and templates", "Forms", "Routing", "Static pages", "Testing", "mds commands"];
  const groups = new Map(order.map((group) => [group, []]));
  for (const [code, info] of Object.entries(ERROR_CODES).sort(([a], [b]) => a.localeCompare(b))) {
    if (!groups.has(info.group)) throw new Error(`${code} has an unknown group '${info.group}'.`);
    groups.get(info.group).push([code, info]);
  }
  const out = [
    "---",
    "title: Error codes",
    "summary: Every error and diagnostic code, what it means, and how to fix it.",
    "---",
    "",
    "Every error Midas reports has a stable code: `MidasError.code` at runtime, `code` on each diagnostic from `mds verify` and the build, and `error.code` in a failed `mds` command's `--json` output. A code never changes meaning; new codes may be added in minor releases.",
    "",
    "Look up one code with `mds docs show error-codes --section <CODE>`. This page is generated from the catalog in the source by `npm run docs:reference`.",
    "",
  ];
  for (const [group, entries] of groups) {
    if (entries.length === 0) throw new Error(`No codes in group '${group}'.`);
    out.push(`## ${group}`, "");
    for (const [code, info] of entries) {
      out.push(`### ${code}`, "", info.description, "", `Reported ${info.areas.map((area) => AREA_LABELS[area]).join(", ")}.`, "");
    }
  }
  return `${out.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd()}\n`;
}

// ---- write or check ---------------------------------------------------------------

const pages = [
  ["04-core-api.md", coreApi()],
  ["05-cli.md", await cliReference()],
  ["06-error-codes.md", await errorCodes()],
];
let stale = false;
for (const [file, content] of pages) {
  const target = path.join(outDir, file);
  let existing = null;
  try {
    existing = readFileSync(target, "utf8");
  } catch {}
  if (check) {
    if (existing !== content) {
      console.error(`${path.relative(root, target)} is out of date. Run: npm run docs:reference`);
      stale = true;
    }
  } else {
    writeFileSync(target, content);
    console.log(`wrote ${path.relative(root, target)}`);
  }
}
process.exitCode = stale ? 1 : 0;
