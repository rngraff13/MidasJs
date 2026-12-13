import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  ActionError,
  applyAndVerify,
  findEntity,
  CONFIG_FILE,
  findReferences,
  readArchitectureConfig,
  findRepairs,
  INDEX_PATH,
  loadModel,
  planCreate,
  planExport,
  planInclude,
  planIncludePartial,
  planModuleImport,
  planRemove,
  planRename,
  planRepairs,
  planRouteRemove,
  planTestCreate,
  planRouteAdd,
  planRouteGuard,
  relevantTests,
  testCoverage,
  unifiedDiff,
  type ActionPlan,
  type CreatableKind,
  type Entity,
  type EntityKind,
  type ModuleList,
  type RefactorKind,
  type ReferenceKind,
  type SemanticModel,
} from "@midasjs/compiler";
import { CommandError, type CommandContext, type CommandResult, type CommandSpec, type OptionSpec, type ParsedOptions } from "./command.js";
import { displayName, resolveEntity } from "./entities.js";

const DRY_RUN: OptionSpec = { name: "dry-run", type: "boolean", description: "Show the planned changes as a diff without writing anything." };
const MODULE: OptionSpec = { name: "module", type: "string", description: "The module that declares or registers the entity (required)." };
const DIR: OptionSpec = { name: "dir", type: "string", description: "Directory for new files, relative to the project root. Defaults to the module's directory." };
const EXPORT: OptionSpec = { name: "export", type: "boolean", description: "Also add the entity to the module's exports." };

const ACTION_EFFECTS = `Writes source files (never overwrites existing files), then re-analyzes and writes ${INDEX_PATH}. With --dry-run, writes nothing.`;
const ACTION_OUTPUT =
  "{ summary, dryRun, changes: Array<{ file, kind: 'create' | 'modify' | 'delete', descriptions }>, diff?: string, verification?: { errors, warnings } }";

function stringOption(options: ParsedOptions, name: string): string | undefined {
  const value = options[name];
  return typeof value === "string" ? value : undefined;
}

/** Git Bash on Windows rewrites arguments starting with '/' into file paths. */
function checkRouteArgument(value: string): void {
  if (/^[A-Za-z]:[\\/]/.test(value)) {
    throw new CommandError(
      "URL_LOOKS_LIKE_FILE_PATH",
      `'${value}' looks like a Windows file path, not a route. Git Bash rewrites arguments that start with '/'.`,
      { received: value },
      ["Drop the leading slash (e.g. 'admin/users'), name the route by its component, or set MSYS_NO_PATHCONV=1"],
    );
  }
}

function currentModel(context: CommandContext): SemanticModel {
  return loadModel(context.root).model;
}

/** Runs an action: plan, then either show it (`--dry-run`) or apply and verify it. */
function runAction(context: CommandContext, options: ParsedOptions, plan: () => ActionPlan, next: (plan: ActionPlan) => string[]): CommandResult {
  let actionPlan: ActionPlan;
  try {
    actionPlan = plan();
  } catch (error) {
    if (error instanceof ActionError) {
      throw new CommandError(error.code, error.message, error.details, error.next);
    }
    throw error;
  }
  const changes = actionPlan.changes.map((change) => ({ file: change.file, kind: change.kind, descriptions: change.descriptions }));
  const listing = changes.map((change) => `  ${change.kind.padEnd(6)}  ${change.file}  (${change.descriptions.join("; ")})`);
  if (changes.length === 0) {
    return { result: { summary: actionPlan.summary, dryRun: options["dry-run"] === true, changes }, text: actionPlan.summary };
  }
  if (options["dry-run"] === true) {
    const diff = actionPlan.changes.map(unifiedDiff).join("\n");
    return {
      result: { summary: actionPlan.summary, dryRun: true, changes, diff },
      text: [`Plan: ${actionPlan.summary}`, ...listing, "", diff].join("\n"),
      next: [],
    };
  }
  let applied;
  try {
    applied = applyAndVerify(context.root, actionPlan);
  } catch (error) {
    if (error instanceof ActionError) {
      throw new CommandError(error.code, error.message, error.details, error.next);
    }
    throw error;
  }
  const errors = applied.diagnostics.filter((diagnostic) => diagnostic.severity === "error").length;
  const warnings = applied.diagnostics.length - errors;
  const verification = errors || warnings ? `Verification: ${errors} error(s), ${warnings} warning(s) in the changed code` : "Verification: no problems in the changed code";
  return {
    result: { summary: actionPlan.summary, dryRun: false, changes, verification: { errors, warnings } },
    text: [`Applied: ${actionPlan.summary}`, ...listing, verification].join("\n"),
    diagnostics: applied.diagnostics,
    next: errors ? ["mds verify", "mds repair list"] : next(actionPlan),
    exitCode: errors ? 1 : 0,
  };
}

// ---- create -------------------------------------------------------------------

const SUFFIX_LABEL: Readonly<Record<CreatableKind, string>> = {
  component: "Component",
  page: "Page",
  service: "Service",
  pipe: "Pipe",
  behavior: "Behavior",
  partial: "",
  module: "Module",
  router: "Router",
  guard: "Guard",
  model: "",
  "abstract-component": "",
};

const MODULE_LOCATION: OptionSpec = { name: "module", type: "string", description: "Put the files in this module's directory (the entity is not registered)." };
const NO_VIEW: OptionSpec = { name: "no-view", type: "boolean", description: "Do not create a view." };
const EXTENDS: OptionSpec = { name: "extends", type: "string", description: "Extend this Abstract Component; its abstract members are stubbed, and its view is inherited unless --view is given." };
const VIEW: OptionSpec = { name: "view", type: "boolean", description: "With --extends: create an own view instead of inheriting the base's." };

function createCommand(kind: CreatableKind, summary: string, options: readonly OptionSpec[], argument?: string): CommandSpec {
  const entityKind = kind === "page" ? "component" : kind;
  const suffix = SUFFIX_LABEL[kind];
  return {
    id: `${kind}.create`,
    summary,
    arguments: [{ name: "name", description: argument ?? `PascalCase name${suffix ? `; the '${suffix}' suffix is optional` : ""}.` }],
    options: [...options, DRY_RUN],
    output: ACTION_OUTPUT,
    sideEffects: ACTION_EFFECTS,
    related: [`${entityKind}.inspect`, "module.inspect", "verify"],
    run(context, args, parsed) {
      const text = (name: string) => stringOption(parsed, name);
      return runAction(
        context,
        parsed,
        () =>
          planCreate(context.root, currentModel(context), kind, args[0]!, {
            ...(text("module") ? { module: text("module")! } : {}),
            ...(text("dir") ? { dir: text("dir")! } : {}),
            ...(text("selector") ? { selector: text("selector")! } : {}),
            ...(text("route") !== undefined ? { route: text("route")! } : {}),
            ...(text("extends") ? { extends: text("extends")! } : {}),
            ...(text("imported-by") ? { importedBy: text("imported-by")! } : {}),
            ...(text("router") ? { router: text("router")! } : {}),
            ...(parsed["no-view"] === true ? { view: false } : parsed["view"] === true ? { view: true } : {}),
            export: parsed["export"] === true,
            static: parsed["static"] === true,
            interface: parsed["interface"] === true,
          }),
        (plan) => {
          const created = plan.entities.find((id) => id.startsWith(`${entityKind}:`));
          const name = created ? displayName(created) : args[0]!;
          const inspect = kind === "page" ? `mds page inspect ${name}` : `mds ${entityKind} inspect ${name}`;
          const hasView = kind === "component" || kind === "page" || kind === "behavior" || kind === "partial" || kind === "abstract-component";
          return [
            inspect,
            ...(text("module") && kind !== "module" ? [`mds module inspect ${text("module")}`] : []),
            ...(text("route") !== undefined ? ["mds route list"] : []),
            ...(hasView && parsed["no-view"] !== true ? ["mds docs show template-syntax"] : []),
          ];
        },
      );
    },
  };
}

const componentCreate = createCommand("component", "Create a Component (class and view) and declare it in a module.", [
  MODULE,
  DIR,
  { name: "selector", type: "string", description: "Element name; defaults to the kebab-case name (must contain a hyphen)." },
  EXTENDS,
  VIEW,
  EXPORT,
]);
const pageCreate = createCommand("page", "Create a Page (class with head() and a view), declare it in a module, and optionally route to it.", [
  MODULE,
  DIR,
  { name: "route", type: "string", description: "Add a route with this path to the module's router." },
  { name: "static", type: "boolean", description: "With --route: render the route as static HTML at build time." },
  EXTENDS,
  VIEW,
]);
const serviceCreate = createCommand("service", "Create a Service and register it in a module.", [MODULE, DIR]);
const pipeCreate = createCommand("pipe", "Create a Pipe and declare it in a module.", [MODULE, DIR, EXPORT]);
const behaviorCreate = createCommand("behavior", "Create a Behavior (class and view) and declare it in a module.", [MODULE, DIR, NO_VIEW]);
const partialCreate = createCommand(
  "partial",
  "Create a Partial View file and register it in a module.",
  [MODULE, DIR, EXPORT],
  "Partial name, kebab-case ('user-card') or PascalCase ('UserCard').",
);
const routerCreate = createCommand("router", "Create a Router with an empty route table and set it as the module's router.", [MODULE, DIR]);
const guardCreate = createCommand("guard", "Create a Guard implementing canActivate(). Guards are not registered; put one on a route with 'mds route guard'.", [
  DIR,
  MODULE_LOCATION,
]);
const modelCreate = createCommand("model", "Create a Model: a @Model class, or with --interface an interface marked /** @model */.", [
  DIR,
  MODULE_LOCATION,
  { name: "interface", type: "boolean", description: "Declare an interface instead of a class." },
]);
const abstractComponentCreate = createCommand(
  "abstract-component",
  "Create an Abstract Component (an abstract class with an optional default view) for Components to extend.",
  [DIR, MODULE_LOCATION, NO_VIEW],
  "PascalCase class name, e.g. 'EntityEditorBase'.",
);
const moduleCreate = createCommand(
  "module",
  "Create a module: in its own directory, either imported by another module or lazily loaded at a route (with its own router).",
  [
    { name: "dir", type: "string", description: "Directory for the module, relative to the project root. Defaults to a new directory beside the root module." },
    { name: "imported-by", type: "string", description: "Import the new module into this module." },
    { name: "route", type: "string", description: "Load the new module lazily at this path: creates its router and adds the lazy route." },
    { name: "router", type: "string", description: "With --route: the router to add the lazy route to (default: the root router)." },
    { name: "static", type: "boolean", description: "With --route: render the module's routes statically." },
  ],
);

// ---- include --------------------------------------------------------------------

function includeCommand(list: ModuleList, noun: string, kind: EntityKind): CommandSpec {
  return {
    id: `module.include-${noun}`,
    summary: `Register an existing ${noun} with a module: adds the import and the '${list}' entry.`,
    arguments: [
      { name: "module", description: "Module class name; the 'Module' suffix is optional." },
      { name: noun, description: `${noun[0]!.toUpperCase()}${noun.slice(1)} class name; the suffix is optional.` },
    ],
    options: list === "services" ? [DRY_RUN] : [EXPORT, DRY_RUN],
    output: ACTION_OUTPUT,
    sideEffects: ACTION_EFFECTS,
    related: ["module.inspect", `${kind}.inspect`],
    run(context, args, options) {
      return runAction(
        context,
        options,
        () => planInclude(context.root, currentModel(context), args[0]!, args[1]!, list, options["export"] === true),
        () => [`mds module inspect ${args[0]}`],
      );
    },
  };
}

const moduleImport: CommandSpec = {
  id: "module.import",
  summary: "Import one module into another, so the importer's views can use what it exports.",
  arguments: [
    { name: "module", description: "The importing module." },
    { name: "imported", description: "The module to import." },
  ],
  options: [DRY_RUN],
  output: ACTION_OUTPUT,
  sideEffects: ACTION_EFFECTS,
  related: ["module.export", "module.inspect"],
  run(context, args, options) {
    return runAction(context, options, () => planModuleImport(context.root, currentModel(context), args[0]!, args[1]!), () => [`mds module inspect ${args[0]}`]);
  },
};

const moduleExport: CommandSpec = {
  id: "module.export",
  summary: "Export a component or pipe a module declares, a partial it registers, or a module it imports.",
  arguments: [
    { name: "module", description: "The exporting module." },
    { name: "entity", description: "Component, Pipe, imported module, or partial name (e.g. 'user-card')." },
  ],
  options: [DRY_RUN],
  output: ACTION_OUTPUT,
  sideEffects: ACTION_EFFECTS,
  related: ["module.import", "module.inspect"],
  run(context, args, options) {
    return runAction(context, options, () => planExport(context.root, currentModel(context), args[0]!, args[1]!), () => [`mds module inspect ${args[0]}`]);
  },
};

const moduleIncludePartial: CommandSpec = {
  id: "module.include-partial",
  summary: "Register an existing Partial View file with a module.",
  arguments: [
    { name: "module", description: "Module class name; the 'Module' suffix is optional." },
    { name: "file", description: "The partial file, relative to the project root, e.g. src/shared/user-card.partial.html." },
  ],
  options: [EXPORT, DRY_RUN],
  output: ACTION_OUTPUT,
  sideEffects: ACTION_EFFECTS,
  related: ["partial.inspect", "module.inspect"],
  run(context, args, options) {
    return runAction(
      context,
      options,
      () => planIncludePartial(context.root, currentModel(context), args[0]!, args[1]!, options["export"] === true),
      () => [`mds module inspect ${args[0]}`],
    );
  },
};

// ---- routes ---------------------------------------------------------------------

const routeAdd: CommandSpec = {
  id: "route.add",
  summary: "Add a route (to the root router by default, ahead of any '**' route). A module target becomes a lazily loaded route.",
  arguments: [
    { name: "path", description: "Route path, e.g. 'pricing' or 'users/:id' (relative to --parent when given; a leading slash is optional)." },
    { name: "target", description: "The Page or Component to render, or a Module to load lazily." },
  ],
  options: [
    { name: "router", type: "string", description: "Router class name; defaults to the application's root router." },
    { name: "parent", type: "string", description: "Add inside this group route, named by its component (e.g. SiteLayout) or full path." },
    { name: "static", type: "boolean", description: "Render the route as static HTML at build time." },
    DRY_RUN,
  ],
  output: ACTION_OUTPUT,
  sideEffects: ACTION_EFFECTS,
  related: ["route.list", "route.resolve", "router.inspect"],
  run(context, args, options) {
    checkRouteArgument(args[0]!);
    return runAction(
      context,
      options,
      () =>
        planRouteAdd(context.root, currentModel(context), args[0]!, args[1]!, {
          ...(stringOption(options, "router") ? { router: stringOption(options, "router")! } : {}),
          ...(stringOption(options, "parent") ? { parent: stringOption(options, "parent")! } : {}),
          static: options["static"] === true,
        }),
      () => [`mds route resolve ${args[0]!.replace(/^\/+/, "")}`],
    );
  },
};

const routeGuard: CommandSpec = {
  id: "route.guard",
  summary: "Put a Guard on an existing route. Static routes cannot be guarded.",
  arguments: [
    { name: "route", description: "The route, by full path (e.g. /admin) or by the component it renders." },
    { name: "guard", description: "Guard class name; the 'Guard' suffix is optional." },
  ],
  options: [DRY_RUN],
  output: ACTION_OUTPUT,
  sideEffects: ACTION_EFFECTS,
  related: ["guard.inspect", "route.resolve"],
  run(context, args, options) {
    checkRouteArgument(args[0]!);
    return runAction(context, options, () => planRouteGuard(context.root, currentModel(context), args[0]!, args[1]!), () => [`mds guard inspect ${args[1]}`]);
  },
};

const routeRemove: CommandSpec = {
  id: "route.remove",
  summary: "Remove a route (and its child routes) from its router. The routed Page or Component is kept.",
  arguments: [{ name: "route", description: "The route, by full path (e.g. /pricing) or by the component it renders." }],
  options: [DRY_RUN],
  output: ACTION_OUTPUT,
  sideEffects: "Edits the router's source, then re-analyzes and writes the index. With --dry-run, writes nothing.",
  related: ["route.list", "router.inspect"],
  run(context, args, options) {
    checkRouteArgument(args[0]!);
    return runAction(context, options, () => planRouteRemove(context.root, currentModel(context), args[0]!), () => ["mds route list"]);
  },
};

// ---- remove and rename ------------------------------------------------------------

const REMOVE_EFFECTS =
  "Unregisters the entity from modules and component services, deletes its source, view, styles, and colocated .spec.ts file, then re-analyzes and writes the index. Refuses (ENTITY_IN_USE) while anything else uses it. With --dry-run, writes nothing.";
const RENAME_EFFECTS =
  "Renames the class and every reference (TypeScript language service), moves files named after it and updates their imports, and updates selectors, pipe names, or partial elements in views; then re-analyzes and writes the index. With --dry-run, writes nothing.";

function inspectCommand(kind: RefactorKind, name: string): string {
  return `mds ${kind} inspect ${name}`;
}

function removeCommand(kind: RefactorKind, noun: string): CommandSpec {
  return {
    id: `${kind}.remove`,
    summary: `Remove a ${noun}: unregister it and delete its files. Refuses while it is still used, listing each use.`,
    arguments: [{ name: "name", description: kind === "partial" ? "Partial name (e.g. user-card)." : `${noun} class name; the kind suffix is optional.` }],
    options: [DRY_RUN],
    output: ACTION_OUTPUT,
    sideEffects: REMOVE_EFFECTS,
    related: [`${kind}.inspect`, `${kind}.rename`, "verify"],
    run(context, args, options) {
      return runAction(context, options, () => planRemove(context.root, currentModel(context), kind, args[0]!), () => ["mds verify"]);
    },
  };
}

const REFERENCE_LABELS: Record<ReferenceKind, string> = {
  import: "imports",
  registration: "module registrations",
  injection: "injections",
  view: "views",
  route: "routes",
  extends: "subclasses",
  test: "tests",
  code: "code",
};

function referencesCommand(kind: RefactorKind, noun: string): CommandSpec {
  return {
    id: `${kind}.references`,
    summary: `List every place that uses a ${noun}, with file and line: views, routes, registrations, imports, injections, tests, and other code.`,
    arguments: [{ name: "name", description: kind === "partial" ? "Partial name (e.g. user-card)." : `${noun} class name; the kind suffix is optional.` }],
    options: [],
    output: "{ entity, references: Array<{ kind: 'import' | 'registration' | 'injection' | 'view' | 'route' | 'extends' | 'test' | 'code', file, line, column, text }>, counts: Record<kind, number> }",
    sideEffects: `None, unless the index is missing or stale (then writes ${INDEX_PATH}).`,
    related: [`${kind}.inspect`, `${kind}.rename`, ...(REFACTOR_KINDS.find(([candidate]) => candidate === kind)?.[2] ? [`${kind}.remove`] : [])],
    run(context, args) {
      let report;
      try {
        report = findReferences(context.root, currentModel(context), kind, args[0]!);
      } catch (error) {
        if (error instanceof ActionError) {
          throw new CommandError(error.code, error.message, error.details, error.next);
        }
        throw error;
      }
      const counts: Partial<Record<ReferenceKind, number>> = {};
      for (const reference of report.references) {
        counts[reference.kind] = (counts[reference.kind] ?? 0) + 1;
      }
      const lines = [`${displayName(report.entity)}: ${report.references.length} reference(s)`];
      for (const group of Object.keys(REFERENCE_LABELS) as ReferenceKind[]) {
        const inGroup = report.references.filter((reference) => reference.kind === group);
        if (inGroup.length) {
          lines.push("", `${REFERENCE_LABELS[group]}:`, ...inGroup.map((reference) => `  ${reference.file}:${reference.line}:${reference.column}  ${reference.text}`));
        }
      }
      return { result: { ...report, counts }, text: lines.join("\n"), next: [inspectCommand(kind, args[0]!)] };
    },
  };
}

function renameCommand(kind: RefactorKind, noun: string): CommandSpec {
  const selector: OptionSpec[] = kind === "component" ? [{ name: "selector", type: "string", description: "New selector. Default: follows the new name when the old selector followed the old name; otherwise unchanged." }] : [];
  return {
    id: `${kind}.rename`,
    summary: `Rename a ${noun} everywhere: class, references, files, and view usages.`,
    arguments: [
      { name: "name", description: kind === "partial" ? "Current partial name." : `Current ${noun} class name; the kind suffix is optional.` },
      { name: "new-name", description: kind === "partial" ? "New kebab-case partial name." : "New PascalCase class name, including any kind suffix (e.g. TaskItemComponent)." },
    ],
    options: [...selector, DRY_RUN],
    output: ACTION_OUTPUT,
    sideEffects: RENAME_EFFECTS,
    related: [`${kind}.inspect`, "verify"],
    run(context, args, options) {
      return runAction(
        context,
        options,
        () => planRename(context.root, currentModel(context), kind, args[0]!, args[1]!, stringOption(options, "selector") ? { selector: stringOption(options, "selector")! } : {}),
        () => [inspectCommand(kind, args[1]!)],
      );
    },
  };
}

const REFACTOR_KINDS: ReadonlyArray<readonly [RefactorKind, string, boolean]> = [
  ["component", "Component", true],
  ["page", "Page", true],
  ["abstract-component", "Abstract Component", true],
  ["behavior", "Behavior", true],
  ["partial", "Partial View", true],
  ["service", "Service", true],
  ["pipe", "Pipe", true],
  ["guard", "Guard", true],
  ["model", "Model", true],
  ["module", "Module", false],
  ["router", "Router", false],
];

const REFACTOR_COMMANDS: CommandSpec[] = REFACTOR_KINDS.flatMap(([kind, noun, removable]) => [
  referencesCommand(kind, noun),
  ...(removable ? [removeCommand(kind, noun)] : []),
  renameCommand(kind, noun),
]);

// ---- repairs --------------------------------------------------------------------

const repairList: CommandSpec = {
  id: "repair.list",
  summary: "List known repairs for the project's current diagnostics, each with its equivalent command.",
  arguments: [],
  options: [],
  output: "{ repairs: Array<{ code, entity, description, command, applicable, reason? }> }",
  sideEffects: `May write ${INDEX_PATH} when the index is missing or stale.`,
  related: ["repair.apply", "verify"],
  run(context) {
    const repairs = findRepairs(currentModel(context));
    const text = repairs.length
      ? repairs
          .map((repair) => `${repair.applicable ? "fix " : "skip"}  ${repair.code}  ${displayName(repair.entity)}\n      ${repair.description}${repair.command ? `\n      ${repair.command}` : repair.applicable ? "\n      (source edit)" : ""}`)
          .join("\n")
      : "No known repairs for the current diagnostics.";
    return { result: { repairs }, text, next: repairs.some((repair) => repair.applicable) ? ["mds repair apply --dry-run"] : [] };
  },
};

const repairApply: CommandSpec = {
  id: "repair.apply",
  summary: "Apply every applicable repair (or those matching --code / --entity) as one change.",
  arguments: [],
  options: [
    { name: "code", type: "string", description: "Only repairs for this diagnostic code, e.g. SERVICE_NOT_REGISTERED." },
    { name: "entity", type: "string", description: "Only repairs for this entity, e.g. component:UserEditor or UserEditor." },
    DRY_RUN,
  ],
  output: `${ACTION_OUTPUT.slice(0, -2)}, repairs }`,
  sideEffects: ACTION_EFFECTS,
  related: ["repair.list", "verify"],
  run(context, _args, options) {
    let repairs: readonly unknown[] = [];
    const result = runAction(
      context,
      options,
      () => {
        const planned = planRepairs(context.root, currentModel(context), {
          ...(stringOption(options, "code") ? { code: stringOption(options, "code")! } : {}),
          ...(stringOption(options, "entity") ? { entity: stringOption(options, "entity")! } : {}),
        });
        repairs = planned.repairs;
        return planned.plan;
      },
      () => ["mds verify"],
    );
    return { ...result, result: { ...(result.result as object), repairs } };
  },
};

// ---- tests ----------------------------------------------------------------------

const KINDS: readonly EntityKind[] = ["component", "abstract-component", "behavior", "partial", "service", "module", "router", "guard", "pipe", "model"];

/** `component:UserEditor`, `UserEditor`, or `partial:user-card`. */
function resolveAnyEntity(model: SemanticModel, reference: string): Entity {
  const colon = reference.indexOf(":");
  if (colon > 0) {
    const kind = reference.slice(0, colon) as EntityKind;
    if (!KINDS.includes(kind)) {
      throw new CommandError("UNKNOWN_KIND", `'${kind}' is not an entity kind.`, { kind, kinds: KINDS });
    }
    return resolveEntity(model, kind, reference.slice(colon + 1));
  }
  let found: Entity | undefined;
  try {
    found = findEntity(model, KINDS, reference) ?? model.entities.find((entity) => entity.kind === "partial" && entity.name === reference);
  } catch (error) {
    if (error instanceof ActionError) {
      throw new CommandError(error.code, `${error.message} Prefix the kind, e.g. component:${reference}.`, error.details);
    }
    throw error;
  }
  if (!found) {
    throw new CommandError("ENTITY_NOT_FOUND", `No entity named '${reference}'.`, { name: reference }, ["mds capabilities"]);
  }
  return found;
}

/** The test runner a project uses, from the nearest package.json that depends on one. */
function testRunner(root: string): "vitest" | "jest" | null {
  for (let directory = path.resolve(root); ; directory = path.dirname(directory)) {
    const file = path.join(directory, "package.json");
    if (existsSync(file)) {
      try {
        const manifest = JSON.parse(readFileSync(file, "utf8")) as Record<string, Record<string, string> | undefined>;
        const dependencies = { ...manifest["dependencies"], ...manifest["devDependencies"] };
        if (dependencies["vitest"]) {
          return "vitest";
        }
        if (dependencies["jest"]) {
          return "jest";
        }
      } catch {
        // Ignore unreadable manifests.
      }
    }
    if (path.dirname(directory) === directory) {
      return null;
    }
  }
}

const testRelevant: CommandSpec = {
  id: "test.relevant",
  summary: "Find the tests relevant to a change in an entity: tests importing it, then tests of the entities that depend on it.",
  arguments: [{ name: "entity", description: "An entity, e.g. component:UserEditor, UserEditor, or partial:user-card." }],
  options: [{ name: "direct", type: "boolean", description: "Only tests that import the entity itself." }],
  output: "{ entity, tests: Array<{ file, distance, via }>, run: string | null }",
  sideEffects: `May write ${INDEX_PATH} when the index is missing or stale.`,
  related: ["test.list", "component.inspect"],
  run(context, args, options) {
    const model = currentModel(context);
    const entity = resolveAnyEntity(model, args[0]!);
    const tests = relevantTests(model, entity.id, { direct: options["direct"] === true });
    const runner = testRunner(context.root);
    const files = tests.map((test) => test.file).join(" ");
    const run = tests.length && runner ? (runner === "vitest" ? `npx vitest run ${files}` : `npx jest ${files}`) : null;
    const text = tests.length
      ? [
          `Tests relevant to ${entity.id}:`,
          ...tests.map((test) => `  ${test.file}  ${test.distance === 0 ? "(imports it)" : `(via ${test.via.map(displayName).join(" > ")})`}`),
          ...(run ? ["", `Run: ${run}`] : []),
        ].join("\n")
      : `No tests import ${entity.id} or anything that depends on it.`;
    return { result: { entity: entity.id, tests, run }, text, next: run ? [run] : [] };
  },
};

const testCreate: CommandSpec = {
  id: "test.create",
  summary: "Write a starting test next to a Component, Page, Service, Pipe, or Guard: a passing smoke test plus it.todo entries for its inputs, outputs, and methods.",
  arguments: [{ name: "entity", description: "Class name; the kind suffix is optional." }],
  options: [DRY_RUN],
  output: ACTION_OUTPUT,
  sideEffects: `Creates <source>.spec.ts (never overwrites), then re-analyzes and writes ${INDEX_PATH}. With --dry-run, writes nothing.`,
  related: ["test.list", "test.relevant", "docs.show"],
  run(context, args, options) {
    const runner = testRunner(context.root);
    if (!runner) {
      throw new CommandError("NO_TEST_RUNNER", "No vitest or jest dependency found in package.json.", {}, ["npm install -D vitest jsdom"]);
    }
    return runAction(
      context,
      options,
      () => planTestCreate(context.root, currentModel(context), args[0]!, runner),
      (plan) => {
        const file = plan.changes[0]?.file;
        return [file ? (runner === "vitest" ? `npx vitest run ${file}` : `npx jest ${file}`) : "mds test list", "mds docs show testing"];
      },
    );
  },
};

const testList: CommandSpec = {
  id: "test.list",
  summary: "List test files and the entities each imports.",
  arguments: [],
  options: [],
  output: "{ tests: Array<{ file, imports: EntityId[] }> }",
  sideEffects: `May write ${INDEX_PATH} when the index is missing or stale.`,
  related: ["test.relevant"],
  run(context) {
    const tests = currentModel(context).tests ?? [];
    const text = tests.length
      ? tests.map((test) => `${test.file}\n  ${test.imports.length ? test.imports.map(displayName).join(", ") : "(imports no entities)"}`).join("\n")
      : "No test files (*.spec.ts, *.test.ts) found.";
    return { result: { tests }, text, next: tests[0]?.imports[0] ? [`mds test relevant ${tests[0].imports[0]}`] : [] };
  },
};

const testCoverageCommand: CommandSpec = {
  id: "test.coverage",
  summary: "Show which Components, Pages, Services, Pipes, Guards, and Behaviors have tests: imported by a test, reached only through tests of their dependents, or not tested. Coverage by entity, not by line.",
  arguments: [],
  options: [{ name: "untested", type: "boolean", description: "Only entities no test reaches." }],
  output: "{ entities: Array<{ id, status: 'direct' | 'indirect' | 'none', tests: string[], indirect: string[] }>, summary: { direct, indirect, none } }",
  sideEffects: `May write ${INDEX_PATH} when the index is missing or stale.`,
  related: ["test.create", "test.relevant", "test.run"],
  run(context, _args, options) {
    const all = testCoverage(currentModel(context));
    const summary = { direct: 0, indirect: 0, none: 0 };
    for (const entry of all) summary[entry.status]++;
    const entities = options["untested"] === true ? all.filter((entry) => entry.status === "none") : all;
    const section = (status: "none" | "indirect" | "direct", title: string, detail: (entry: (typeof all)[number]) => string) => {
      const inSection = entities.filter((entry) => entry.status === status);
      return inSection.length ? ["", `${title} (${inSection.length}):`, ...inSection.map((entry) => `  ${entry.id}${detail(entry)}`)] : [];
    };
    const text = [
      `Tests by entity: ${summary.direct} tested directly, ${summary.indirect} only through dependents, ${summary.none} not tested.`,
      ...section("none", "Not tested", () => ""),
      ...section("indirect", "Only through tests of dependents", (entry) => `  (${entry.indirect.slice(0, 2).join(", ")}${entry.indirect.length > 2 ? ", ..." : ""})`),
      ...section("direct", "Tested", (entry) => `  (${entry.tests.join(", ")})`),
    ].join("\n");
    // `test create` writes tests for these kinds; Behaviors are tested through their owning Component.
    const firstUntested = all.find((entry) => entry.status === "none" && /^(component|service|pipe|guard):/.test(entry.id));
    return { result: { entities, summary }, text, next: firstUntested ? [`mds test create ${displayName(firstUntested.id)}`] : [] };
  },
};

interface JestStyleReport {
  readonly numTotalTests: number;
  readonly numPassedTests: number;
  readonly numFailedTests: number;
  readonly numPendingTests?: number;
  readonly numTodoTests?: number;
  readonly testResults: ReadonlyArray<{
    readonly name: string;
    readonly status: string;
    readonly message?: string;
    readonly assertionResults: ReadonlyArray<{ readonly fullName: string; readonly status: string; readonly failureMessages?: readonly string[] }>;
  }>;
}

/** The first lines of a failure message, without ANSI colors. */
function shortFailure(message: string): string {
  // eslint-disable-next-line no-control-regex
  const lines = message
    .replace(/\u001b\[[0-9;]*m/g, "")
    .split("\n")
    .map((line) => line.trimEnd())
    // Stack frames inside the test runner say nothing about the failure.
    .filter((line) => line && !/^\s*at .*(node_modules|<anonymous>|node:internal)/.test(line) && !/^\s*at new Promise/.test(line));
  return lines.slice(0, 6).join("\n");
}

const testRun: CommandSpec = {
  id: "test.run",
  summary: "Run tests with the project's test runner and report counts and failures: the tests relevant to an entity (as test relevant finds them), or every test.",
  arguments: [],
  options: [
    { name: "for", type: "string", description: "Only the tests relevant to this entity, e.g. BookService or component:BookCard." },
    { name: "direct", type: "boolean", description: "With --for: only tests that import the entity itself." },
  ],
  output: "{ command, passed: boolean, total, failed, skipped, failures: Array<{ file, test, message }>, files: string[] }",
  sideEffects: "Runs the project's tests (Vitest or Jest), which may do anything the tests do. Writes nothing itself except a temporary report file, which it deletes.",
  related: ["test.relevant", "test.coverage", "verify"],
  run(context, _args, options) {
    const runner = testRunner(context.root);
    if (!runner) {
      throw new CommandError("NO_TEST_RUNNER", "No vitest or jest dependency found in package.json.", {}, ["npm install -D vitest jsdom"]);
    }
    const target = stringOption(options, "for");
    let files: string[] = [];
    if (target) {
      const model = currentModel(context);
      const entity = resolveAnyEntity(model, target);
      files = relevantTests(model, entity.id, { direct: options["direct"] === true }).map((test) => test.file);
      if (files.length === 0) {
        return { result: { command: null, passed: true, total: 0, failed: 0, skipped: 0, failures: [], files }, text: `No tests import ${entity.id} or anything that depends on it.`, next: [`mds test create ${entity.name}`] };
      }
    }
    const reportDirectory = mkdtempSync(path.join(tmpdir(), "mds-test-"));
    const reportFile = path.join(reportDirectory, "report.json");
    const quoted = files.map((file) => JSON.stringify(file));
    const runnerArgs = runner === "vitest" ? ["vitest", "run", ...quoted, "--reporter=json", `--outputFile=${JSON.stringify(reportFile)}`] : ["jest", ...quoted, "--json", `--outputFile=${JSON.stringify(reportFile)}`];
    const command = `npx ${[runner === "vitest" ? "vitest run" : "jest", ...files].join(" ")}`;
    try {
      const child = spawnSync(`npx ${runnerArgs.join(" ")}`, { cwd: context.root, shell: true, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
      let report: JestStyleReport;
      try {
        report = JSON.parse(readFileSync(reportFile, "utf8")) as JestStyleReport;
      } catch {
        const output = `${child.stderr ?? ""}${child.stdout ?? ""}`.trim().split("\n").slice(-20).join("\n");
        throw new CommandError("TEST_RUNNER_FAILED", `${runner} did not produce a report${child.error ? `: ${child.error.message}` : ""}.\n${output}`, { runner, exitCode: child.status }, [command]);
      }
      const failures: Array<{ file: string; test: string | null; message: string }> = [];
      // Stack frames name absolute paths; project-relative ones are shorter and match the rest of mds.
      const rootPrefixes = [context.root, context.root.split(path.sep).join("/")].map((prefix) => (prefix.endsWith("/") || prefix.endsWith("\\") ? prefix : `${prefix}${prefix.includes("/") ? "/" : path.sep}`));
      const relativeMessage = (message: string) => rootPrefixes.reduce((text, prefix) => text.split(`file:///${prefix}`).join("").split(prefix).join(""), shortFailure(message));
      for (const result of report.testResults) {
        const file = path.relative(context.root, result.name).split(path.sep).join("/");
        const failed = result.assertionResults.filter((assertion) => assertion.status === "failed");
        for (const assertion of failed) {
          failures.push({ file, test: assertion.fullName, message: relativeMessage((assertion.failureMessages ?? []).join("\n")) });
        }
        if (result.status === "failed" && failed.length === 0) {
          failures.push({ file, test: null, message: relativeMessage(result.message ?? "The file failed to run.") });
        }
      }
      const skipped = (report.numPendingTests ?? 0) + (report.numTodoTests ?? 0);
      const passed = failures.length === 0 && report.numFailedTests === 0;
      const text = [
        ...failures.flatMap((failure) => [`FAIL ${failure.file}${failure.test ? ` > ${failure.test}` : ""}`, ...failure.message.split("\n").map((line) => `  ${line}`), ""]),
        `${passed ? "PASS" : "FAIL"}: ${report.numPassedTests} passed, ${report.numFailedTests} failed, ${skipped} skipped (${report.testResults.length} file(s))`,
      ].join("\n");
      return {
        result: { command, passed, total: report.numTotalTests, failed: report.numFailedTests, skipped, failures, files },
        text,
        next: passed ? [] : failures.slice(0, 1).map((failure) => `npx ${runner === "vitest" ? "vitest run" : "jest"} ${failure.file}`),
        exitCode: passed ? 0 : 1,
      };
    } finally {
      rmSync(reportDirectory, { recursive: true, force: true });
    }
  },
};

const ruleList: CommandSpec = {
  id: "rule.list",
  summary: `List the project's architecture rules (from ${CONFIG_FILE}) and their current violations. mds verify reports violations as ARCHITECTURE_RULE.`,
  arguments: [],
  options: [],
  output: "{ file: string | null, rules: Array<{ name, kind: 'imports' | 'injections' | 'colocation', description, severity, violations: number }>, problems: Diagnostic[] }",
  sideEffects: `May write ${INDEX_PATH} when the index is missing or stale.`,
  related: ["verify", "docs.show"],
  run(context) {
    const config = readArchitectureConfig(context.root);
    const diagnostics = currentModel(context).diagnostics;
    const rules = config.rules.map((rule) => ({
      name: rule.name,
      kind: "modules" in rule ? "imports" : "colocate" in rule ? "colocation" : "injections",
      description: rule.description ?? null,
      severity: rule.severity ?? "error",
      violations: diagnostics.filter((diagnostic) => diagnostic.code === "ARCHITECTURE_RULE" && diagnostic.data?.["rule"] === rule.name).length,
    }));
    const text = !config.file
      ? `No architecture rules: ${CONFIG_FILE} does not exist. See: mds docs show architecture-rules`
      : [
          `${rules.length} rule(s) in ${config.file}:`,
          ...rules.map((rule) => `  ${rule.name.padEnd(28)} ${rule.kind.padEnd(11)} ${rule.violations ? `${rule.violations} violation(s)` : "ok"}${rule.description ? `  ${rule.description}` : ""}`),
          ...config.diagnostics.map((diagnostic) => `  ${diagnostic.message}`),
        ].join("\n");
    const failing = rules.some((rule) => rule.violations > 0) || config.diagnostics.length > 0;
    return {
      result: { file: config.file, rules, problems: config.diagnostics },
      text,
      next: !config.file ? ["mds docs show architecture-rules"] : failing ? ["mds verify"] : [],
    };
  },
};

export const ACTION_COMMANDS: readonly CommandSpec[] = [
  componentCreate,
  pageCreate,
  abstractComponentCreate,
  behaviorCreate,
  partialCreate,
  serviceCreate,
  pipeCreate,
  modelCreate,
  moduleCreate,
  routerCreate,
  guardCreate,
  includeCommand("components", "component", "component"),
  includeCommand("services", "service", "service"),
  includeCommand("pipes", "pipe", "pipe"),
  includeCommand("behaviors", "behavior", "behavior"),
  moduleIncludePartial,
  moduleImport,
  moduleExport,
  ...REFACTOR_COMMANDS,
  routeAdd,
  routeGuard,
  routeRemove,
  repairList,
  repairApply,
  testCreate,
  testRelevant,
  testList,
  testCoverageCommand,
  testRun,
  ruleList,
];
