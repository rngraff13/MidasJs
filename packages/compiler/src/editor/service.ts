import path from "node:path";
import ts from "typescript";
import type { Diagnostic, SourceLocation } from "../diagnostics.js";
import {
  analyzeForEditor,
  readProjectConfig,
  type EditorAnalysis,
  type ProbeFile,
  type ProjectConfig,
  type SourceFileCache,
  type TemplateScope,
} from "../model/analyzer.js";
import type { ComponentEntity, Entity, Member } from "../model/schema.js";
import type { Position } from "../template/ast.js";
import { TCB_PRELUDE } from "../template/tcb.js";
import { cursorContext, trailingChain, wordEnd, type CursorContext } from "./context.js";

// Editor support for templates: diagnostics, completions, hovers, and
// definitions. It reuses the analyzer and the template type-check blocks, so
// the editor reports exactly what `mds verify` reports. To answer a question
// about an expression, it generates the view's type-check block with a probe
// (the code at the cursor, in that expression's scope) and asks a TypeScript
// language service about the probe.

export type CompletionKind = "component" | "partial" | "element" | "input" | "output" | "two-way" | "attribute" | "event" | "property" | "method" | "local" | "pipe";

export interface TemplateCompletion {
  readonly label: string;
  readonly kind: CompletionKind;
  /** One line, e.g. a type. */
  readonly detail?: string;
  /** Markdown. */
  readonly documentation?: string;
  /** Text to insert: a snippet (with `$1` placeholders) when `snippet` is set. */
  readonly insertText: string;
  readonly snippet?: boolean;
  /** Offsets of the text the completion replaces. */
  readonly start: number;
  readonly end: number;
  readonly sortText: string;
}

export interface TemplateHover {
  readonly markdown: string;
  readonly start: number;
  readonly end: number;
}

/** A place in a file: absolute path, 1-based line and column. */
export interface EditorLocation {
  readonly file: string;
  readonly line: number;
  readonly column: number;
}

/** The placeholder that stands in for the expression being edited, so the template stays valid. */
const PLACEHOLDER = "x";
/** Details are looked up per entry; skip them for long lists (DOM properties). */
const MAX_DETAILED = 80;

export class TemplateEditor {
  readonly root: string;
  private config: ProjectConfig;
  private readonly overlay = new Map<string, string>();
  private readonly cache: SourceFileCache = new Map();
  private analysis: EditorAnalysis | null = null;
  private entities = new Map<string, Entity>();
  private dirty = true;
  private service: ts.LanguageService | null = null;
  /** A generated file replacing one file while a single request runs. */
  private probeOverride: { readonly fileName: string; readonly text: string } | null = null;
  private readonly versions = new Map<string, { readonly text: string; readonly version: number }>();
  private nextVersion = 0;

  constructor(root: string) {
    this.root = path.resolve(root);
    this.config = readProjectConfig(this.root);
  }

  /** Sets a file's unsaved text, or `null` to use the file on disk again. */
  setText(fileName: string, text: string | null): void {
    const key = path.resolve(fileName);
    if (text === null) {
      this.overlay.delete(key);
    } else {
      this.overlay.set(key, text);
    }
    this.dirty = true;
  }

  /** Files changed on disk: analyze again before the next diagnostics. */
  invalidate(): void {
    this.dirty = true;
  }

  /** Whether a file is a view or partial of this project (by the latest analysis). */
  isTemplate(fileName: string): boolean {
    return this.current(fileName).owner(fileName) !== null;
  }

  /** Analyzes the project if anything changed since the last analysis. */
  analyze(): EditorAnalysis {
    if (this.dirty || !this.analysis) {
      this.config = readProjectConfig(this.root);
      this.analysis = analyzeForEditor({ root: this.root, overlay: this.overlay, cache: this.cache });
      this.entities = new Map(this.analysis.model.entities.map((entity) => [entity.id, entity]));
      this.dirty = false;
    }
    return this.analysis;
  }

  /**
   * Diagnostics by absolute file, as `mds verify` reports them. TypeScript's
   * own errors are left out unless asked for: editors already show them.
   */
  diagnostics(options: { readonly includeTypeScript?: boolean } = {}): Map<string, Diagnostic[]> {
    const result = new Map<string, Diagnostic[]>();
    for (const diagnostic of this.analyze().model.diagnostics) {
      if (!diagnostic.location || (diagnostic.code === "TYPESCRIPT" && !options.includeTypeScript)) {
        continue;
      }
      const file = path.resolve(this.root, diagnostic.location.file);
      result.set(file, [...(result.get(file) ?? []), diagnostic]);
    }
    return result;
  }

  completions(fileName: string, offset: number): TemplateCompletion[] {
    const analysis = this.current(fileName);
    const owner = analysis.owner(fileName);
    const scope = analysis.scope(fileName);
    if (!owner || !scope) {
      return [];
    }
    const text = this.text(fileName) ?? "";
    const context = cursorContext(text, offset);
    switch (context.kind) {
      case "tag-name":
        return this.tagCompletions(scope, owner.entity, owner.kind, context.start, offset);
      case "attribute-name":
        return this.attributeCompletions(scope, context.tag, context.attributes, context.start, offset);
      case "expression":
        return this.expressionCompletions(fileName, text, context, offset, scope);
      default:
        return [];
    }
  }

  hover(fileName: string, offset: number): TemplateHover | null {
    const analysis = this.current(fileName);
    const scope = analysis.scope(fileName);
    if (!scope) {
      return null;
    }
    const text = this.text(fileName) ?? "";
    const context = cursorContext(text, offset);
    if (context.kind === "tag-name") {
      const markdown = this.tagDescription(scope, text.slice(context.start, context.end));
      return markdown ? { markdown, start: context.start, end: context.end } : null;
    }
    if (context.kind === "attribute-name") {
      const member = this.attributeMember(scope, context.tag, text.slice(context.start, context.end));
      return member ? { markdown: member.markdown, start: context.start, end: context.end } : null;
    }
    if (context.kind !== "expression") {
      return null;
    }
    const target = this.wordAt(text, context, offset);
    if (!target) {
      return null;
    }
    if (target.chain.pipe) {
      const pipe = scope.pipes.find((candidate) => candidate.name === target.word);
      return pipe ? { markdown: codeBlock(`(pipe) ${pipe.name}: ${pipe.className}`), start: target.start, end: target.end } : null;
    }
    return this.withProbe(fileName, text, context, target.chain.chain, (service, probe) => {
      const info = service.getQuickInfoAtPosition(probe.fileName, probe.offset + probe.probe.code.length - 1);
      if (!info) {
        return null;
      }
      const documentation = ts.displayPartsToString(info.documentation);
      const markdown = codeBlock(clean(ts.displayPartsToString(info.displayParts))) + (documentation ? `\n\n${documentation}` : "");
      return { markdown, start: target.start, end: target.end };
    });
  }

  definition(fileName: string, offset: number): EditorLocation[] {
    const analysis = this.current(fileName);
    const scope = analysis.scope(fileName);
    if (!scope) {
      return [];
    }
    const text = this.text(fileName) ?? "";
    const context = cursorContext(text, offset);
    if (context.kind === "tag-name") {
      const tag = text.slice(context.start, context.end);
      const entry = scope.components.find((candidate) => candidate.name === tag) ?? scope.partials.find((candidate) => candidate.name === tag);
      const entity = entry ? this.entities.get(entry.entity) : undefined;
      return entity ? [this.location(entity.source)] : [];
    }
    if (context.kind === "attribute-name") {
      const member = this.attributeMember(scope, context.tag, text.slice(context.start, context.end));
      return member?.source ? [this.location(member.source)] : [];
    }
    if (context.kind !== "expression") {
      return [];
    }
    const target = this.wordAt(text, context, offset);
    if (!target) {
      return [];
    }
    if (target.chain.pipe) {
      const pipe = scope.pipes.find((candidate) => candidate.name === target.word);
      const entity = pipe ? this.entities.get(pipe.entity) : undefined;
      return entity ? [this.location(entity.source)] : [];
    }
    return (
      this.withProbe(fileName, text, context, target.chain.chain, (service, probe) => {
        const definitions = service.getDefinitionAtPosition(probe.fileName, probe.offset + probe.probe.code.length - 1) ?? [];
        return definitions.flatMap((definition) => this.definitionLocation(service, probe, definition, text, target.word));
      }) ?? []
    );
  }

  // ---- completions -------------------------------------------------------

  private tagCompletions(scope: TemplateScope, owner: string, ownerKind: string, start: number, end: number): TemplateCompletion[] {
    const items: TemplateCompletion[] = [];
    for (const entry of scope.components) {
      const entity = this.entities.get(entry.entity) as ComponentEntity | undefined;
      items.push({
        label: entry.name,
        kind: "component",
        detail: entity?.name ?? "component",
        documentation: entity ? this.componentDocumentation(entity) : undefined,
        insertText: entry.name,
        start,
        end,
        sortText: `0${entry.name}`,
      });
    }
    for (const entry of scope.partials) {
      items.push({
        label: entry.name,
        kind: "partial",
        detail: "partial view",
        documentation: entry.inputs.length ? `Inputs: ${entry.inputs.map((input) => `\`${input.name}${input.optional ? "?" : ""}: ${input.type}\``).join(", ")}` : undefined,
        insertText: entry.name,
        start,
        end,
        sortText: `1${entry.name}`,
      });
    }
    if (ownerKind === "component" || ownerKind === "abstract-component") {
      items.push({ label: "router-outlet", kind: "element", detail: "where routed pages render", insertText: "router-outlet", start, end, sortText: "2router-outlet" });
      const behaviors = (this.entities.get(owner) as ComponentEntity | undefined)?.behaviors ?? [];
      if (behaviors.length) {
        items.push({ label: "behavior", kind: "element", detail: "places a Behavior's view", insertText: 'behavior [use]="$1"', snippet: true, start, end, sortText: "2behavior" });
      }
    }
    return items;
  }

  private attributeCompletions(scope: TemplateScope, tag: string, present: readonly string[], start: number, end: number): TemplateCompletion[] {
    const items: TemplateCompletion[] = [];
    const add = (label: string, kind: CompletionKind, insertText: string, detail: string | undefined, order: number, documentation?: string) => {
      if (!present.includes(label)) {
        items.push({ label, kind, insertText, snippet: insertText.includes("$"), detail, documentation, start, end, sortText: `${order}${label}` });
      }
    };
    if (!present.some((name) => name.startsWith("*"))) {
      add("*if", "attribute", '*if="$1"', "render when true", 3);
      add("*for", "attribute", '*for="let $1 of $2"', "repeat for each item", 3);
    }
    const component = scope.components.find((entry) => entry.name === tag);
    const partial = scope.partials.find((entry) => entry.name === tag);
    if (component) {
      const entity = this.entities.get(component.entity) as ComponentEntity | undefined;
      const outputs = new Set(entity?.outputs.map((output) => output.name) ?? []);
      for (const input of entity?.inputs ?? []) {
        add(`[${input.name}]`, "input", `[${input.name}]="$1"`, `(input) ${input.name}: ${input.type}`, 0);
        if (outputs.has(`${input.name}Change`)) {
          add(`[(${input.name})]`, "two-way", `[(${input.name})]="$1"`, `(two-way) ${input.name}: ${input.type}`, 1);
        }
      }
      for (const output of entity?.outputs ?? []) {
        add(`(${output.name})`, "output", `(${output.name})="$1"`, `(output) ${output.name}: ${output.type}`, 1);
      }
      add("island", "attribute", "island", "mount in the browser on statically rendered pages", 4);
    } else if (partial) {
      for (const input of partial.inputs) {
        const detail = `(input) ${input.name}${input.optional ? "?" : ""}: ${input.type}`;
        add(`[${input.name}]`, "input", `[${input.name}]="$1"`, detail, input.optional ? 1 : 0);
        add(input.name, "input", `${input.name}="$1"`, `${detail} (text)`, 2);
      }
    } else if (tag === "behavior") {
      add("[use]", "input", '[use]="$1"', "the Behavior to place", 0);
    } else if (!tag.includes("-")) {
      const lower = tag.toLowerCase();
      if (lower === "input" || lower === "textarea" || lower === "select") {
        add("[field]", "attribute", '[field]="$1"', "connect to a form Field", 0);
      }
      if (lower === "a") {
        add("link", "attribute", 'link="$1"', "navigate within the app", 0);
        add("[link]", "attribute", '[link]="$1"', "navigate within the app", 0);
      }
      add("[class.]", "attribute", '[class.$1]="$2"', "toggle a CSS class", 4);
      add("[attr.]", "attribute", '[attr.$1]="$2"', "set an HTML attribute", 4);
      for (const member of this.domMembers(lower)) {
        if (member.event) {
          add(`(${member.name})`, "event", `(${member.name})="$1"`, `(event) ${member.name}`, 2);
        } else {
          add(`[${member.name}]`, "property", `[${member.name}]="$1"`, `(property) ${member.name}`, 3);
        }
      }
    }
    return items;
  }

  private expressionCompletions(
    fileName: string,
    text: string,
    context: Extract<CursorContext, { kind: "expression" }>,
    offset: number,
    scope: TemplateScope,
  ): TemplateCompletion[] {
    const chain = trailingChain(text.slice(context.start, offset));
    if (chain.inString) {
      return [];
    }
    const start = context.start + chain.wordStart;
    if (chain.pipe) {
      if (context.mode !== "binding") {
        return [];
      }
      return scope.pipes.map((pipe) => ({ label: pipe.name, kind: "pipe" as const, detail: pipe.className, insertText: pipe.name, start, end: offset, sortText: `0${pipe.name}` }));
    }
    // Members of the chain's object, or (for a bare name) the class's members and the template's locals.
    const code = chain.memberAccess ? chain.chain.slice(0, chain.chain.length - (offset - start)) : "this.";
    return (
      this.withProbe(fileName, text, context, code, (service, probe) => {
        const at = probe.offset + probe.probe.code.length;
        const completions = service.getCompletionsAtPosition(probe.fileName, at, {});
        const entries = (completions?.entries ?? []).filter((entry) => !entry.name.startsWith("__midas") && !entry.name.startsWith("__Midas"));
        const detailed = entries.length <= MAX_DETAILED;
        const items: TemplateCompletion[] = entries.map((entry) => {
          const details = detailed ? service.getCompletionEntryDetails(probe.fileName, at, entry.name, {}, entry.source, {}, entry.data) : undefined;
          const documentation = details ? ts.displayPartsToString(details.documentation) : "";
          return {
            label: entry.name,
            kind: entry.kind === ts.ScriptElementKind.memberFunctionElement || entry.kind === ts.ScriptElementKind.functionElement ? ("method" as const) : ("property" as const),
            ...(details ? { detail: clean(ts.displayPartsToString(details.displayParts)) } : {}),
            ...(documentation ? { documentation } : {}),
            insertText: entry.name,
            start,
            end: offset,
            sortText: `1${entry.sortText}${entry.name}`,
          };
        });
        if (!chain.memberAccess) {
          for (const local of probe.probe.locals) {
            items.push({ label: local, kind: "local", detail: "(template variable)", insertText: local, start, end: offset, sortText: `0${local}` });
          }
        }
        return items;
      }) ?? []
    );
  }

  /** Properties and events of a native element, from the DOM type declarations. */
  private domMembers(tag: string): Array<{ readonly name: string; readonly event: boolean }> {
    const fileName = path.join(this.root, "__midas-dom-probe.ts");
    const prefix = `export {};\n${TCB_PRELUDE}\nvoid (__midasElement(${JSON.stringify(tag)}).`;
    this.probeOverride = { fileName, text: `${prefix});\n` };
    try {
      const completions = this.languageService().getCompletionsAtPosition(fileName, prefix.length, {});
      const members: Array<{ name: string; event: boolean }> = [];
      for (const entry of completions?.entries ?? []) {
        const property = entry.kind === ts.ScriptElementKind.memberVariableElement || entry.kind === ts.ScriptElementKind.memberGetAccessorElement || entry.kind === ts.ScriptElementKind.memberSetAccessorElement;
        if (!property || /^[A-Z_]+$/.test(entry.name)) {
          continue;
        }
        if (/^on[a-z]/.test(entry.name)) {
          members.push({ name: entry.name.slice(2), event: true });
        } else if (!/^on/i.test(entry.name)) {
          members.push({ name: entry.name, event: false });
        }
      }
      return members;
    } finally {
      this.probeOverride = null;
    }
  }

  // ---- descriptions ------------------------------------------------------

  private componentDocumentation(entity: ComponentEntity): string {
    const lines = [`**${entity.name}**${entity.module ? ` (${entity.module.replace(/^module:/, "")})` : ""}`];
    if (entity.inputs.length) {
      lines.push("", `Inputs: ${entity.inputs.map((input) => `\`${input.name}: ${input.type}\``).join(", ")}`);
    }
    if (entity.outputs.length) {
      lines.push("", `Outputs: ${entity.outputs.map((output) => `\`${output.name}\``).join(", ")}`);
    }
    return lines.join("\n");
  }

  private tagDescription(scope: TemplateScope, tag: string): string | null {
    const component = scope.components.find((entry) => entry.name === tag);
    if (component) {
      const entity = this.entities.get(component.entity) as ComponentEntity | undefined;
      return entity ? `${codeBlock(`(component) <${tag}>: ${entity.name}`)}\n\n${this.componentDocumentation(entity)}` : null;
    }
    const partial = scope.partials.find((entry) => entry.name === tag);
    if (partial) {
      const inputs = partial.inputs.map((input) => `  ${input.name}${input.optional ? "?" : ""}: ${input.type};`).join("\n");
      return codeBlock(`(partial) <${tag}>${inputs ? ` {\n${inputs}\n}` : ""}`);
    }
    return null;
  }

  /** The input or output an attribute name on a component or partial binds. */
  private attributeMember(scope: TemplateScope, tag: string, attribute: string): { readonly markdown: string; readonly source?: SourceLocation } | null {
    const name = attribute.replace(/^\[\(|\)\]$/g, "").replace(/^[[(]|[\])]$/g, "");
    const component = scope.components.find((entry) => entry.name === tag);
    if (component) {
      const entity = this.entities.get(component.entity) as ComponentEntity | undefined;
      const find = (members: readonly Member[] | undefined) => members?.find((member) => member.name === name);
      const input = attribute.startsWith("(") ? undefined : find(entity?.inputs);
      const output = attribute.startsWith("(") ? find(entity?.outputs) : undefined;
      const member = input ?? output;
      return member ? { markdown: codeBlock(`(${input ? "input" : "output"}) ${entity!.name}.${member.name}: ${member.type}`), source: member.source } : null;
    }
    const partial = scope.partials.find((entry) => entry.name === tag);
    const input = partial?.inputs.find((candidate) => candidate.name === name);
    return input ? { markdown: codeBlock(`(input) ${input.name}${input.optional ? "?" : ""}: ${input.type}`) } : null;
  }

  // ---- probes ------------------------------------------------------------

  /** The analysis, refreshed first if it does not know `fileName` yet (a new template). */
  private current(fileName: string): EditorAnalysis {
    const analysis = this.analysis ?? this.analyze();
    return analysis.owner(fileName) === null && this.dirty ? this.analyze() : analysis;
  }

  private wordAt(text: string, context: Extract<CursorContext, { kind: "expression" }>, offset: number) {
    const end = wordEnd(text, offset);
    const chain = trailingChain(text.slice(context.start, end));
    const start = context.start + chain.wordStart;
    if (start === end || chain.inString || /^\d/.test(text.slice(start, end))) {
      return null;
    }
    return { chain, start, end, word: text.slice(start, end) };
  }

  /**
   * Runs `ask` against the view's type-check file with `code` placed in the
   * scope of the expression at the cursor. The expression itself is replaced
   * by a placeholder so an incomplete expression does not stop the view from
   * being checked.
   */
  private withProbe<T>(
    fileName: string,
    text: string,
    context: Extract<CursorContext, { kind: "expression" }>,
    code: string,
    ask: (service: ts.LanguageService, probe: ProbeFile) => T,
  ): T | null {
    const rest = context.closed ? text.slice(context.end) : `${context.delimiter}${text.slice(context.end)}`;
    const modified = `${text.slice(0, context.start)}${PLACEHOLDER}${rest}`;
    const probe = this.current(fileName).probe(fileName, modified, { position: positionAt(text, context.start), code });
    if (!probe) {
      return null;
    }
    this.probeOverride = { fileName: probe.fileName, text: probe.text };
    try {
      return ask(this.languageService(), probe);
    } finally {
      this.probeOverride = null;
    }
  }

  private definitionLocation(service: ts.LanguageService, probe: ProbeFile, definition: ts.DefinitionInfo, templateText: string, word: string): EditorLocation[] {
    const file = path.resolve(definition.fileName);
    const start = definition.textSpan.start;
    if (file === probe.fileName) {
      const position = positionAt(probe.text, start);
      if (start < probe.originalLength) {
        return [{ file, ...position }];
      }
      // A template variable: its declaration is generated from `*for`; point at `let <name>` before the items.
      const template = probe.lines.get(position.line - 1);
      if (!template) {
        return [];
      }
      const items = offsetAt(templateText, template);
      const declaration = templateText.lastIndexOf(`let ${word}`, items);
      const at = declaration !== -1 && items - declaration < 200 ? positionAt(templateText, declaration + 4) : template;
      return [{ file: probe.templateFile, ...at }];
    }
    if (this.analysis?.virtualFiles.has(file) || file.endsWith("__midas-dom-probe.ts")) {
      return [];
    }
    const sourceFile = service.getProgram()?.getSourceFile(definition.fileName);
    if (!sourceFile) {
      return [];
    }
    const { line, character } = sourceFile.getLineAndCharacterOfPosition(start);
    return [{ file, line: line + 1, column: character + 1 }];
  }

  private location(source: SourceLocation): EditorLocation {
    return { file: path.resolve(this.root, source.file), line: source.line, column: source.column };
  }

  // ---- TypeScript language service ---------------------------------------

  private text(fileName: string): string | undefined {
    const key = path.resolve(fileName);
    if (this.probeOverride?.fileName === key) {
      return this.probeOverride.text;
    }
    return this.analysis?.virtualFiles.get(key) ?? this.overlay.get(key) ?? ts.sys.readFile(fileName);
  }

  private version(fileName: string): string {
    const key = path.resolve(fileName);
    const generated = this.probeOverride?.fileName === key ? this.probeOverride.text : (this.analysis?.virtualFiles.get(key) ?? this.overlay.get(key));
    if (generated === undefined) {
      return `m${ts.sys.getModifiedTime?.(fileName)?.getTime() ?? 0}`;
    }
    const known = this.versions.get(key);
    if (known?.text === generated) {
      return `t${known.version}`;
    }
    const version = ++this.nextVersion;
    this.versions.set(key, { text: generated, version });
    return `t${version}`;
  }

  private languageService(): ts.LanguageService {
    if (!this.service) {
      const host: ts.LanguageServiceHost = {
        getCompilationSettings: () => this.config.parsed.options,
        getScriptFileNames: () => {
          const files = [...this.config.sourceFiles, ...(this.analysis?.virtualFiles.keys() ?? [])];
          return this.probeOverride && !files.includes(this.probeOverride.fileName) ? [...files, this.probeOverride.fileName] : files;
        },
        getScriptVersion: (fileName) => this.version(fileName),
        getScriptSnapshot: (fileName) => {
          const text = this.text(fileName);
          return text === undefined ? undefined : ts.ScriptSnapshot.fromString(text);
        },
        getCurrentDirectory: () => this.root,
        getDefaultLibFileName: (options) => ts.getDefaultLibFilePath(options),
        fileExists: (fileName) => this.text(fileName) !== undefined,
        readFile: (fileName) => this.text(fileName),
        readDirectory: ts.sys.readDirectory,
        directoryExists: ts.sys.directoryExists,
        getDirectories: ts.sys.getDirectories,
      };
      this.service = ts.createLanguageService(host, ts.createDocumentRegistry());
    }
    return this.service;
  }

  dispose(): void {
    this.service?.dispose();
    this.service = null;
  }
}

/** 1-based line and column of `offset` in `text`. */
export function positionAt(text: string, offset: number): Position {
  let line = 1;
  let lineStart = 0;
  for (let index = text.indexOf("\n"); index !== -1 && index < offset; index = text.indexOf("\n", index + 1)) {
    line++;
    lineStart = index + 1;
  }
  return { line, column: offset - lineStart + 1 };
}

/** Offset of a 1-based line and column in `text`. */
export function offsetAt(text: string, position: Position): number {
  let offset = 0;
  for (let line = 1; line < position.line; line++) {
    const next = text.indexOf("\n", offset);
    if (next === -1) {
      return text.length;
    }
    offset = next + 1;
  }
  return Math.min(text.length, offset + position.column - 1);
}

function codeBlock(code: string): string {
  return `\`\`\`ts\n${code}\n\`\`\``;
}

/** Removes generated names from TypeScript's descriptions. */
function clean(text: string): string {
  return text.replace(/__MidasTcb_(\w+)/g, "$1").replace(/Required<__MidasPartialInputs>|__MidasPartialInputs/g, "partial inputs");
}
