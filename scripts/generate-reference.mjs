#!/usr/bin/env node
// Generates the site's API and CLI reference pages from the source of truth:
//   site/content/reference/04-core-api.md  from @midasjs/core's exports and their doc comments
//   site/content/reference/05-cli.md       from the mds command registry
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
  ["Application and components", ["Application", "ApplicationOptions", "ComponentRef", "ChangeDetector", "EventEmitter", "EmittedValue", "Listener", "OnInit", "OnDestroy", "Injector", "MidasError"]],
  ["Routing", ["Navigation", "RoutingOptions", "Route", "RouterOptions", "CanActivate", "GuardResult", "NavigationContext", "RouteParams", "StaticPaths"]],
  ["Head metadata", ["HasHead", "HeadDefinition"]],
  ["Pipes", ["PipeTransform", "PipeOptions", "DateFormat", "DatePipe", "NumberPipe", "CurrencyPipe", "PercentPipe", "UpperPipe", "LowerPipe", "JsonPipe", "BUILT_IN_PIPES"]],
  ["Options", ["ModuleOptions", "ComponentOptions", "PageOptions", "AbstractComponentOptions", "BehaviorOptions"]],
];

function coreApi() {
  const entry = path.join(root, "packages/core/src/index.ts");
  const program = ts.createProgram([entry], {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.NodeNext,
    moduleResolution: ts.ModuleResolutionKind.NodeNext,
    lib: ["lib.es2023.d.ts", "lib.dom.d.ts", "lib.esnext.decorators.d.ts"],
    strict: true,
    skipLibCheck: true,
  });
  const checker = program.getTypeChecker();
  const moduleSymbol = checker.getSymbolAtLocation(program.getSourceFile(entry));
  const exports = new Map();
  for (const exported of checker.getExportsOfModule(moduleSymbol)) {
    const symbol = exported.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(exported) : exported;
    exports.set(exported.name, symbol);
  }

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
    for (const member of declaration.members ?? []) {
      if (!member.name || ts.isConstructorDeclaration(member)) continue;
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

  const used = new Set();
  const out = [
    "---",
    "title: Core API",
    "summary: Every export of @midasjs/core, generated from the source and its doc comments.",
    "---",
    "",
    "This page is generated from `@midasjs/core`'s exports and their doc comments by `npm run docs:reference`. Imports come from `@midasjs/core`:",
    "",
    "```ts",
    'import { Component, Input, Module } from "@midasjs/core";',
    "```",
    "",
  ];
  for (const [title, names] of CATEGORIES) {
    out.push(`## ${title}`, "");
    for (const name of names) {
      const symbol = exports.get(name);
      if (!symbol) continue;
      used.add(name);
      out.push(...section(name, symbol));
    }
  }
  const rest = [...exports.keys()].filter((name) => !used.has(name)).sort();
  if (rest.length) {
    out.push("## Advanced", "", "Metadata accessors and types used by tools and the framework itself.", "");
    for (const name of rest) {
      out.push(...section(name, exports.get(name)));
    }
  }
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

// ---- write or check ---------------------------------------------------------------

const pages = [
  ["04-core-api.md", coreApi()],
  ["05-cli.md", await cliReference()],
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
