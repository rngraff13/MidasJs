import type { CommandErrorCode, DiagnosticCode } from "@midasjs/core/internal";
import { createHash } from "node:crypto";
import path from "node:path";
import { BUILT_IN_PIPE_CLASSES } from "@midasjs/core/routing";
import ts from "typescript";
import type { Diagnostic, SourceLocation } from "../diagnostics.js";
import {
  extractFile,
  locationOf,
  referenceListOption,
  stringListOption,
  stringOption,
  StaticReference,
  type ExtractedClass,
  type ExtractedModelType,
  type ExtractedParameter,
} from "../source/extract.js";
import { offsetPosition } from "../template/parser.js";
import { referencedPipes } from "../template/expression.js";
import type { Position } from "../template/ast.js";
import { behaviorViewViolations, bindTemplate, type BoundElement, type BoundNode, type BoundTemplate } from "../template/binder.js";
import { parsePartial, partialNameOf, type ParsedPartial } from "../template/partial.js";
import {
  generatePartialTypeCheckBlock,
  generateTypeCheckBlock,
  TCB_PRELUDE,
  type TcbMapping,
  type TcbProbe,
  type TcbProbeResult,
  type TcbResolver,
  type TypeCheckBlock,
} from "../template/tcb.js";
import { checkArchitecture, readArchitectureConfig } from "./rules.js";
import { analyzeRouting, type ParamCheck, type RouteClass, type RouteContext, type RoutingAnalysis } from "./routes.js";
import { discoverTestFiles } from "./tests.js";
import type {
  AbstractComponentEntity,
  ApplicationBootstrap,
  BehaviorEntity,
  ComponentEntity,
  Dependency,
  Entity,
  EntityId,
  EntityKind,
  GuardEntity,
  Member,
  ModelEntity,
  ModuleEntity,
  PartialEntity,
  PipeEntity,
  PipeReference,
  SemanticModel,
  ServiceEntity,
  TestEntry,
} from "./schema.js";

export interface AnalyzeOptions {
  /** Project root containing `tsconfig.json`. */
  readonly root: string;
  /** Unsaved file contents by absolute path (editors); read instead of the files on disk. */
  readonly overlay?: ReadonlyMap<string, string>;
  /**
   * Parsed source files kept between analyses (editors). Files whose text is
   * unchanged are not parsed again, which makes repeated analysis much faster.
   */
  readonly cache?: SourceFileCache;
}

/** Parsed TypeScript files by absolute path, reused while their text is unchanged. */
export type SourceFileCache = Map<string, ts.SourceFile>;

/** TypeScript diagnostics that are noise inside generated type-check blocks. */
const IGNORED_TCB_CODES = new Set([6133, 6138, 6192, 6196, 6198, 6199, 6205, 7027]);

/** Suffix of the virtual type-check file generated next to each partial. */
const PARTIAL_TCB_SUFFIX = ".midas-tcb.ts";

export function hashContent(content: string): string {
  return createHash("sha256").update(content).digest("hex").slice(0, 16);
}

/** Converts an absolute path to a root-relative path with `/` separators. */
export function relativePath(root: string, fileName: string): string {
  return path.relative(path.resolve(root), path.resolve(fileName)).split(path.sep).join("/");
}

/** A relative ES module specifier from one source file to another (`.ts` -> `.js`). */
function moduleSpecifier(fromFile: string, toFile: string): string {
  const specifier = relativePath(path.dirname(fromFile), toFile).replace(/\.ts$/, ".js");
  return specifier.startsWith(".") ? specifier : `./${specifier}`;
}

export interface ProjectConfig {
  readonly root: string;
  readonly configFile: string;
  readonly parsed: ts.ParsedCommandLine;
  /** Project source files (absolute), excluding `node_modules`. */
  readonly sourceFiles: readonly string[];
}

export class ProjectConfigError extends Error {
  override readonly name = "ProjectConfigError";
  constructor(
    readonly code: CommandErrorCode,
    message: string,
  ) {
    super(message);
  }
}

export function readProjectConfig(root: string): ProjectConfig {
  const absoluteRoot = path.resolve(root);
  const configFile = path.join(absoluteRoot, "tsconfig.json");
  if (!ts.sys.fileExists(configFile)) {
    throw new ProjectConfigError("PROJECT_NOT_FOUND", `No tsconfig.json found in ${absoluteRoot}.`);
  }
  const parsed = ts.getParsedCommandLineOfConfigFile(configFile, {}, {
    ...ts.sys,
    onUnRecoverableConfigFileDiagnostic: (diagnostic) => {
      throw new ProjectConfigError("PROJECT_CONFIG_INVALID", ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n"));
    },
  });
  if (!parsed) {
    throw new ProjectConfigError("PROJECT_CONFIG_INVALID", `Could not parse ${configFile}.`);
  }
  const sourceFiles = parsed.fileNames
    .map((fileName) => path.resolve(fileName))
    .filter((fileName) => !fileName.split(path.sep).includes("node_modules"));
  return { root: absoluteRoot, configFile, parsed, sourceFiles };
}

interface ClassRecord {
  readonly id: EntityId;
  readonly extracted: ExtractedClass;
  readonly fileName: string;
}

interface PartialRecord {
  readonly id: EntityId;
  readonly name: string;
  /** Absolute path of the `.partial.html` file. */
  readonly fileName: string;
  readonly parsed: ParsedPartial;
  readonly registeredBy: EntityId[];
}

/** An interface or type alias Model. */
interface ModelTypeRecord {
  readonly id: EntityId;
  readonly extracted: ExtractedModelType;
  readonly fileName: string;
}

interface ViewRecord {
  readonly owner: ClassRecord;
  readonly fileName: string;
  readonly bound: BoundTemplate;
}

/** Selector and partial-name lookups for one module. */
interface ModuleScope {
  readonly module: EntityId;
  readonly components: ReadonlyMap<string, EntityId>;
  readonly partials: ReadonlyMap<string, EntityId>;
  /** Pipe name -> pipe entity (built-ins are resolved separately). */
  readonly pipes: ReadonlyMap<string, EntityId>;
}

interface ViewUsage {
  readonly uses: EntityId[];
  readonly partials: EntityId[];
  readonly islands: EntityId[];
  readonly pipes: PipeReference[];
}

/**
 * Bump when the analyzer starts producing different content for the same
 * source, so existing indexes are re-analyzed instead of trusted.
 */
export const ANALYZER_REVISION = 8;

/** Builds the semantic model for the project at `options.root`. */
export function analyzeProject(options: AnalyzeOptions): SemanticModel {
  return new Analyzer(readProjectConfig(options.root), options).run();
}

/** What the template editor needs to know about a view or partial file. */
export interface TemplateOwner {
  /** The class the view is checked against, or the partial. */
  readonly entity: EntityId;
  readonly kind: "component" | "abstract-component" | "behavior" | "partial";
  /** Absolute path of the class's file; `null` for a partial. */
  readonly classFile: string | null;
  /** Declaring module whose scope the template sees, or `null`. */
  readonly module: EntityId | null;
}

export interface TemplateScopeEntry {
  /** The tag or pipe name as written in templates. */
  readonly name: string;
  /** The entity, or `framework:pipe:<name>` for a built-in pipe. */
  readonly entity: EntityId;
}

/** Components, partials, and pipes a template may use. */
export interface TemplateScope {
  readonly components: readonly TemplateScopeEntry[];
  /** Tags are `partial-<name>`. */
  readonly partials: readonly (TemplateScopeEntry & { readonly inputs: readonly { readonly name: string; readonly type: string; readonly optional: boolean }[] })[];
  readonly pipes: readonly (TemplateScopeEntry & { readonly className: string })[];
}

/** A generated TypeScript file containing a probe, for the language service. */
export interface ProbeFile {
  /** Absolute path the text stands in for (the class file, or a partial's virtual file). */
  readonly fileName: string;
  readonly text: string;
  /** Offset in `text` where the rewritten probe code starts. */
  readonly offset: number;
  readonly probe: TcbProbeResult;
  /** Length of the original file at the start of `text`; generated code follows. */
  readonly originalLength: number;
  /** Template positions of generated lines (0-based file lines), for mapping results back. */
  readonly lines: ReadonlyMap<number, Position>;
  /** The template file generated lines map to. */
  readonly templateFile: string;
}

/** Analysis kept alive for an editor: the model plus template probing. */
export interface EditorAnalysis {
  readonly model: SemanticModel;
  /** Generated files the project's templates import (partial input types), by absolute path. */
  readonly virtualFiles: ReadonlyMap<string, string>;
  owner(templateFile: string): TemplateOwner | null;
  scope(templateFile: string): TemplateScope | null;
  /**
   * The type-check file for `templateFile` with its current (unsaved) text,
   * plus probe code placed in the scope of the expression starting at
   * `probe.position`. `null` when the file is not a template or no expression
   * starts there.
   */
  probe(templateFile: string, templateText: string, probe: TcbProbe): ProbeFile | null;
}

/** Analyzes the project and keeps what an editor needs to answer questions about templates. */
export function analyzeForEditor(options: AnalyzeOptions): EditorAnalysis {
  const analyzer = new Analyzer(readProjectConfig(options.root), options);
  const model = analyzer.run();
  return analyzer.editorAnalysis(model);
}

class Analyzer {
  private readonly diagnostics: Diagnostic[] = [];
  private readonly sources: Record<string, string> = {};
  private readonly records: ClassRecord[] = [];
  private readonly byNode = new Map<ts.ClassDeclaration, ClassRecord>();
  private readonly byId = new Map<EntityId, ClassRecord>();
  private readonly partialsByFile = new Map<string, PartialRecord>();
  private readonly partialsById = new Map<EntityId, PartialRecord>();
  private readonly views = new Map<EntityId, ViewRecord>();
  /** Scoped styles files, by entity. */
  private readonly styleFiles = new Map<EntityId, string>();
  private readonly modelTypes: ModelTypeRecord[] = [];
  /** Entities using each pipe, filled while building view usage. */
  private readonly pipeUsers = new Map<PipeReference, Set<EntityId>>();
  /** `code@file:line:column` of problems already reported by syntactic extraction. */
  private readonly extractionReported = new Set<string>();
  private readonly program: ts.Program;
  private readonly checker: ts.TypeChecker;
  private readonly host: ts.CompilerHost;
  private readonly overlay: ReadonlyMap<string, string>;
  /** Kept after `run()` for editor probes. */
  private owners = new Map<EntityId, EntityId>();
  private scopes = new Map<EntityId, ModuleScope>();
  private checkedVirtualFiles = new Map<string, string>();

  constructor(
    private readonly config: ProjectConfig,
    options: Pick<AnalyzeOptions, "overlay" | "cache"> = {},
  ) {
    this.overlay = new Map([...(options.overlay ?? new Map<string, string>())].map(([file, text]) => [path.resolve(file), text]));
    this.host = overlayHost(ts.createCompilerHost(config.parsed.options, true), this.overlay, options.cache);
    this.program = ts.createProgram({ rootNames: config.sourceFiles, options: config.parsed.options, host: this.host });
    this.checker = this.program.getTypeChecker();
  }

  /** Reads a file, preferring unsaved editor contents. */
  private readFile(fileName: string): string | undefined {
    return this.overlay.get(path.resolve(fileName)) ?? ts.sys.readFile(fileName);
  }

  run(): SemanticModel {
    this.sources[this.relative(this.config.configFile)] = hashContent(this.readFile(this.config.configFile) ?? "");
    this.collectTypeScriptDiagnostics();
    this.extractEntities();
    const tests = this.collectTests();

    const modules = this.buildModules();
    const owners = this.ownership(modules);
    const scopes = this.moduleScopes(modules);
    this.owners = owners;
    this.scopes = scopes;
    const providers = this.providers(modules);
    this.readViews();
    const application = this.findBootstrap();
    const routing = this.analyzeRouting(modules, owners, scopes, application);
    for (const [id, loadedBy] of routing.moduleLoadedBy) {
      modules.set(id, { ...modules.get(id)!, loadedBy });
    }

    const entities: Entity[] = [...routing.routers];
    const behaviorOwners = new Map<EntityId, EntityId[]>();
    for (const record of this.records) {
      switch (record.extracted.kind) {
        case "module":
          entities.push(modules.get(record.id)!);
          break;
        case "service":
          entities.push(this.buildService(record, providers));
          break;
        case "guard":
          entities.push(this.buildGuard(record, providers, routing.guardUsage.get(record.id) ?? []));
          break;
        case "router":
          break; // built by route analysis
        case "pipe":
        case "model":
          break; // built below, once view usage is known
        case "component":
        case "abstract-component": {
          const entity = this.buildComponentLike(record, owners.get(record.id) ?? null, providers, scopes, routing.componentRoutes);
          entity.behaviors.forEach((behavior) => behaviorOwners.set(behavior, [...(behaviorOwners.get(behavior) ?? []), record.id]));
          entities.push(entity);
          break;
        }
        case "behavior":
          break; // built below, once owners are known
      }
    }
    for (const record of this.records) {
      if (record.extracted.kind === "behavior") {
        entities.push(this.buildBehavior(record, owners.get(record.id) ?? null, providers, scopes, behaviorOwners.get(record.id) ?? []));
      }
    }
    for (const partial of this.partialsById.values()) {
      entities.push(this.buildPartial(partial, owners.get(partial.id) ?? null, scopes));
    }
    for (const record of this.records) {
      if (record.extracted.kind === "pipe") {
        entities.push(this.buildPipe(record, owners.get(record.id) ?? null, providers));
      }
    }
    entities.push(...this.buildModels());

    this.typeCheck(entities, owners, scopes, routing.paramChecks);

    // Project architecture rules (midas.config.json), checked against the finished entities.
    const architecture = readArchitectureConfig(this.config.root);
    if (architecture.file) {
      this.sources[architecture.file] = hashContent(this.readFile(path.join(this.config.root, architecture.file)) ?? "");
      this.diagnostics.push(...architecture.diagnostics, ...checkArchitecture(entities, architecture.rules));
    }

    return {
      schemaVersion: 1,
      analyzer: ANALYZER_REVISION,
      root: this.config.root.split(path.sep).join("/"),
      entities: entities.sort((a, b) => a.id.localeCompare(b.id)),
      diagnostics: dedupe(this.diagnostics),
      sources: Object.fromEntries(Object.entries(this.sources).sort(([a], [b]) => a.localeCompare(b))),
      application,
      tests,
    };
  }

  // ---- utilities -------------------------------------------------------

  private relative(fileName: string): string {
    return relativePath(this.config.root, fileName);
  }

  private report(
    code: DiagnosticCode,
    message: string,
    entity: EntityId,
    location?: SourceLocation,
    severity: "error" | "warning" = "error",
    data?: Readonly<Record<string, string>>,
  ): void {
    if (location && this.extractionReported.has(`${code}@${location.file}:${location.line}:${location.column}`)) {
      return; // the same problem, already reported with a more specific message
    }
    this.diagnostics.push({ code, severity, message, entity, ...(location ? { location } : {}), ...(data ? { data } : {}) });
  }

  private at(fileName: string, position: Position): SourceLocation {
    return { file: this.relative(fileName), ...position };
  }

  /** The entity a class reference (value or type position) resolves to. */
  private resolve(node: ts.Node): ClassRecord | undefined {
    let symbol = this.checker.getSymbolAtLocation(node);
    if (symbol && symbol.flags & ts.SymbolFlags.Alias) {
      symbol = this.checker.getAliasedSymbol(symbol);
    }
    const declaration = symbol?.declarations?.find(ts.isClassDeclaration);
    return declaration ? this.byNode.get(declaration) : undefined;
  }

  private resolveList(owner: ClassRecord, references: readonly StaticReference[], expected: readonly EntityKind[], option: string): EntityId[] {
    const ids: EntityId[] = [];
    for (const reference of references) {
      const target = this.resolve(reference.node);
      if (target && expected.includes(target.extracted.kind)) {
        ids.push(target.id);
      } else {
        this.report(
          "INVALID_REFERENCE",
          `'${reference.name}' in '${option}' of '${owner.extracted.name}' is not a ${expected.join(" or ")}.`,
          owner.id,
          locationOf(reference.node, owner.extracted.location.file),
        );
      }
    }
    return ids;
  }

  // ---- source & entity extraction ----------------------------------------

  private collectTypeScriptDiagnostics(): void {
    const all = [...this.program.getOptionsDiagnostics(), ...this.program.getGlobalDiagnostics()];
    for (const fileName of this.config.sourceFiles) {
      const sourceFile = this.program.getSourceFile(fileName);
      if (sourceFile) {
        all.push(...this.program.getSyntacticDiagnostics(sourceFile), ...this.program.getSemanticDiagnostics(sourceFile));
      }
    }
    for (const diagnostic of all) {
      if (diagnostic.category !== ts.DiagnosticCategory.Error) {
        continue;
      }
      let location: SourceLocation | undefined;
      if (diagnostic.file && diagnostic.start !== undefined) {
        const { line, character } = diagnostic.file.getLineAndCharacterOfPosition(diagnostic.start);
        location = { file: this.relative(diagnostic.file.fileName), line: line + 1, column: character + 1 };
      }
      this.diagnostics.push({
        code: "TYPESCRIPT",
        severity: "error",
        message: `TS${diagnostic.code}: ${ts.flattenDiagnosticMessageText(diagnostic.messageText, " ")}`,
        ...(location ? { location } : {}),
      });
    }
  }

  private extractEntities(): void {
    for (const fileName of this.config.sourceFiles) {
      const sourceFile = this.program.getSourceFile(fileName);
      if (!sourceFile) {
        continue;
      }
      const relative = this.relative(fileName);
      this.sources[relative] = hashContent(sourceFile.text);
      if (sourceFile.isDeclarationFile) {
        continue;
      }
      const extracted = extractFile(sourceFile, relative);
      this.diagnostics.push(...extracted.diagnostics);
      for (const diagnostic of extracted.diagnostics) {
        const where = diagnostic.location;
        if (where) {
          this.extractionReported.add(`${diagnostic.code}@${where.file}:${where.line}:${where.column}`);
        }
      }
      for (const model of extracted.modelTypes) {
        const id = `model:${model.name}`;
        if (this.byId.has(id) || this.modelTypes.some((existing) => existing.id === id)) {
          this.report("DUPLICATE_ENTITY_NAME", `Another model is already named '${model.name}'; entity names should be unique.`, id, model.location, "warning");
        }
        this.modelTypes.push({ id, extracted: model, fileName });
      }
      for (const entity of extracted.classes) {
        const id = `${entity.kind}:${entity.name}`;
        if (this.byId.has(id)) {
          this.report("DUPLICATE_ENTITY_NAME", `Another ${entity.kind} is already named '${entity.name}'; entity names should be unique.`, id, entity.location, "warning");
        }
        const record: ClassRecord = { id, extracted: entity, fileName };
        this.records.push(record);
        this.byNode.set(entity.node, record);
        this.byId.set(id, record);
      }
    }
  }

  // ---- bootstrap -------------------------------------------------------------

  /** Whether an expression's type is the framework's `Application` class. */
  private isApplication(node: ts.Node): boolean {
    const symbol = this.checker.getTypeAtLocation(node).getSymbol();
    const declaration = symbol?.declarations?.[0];
    return symbol?.name === "Application" && declaration !== undefined && /[\\/]core[\\/](src|dist)[\\/]application\.(d\.)?ts$/.test(declaration.getSourceFile().fileName);
  }

  /**
   * The application's bootstrap, read from source: `new Application(AppModule)`
   * gives the root module and `.mount(AppComponent, ...)` the root components.
   */
  private findBootstrap(): ApplicationBootstrap {
    let module: EntityId | null = null;
    let entry: SourceLocation | null = null;
    const roots = new Set<EntityId>();
    for (const fileName of this.config.sourceFiles) {
      const sourceFile = this.program.getSourceFile(fileName);
      if (!sourceFile || sourceFile.isDeclarationFile || !sourceFile.text.includes("Application")) {
        continue;
      }
      const visit = (node: ts.Node): void => {
        if (ts.isNewExpression(node) && node.arguments?.[0] && this.isApplication(node)) {
          const target = this.resolve(node.arguments[0]);
          if (target?.extracted.kind === "module" && module === null) {
            module = target.id;
            entry = locationOf(node, this.relative(fileName));
          }
        }
        if (
          ts.isCallExpression(node) &&
          ts.isPropertyAccessExpression(node.expression) &&
          node.expression.name.text === "mount" &&
          node.arguments[0] &&
          this.isApplication(node.expression.expression)
        ) {
          const target = this.resolve(node.arguments[0]);
          if (target?.extracted.kind === "component") {
            roots.add(target.id);
          }
        }
        ts.forEachChild(node, visit);
      };
      visit(sourceFile);
    }
    return { module, roots: [...roots].sort(), entry };
  }

  // ---- tests ---------------------------------------------------------------

  /**
   * Test files and the entities they import. Test files are read syntactically
   * (they need not be part of the tsconfig program); imports are resolved
   * with TypeScript module resolution.
   */
  private collectTests(): TestEntry[] {
    const entries: TestEntry[] = [];
    for (const fileName of discoverTestFiles(this.config.root)) {
      const text = this.readFile(fileName);
      if (text === undefined) {
        continue;
      }
      const relative = this.relative(fileName);
      this.sources[relative] = hashContent(text);
      const sourceFile = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true);
      const imports = new Set<EntityId>();
      for (const statement of sourceFile.statements) {
        if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier)) {
          continue;
        }
        const resolved = ts.resolveModuleName(statement.moduleSpecifier.text, fileName, this.config.parsed.options, this.host).resolvedModule;
        if (!resolved) {
          continue;
        }
        const target = path.resolve(resolved.resolvedFileName);
        const declared = [
          ...this.records.filter((record) => path.resolve(record.fileName) === target).map((record) => ({ id: record.id, name: record.extracted.name })),
          ...this.modelTypes.filter((model) => path.resolve(model.fileName) === target).map((model) => ({ id: model.id, name: model.extracted.name })),
        ];
        const bindings = statement.importClause?.namedBindings;
        const named = bindings && ts.isNamedImports(bindings) ? new Set(bindings.elements.map((element) => (element.propertyName ?? element.name).text)) : null;
        for (const entity of declared) {
          if (!named || named.has(entity.name)) {
            imports.add(entity.id);
          }
        }
      }
      entries.push({ file: relative, imports: [...imports].sort() });
    }
    return entries;
  }

  // ---- modules and partials ----------------------------------------------

  private loadPartial(file: string, module: ClassRecord): PartialRecord | null {
    const fileName = path.resolve(path.dirname(module.fileName), file);
    const existing = this.partialsByFile.get(fileName);
    if (existing) {
      existing.registeredBy.push(module.id);
      return existing;
    }
    const name = partialNameOf(file);
    if (!name) {
      this.report("INVALID_PARTIAL_NAME", `'${file}' must be a kebab-case file named '<name>.partial.html'.`, module.id, module.extracted.location);
      return null;
    }
    const source = this.readFile(fileName);
    if (source === undefined) {
      this.report("PARTIAL_NOT_FOUND", `Partial file '${file}' of '${module.extracted.name}' does not exist.`, module.id, module.extracted.location);
      return null;
    }
    const id = `partial:${name}`;
    this.sources[this.relative(fileName)] = hashContent(source);
    const parsed = parsePartial(source);
    for (const diagnostic of parsed.template.diagnostics) {
      this.report(diagnostic.code, diagnostic.message, id, this.at(fileName, diagnostic.position));
    }
    if (this.partialsById.has(id)) {
      this.report("DUPLICATE_ENTITY_NAME", `Another partial is already named '${name}'; partial names should be unique.`, id, this.at(fileName, { line: 1, column: 1 }), "warning");
    }
    const record: PartialRecord = { id, name, fileName, parsed, registeredBy: [module.id] };
    this.partialsByFile.set(fileName, record);
    this.partialsById.set(id, record);
    return record;
  }

  private buildModules(): Map<EntityId, ModuleEntity> {
    const modules = new Map<EntityId, ModuleEntity>();
    for (const record of this.records) {
      if (record.extracted.kind !== "module") {
        continue;
      }
      const options = record.extracted.options;
      const partials = stringListOption(options, "partials")
        .map((file) => this.loadPartial(file, record)?.id)
        .filter((id): id is EntityId => id !== undefined);

      const exportValues = Array.isArray(options?.["exports"]) ? (options["exports"] as readonly unknown[]) : [];
      const exports: EntityId[] = this.resolveList(
        record,
        exportValues.filter((value): value is StaticReference => value instanceof StaticReference),
        ["component", "pipe", "module"],
        "exports",
      );
      for (const file of exportValues.filter((value): value is string => typeof value === "string")) {
        const partial = this.partialsByFile.get(path.resolve(path.dirname(record.fileName), file));
        if (partial && partials.includes(partial.id)) {
          exports.push(partial.id);
        } else {
          this.report("EXPORT_NOT_DECLARED", `Module '${record.extracted.name}' exports partial '${file}', which it does not register.`, record.id, record.extracted.location);
        }
      }

      modules.set(record.id, {
        id: record.id,
        kind: "module",
        name: record.extracted.name,
        source: record.extracted.location,
        components: this.resolveList(record, referenceListOption(options, "components"), ["component"], "components"),
        behaviors: this.resolveList(record, referenceListOption(options, "behaviors"), ["behavior"], "behaviors"),
        partials,
        services: this.resolveList(record, referenceListOption(options, "services"), ["service"], "services"),
        pipes: this.resolveList(record, referenceListOption(options, "pipes"), ["pipe"], "pipes"),
        imports: this.resolveList(record, referenceListOption(options, "imports"), ["module"], "imports"),
        exports,
        router: options?.["router"] instanceof StaticReference ? (this.resolveList(record, [options["router"]], ["router"], "router")[0] ?? null) : null,
        loadedBy: [],
      });
    }
    return modules;
  }

  /** Declaring module for every Component, Behavior, and Partial; reports missing and duplicate declarations. */
  private ownership(modules: ReadonlyMap<EntityId, ModuleEntity>): Map<EntityId, EntityId> {
    const declaredBy = new Map<EntityId, EntityId[]>();
    for (const module of modules.values()) {
      for (const id of [...module.components, ...module.behaviors, ...module.partials, ...module.pipes, ...(module.router ? [module.router] : [])]) {
        declaredBy.set(id, [...(declaredBy.get(id) ?? []), module.id]);
      }
    }
    const ownership = new Map<EntityId, EntityId>();
    const check = (id: EntityId, name: string, label: "COMPONENT" | "BEHAVIOR" | "PARTIAL" | "ROUTER" | "PIPE", location: SourceLocation) => {
      const by = declaredBy.get(id) ?? [];
      if (by.length === 0) {
        this.report(`${label}_NOT_IN_MODULE`, `${label[0]}${label.slice(1).toLowerCase()} '${name}' is not declared by any module.`, id, location);
        return;
      }
      if (by.length > 1) {
        this.report(`${label}_IN_MULTIPLE_MODULES`, `'${name}' is declared by ${by.join(", ")}; declare it in exactly one module.`, id, location);
      }
      ownership.set(id, by[0]!);
    };
    for (const record of this.records) {
      if (record.extracted.kind === "component") {
        check(record.id, record.extracted.name, "COMPONENT", record.extracted.location);
      } else if (record.extracted.kind === "behavior") {
        check(record.id, record.extracted.name, "BEHAVIOR", record.extracted.location);
      } else if (record.extracted.kind === "router") {
        check(record.id, record.extracted.name, "ROUTER", record.extracted.location);
      } else if (record.extracted.kind === "pipe") {
        check(record.id, record.extracted.name, "PIPE", record.extracted.location);
        const name = this.pipeNameOf(record);
        if (BUILT_IN_PIPE_CLASSES[name]) {
          this.report("PIPE_NAME_RESERVED", `Pipe '${record.extracted.name}' uses the name '${name}', which is reserved for a built-in pipe.`, record.id, record.extracted.location);
        }
      }
    }
    for (const partial of this.partialsById.values()) {
      check(partial.id, partial.name, "PARTIAL", this.at(partial.fileName, { line: 1, column: 1 }));
    }
    return ownership;
  }

  private moduleScopes(modules: ReadonlyMap<EntityId, ModuleEntity>): Map<EntityId, ModuleScope> {
    const exported = new Map<EntityId, Set<EntityId>>();
    const exportsOf = (moduleId: EntityId, visiting: Set<EntityId>): Set<EntityId> => {
      const cached = exported.get(moduleId);
      if (cached) {
        return cached;
      }
      const result = new Set<EntityId>();
      const module = modules.get(moduleId);
      if (!module || visiting.has(moduleId)) {
        return result;
      }
      visiting.add(moduleId);
      for (const id of module.exports) {
        if (id.startsWith("module:")) {
          exportsOf(id, visiting).forEach((entity) => result.add(entity));
        } else {
          result.add(id);
        }
      }
      exported.set(moduleId, result);
      return result;
    };

    const scopes = new Map<EntityId, ModuleScope>();
    for (const module of modules.values()) {
      const components = new Map<string, EntityId>();
      const partials = new Map<string, EntityId>();
      const pipes = new Map<string, EntityId>();
      const visible = [
        ...module.components,
        ...module.partials,
        ...module.pipes,
        ...module.imports.flatMap((id) => [...exportsOf(id, new Set())]),
      ];
      for (const id of visible) {
        const partial = this.partialsById.get(id);
        if (partial) {
          partials.set(partial.name, id);
          continue;
        }
        if (id.startsWith("pipe:")) {
          const record = this.byId.get(id)!;
          const name = this.pipeNameOf(record);
          const existing = pipes.get(name);
          if (existing && existing !== id) {
            this.report(
              "DUPLICATE_PIPE",
              `Pipe name '${name}' matches both ${existing} and ${id} in module '${module.name}'.`,
              module.id,
              module.source,
            );
          }
          pipes.set(name, id);
          continue;
        }
        const selector = stringOption(this.byId.get(id)?.extracted.options ?? null, "selector");
        if (selector) {
          components.set(selector, id);
        }
      }
      scopes.set(module.id, { module: module.id, components, partials, pipes });
    }
    return scopes;
  }

  // ---- services & dependencies -------------------------------------------

  private providers(modules: ReadonlyMap<EntityId, ModuleEntity>): Map<EntityId, EntityId[]> {
    const providers = new Map<EntityId, EntityId[]>();
    const add = (service: EntityId, provider: EntityId) => providers.set(service, [...(providers.get(service) ?? []), provider]);
    for (const module of modules.values()) {
      module.services.forEach((service) => add(service, module.id));
    }
    for (const record of this.records) {
      if (record.extracted.kind === "component") {
        const services = this.resolveList(record, referenceListOption(record.extracted.options, "services"), ["service"], "services");
        services.forEach((service) => add(service, record.id));
      }
    }
    return providers;
  }

  /** The Abstract Component (or other entity) a class extends, if it is a Midas entity. */
  baseOf(record: ClassRecord): ClassRecord | undefined {
    const heritage = record.extracted.node.heritageClauses?.find((clause) => clause.token === ts.SyntaxKind.ExtendsKeyword);
    const expression = heritage?.types[0]?.expression;
    return expression ? this.resolve(expression) : undefined;
  }

  /** Own constructor dependencies, or the nearest ancestor's when the class declares no constructor. */
  private dependencies(record: ClassRecord, providers: ReadonlyMap<EntityId, EntityId[]>): Dependency[] {
    if (record.extracted.parameters) {
      return record.extracted.parameters.map((parameter) => this.dependency(record, parameter, providers));
    }
    for (let ancestor = this.baseOf(record); ancestor; ancestor = this.baseOf(ancestor)) {
      if (ancestor.extracted.parameters) {
        return ancestor.extracted.parameters.map((parameter) => ({
          ...this.dependency(record, parameter, providers, ancestor),
          inheritedFrom: ancestor.id,
        }));
      }
    }
    return [];
  }

  private dependency(
    record: ClassRecord,
    parameter: ExtractedParameter,
    providers: ReadonlyMap<EntityId, EntityId[]>,
    declaredIn: ClassRecord = record,
  ): Dependency {
    const base = { parameter: parameter.name, type: parameter.typeName ?? "unknown" };
    const kind = record.extracted.kind;
    const isComponentLike = kind === "component" || kind === "abstract-component";
    // Inherited parameters are reported once, on the class that declares them.
    const report = (code: DiagnosticCode, message: string) => {
      if (declaredIn === record) {
        this.report(code, message, record.id, parameter.location);
      }
    };

    if (kind === "behavior" && parameter.frameworkToken !== "ChangeDetector") {
      // Reported as BEHAVIOR_DEPENDENCY_NOT_ALLOWED during extraction.
      const target = parameter.typeNode && ts.isTypeReferenceNode(parameter.typeNode) ? this.resolve(parameter.typeNode.typeName) : undefined;
      return { ...base, target: parameter.frameworkToken ? `framework:${parameter.frameworkToken}` : (target?.id ?? null) };
    }
    if (parameter.frameworkToken) {
      if (parameter.frameworkToken === "ChangeDetector" && !isComponentLike && kind !== "behavior" && kind !== "pipe") {
        report("DEPENDENCY_NOT_INJECTABLE", `ChangeDetector is only injectable into Components, Behaviors, and Pipes, not '${record.extracted.name}'.`);
      }
      return { ...base, target: `framework:${parameter.frameworkToken}` };
    }
    if (!parameter.typeName || !parameter.typeNode || !ts.isTypeReferenceNode(parameter.typeNode) || parameter.typeOnly) {
      return { ...base, target: null }; // already reported during extraction
    }
    const target = this.resolve(parameter.typeNode.typeName);
    if (target?.extracted.kind === "behavior") {
      if (!isComponentLike) {
        report("BEHAVIOR_NOT_INJECTABLE", `'${record.extracted.name}' injects Behavior '${target.extracted.name}'; only Components may inject Behaviors.`);
      }
      return { ...base, target: target.id };
    }
    if (target?.extracted.kind !== "service") {
      report(
        "DEPENDENCY_NOT_INJECTABLE",
        `'${parameter.typeName}' (parameter '${parameter.name}' of '${record.extracted.name}') is not a @Service()${isComponentLike ? " or @Behavior()" : ""}.`,
      );
      return { ...base, target: null };
    }
    if (!providers.has(target.id)) {
      report(
        "SERVICE_NOT_REGISTERED",
        `'${target.extracted.name}' (required by '${record.extracted.name}') is not registered in any module or component 'services'.`,
      );
    }
    return { ...base, target: target.id };
  }

  private buildService(record: ClassRecord, providers: ReadonlyMap<EntityId, EntityId[]>): ServiceEntity {
    return {
      id: record.id,
      kind: "service",
      name: record.extracted.name,
      source: record.extracted.location,
      dependencies: this.dependencies(record, providers),
      providedBy: providers.get(record.id) ?? [],
    };
  }

  // ---- views ---------------------------------------------------------------

  private readViews(): void {
    for (const record of this.records) {
      const kind = record.extracted.kind;
      if (kind !== "component" && kind !== "abstract-component" && kind !== "behavior") {
        continue;
      }
      const view = stringOption(record.extracted.options, "view");
      const styles = stringOption(record.extracted.options, "styles");
      if (styles) {
        const stylesFile = path.resolve(path.dirname(record.fileName), styles);
        const css = this.readFile(stylesFile);
        if (css === undefined) {
          this.report("STYLES_NOT_FOUND", `Styles '${styles}' of '${record.extracted.name}' do not exist.`, record.id, record.extracted.location);
        } else if (!view) {
          this.report("STYLES_WITHOUT_VIEW", `'${record.extracted.name}' has styles but no view of its own; styles belong with the view they style.`, record.id, record.extracted.location);
        } else {
          this.sources[this.relative(stylesFile)] = hashContent(css);
          this.styleFiles.set(record.id, stylesFile);
        }
      }
      if (!view) {
        continue;
      }
      const fileName = path.resolve(path.dirname(record.fileName), view);
      const source = this.readFile(fileName);
      if (source === undefined) {
        this.report("VIEW_NOT_FOUND", `View '${view}' of '${record.extracted.name}' does not exist.`, record.id, record.extracted.location);
        continue;
      }
      this.sources[this.relative(fileName)] = hashContent(source);
      const bound = bindTemplate(source);
      for (const diagnostic of bound.diagnostics) {
        this.report(diagnostic.code, diagnostic.message, record.id, this.at(fileName, diagnostic.position));
      }
      this.views.set(record.id, { owner: record, fileName, bound });
    }
  }

  /** View resolution: own view, otherwise the nearest ancestor Abstract Component's view. */
  private renderedView(record: ClassRecord): ViewRecord | null {
    for (let current: ClassRecord | undefined = record; current; current = this.baseOf(current)) {
      const view = this.views.get(current.id);
      if (view) {
        return view;
      }
    }
    return null;
  }

  /** Records which components and partials a view uses, reporting elements not in scope. */
  private viewUsage(
    view: Pick<ViewRecord, "fileName" | "bound">,
    scope: ModuleScope | undefined,
    entity: EntityId,
  ): ViewUsage {
    const uses = new Set<EntityId>();
    const partials = new Set<EntityId>();
    const islands = new Set<EntityId>();
    const pipes = new Set<PipeReference>();
    for (const expression of valueExpressions(view.bound.nodes)) {
      for (const reference of referencedPipes(expression.source)) {
        const used = scope?.pipes.get(reference.name) ?? (BUILT_IN_PIPE_CLASSES[reference.name] ? `framework:pipe:${reference.name}` : undefined);
        if (used) {
          pipes.add(used);
          const users = this.pipeUsers.get(used) ?? new Set<EntityId>();
          users.add(entity);
          this.pipeUsers.set(used, users);
        } else if (scope) {
          this.report(
            "UNKNOWN_PIPE",
            `Pipe '${reference.name}' is not a built-in pipe or a pipe visible to module '${scope.module.replace(/^module:/, "")}'. Declare it in the module's 'pipes' or import a module that exports it.`,
            entity,
            this.at(view.fileName, offsetPosition(expression.position, expression.source, reference.offset)),
            "error",
            { pipe: reference.name, module: scope.module },
          );
        }
      }
    }
    const moduleName = scope?.module.replace(/^module:/, "");
    for (const element of placedElements(view.bound.nodes)) {
      if (element.role === "component") {
        const used = scope?.components.get(element.tag);
        if (used) {
          uses.add(used);
          if (element.island) {
            islands.add(used);
          }
          if (this.byId.get(used)?.extracted.isPage) {
            this.report(
              "PAGE_USED_AS_ELEMENT",
              `<${element.tag}> places Page '${used.replace(/^component:/, "")}'. Pages are navigation destinations: route to them, or extract the shared markup into a Component.`,
              entity,
              this.at(view.fileName, element.position),
            );
          }
        } else if (scope) {
          this.report(
            "UNKNOWN_ELEMENT",
            `<${element.tag}> is not a component visible to module '${moduleName}'. Declare it there or import a module that exports it.`,
            entity,
            this.at(view.fileName, element.position),
            "error",
            { selector: element.tag, module: scope.module },
          );
        }
      } else if (element.role === "partial") {
        const used = scope?.partials.get(element.partialName!);
        if (used) {
          partials.add(used);
        } else if (scope) {
          this.report(
            "UNKNOWN_PARTIAL",
            `<${element.tag}> is not a partial visible to module '${moduleName}'. Register '${element.partialName}.partial.html' there or import a module that exports it.`,
            entity,
            this.at(view.fileName, element.position),
            "error",
            { partial: element.partialName!, module: scope.module },
          );
        }
      }
    }
    return { uses: [...uses].sort(), partials: [...partials].sort(), islands: [...islands].sort(), pipes: [...pipes].sort() };
  }

  // ---- components, behaviors, partials -------------------------------------

  private members(list: ExtractedClass["inputs"], inheritedFrom?: EntityId): Member[] {
    return list.map((member) => ({
      name: member.name,
      type: this.checker.typeToString(this.checker.getTypeAtLocation(member.node)),
      source: member.location,
      ...(inheritedFrom ? { inheritedFrom } : {}),
    }));
  }

  /** Own inputs/outputs plus those inherited from ancestor Abstract Components. */
  private inheritedMembers(record: ClassRecord, list: "inputs" | "outputs"): Member[] {
    const result = this.members(record.extracted[list]);
    for (let ancestor = this.baseOf(record); ancestor; ancestor = this.baseOf(ancestor)) {
      const names = new Set(result.map((member) => member.name));
      result.push(...this.members(ancestor.extracted[list].filter((member) => !names.has(member.name)), ancestor.id));
    }
    return result;
  }

  private buildComponentLike(
    record: ClassRecord,
    module: EntityId | null,
    providers: ReadonlyMap<EntityId, EntityId[]>,
    scopes: ReadonlyMap<EntityId, ModuleScope>,
    componentRoutes: ReadonlyMap<EntityId, readonly string[]>,
  ): ComponentEntity | AbstractComponentEntity {
    const { extracted } = record;
    const baseRecord = this.baseOf(record);
    if (baseRecord?.extracted.kind === "component") {
      this.report(
        "COMPONENT_EXTENDS_COMPONENT",
        `'${extracted.name}' extends the concrete Component '${baseRecord.extracted.name}'. Extract shared code into an @AbstractComponent.`,
        record.id,
        extracted.location,
      );
    }
    const heritage = extracted.node.heritageClauses?.find((clause) => clause.token === ts.SyntaxKind.ExtendsKeyword);
    const ownView = this.views.get(record.id);
    const dependencies = this.dependencies(record, providers);
    const common = {
      id: record.id,
      name: extracted.name,
      source: extracted.location,
      view: ownView ? { file: this.relative(ownView.fileName) } : null,
      styles: this.styleFiles.has(record.id) ? { file: this.relative(this.styleFiles.get(record.id)!) } : null,
      inputs: this.inheritedMembers(record, "inputs"),
      outputs: this.inheritedMembers(record, "outputs"),
      dependencies,
      behaviors: dependencies.filter((dependency) => dependency.target?.startsWith("behavior:")).map((dependency) => dependency.target!),
      lifecycle: extracted.lifecycle,
      extends: heritage?.types[0]?.getText() ?? null,
      base: baseRecord?.extracted.kind === "abstract-component" ? baseRecord.id : null,
    };
    if (extracted.kind === "abstract-component") {
      return { ...common, kind: "abstract-component", abstractMembers: extracted.abstractMembers };
    }
    const rendered = this.renderedView(record);
    const usage = rendered
      ? this.viewUsage(rendered, module ? scopes.get(module) : undefined, record.id)
      : { uses: [], partials: [], islands: [], pipes: [] };
    const routes = componentRoutes.get(record.id) ?? [];
    if (extracted.isPage && routes.length === 0) {
      this.report("PAGE_NOT_ROUTED", `Page '${extracted.name}' is not rendered by any route.`, record.id, extracted.location, "warning");
    }
    const traits = this.traitsOf(record);
    return {
      ...common,
      kind: "component",
      selector: stringOption(extracted.options, "selector"),
      module,
      services: [...providers.entries()].filter(([, by]) => by.includes(record.id)).map(([service]) => service),
      renderedView: rendered ? { file: this.relative(rendered.fileName) } : null,
      viewInheritedFrom: rendered && rendered.owner !== record ? rendered.owner.id : null,
      uses: usage.uses,
      partials: usage.partials,
      routes,
      page: extracted.isPage,
      head: traits.head,
      staticPaths: traits.staticPaths,
      islands: usage.islands,
      pipes: usage.pipes,
    };
  }

  private buildGuard(record: ClassRecord, providers: ReadonlyMap<EntityId, EntityId[]>, usedBy: readonly string[]): GuardEntity {
    return {
      id: record.id,
      kind: "guard",
      name: record.extracted.name,
      source: record.extracted.location,
      dependencies: this.dependencies(record, providers),
      usedBy,
    };
  }

  /** `head()` and `static paths()`, own or inherited from Abstract Components. */
  traitsOf(record: ClassRecord): { head: boolean; staticPaths: boolean } {
    let head = false;
    let staticPaths = false;
    for (let current: ClassRecord | undefined = record; current; current = this.baseOf(current)) {
      head ||= current.extracted.methods.includes("head");
      staticPaths ||= current.extracted.staticMethods.includes("paths");
    }
    return { head, staticPaths };
  }

  /** Inputs of a component, including those inherited from Abstract Components. */
  inputsOf(record: ClassRecord): Set<string> {
    const names = new Set<string>();
    for (let current: ClassRecord | undefined = record; current; current = this.baseOf(current)) {
      current.extracted.inputs.forEach((input) => names.add(input.name));
    }
    return names;
  }

  private analyzeRouting(
    modules: ReadonlyMap<EntityId, ModuleEntity>,
    owners: ReadonlyMap<EntityId, EntityId>,
    scopes: ReadonlyMap<EntityId, ModuleScope>,
    application: ApplicationBootstrap,
  ): RoutingAnalysis {
    const context: RouteContext = {
      rootHead: application.roots.some((root) => {
        const record = this.byId.get(root);
        return record !== undefined && this.traitsOf(record).head;
      }),
      resolve: (node) => this.resolve(node),
      report: (code, message, entity, location, severity, data) => this.report(code, message, entity, location, severity, data),
      locate: (node, owner) => locationOf(node, owner.extracted.location.file),
      inputsOf: (component) => this.inputsOf(component as ClassRecord),
      traitsOf: (component) => this.traitsOf(component as ClassRecord),
      classesImportedBy: (specifier, fromFile) => {
        const resolved = ts.resolveModuleName(specifier, fromFile, this.config.parsed.options, this.host).resolvedModule;
        if (!resolved) {
          return undefined;
        }
        const target = path.resolve(resolved.resolvedFileName);
        return this.records.filter((record) => path.resolve(record.fileName) === target);
      },
    };
    const componentScopes = new Map<EntityId, Set<EntityId>>();
    for (const [module, scope] of scopes) {
      componentScopes.set(module, new Set(scope.components.values()));
    }
    return analyzeRouting(context, this.records as readonly RouteClass[], modules, owners, componentScopes);
  }

  private buildBehavior(
    record: ClassRecord,
    module: EntityId | null,
    providers: ReadonlyMap<EntityId, EntityId[]>,
    scopes: ReadonlyMap<EntityId, ModuleScope>,
    ownedBy: readonly EntityId[],
  ): BehaviorEntity {
    const view = this.views.get(record.id);
    const usage = view ? this.viewUsage(view, module ? scopes.get(module) : undefined, record.id) : { uses: [], pipes: [] };
    for (const violation of view ? behaviorViewViolations(view.bound.nodes) : []) {
      this.report("BEHAVIOR_VIEW_NOT_ALLOWED", violation.message, record.id, this.at(view!.fileName, violation.element.position));
    }
    return {
      id: record.id,
      kind: "behavior",
      name: record.extracted.name,
      source: record.extracted.location,
      module,
      view: view ? { file: this.relative(view.fileName) } : null,
      styles: this.styleFiles.has(record.id) ? { file: this.relative(this.styleFiles.get(record.id)!) } : null,
      dependencies: this.dependencies(record, providers),
      ownedBy: [...ownedBy].sort(),
      uses: usage.uses,
      pipes: usage.pipes,
    };
  }

  private buildPartial(partial: PartialRecord, module: EntityId | null, scopes: ReadonlyMap<EntityId, ModuleScope>): PartialEntity {
    const view = { fileName: partial.fileName, bound: partial.parsed.template };
    const usage = this.viewUsage(view, module ? scopes.get(module) : undefined, partial.id);
    return {
      id: partial.id,
      kind: "partial",
      name: partial.name,
      source: this.at(partial.fileName, { line: 1, column: 1 }),
      module,
      element: `partial-${partial.name}`,
      inputs: partial.parsed.inputs.map((input) => ({ name: input.name, type: input.type, default: input.defaultValue })),
      uses: usage.uses,
      pipes: usage.pipes,
    };
  }

  // ---- pipes and models ------------------------------------------------------

  /** A Pipe's template name: explicit, or derived from the class name during extraction. */
  pipeNameOf(record: ClassRecord): string {
    return stringOption(record.extracted.options, "name") ?? "";
  }

  private buildPipe(record: ClassRecord, module: EntityId | null, providers: ReadonlyMap<EntityId, EntityId[]>): PipeEntity {
    const transform = record.extracted.node.members.find(
      (member): member is ts.MethodDeclaration => ts.isMethodDeclaration(member) && member.name.getText() === "transform",
    );
    let signature: string | null = null;
    if (transform) {
      const resolved = this.checker.getSignatureFromDeclaration(transform);
      const parameters = transform.parameters.map((parameter) => parameter.getText());
      const returns = resolved ? this.checker.typeToString(this.checker.getReturnTypeOfSignature(resolved)) : "unknown";
      signature = `transform(${parameters.join(", ")}): ${returns}`;
    }
    return {
      id: record.id,
      kind: "pipe",
      name: record.extracted.name,
      source: record.extracted.location,
      pipeName: this.pipeNameOf(record),
      pure: record.extracted.options?.["pure"] !== false,
      module,
      dependencies: this.dependencies(record, providers),
      signature,
      usedBy: [...(this.pipeUsers.get(record.id) ?? [])].sort(),
    };
  }

  /** Fields of a class, interface, or type-literal Model. */
  private modelFields(node: ts.ClassDeclaration | ts.InterfaceDeclaration | ts.TypeAliasDeclaration, file: string): Member[] {
    const fields: Member[] = [];
    const add = (name: ts.PropertyName | ts.BindingName, at: ts.Node) =>
      fields.push({
        name: name.getText(),
        type: this.checker.typeToString(this.checker.getTypeAtLocation(name)),
        source: locationOf(at, file),
      });
    const members: readonly ts.Node[] = ts.isTypeAliasDeclaration(node)
      ? ts.isTypeLiteralNode(node.type)
        ? node.type.members
        : []
      : node.members;
    for (const member of members) {
      const isStatic = ts.canHaveModifiers(member) && (ts.getModifiers(member) ?? []).some((modifier) => modifier.kind === ts.SyntaxKind.StaticKeyword);
      if ((ts.isPropertyDeclaration(member) || ts.isPropertySignature(member) || ts.isGetAccessorDeclaration(member)) && !isStatic) {
        add(member.name, member);
      } else if (ts.isConstructorDeclaration(member)) {
        for (const parameter of member.parameters) {
          if (ts.isParameterPropertyDeclaration(parameter, member)) {
            add(parameter.name, parameter);
          }
        }
      }
    }
    return fields;
  }

  /** The Model a type reference resolves to, if any. */
  private modelAt(node: ts.Node, models: ReadonlyMap<ts.Node, EntityId>): EntityId | undefined {
    let symbol = this.checker.getSymbolAtLocation(node);
    if (symbol && symbol.flags & ts.SymbolFlags.Alias) {
      symbol = this.checker.getAliasedSymbol(symbol);
    }
    for (const declaration of symbol?.declarations ?? []) {
      const id = models.get(declaration);
      if (id) {
        return id;
      }
    }
    return undefined;
  }

  private buildModels(): ModelEntity[] {
    const models = new Map<ts.Node, EntityId>();
    const sources: Array<{ id: EntityId; name: string; form: ModelEntity["form"]; node: ts.ClassDeclaration | ts.InterfaceDeclaration | ts.TypeAliasDeclaration; location: SourceLocation }> = [];
    for (const record of this.records) {
      if (record.extracted.kind === "model") {
        models.set(record.extracted.node, record.id);
        sources.push({ id: record.id, name: record.extracted.name, form: "class", node: record.extracted.node, location: record.extracted.location });
      }
    }
    for (const model of this.modelTypes) {
      models.set(model.extracted.node, model.id);
      sources.push({ id: model.id, name: model.extracted.name, form: model.extracted.form, node: model.extracted.node, location: model.extracted.location });
    }
    if (sources.length === 0) {
      return [];
    }

    // Who refers to each Model: any entity whose declaration mentions it in a type position.
    const usedBy = new Map<EntityId, Set<EntityId>>();
    const scan = (owner: EntityId, root: ts.Node) => {
      const visit = (node: ts.Node) => {
        if (ts.isTypeReferenceNode(node)) {
          const target = this.modelAt(node.typeName, models);
          if (target && target !== owner) {
            usedBy.set(target, (usedBy.get(target) ?? new Set()).add(owner));
          }
        }
        ts.forEachChild(node, visit);
      };
      visit(root);
    };
    for (const record of this.records) {
      if (record.extracted.kind !== "router" && record.extracted.kind !== "module") {
        scan(record.id, record.extracted.node);
      }
    }
    for (const model of this.modelTypes) {
      scan(model.id, model.extracted.node);
    }
    // Partials name their input types as text; match Models they import by name.
    const byName = new Map(sources.map((source) => [source.name, source.id]));
    for (const partial of this.partialsById.values()) {
      const imported = partial.parsed.imports.flatMap((entry) => [...entry.statement.matchAll(/[A-Za-z_$][\w$]*/g)].map((match) => match[0]));
      for (const name of imported) {
        const id = byName.get(name);
        if (id && partial.parsed.inputs.some((input) => new RegExp(`\\b${name}\\b`).test(input.type))) {
          usedBy.set(id, (usedBy.get(id) ?? new Set()).add(partial.id));
        }
      }
    }

    return sources.map((source) => ({
      id: source.id,
      kind: "model",
      name: source.name,
      source: source.location,
      form: source.form,
      fields: this.modelFields(source.node, source.location.file),
      usedBy: [...(usedBy.get(source.id) ?? [])].sort(),
    }));
  }

  // ---- template type checking ----------------------------------------------

  private typeCheck(
    entities: readonly Entity[],
    owners: ReadonlyMap<EntityId, EntityId>,
    scopes: ReadonlyMap<EntityId, ModuleScope>,
    paramChecks: readonly ParamCheck[],
  ): void {
    const checker = new TemplateTypeChecker(this, this.config, this.host, this.program);
    checker.addParamChecks(paramChecks as readonly (ParamCheck & { router: ClassRecord; component: ClassRecord })[]);
    const scopeOf = (id: EntityId) => scopes.get(owners.get(id) ?? "");
    const renderedByInheritor = new Set<EntityId>();

    for (const entity of entities) {
      if (entity.kind === "component") {
        const record = this.byId.get(entity.id)!;
        const view = this.renderedView(record);
        if (view) {
          if (view.owner !== record) {
            renderedByInheritor.add(view.owner.id);
          }
          checker.addClassBlock(record, view, scopeOf(entity.id));
        }
      } else if (entity.kind === "behavior") {
        const record = this.byId.get(entity.id)!;
        const view = this.views.get(entity.id);
        if (view) {
          checker.addClassBlock(record, view, scopeOf(entity.id));
        }
      } else if (entity.kind === "partial") {
        checker.addPartial(this.partialsById.get(entity.id)!, scopeOf(entity.id));
      }
    }
    // Abstract views rendered by no concrete Component are checked against the abstract class itself.
    for (const entity of entities) {
      const view = entity.kind === "abstract-component" && !renderedByInheritor.has(entity.id) ? this.views.get(entity.id) : undefined;
      if (view) {
        checker.addClassBlock(view.owner, view, undefined);
      }
    }
    this.diagnostics.push(...checker.run());
    this.checkedVirtualFiles = checker.virtualFiles();
  }

  // ---- editor support ----------------------------------------------------

  editorAnalysis(model: SemanticModel): EditorAnalysis {
    return {
      model,
      virtualFiles: this.checkedVirtualFiles,
      owner: (templateFile) => this.templateOwner(templateFile),
      scope: (templateFile) => {
        const owner = this.templateOwner(templateFile);
        return owner ? this.templateScope(owner.module) : null;
      },
      probe: (templateFile, templateText, probe) => this.probeTemplate(templateFile, templateText, probe),
    };
  }

  private templateOwner(templateFile: string): TemplateOwner | null {
    const fileName = path.resolve(templateFile);
    const partial = this.partialsByFile.get(fileName);
    if (partial) {
      return { entity: partial.id, kind: "partial", classFile: null, module: this.owners.get(partial.id) ?? null };
    }
    const view = [...this.views.values()].find((candidate) => path.resolve(candidate.fileName) === fileName);
    if (!view) {
      return null;
    }
    // An Abstract Component's view is checked against a concrete Component that renders it, when there is one.
    const record =
      view.owner.extracted.kind === "abstract-component"
        ? (this.records.find((candidate) => candidate.extracted.kind === "component" && this.renderedView(candidate) === view) ?? view.owner)
        : view.owner;
    return {
      entity: record.id,
      kind: record.extracted.kind as TemplateOwner["kind"],
      classFile: record.fileName,
      module: this.owners.get(record.id) ?? null,
    };
  }

  private templateScope(module: EntityId | null): TemplateScope {
    const scope = module ? this.scopes.get(module) : undefined;
    const components = [...(scope?.components ?? new Map<string, EntityId>())].map(([name, entity]) => ({ name, entity }));
    const partials = [...(scope?.partials ?? new Map<string, EntityId>())].map(([name, entity]) => ({
      name: `partial-${name}`,
      entity,
      inputs: (this.partialsById.get(entity)?.parsed.inputs ?? []).map((input) => ({ name: input.name, type: input.type, optional: input.defaultValue !== null })),
    }));
    const pipes = [
      ...Object.entries(BUILT_IN_PIPE_CLASSES).map(([name, className]) => ({ name, entity: `framework:pipe:${name}`, className })),
      ...[...(scope?.pipes ?? new Map<string, EntityId>())].map(([name, entity]) => ({ name, entity, className: this.byId.get(entity)?.extracted.name ?? name })),
    ];
    return { components, partials, pipes };
  }

  private probeTemplate(templateFile: string, templateText: string, probe: TcbProbe): ProbeFile | null {
    const owner = this.templateOwner(templateFile);
    if (!owner) {
      return null;
    }
    const scope = owner.module ? this.scopes.get(owner.module) : undefined;
    const checker = new TemplateTypeChecker(this, this.config, this.host, this.program);
    if (owner.kind === "partial") {
      const partial = this.partialsById.get(owner.entity)!;
      return checker.probePartial({ ...partial, parsed: parsePartial(templateText) }, scope, probe);
    }
    const record = this.byId.get(owner.entity)!;
    return checker.probeClass(record, { owner: record, fileName: path.resolve(templateFile), bound: bindTemplate(templateText) }, scope, probe);
  }

  // Accessors used by TemplateTypeChecker.
  classById(id: EntityId): ClassRecord | undefined {
    return this.byId.get(id);
  }

  partialById(id: EntityId): PartialRecord | undefined {
    return this.partialsById.get(id);
  }
}

interface Region {
  readonly startLine: number;
  readonly mappings: readonly TcbMapping[];
  /** File diagnostics in this region are reported against. */
  readonly reportFile: string;
  readonly entity: EntityId;
}

interface TcbFile {
  /** Original source (empty for virtual partial files). */
  readonly original: string;
  readonly imports: Map<string, string>;
  readonly blocks: Array<{ code: string; mappings: readonly TcbMapping[]; reportFile: string; entity: EntityId; probe: TcbProbeResult | null }>;
}

/**
 * Generates type-check blocks for every view and partial, appends them to the
 * owning class's file (or a virtual file beside each partial), and re-checks
 * those files with the TypeScript program to report `TEMPLATE_TYPE` errors at
 * template locations.
 */
class TemplateTypeChecker {
  private readonly files = new Map<string, TcbFile>();
  private readonly diagnostics: Diagnostic[] = [];

  constructor(
    private readonly analyzer: Analyzer,
    private readonly config: ProjectConfig,
    private readonly host: ts.CompilerHost,
    private readonly program: ts.Program,
  ) {}

  private file(fileName: string, original: string): TcbFile {
    const key = path.resolve(fileName);
    let file = this.files.get(key);
    if (!file) {
      file = { original, imports: new Map(), blocks: [] };
      this.files.set(key, file);
    }
    return file;
  }

  private importAlias(file: TcbFile, fromFile: string, toFile: string): string {
    const specifier = moduleSpecifier(fromFile, toFile);
    const alias = file.imports.get(specifier) ?? `__midasM${file.imports.size}`;
    file.imports.set(specifier, alias);
    return alias;
  }

  private resolver(file: TcbFile, fileName: string, scope: ModuleScope | undefined): TcbResolver {
    return {
      resolveChild: (selector) => {
        const child = this.analyzer.classById(scope?.components.get(selector) ?? "");
        if (!child) {
          return null;
        }
        const reference =
          path.resolve(child.fileName) === path.resolve(fileName)
            ? child.extracted.name
            : `${this.importAlias(file, fileName, child.fileName)}.${child.extracted.name}`;
        // Inherited inputs/outputs are visible through the class type; list names from the whole chain.
        const names = (list: "inputs" | "outputs") => {
          const result = new Set<string>();
          for (let current: ClassRecord | undefined = child; current; current = this.analyzer.baseOf(current)) {
            current.extracted[list].forEach((member) => result.add(member.name));
          }
          return result;
        };
        return { reference, inputs: names("inputs"), outputs: names("outputs") };
      },
      resolvePipe: (name) => {
        const builtIn = BUILT_IN_PIPE_CLASSES[name];
        if (builtIn) {
          const alias = file.imports.get("@midasjs/core") ?? `__midasM${file.imports.size}`;
          file.imports.set("@midasjs/core", alias);
          return `${alias}.${builtIn}`;
        }
        const pipe = this.analyzer.classById(scope?.pipes.get(name) ?? "");
        if (!pipe) {
          return null;
        }
        return path.resolve(pipe.fileName) === path.resolve(fileName)
          ? pipe.extracted.name
          : `${this.importAlias(file, fileName, pipe.fileName)}.${pipe.extracted.name}`;
      },
      resolvePartial: (name) => {
        const partial = this.analyzer.partialById(scope?.partials.get(name) ?? "");
        if (!partial) {
          return null;
        }
        const alias = this.importAlias(file, fileName, `${partial.fileName}${PARTIAL_TCB_SUFFIX}`);
        return {
          reference: `${alias}.__MidasPartialInputs`,
          inputs: new Map(partial.parsed.inputs.map((input) => [input.name, input.defaultValue !== null])),
        };
      },
    };
  }

  /** A view checked as a method of an abstract subclass of `record`. */
  addClassBlock(record: ClassRecord, view: ViewRecord, scope: ModuleScope | undefined, probe?: TcbProbe): TypeCheckBlock | null {
    const original = this.program.getSourceFile(record.fileName);
    if (!original) {
      return null;
    }
    const file = this.file(record.fileName, original.text);
    const block = generateTypeCheckBlock(view.bound.nodes, {
      component: record.extracted.name,
      typeParameterCount: record.extracted.node.typeParameters?.length ?? 0,
      ...this.resolver(file, record.fileName, scope),
      ...(probe ? { probe } : {}),
    });
    this.addBlock(file, block, view.fileName, record.id);
    return block;
  }

  /** The class file with only this view's type-check block, plus a probe. */
  probeClass(record: ClassRecord, view: ViewRecord, scope: ModuleScope | undefined, probe: TcbProbe): ProbeFile | null {
    const block = this.addClassBlock(record, view, scope, probe);
    return block ? this.probeFile(path.resolve(record.fileName), view.fileName) : null;
  }

  /** A partial's virtual file with its body block, plus a probe. */
  probePartial(partial: PartialRecord, scope: ModuleScope | undefined, probe: TcbProbe): ProbeFile | null {
    this.addPartial(partial, scope, probe);
    return this.probeFile(path.resolve(`${partial.fileName}${PARTIAL_TCB_SUFFIX}`), partial.fileName);
  }

  private probeFile(fileName: string, templateFile: string): ProbeFile | null {
    const composed = this.compose().get(fileName);
    const file = this.files.get(fileName);
    const index = file?.blocks.findIndex((block) => block.probe) ?? -1;
    if (!composed || !file || index < 0) {
      return null;
    }
    const region = composed.regions[index]!;
    const probe = file.blocks[index]!.probe!;
    const lineStarts = [0];
    for (let index = composed.text.indexOf("\n"); index >= 0; index = composed.text.indexOf("\n", index + 1)) {
      lineStarts.push(index + 1);
    }
    const lines = new Map<number, Position>();
    for (const [i, block] of file.blocks.entries()) {
      for (const mapping of block.mappings) {
        lines.set(composed.regions[i]!.startLine + mapping.line, mapping.position);
      }
    }
    return {
      fileName,
      text: composed.text,
      offset: lineStarts[region.startLine + probe.line]! + probe.column,
      probe,
      originalLength: file.original.length,
      lines,
      templateFile: path.resolve(templateFile),
    };
  }

  /** Generated partial files, by absolute path. */
  virtualFiles(): Map<string, string> {
    return new Map([...this.compose()].filter(([fileName]) => fileName.endsWith(PARTIAL_TCB_SUFFIX)).map(([fileName, composed]) => [fileName, composed.text]));
  }

  /** Route parameters arrive as strings: each receiving `@Input()` must accept `string`. */
  addParamChecks(checks: readonly { router: ClassRecord; component: ClassRecord; param: string; source: SourceLocation }[]): void {
    for (const check of checks) {
      const original = this.program.getSourceFile(check.router.fileName);
      if (!original) {
        continue;
      }
      const file = this.file(check.router.fileName, original.text);
      const reference =
        path.resolve(check.component.fileName) === path.resolve(check.router.fileName)
          ? check.component.extracted.name
          : `${this.importAlias(file, check.router.fileName, check.component.fileName)}.${check.component.extracted.name}`;
      const { line, column } = check.source;
      this.addBlock(
        file,
        {
          code: `{ const __midasRoute = __midasValue<${reference}>(); __midasRoute.${check.param} = __midasValue<string>(); }`,
          mappings: [{ line: 0, position: { line, column } }],
          diagnostics: [],
        },
        path.resolve(this.config.root, check.source.file),
        check.router.id,
      );
    }
  }

  /** A partial's inputs type and body, in a virtual file next to the partial. */
  addPartial(partial: PartialRecord, scope: ModuleScope | undefined, probe?: TcbProbe): void {
    const fileName = `${partial.fileName}${PARTIAL_TCB_SUFFIX}`;
    const file = this.file(fileName, "");
    const header: string[] = [];
    const mappings: TcbMapping[] = [];
    const line = (code: string, position: Position) => {
      mappings.push({ line: header.length, position });
      header.push(code);
    };
    for (const statement of partial.parsed.imports) {
      line(statement.statement.replace(/^import\s+(?!type\b)/, "import type "), statement.position);
    }
    header.push("export type __MidasPartialInputs = {");
    for (const input of partial.parsed.inputs) {
      line(`  ${input.name}${input.defaultValue !== null ? "?" : ""}: ${input.type};`, input.position);
    }
    header.push("};");
    for (const input of partial.parsed.inputs.filter((candidate) => candidate.defaultValue !== null)) {
      line(`const __midasDefault_${input.name}: ${input.type} = (${input.defaultValue});`, input.position);
    }
    this.addBlock(file, { code: header.join("\n"), mappings, diagnostics: [] }, partial.fileName, partial.id);
    const body = generatePartialTypeCheckBlock(
      partial.parsed.template.nodes,
      "Required<__MidasPartialInputs>",
      this.resolver(file, fileName, scope),
      probe,
    );
    this.addBlock(file, body, partial.fileName, partial.id);
  }

  private addBlock(file: TcbFile, block: TypeCheckBlock, reportFile: string, entity: EntityId): void {
    for (const diagnostic of block.diagnostics) {
      this.diagnostics.push({
        code: diagnostic.code,
        severity: "error",
        message: diagnostic.message,
        location: { file: relativePath(this.config.root, reportFile), ...diagnostic.position },
        entity,
      });
    }
    file.blocks.push({ code: block.code, mappings: block.mappings, reportFile, entity, probe: block.probe ?? null });
  }

  /** The text of every generated file: original source, imports, prelude, then blocks. */
  private compose(): Map<string, { text: string; regions: Region[] }> {
    const result = new Map<string, { text: string; regions: Region[] }>();
    for (const [fileName, file] of this.files) {
      // Imports go first so virtual files can declare types that depend on them.
      let text = file.original ? `${file.original}\n` : "";
      for (const [specifier, alias] of file.imports) {
        text += `import type * as ${alias} from ${JSON.stringify(specifier)};\n`;
      }
      text += `${TCB_PRELUDE}\n`;
      const regions: Region[] = [];
      for (const block of file.blocks) {
        regions.push({ startLine: text.split("\n").length - 1, mappings: block.mappings, reportFile: block.reportFile, entity: block.entity });
        text += `${block.code}\n`;
      }
      result.set(fileName, { text, regions });
    }
    return result;
  }

  run(): Diagnostic[] {
    if (this.files.size === 0) {
      return this.diagnostics;
    }
    const overrides = new Map<string, { sourceFile: ts.SourceFile; originalLength: number; regions: Region[] }>();
    for (const [fileName, { text, regions }] of this.compose()) {
      const sourceFile = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true);
      overrides.set(fileName, { sourceFile, originalLength: this.files.get(fileName)!.original.length, regions });
    }

    const baseHost = this.host;
    const host: ts.CompilerHost = {
      ...baseHost,
      fileExists: (fileName) => overrides.has(path.resolve(fileName)) || baseHost.fileExists(fileName),
      readFile: (fileName) => overrides.get(path.resolve(fileName))?.sourceFile.text ?? baseHost.readFile(fileName),
      getSourceFile: (fileName, languageVersion, onError, shouldCreate) =>
        overrides.get(path.resolve(fileName))?.sourceFile ?? baseHost.getSourceFile(fileName, languageVersion, onError, shouldCreate),
    };
    const virtualFiles = [...overrides.keys()].filter((fileName) => fileName.endsWith(PARTIAL_TCB_SUFFIX));
    const checkProgram = ts.createProgram({
      rootNames: [...this.config.sourceFiles, ...virtualFiles],
      options: this.config.parsed.options,
      host,
      oldProgram: this.program,
    });

    for (const [fileName, override] of overrides) {
      const sourceFile = checkProgram.getSourceFile(fileName);
      if (!sourceFile) {
        continue;
      }
      for (const diagnostic of [...checkProgram.getSyntacticDiagnostics(sourceFile), ...checkProgram.getSemanticDiagnostics(sourceFile)]) {
        if (diagnostic.start === undefined || diagnostic.start < override.originalLength || IGNORED_TCB_CODES.has(diagnostic.code)) {
          continue;
        }
        const line = sourceFile.getLineAndCharacterOfPosition(diagnostic.start).line;
        const region = [...override.regions].reverse().find((candidate) => candidate.startLine <= line);
        const message = ts.flattenDiagnosticMessageText(diagnostic.messageText, " ");
        // Unknown identifiers in partials are reported as PARTIAL_UNKNOWN_IDENTIFIER.
        if (!region || /^Property '[^']+' does not exist on type 'Required<__MidasPartialInputs>'/.test(message)) {
          continue;
        }
        const mapping = [...region.mappings].reverse().find((candidate) => region.startLine + candidate.line <= line);
        this.diagnostics.push({
          code: "TEMPLATE_TYPE",
          severity: "error",
          message: message
            .replace(/__MidasTcb_(\w+)/g, "$1")
            .replace(/Required<__MidasPartialInputs>|__MidasPartialInputs/g, "partial inputs"),
          location: { file: relativePath(this.config.root, region.reportFile), ...(mapping?.position ?? { line: 1, column: 1 }) },
          entity: region.entity,
        });
      }
    }
    return this.diagnostics;
  }
}

/**
 * A compiler host that reads unsaved editor contents first and reuses parsed
 * files from `cache` while their text is unchanged.
 */
function overlayHost(base: ts.CompilerHost, overlay: ReadonlyMap<string, string>, cache: SourceFileCache | undefined): ts.CompilerHost {
  if (overlay.size === 0 && !cache) {
    return base;
  }
  return {
    ...base,
    fileExists: (fileName) => overlay.has(path.resolve(fileName)) || base.fileExists(fileName),
    readFile: (fileName) => overlay.get(path.resolve(fileName)) ?? base.readFile(fileName),
    getSourceFile: (fileName, languageVersion, onError, shouldCreate) => {
      const key = path.resolve(fileName);
      const text = overlay.get(key) ?? base.readFile(fileName);
      if (text === undefined) {
        return undefined;
      }
      const cached = cache?.get(key);
      if (cached && cached.text === text) {
        return cached;
      }
      const sourceFile = ts.createSourceFile(fileName, text, languageVersion, true);
      cache?.set(key, sourceFile);
      return sourceFile;
    },
  };
}

/** Drops repeated reports of the same problem at the same place. */
function dedupe(diagnostics: readonly Diagnostic[]): Diagnostic[] {
  const seen = new Set<string>();
  return diagnostics.filter((diagnostic) => {
    const where = diagnostic.location ? `${diagnostic.location.file}:${diagnostic.location.line}:${diagnostic.location.column}` : "";
    const key = `${diagnostic.code}|${where}|${diagnostic.entity ?? ""}|${diagnostic.message}`;
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
}

/** Value expressions in a view (where pipes may appear), at any depth. */
function valueExpressions(nodes: readonly BoundNode[]): Array<{ source: string; position: Position }> {
  const result: Array<{ source: string; position: Position }> = [];
  const visit = (node: BoundNode) => {
    if (node.kind === "text") {
      for (const part of node.parts) {
        if (part.kind === "expression") {
          result.push({ source: part.source, position: part.position });
        }
      }
      return;
    }
    if (node.structural) {
      result.push(node.structural.expression);
    }
    for (const binding of [...node.properties, ...node.attributeBindings, ...node.classBindings, ...(node.link ? [node.link] : []), ...(node.field ? [node.field] : [])]) {
      result.push(binding.expression);
    }
    node.children.forEach(visit);
  };
  nodes.forEach(visit);
  return result;
}

/** Component and partial elements in a view, at any depth. */
function placedElements(nodes: readonly BoundNode[]): BoundElement[] {
  const result: BoundElement[] = [];
  const visit = (node: BoundNode) => {
    if (node.kind === "element") {
      if (node.role === "component" || node.role === "partial") {
        result.push(node);
      }
      node.children.forEach(visit);
    }
  };
  nodes.forEach(visit);
  return result;
}
