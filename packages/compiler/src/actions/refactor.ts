import path from "node:path";
import { pipeName } from "@midasjs/core/routing";
import ts from "typescript";
import { readProjectConfig } from "../model/analyzer.js";
import type { ComponentEntity, Entity, PartialEntity, PipeEntity, RouteEntry, SemanticModel } from "../model/schema.js";
import { findEntity, findRoute, kebabCase } from "./generators.js";
import { findClass, objectAt } from "./source-edits.js";
import { ActionError, Workspace, type ActionPlan } from "./workspace.js";

// Removing and renaming entities. References in TypeScript come from the
// TypeScript language service; references in views (selectors, pipe names,
// partial elements) come from the semantic model and the view files.

/** Entity kinds `remove` and `rename` accept. */
export type RefactorKind = "component" | "page" | "abstract-component" | "behavior" | "partial" | "service" | "pipe" | "guard" | "model" | "module" | "router";

const REMOVABLE: ReadonlySet<RefactorKind> = new Set(["component", "page", "abstract-component", "behavior", "partial", "service", "pipe", "guard", "model"]);

/** Decorator array options that only register an entity; references there are removed with it. */
const REGISTRATION_LISTS = new Set(["components", "services", "pipes", "behaviors", "exports"]);

const KIND_SUFFIXES = ["Component", "Page", "Service", "Pipe", "Behavior", "Module", "Router", "Guard"];

interface Usage {
  readonly file: string;
  readonly line: number;
  readonly text: string;
}

function parse(text: string, fileName: string): ts.SourceFile {
  return ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
}

function entityOf(model: SemanticModel, kind: RefactorKind, name: string): Entity {
  const kinds: Entity["kind"][] = kind === "page" ? ["component"] : [kind];
  const entity = kind === "partial" ? model.entities.find((candidate) => candidate.kind === "partial" && (candidate.name === name || (candidate as PartialEntity).element === name)) : findEntity(model, kinds, name);
  if (!entity || (kind === "page" && !(entity as ComponentEntity).page)) {
    throw new ActionError("ENTITY_NOT_FOUND", `No ${kind} named '${name}'.`, { kind, name }, [`mds ${kind === "page" ? "page" : kind} list`]);
  }
  return entity;
}

/** All view and partial files of the application, root-relative. */
function viewFiles(model: SemanticModel): string[] {
  const files = new Set<string>();
  for (const entity of model.entities) {
    if ("view" in entity && entity.view) {
      files.add(entity.view.file);
    }
    if (entity.kind === "partial") {
      files.add(entity.source.file);
    }
  }
  return [...files].sort();
}

function lineAt(text: string, index: number): { line: number; text: string } {
  const line = text.slice(0, index).split("\n").length;
  return { line, text: text.split("\n")[line - 1]!.trim() };
}

/** Elements in views matching a tag name, with their locations. */
function tagUsages(workspace: Workspace, model: SemanticModel, tag: string): Usage[] {
  const usages: Usage[] = [];
  const pattern = new RegExp(`<${escape(tag)}(?=[\\s/>])`, "g");
  for (const file of viewFiles(model)) {
    const text = workspace.read(file);
    for (const match of text.matchAll(pattern)) {
      usages.push({ file, ...lineAt(text, match.index) });
    }
  }
  return usages;
}

function escape(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** A pipe used in a view: `| name`, not `||`. */
function pipePattern(name: string): RegExp {
  return new RegExp(`(?<!\\|)(\\|\\s*)${escape(name)}\\b`, "g");
}

// ---- TypeScript language service -------------------------------------------

class ProjectLanguage {
  readonly service: ts.LanguageService;
  private readonly files: readonly string[];

  constructor(
    private readonly workspace: Workspace,
    root: string,
  ) {
    const config = readProjectConfig(root);
    this.files = config.sourceFiles;
    const host: ts.LanguageServiceHost = {
      getCompilationSettings: () => config.parsed.options,
      getScriptFileNames: () => [...this.files],
      getScriptVersion: () => "0",
      getScriptSnapshot: (fileName) => {
        const text = ts.sys.readFile(fileName);
        return text === undefined ? undefined : ts.ScriptSnapshot.fromString(text);
      },
      getCurrentDirectory: () => config.root,
      getDefaultLibFileName: (options) => ts.getDefaultLibFilePath(options),
      fileExists: ts.sys.fileExists,
      readFile: ts.sys.readFile,
      readDirectory: ts.sys.readDirectory,
      directoryExists: ts.sys.directoryExists,
      getDirectories: ts.sys.getDirectories,
    };
    this.service = ts.createLanguageService(host, ts.createDocumentRegistry());
  }

  /** Position of a class's name in its file. */
  classPosition(entity: Entity): { fileName: string; position: number } {
    const fileName = this.workspace.absolute(entity.source.file);
    const source = parse(this.workspace.read(entity.source.file), fileName);
    const declaration =
      findClass(source, entity.name) ??
      source.statements.find(
        (statement): statement is ts.InterfaceDeclaration | ts.TypeAliasDeclaration =>
          (ts.isInterfaceDeclaration(statement) || ts.isTypeAliasDeclaration(statement)) && statement.name.text === entity.name,
      );
    if (!declaration?.name) {
      throw new ActionError("ENTITY_SOURCE_NOT_FOUND", `Cannot find '${entity.name}' in '${entity.source.file}'.`, { file: entity.source.file });
    }
    return { fileName, position: declaration.name.getStart() };
  }

  /** References to an entity outside its declaration, as root-relative file and node. */
  references(entity: Entity): Array<{ file: string; start: number }> {
    const { fileName, position } = this.classPosition(entity);
    const result: Array<{ file: string; start: number }> = [];
    for (const symbol of this.service.findReferences(fileName, position) ?? []) {
      for (const reference of symbol.references) {
        if (!reference.isDefinition) {
          result.push({ file: this.workspace.relative(reference.fileName), start: reference.textSpan.start });
        }
      }
    }
    return result;
  }
}

/** The innermost node containing a position. */
function nodeAt(source: ts.SourceFile, position: number): ts.Node {
  let found: ts.Node = source;
  const visit = (node: ts.Node): void => {
    if (node.getStart() <= position && position < node.end) {
      found = node;
      ts.forEachChild(node, visit);
    }
  };
  ts.forEachChild(source, visit);
  return found;
}

/** `import` specifiers, and elements of decorator registration arrays (`components: [X]`), can be removed with the entity. */
function isRemovableReference(node: ts.Node): boolean {
  if (ts.isImportSpecifier(node.parent) || ts.isImportClause(node.parent)) {
    return true;
  }
  const array = node.parent;
  const property = array?.parent;
  if (!array || !ts.isArrayLiteralExpression(array) || !property || !ts.isPropertyAssignment(property)) {
    return false;
  }
  const key = ts.isIdentifier(property.name) || ts.isStringLiteral(property.name) ? property.name.text : "";
  const call = property.parent?.parent;
  return REGISTRATION_LISTS.has(key) && call !== undefined && ts.isCallExpression(call) && ts.isDecorator(call.parent);
}

// ---- source edits ------------------------------------------------------------

/** Removes one element of an array literal, keeping the array's layout. */
function removeElement(text: string, source: ts.SourceFile, array: ts.ArrayLiteralExpression, element: ts.Expression): string {
  const elements = array.elements;
  const index = elements.indexOf(element);
  const multiline = source.getLineAndCharacterOfPosition(array.getStart()).line !== source.getLineAndCharacterOfPosition(elements[0]!.getStart()).line;
  if (elements.length === 1) {
    return text.slice(0, array.getStart() + 1) + text.slice(array.end - 1);
  }
  if (multiline) {
    const lineStart = text.lastIndexOf("\n", element.getStart() - 1) + 1;
    const isLast = index === elements.length - 1;
    if (isLast && !elements.hasTrailingComma) {
      return text.slice(0, elements[index - 1]!.end) + text.slice(element.end);
    }
    const comma = text.indexOf(",", element.end);
    const lineEnd = text.indexOf("\n", comma);
    return text.slice(0, lineStart) + text.slice(lineEnd + 1);
  }
  if (index < elements.length - 1) {
    return text.slice(0, element.getStart()) + text.slice(elements[index + 1]!.getStart());
  }
  return text.slice(0, elements[index - 1]!.end) + text.slice(element.end);
}

/** Removes `name` from every decorator registration array in a file, then its import when unused. */
function removeRegistrations(text: string, fileName: string, name: string): string {
  for (;;) {
    const source = parse(text, fileName);
    let target: { array: ts.ArrayLiteralExpression; element: ts.Expression } | null = null;
    const visit = (node: ts.Node): void => {
      if (target) {
        return;
      }
      if (ts.isIdentifier(node) && node.text === name && isRemovableReference(node) && ts.isArrayLiteralExpression(node.parent)) {
        target = { array: node.parent, element: node };
        return;
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
    if (!target) {
      return removeUnusedImport(text, fileName, name);
    }
    const found: { array: ts.ArrayLiteralExpression; element: ts.Expression } = target;
    text = removeElement(text, source, found.array, found.element);
  }
}

/** Removes `name` from a file's imports when nothing else in the file refers to it. */
function removeUnusedImport(text: string, fileName: string, name: string): string {
  const source = parse(text, fileName);
  let used = false;
  const visit = (node: ts.Node): void => {
    if (used || ts.isImportDeclaration(node)) {
      return;
    }
    if (ts.isIdentifier(node) && node.text === name) {
      used = true;
      return;
    }
    ts.forEachChild(node, visit);
  };
  ts.forEachChild(source, visit);
  if (used) {
    return text;
  }
  for (const statement of source.statements) {
    if (!ts.isImportDeclaration(statement) || !statement.importClause) {
      continue;
    }
    const clause = statement.importClause;
    const bindings = clause.namedBindings && ts.isNamedImports(clause.namedBindings) ? clause.namedBindings.elements : undefined;
    const specifier = bindings?.find((element) => element.name.text === name);
    if (!specifier) {
      continue;
    }
    if (bindings!.length === 1 && !clause.name) {
      const end = text.indexOf("\n", statement.end);
      return text.slice(0, statement.getStart()) + text.slice(end === -1 ? statement.end : end + 1);
    }
    const index = bindings!.indexOf(specifier);
    return index < bindings!.length - 1
      ? text.slice(0, specifier.getStart()) + text.slice(bindings![index + 1]!.getStart())
      : text.slice(0, bindings![index - 1]!.end) + text.slice(specifier.end);
  }
  return text;
}

/** Removes string elements (partial paths in `partials` / `exports`) that resolve to a file. */
function removePathElements(text: string, fileName: string, target: string, moduleFile: string): string {
  for (;;) {
    const source = parse(text, fileName);
    let found: { array: ts.ArrayLiteralExpression; element: ts.Expression } | null = null;
    const visit = (node: ts.Node): void => {
      if (found) {
        return;
      }
      if (ts.isStringLiteral(node) && ts.isArrayLiteralExpression(node.parent) && path.posix.join(path.posix.dirname(moduleFile), node.text) === target) {
        found = { array: node.parent, element: node };
        return;
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
    if (!found) {
      return text;
    }
    const match: { array: ts.ArrayLiteralExpression; element: ts.Expression } = found;
    text = removeElement(text, source, match.array, match.element);
  }
}

/** Other exported declarations in an entity's file (which a removal would delete too). */
function otherExports(text: string, fileName: string, name: string): string[] {
  const source = parse(text, fileName);
  const names: string[] = [];
  for (const statement of source.statements) {
    const exported = ts.canHaveModifiers(statement) && ts.getModifiers(statement)?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword);
    if (ts.isExportDeclaration(statement) || ts.isExportAssignment(statement)) {
      names.push(statement.getText().slice(0, 60));
    } else if (exported) {
      const declared = ts.isVariableStatement(statement)
        ? statement.declarationList.declarations.map((declaration) => declaration.name.getText())
        : [(statement as ts.DeclarationStatement).name?.getText() ?? "(default)"];
      names.push(...declared.filter((declared) => declared !== name));
    }
  }
  return names;
}

/** `<dir>/<base>.spec.ts` next to a source file, if present. */
function specFile(workspace: Workspace, sourceFile: string): string | null {
  const spec = sourceFile.replace(/\.ts$/, ".spec.ts");
  return spec !== sourceFile && workspace.exists(spec) ? spec : null;
}

// ---- remove -------------------------------------------------------------------

function routesTo(model: SemanticModel, id: string): RouteEntry[] {
  const found: RouteEntry[] = [];
  const visit = (routes: readonly RouteEntry[]) =>
    routes.forEach((route) => {
      if (route.component === id) {
        found.push(route);
      }
      visit(route.children);
    });
  for (const entity of model.entities) {
    if (entity.kind === "router") {
      visit(entity.routes);
    }
  }
  return found;
}

function inUse(entity: Entity, all: readonly Usage[], next: readonly string[]): ActionError {
  const usages = [...new Map(all.map((usage) => [`${usage.file}:${usage.line}`, usage])).values()];
  const listing = usages.slice(0, 12).map((usage) => `${usage.file}:${usage.line}  ${usage.text}`);
  return new ActionError(
    "ENTITY_IN_USE",
    `'${entity.name}' is still used in ${usages.length} place(s); remove those uses first:\n${listing.join("\n")}${usages.length > listing.length ? "\n..." : ""}`,
    { entity: entity.id, usages },
    next,
  );
}

/**
 * Removes an entity: unregisters it from modules (and component `services`),
 * deletes its source, view, styles, and colocated spec file. Refuses while
 * anything else still uses it.
 */
export function planRemove(root: string, model: SemanticModel, kind: RefactorKind, name: string): ActionPlan {
  if (!REMOVABLE.has(kind)) {
    throw new ActionError("REMOVE_UNSUPPORTED", `'${kind} remove' is not supported; edit the source directly.`, { kind });
  }
  const workspace = new Workspace(root);
  const entity = entityOf(model, kind, name);
  return entity.kind === "partial" ? removePartial(workspace, model, entity) : removeClass(workspace, model, entity);
}

function removeClass(workspace: Workspace, model: SemanticModel, entity: Entity): ActionPlan {
  const sourceFile = entity.source.file;
  const spec = specFile(workspace, sourceFile);
  const usages: Usage[] = [];
  const next: string[] = [];

  // Views: selectors and pipe names.
  if (entity.kind === "component") {
    for (const route of routesTo(model, entity.id)) {
      usages.push({ file: route.source.file, line: route.source.line, text: `route ${route.fullPath}` });
      next.push(`mds route remove ${entity.name}`);
    }
    if (entity.selector && !entity.page) {
      const own = new Set([entity.view?.file]);
      usages.push(...tagUsages(workspace, model, entity.selector).filter((usage) => !own.has(usage.file)));
    }
  }
  if (entity.kind === "pipe") {
    for (const file of viewFiles(model)) {
      const text = workspace.read(file);
      for (const match of text.matchAll(pipePattern((entity as PipeEntity).pipeName))) {
        usages.push({ file, ...lineAt(text, match.index) });
      }
    }
  }

  // TypeScript references.
  const language = new ProjectLanguage(workspace, workspace.root);
  const registrations = new Set<string>();
  for (const reference of language.references(entity)) {
    if (reference.file === sourceFile || reference.file === spec) {
      continue;
    }
    const text = workspace.read(reference.file);
    const node = nodeAt(parse(text, workspace.absolute(reference.file)), reference.start);
    if (isRemovableReference(node)) {
      registrations.add(reference.file);
    } else {
      usages.push({ file: reference.file, ...lineAt(text, reference.start) });
    }
  }
  if (usages.length) {
    throw inUse(entity, usages, [...next, `mds ${entity.kind === "component" && entity.page ? "page" : entity.kind} inspect ${entity.name}`]);
  }

  const shared = otherExports(workspace.read(sourceFile), workspace.absolute(sourceFile), entity.name);
  if (shared.length) {
    throw new ActionError(
      "ENTITY_FILE_SHARED",
      `'${sourceFile}' also exports ${shared.join(", ")}; move '${entity.name}' or those declarations first, or delete the class by hand.`,
      { file: sourceFile, exports: shared },
    );
  }

  for (const file of [...registrations].sort()) {
    workspace.update(file, removeRegistrations(workspace.read(file), workspace.absolute(file), entity.name), `unregister ${entity.name}`);
  }
  workspace.delete(sourceFile, `delete ${entity.name}`);
  const owned = new Set<string>();
  if ("view" in entity && entity.view) {
    owned.add(entity.view.file);
  }
  if ("styles" in entity && entity.styles) {
    owned.add(entity.styles.file);
  }
  for (const file of owned) {
    const sharedWith = model.entities.filter((other) => other.id !== entity.id && "view" in other && (other.view?.file === file || ("styles" in other && other.styles?.file === file)));
    if (sharedWith.length === 0 && workspace.exists(file)) {
      workspace.delete(file, `delete ${file.endsWith(".css") ? "styles" : "view"} of ${entity.name}`);
    }
  }
  if (spec) {
    workspace.delete(spec, `delete tests of ${entity.name}`);
  }
  return workspace.plan(`Remove ${entity.kind === "component" && entity.page ? "page" : entity.kind} ${entity.name}`);
}

function removePartial(workspace: Workspace, model: SemanticModel, entity: PartialEntity): ActionPlan {
  const usages = tagUsages(workspace, model, entity.element).filter((usage) => usage.file !== entity.source.file);
  if (usages.length) {
    throw inUse(entity, usages, [`mds partial inspect ${entity.name}`]);
  }
  for (const module of model.entities) {
    if (module.kind === "module") {
      const text = workspace.read(module.source.file);
      workspace.update(module.source.file, removePathElements(text, workspace.absolute(module.source.file), entity.source.file, module.source.file), `unregister partial ${entity.name}`);
    }
  }
  workspace.delete(entity.source.file, `delete partial ${entity.name}`);
  return workspace.plan(`Remove partial ${entity.name}`);
}

// ---- references ---------------------------------------------------------------

/** How a reference uses an entity. */
export type ReferenceKind = "import" | "registration" | "injection" | "view" | "route" | "extends" | "test" | "code";

/** One place that uses an entity, 1-based. */
export interface EntityReference {
  readonly kind: ReferenceKind;
  readonly file: string;
  readonly line: number;
  readonly column: number;
  /** The trimmed source line. */
  readonly text: string;
}

export interface ReferenceReport {
  readonly entity: string;
  readonly references: readonly EntityReference[];
}

function locate(text: string, index: number): { line: number; column: number; text: string } {
  const before = text.slice(0, index);
  const line = before.split("\n").length;
  return { line, column: index - before.lastIndexOf("\n"), text: text.split("\n")[line - 1]!.trim() };
}

/** The type of a constructor parameter: `constructor(private readonly books: BookService)`. */
function isInjection(node: ts.Node): boolean {
  const reference = node.parent;
  const parameter = reference?.parent;
  return !!reference && ts.isTypeReferenceNode(reference) && !!parameter && ts.isParameter(parameter) && parameter.type === reference && ts.isConstructorDeclaration(parameter.parent);
}

/** Inside `@Router({ routes: [...] })`: a routed component or a guard. */
function inRouterDecorator(node: ts.Node): boolean {
  for (let current: ts.Node | undefined = node; current; current = current.parent) {
    if (ts.isDecorator(current)) {
      const call = current.expression;
      return ts.isCallExpression(call) && ts.isIdentifier(call.expression) && call.expression.text === "Router";
    }
  }
  return false;
}

const TEST_FILE = /\.(spec|test)\.[cm]?[tj]sx?$/;

/**
 * Every place an entity is used: TypeScript references (imports, module
 * registrations, injection, `extends`, tests, other code), view usages
 * (selectors, pipe names, partial elements), and routes that render it.
 */
export function findReferences(root: string, model: SemanticModel, kind: RefactorKind, name: string): ReferenceReport {
  const workspace = new Workspace(root);
  const entity = entityOf(model, kind, name);
  const found: EntityReference[] = [];
  /** Routes from the model; added at the end unless a TypeScript reference already points into them. */
  const routes: EntityReference[] = [];
  const views = (pattern: RegExp, skip: ReadonlySet<string | undefined>) => {
    for (const file of viewFiles(model)) {
      if (skip.has(file)) continue;
      const text = workspace.read(file);
      for (const match of text.matchAll(pattern)) {
        found.push({ kind: "view", file, ...locate(text, match.index + (match[1]?.length ?? 0)) });
      }
    }
  };

  if (entity.kind === "partial") {
    views(new RegExp(`<${escape(entity.element)}(?=[\\s/>])`, "g"), new Set([entity.source.file]));
    const fileName = path.posix.basename(entity.source.file);
    for (const module of model.entities) {
      if (module.kind === "module" && module.partials.includes(entity.id)) {
        const text = workspace.read(module.source.file);
        const index = text.indexOf(fileName);
        if (index >= 0) found.push({ kind: "registration", file: module.source.file, ...locate(text, index) });
      }
    }
  } else {
    if (entity.kind === "component") {
      for (const route of routesTo(model, entity.id)) {
        const text = workspace.read(route.source.file);
        const lines = text.split("\n");
        routes.push({ kind: "route", file: route.source.file, line: route.source.line, column: route.source.column, text: lines[route.source.line - 1]?.trim() ?? "" });
      }
      if (entity.selector && !entity.page) {
        views(new RegExp(`<${escape(entity.selector)}(?=[\\s/>])`, "g"), new Set([entity.view?.file]));
      }
    }
    if (entity.kind === "pipe") {
      views(pipePattern((entity as PipeEntity).pipeName), new Set());
    }
    const language = new ProjectLanguage(workspace, workspace.root);
    for (const reference of language.references(entity)) {
      const text = workspace.read(reference.file);
      const node = nodeAt(parse(text, workspace.absolute(reference.file)), reference.start);
      const heritage = node.parent && ts.isExpressionWithTypeArguments(node.parent) && ts.isHeritageClause(node.parent.parent);
      const kindOf: ReferenceKind =
        ts.isImportSpecifier(node.parent) || ts.isImportClause(node.parent)
          ? "import"
          : TEST_FILE.test(reference.file)
            ? "test"
            : isRemovableReference(node)
              ? "registration"
              : heritage
                ? "extends"
                : isInjection(node)
                  ? "injection"
                  : inRouterDecorator(node)
                    ? "route"
                    : "code";
      found.push({ kind: kindOf, file: reference.file, ...locate(text, reference.start) });
    }
  }
  // A route found both in the model and as a TypeScript reference is listed once, at the reference.
  const routeLines = new Set(found.filter((reference) => reference.kind === "route").map((reference) => `${reference.file}:${reference.line}`));
  found.push(...routes.filter((route) => !routeLines.has(`${route.file}:${route.line}`)));
  const unique = [...new Map(found.map((reference) => [`${reference.file}:${reference.line}:${reference.column}:${reference.kind}`, reference])).values()];
  unique.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line || a.column - b.column);
  return { entity: entity.id, references: unique };
}

// ---- rename -------------------------------------------------------------------

/** Name without its kind suffix: `TodoItemComponent` -> `TodoItem`. */
function stem(name: string): string {
  const suffix = KIND_SUFFIXES.find((candidate) => name.endsWith(candidate) && name !== candidate);
  return suffix ? name.slice(0, -suffix.length) : name;
}

function renamedFile(file: string, oldStem: string, newStem: string): string | null {
  const base = path.posix.basename(file);
  return base.startsWith(`${oldStem}.`) ? path.posix.join(path.posix.dirname(file), `${newStem}${base.slice(oldStem.length)}`) : null;
}

interface TextEdit {
  readonly start: number;
  readonly end: number;
  readonly text: string;
}

function applyEdits(text: string, edits: readonly TextEdit[]): string {
  const unique = new Map(edits.map((edit) => [`${edit.start}:${edit.end}:${edit.text}`, edit]));
  const sorted = [...unique.values()].sort((a, b) => b.start - a.start);
  let result = text;
  let limit = Infinity;
  for (const edit of sorted) {
    if (edit.end > limit) {
      continue; // overlapping edit: the later (outer) one already applied
    }
    result = result.slice(0, edit.start) + edit.text + result.slice(edit.end);
    limit = edit.start;
  }
  return result;
}

export interface RenameOptions {
  /** New Component selector (components only). Default: follows the new name when the old selector followed the old name. */
  readonly selector?: string;
}

/**
 * Renames an entity: the class and every TypeScript reference (with the
 * language service), its files (`todo-item.component.*` -> `task-item.component.*`)
 * and their import paths, and view usages of its selector or pipe name.
 */
export function planRename(root: string, model: SemanticModel, kind: RefactorKind, oldName: string, newName: string, options: RenameOptions = {}): ActionPlan {
  const workspace = new Workspace(root);
  const entity = entityOf(model, kind, oldName);
  if (entity.kind === "partial") {
    return renamePartial(workspace, model, entity, newName);
  }
  if (!/^[A-Z][A-Za-z0-9]*$/.test(newName)) {
    throw new ActionError("INVALID_NAME", `'${newName}' is not a PascalCase class name.`, { name: newName });
  }
  if (newName === entity.name) {
    throw new ActionError("SAME_NAME", `'${entity.name}' already has that name.`, { name: newName });
  }
  const clash = model.entities.find((candidate) => candidate.name === newName);
  if (clash) {
    throw new ActionError("NAME_TAKEN", `'${newName}' is already ${clash.id}.`, { name: newName, entity: clash.id });
  }

  const language = new ProjectLanguage(workspace, root);
  const edits = new Map<string, TextEdit[]>();
  const addEdit = (file: string, edit: TextEdit) => edits.set(file, [...(edits.get(file) ?? []), edit]);
  const { fileName, position } = language.classPosition(entity);
  for (const location of language.service.findRenameLocations(fileName, position, false, false, { providePrefixAndSuffixTextForRename: true }) ?? []) {
    addEdit(workspace.relative(location.fileName), {
      start: location.textSpan.start,
      end: location.textSpan.start + location.textSpan.length,
      text: `${location.prefixText ?? ""}${newName}${location.suffixText ?? ""}`,
    });
  }

  // Files that follow the old name move with it; imports of moved TypeScript files are updated.
  const oldStem = kebabCase(stem(entity.name));
  const newStem = kebabCase(stem(newName));
  const sourceFile = entity.source.file;
  const candidates = [sourceFile, specFile(workspace, sourceFile), "view" in entity ? entity.view?.file : null, "styles" in entity ? entity.styles?.file : null];
  const moves = new Map<string, string>();
  for (const file of candidates) {
    const target = file ? renamedFile(file, oldStem, newStem) : null;
    if (file && target && !moves.has(file)) {
      moves.set(file, target);
    }
  }
  for (const [from, to] of moves) {
    if (!from.endsWith(".ts")) {
      continue;
    }
    const slashes = (file: string) => workspace.absolute(file).replace(/\\/g, "/");
    for (const change of language.service.getEditsForFileRename(slashes(from), slashes(to), {}, { importModuleSpecifierEnding: "js" })) {
      for (const textChange of change.textChanges) {
        addEdit(workspace.relative(change.fileName), { start: textChange.span.start, end: textChange.span.start + textChange.span.length, text: textChange.newText });
      }
    }
  }

  for (const [file, fileEdits] of edits) {
    workspace.update(file, applyEdits(workspace.read(file), fileEdits), `rename ${entity.name} to ${newName}`);
  }

  // `view` / `styles` paths in the class's own decorator.
  let classText = workspace.read(sourceFile);
  for (const [from, to] of moves) {
    if (!from.endsWith(".ts")) {
      const oldBase = path.posix.basename(from);
      const newBase = path.posix.basename(to);
      classText = classText.replace(new RegExp(`(["'])((?:\\.{1,2}/)?(?:[^"'\\n]*/)?)${escape(oldBase)}\\1`, "g"), (_match, quote: string, prefix: string) => `${quote}${prefix}${newBase}${quote}`);
    }
  }
  workspace.update(sourceFile, classText, `update file paths of ${newName}`);

  // View usages.
  if (entity.kind === "component" && !entity.page && entity.selector) {
    const conventional = kebabCase(stem(entity.name));
    const selector = options.selector ?? (entity.selector === conventional ? kebabCase(stem(newName)) : entity.selector);
    if (selector !== entity.selector) {
      if (!selector.includes("-")) {
        throw new ActionError("INVALID_SELECTOR", `Selector '${selector}' has no hyphen; custom element names need one. Pass --selector.`, { selector });
      }
      workspace.update(
        sourceFile,
        workspace.read(sourceFile).replace(new RegExp(`(selector\\s*:\\s*)(["'])${escape(entity.selector)}\\2`), `$1$2${selector}$2`),
        `selector '${entity.selector}' -> '${selector}'`,
      );
      replaceInViews(workspace, model, new RegExp(`(</?)${escape(entity.selector)}(?=[\\s/>])`, "g"), `$1${selector}`, `<${entity.selector}> -> <${selector}>`);
    }
  } else if (entity.kind === "component" && entity.page && options.selector) {
    throw new ActionError("PAGE_SELECTOR", "Pages are not placed in views; their selector follows the class name.", {});
  }
  if (entity.kind === "pipe" && entity.pipeName === pipeName(entity.name) && !/\bname\s*:/.test(workspace.read(sourceFile))) {
    const renamed = pipeName(newName);
    replaceInViews(workspace, model, pipePattern(entity.pipeName), `$1${renamed}`, `pipe '${entity.pipeName}' -> '${renamed}'`);
  }

  for (const [from, to] of moves) {
    workspace.move(from, to, `move to ${to}`);
  }
  return workspace.plan(`Rename ${entity.name} to ${newName}`);
}

function replaceInViews(workspace: Workspace, model: SemanticModel, pattern: RegExp, replacement: string, description: string): void {
  for (const file of viewFiles(model)) {
    const text = workspace.read(file);
    workspace.update(file, text.replace(pattern, replacement), description);
  }
}

function renamePartial(workspace: Workspace, model: SemanticModel, entity: PartialEntity, newName: string): ActionPlan {
  const element = newName.replace(/^partial-/, "");
  if (!/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(element)) {
    throw new ActionError("INVALID_NAME", `'${newName}' is not a kebab-case partial name.`, { name: newName });
  }
  const oldElement = entity.element.replace(/^partial-/, "");
  if (model.entities.some((candidate) => candidate.kind === "partial" && candidate.element === `partial-${element}`)) {
    throw new ActionError("NAME_TAKEN", `A partial named '${element}' already exists.`, { name: element });
  }
  const from = entity.source.file;
  const to = renamedFile(from, oldElement, element) ?? path.posix.join(path.posix.dirname(from), `${element}.partial.html`);
  replaceInViews(workspace, model, new RegExp(`(</?)partial-${escape(oldElement)}(?=[\\s/>])`, "g"), `$1partial-${element}`, `<partial-${oldElement}> -> <partial-${element}>`);
  for (const module of model.entities) {
    if (module.kind !== "module") {
      continue;
    }
    const text = workspace.read(module.source.file);
    const source = parse(text, workspace.absolute(module.source.file));
    const edits: TextEdit[] = [];
    const visit = (node: ts.Node): void => {
      if (ts.isStringLiteral(node) && ts.isArrayLiteralExpression(node.parent) && path.posix.join(path.posix.dirname(module.source.file), node.text) === from) {
        const relative = path.posix.relative(path.posix.dirname(module.source.file), to);
        edits.push({ start: node.getStart() + 1, end: node.end - 1, text: relative.startsWith(".") ? relative : `./${relative}` });
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
    workspace.update(module.source.file, applyEdits(text, edits), `register partial as ${element}`);
  }
  workspace.move(from, to, `move to ${to}`);
  return workspace.plan(`Rename partial ${oldElement} to ${element}`);
}

// ---- routes ---------------------------------------------------------------------

/** Removes a route (and any child routes) from its router. The routed component stays. */
export function planRouteRemove(root: string, model: SemanticModel, reference: string): ActionPlan {
  const workspace = new Workspace(root);
  const { route, router } = findRoute(model, reference);
  const file = route.source.file;
  const text = workspace.read(file);
  const source = parse(text, workspace.absolute(file));
  const object = objectAt(source, route.source.line, route.source.column);
  if (!ts.isArrayLiteralExpression(object.parent)) {
    throw new ActionError("ROUTE_NOT_EDITABLE", `The route ${route.fullPath} is not an element of a routes array literal.`, { file });
  }
  const children = route.children.length ? ` and its ${route.children.length} child route(s)` : "";
  workspace.update(file, removeElement(text, source, object.parent, object), `remove route ${route.fullPath}${children}`);
  workspace.entities.add(router.id);
  return workspace.plan(`Remove route ${route.fullPath}${children}`);
}
