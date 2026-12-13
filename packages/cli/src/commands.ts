import { spawnSync } from "node:child_process";
import path from "node:path";
import {
  ProjectConfigError,
  BUILT_IN_PIPE_CLASSES,
  flattenRoutes,
  rootRouter,
  formatDiagnostic,
  indexStatus,
  resolveRoute,
  INDEX_PATH,
  loadModel,
  readIndex,
  type Dependency,
  type Diagnostic,
  type Entity,
  type EntityKind,
  type LoadedModel,
  type ComponentEntity,
  type Member,
  type RouteEntry,
  type RouteRow,
  type SemanticModel,
} from "@midasjs/compiler";
import { usage, CommandError, type CommandContext, type CommandResult, type CommandSpec, type OptionSpec, type ParsedOptions } from "./command.js";
import { ACTION_COMMANDS } from "./actions.js";
import { DOCS_COMMANDS, ESSENTIALS } from "./docs.js";
import { projectCreate } from "./project.js";
import { cliVersion } from "./version.js";
import { displayName, modulesImporting, resolveEntity, subclassesOf, usedBy } from "./entities.js";

const REFRESH: OptionSpec = {
  name: "refresh",
  type: "boolean",
  description: "Re-analyze source even if the index is fresh. Stale indexes are always re-analyzed.",
};

function load(context: CommandContext, options: ParsedOptions): LoadedModel {
  return loadModel(context.root, { refresh: options["refresh"] === true });
}

function diagnosticsFor(loaded: LoadedModel, entity: string): Diagnostic[] {
  return loaded.model.diagnostics.filter((diagnostic) => diagnostic.entity === entity);
}

function list(values: readonly string[]): string {
  return values.length ? values.join(", ") : "(none)";
}

function formatDependency(dependency: Dependency): string {
  const framework = dependency.target?.startsWith("framework:") ? " (framework)" : "";
  const unresolved = dependency.target === null ? " (unresolved)" : "";
  return `${dependency.parameter}: ${dependency.type}${framework}${unresolved}`;
}

function formatMembers(members: readonly Member[]): string {
  return list(members.map((member) => `${member.name}: ${member.type}`));
}

function where(entity: Entity): string {
  return `${entity.source.file}:${entity.source.line}`;
}

function table(title: string, rows: ReadonlyArray<readonly [string, string]>, diagnostics: readonly Diagnostic[]): string {
  const width = Math.max("Diagnostics".length, ...rows.map(([label]) => label.length)) + 2;
  const lines = [title, ...rows.map(([label, value]) => `  ${`${label}:`.padEnd(width)}${value}`)];
  lines.push(`  ${"Diagnostics:".padEnd(width)}${diagnostics.length ? "" : "none"}`);
  for (const diagnostic of diagnostics) {
    lines.push(`    ${formatDiagnostic(diagnostic)}`);
  }
  return lines.join("\n");
}

function indexNote(loaded: LoadedModel): { readonly state: string; readonly refreshed: boolean } {
  return { state: loaded.previous.state, refreshed: loaded.refreshed };
}

// ---- entity commands --------------------------------------------------------

const PLURALS: Readonly<Record<EntityKind, string>> = {
  module: "modules",
  component: "components",
  "abstract-component": "abstractComponents",
  behavior: "behaviors",
  partial: "partials",
  service: "services",
  router: "routers",
  guard: "guards",
  pipe: "pipes",
  model: "models",
};

const NAME_HELP: Readonly<Record<EntityKind, string>> = {
  module: "Module class name; the 'Module' suffix is optional.",
  component: "Component class name; the 'Component' suffix is optional.",
  "abstract-component": "Abstract Component class name; the 'Component' suffix is optional.",
  behavior: "Behavior class name; the 'Behavior' suffix is optional.",
  partial: "Partial name: 'user-card', 'partial-user-card', or 'user-card.partial.html'.",
  service: "Service class name; the 'Service' suffix is optional.",
  router: "Router class name; the 'Router' suffix is optional.",
  guard: "Guard class name; the 'Guard' suffix is optional.",
  pipe: "Pipe class name (the 'Pipe' suffix is optional) or its template name, e.g. 'currency'.",
  model: "Model name: a @Model class, or an interface or type alias marked /** @model */.",
};

function listCommand(kind: EntityKind): CommandSpec {
  const plural = PLURALS[kind];
  return {
    id: `${kind}.list`,
    summary: `List every ${kind} with its source location.`,
    arguments: [],
    options: [REFRESH],
    output: `{ ${plural}: Array<{ id, name, source, module? }>, index }`,
    sideEffects: `May write ${INDEX_PATH} when the index is missing or stale.`,
    related: [`${kind}.inspect`],
    run(context, _args, options) {
      const loaded = load(context, options);
      const entities = loaded.model.entities.filter((entity) => entity.kind === kind);
      const rows = entities.map((entity) => ({
        id: entity.id,
        name: entity.name,
        source: entity.source,
        ...("module" in entity ? { module: entity.module } : {}),
      }));
      const text = entities.length
        ? entities.map((entity) => `${entity.name.padEnd(28)} ${where(entity)}`).join("\n")
        : `No ${kind}s found.`;
      return {
        result: { [plural]: rows, index: indexNote(loaded) },
        text,
        next: entities[0] ? [`mds ${kind} inspect ${entities[0].name}`] : [],
      };
    },
  };
}

/** `mds component inspect X`-style command for an entity id. */
function inspectId(id: string): string {
  if (id.startsWith("framework:")) {
    return "mds capabilities";
  }
  return `mds ${id.slice(0, id.indexOf(":"))} inspect ${displayName(id)}`;
}

interface InspectDetails {
  readonly rows: ReadonlyArray<readonly [string, string]>;
  readonly extra: Readonly<Record<string, unknown>>;
  readonly next: readonly string[];
}

/** `mds <kind> inspect <name>`: resolve the entity, summarize it, and suggest next steps. */
function inspectCommand<K extends EntityKind>(
  kind: K,
  summary: string,
  output: string,
  related: readonly string[],
  details: (entity: Extract<Entity, { kind: K }>, model: SemanticModel) => InspectDetails,
): CommandSpec {
  return {
    id: `${kind}.inspect`,
    summary,
    arguments: [{ name: "name", description: NAME_HELP[kind] }],
    options: [REFRESH],
    output,
    sideEffects: `May write ${INDEX_PATH} when the index is missing or stale.`,
    related,
    run(context, args, options) {
      const loaded = load(context, options);
      const entity = resolveEntity(loaded.model, kind, args[0]!);
      const diagnostics = diagnosticsFor(loaded, entity.id);
      const { rows, extra, next } = details(entity, loaded.model);
      const key = kind === "abstract-component" ? "abstractComponent" : kind;
      return {
        result: { [key]: entity, ...extra, index: indexNote(loaded) },
        text: table(`${entity.name}  (${kind})`, [["Source", where(entity)], ...rows], diagnostics),
        diagnostics,
        next: [...new Set(next)].slice(0, 5),
      };
    },
  };
}

/** How each route rendering a component is delivered. */
function renderModes(model: SemanticModel, id: string): RouteRow[] {
  return flattenRoutes(model).filter((row) => row.component === id);
}

function componentDetails(component: ComponentEntity, model: SemanticModel): InspectDetails {
    const used = usedBy(model, component.id);
    const view = component.renderedView
      ? `${component.renderedView.file}${component.viewInheritedFrom ? ` (inherited from ${displayName(component.viewInheritedFrom)})` : ""}`
      : "(none)";
    return {
      rows: [
        ["Module", component.module ? displayName(component.module) : "(not declared by any module)"],
        ["Selector", component.selector ? `<${component.selector}>` : "(none)"],
        ["View", view],
        ["Extends", component.extends ?? "(none)"],
        ["Inputs", formatMembers(component.inputs)],
        ["Outputs", formatMembers(component.outputs)],
        ["Dependencies", list(component.dependencies.map(formatDependency))],
        ["Behaviors", list(component.behaviors.map(displayName))],
        ["Services", list(component.services.map(displayName))],
        ["Uses", list(component.uses.map(displayName))],
        ["Partials", list(component.partials.map(displayName))],
        ["Pipes", list(component.pipes.map(displayName))],
        ["Routes", list(renderModes(model, component.id).map((row) => `${row.path} (${row.render})`))],
        ...(component.page || component.head ? ([["Head", component.head ? "head()" : "(none)"]] as const) : []),
        ...(component.staticPaths ? ([["Static paths", "static paths()"]] as const) : []),
        ...(component.islands.length ? ([["Islands", list(component.islands.map(displayName))]] as const) : []),
        ["Used by", list(used.map(displayName))],
        ["Lifecycle", list(component.lifecycle)],
      ],
      extra: { usedBy: used },
      next: [
        ...(component.module ? [inspectId(component.module)] : []),
        ...(component.base ? [inspectId(component.base)] : []),
        ...component.behaviors.map(inspectId),
        ...component.uses.map(inspectId),
        ...component.partials.map(inspectId),
        ...component.routes.slice(0, 1).map((route) => `mds route resolve ${route}`),
      ],
    };
}

const componentInspect = inspectCommand(
  "component",
  "Summarize a Component (or Page): module, view (own or inherited), inputs, outputs, dependencies, Behaviors, composition, routes, and diagnostics.",
  "{ component: ComponentEntity, usedBy: EntityId[], index }",
  ["component.list", "page.inspect", "module.inspect", "abstract-component.inspect", "verify"],
  componentDetails,
);

/** Pages: Components declared with `@Page`, resolved with an optional 'Page' suffix. */
function resolvePage(model: SemanticModel, name: string): ComponentEntity {
  const pages = model.entities.filter((entity): entity is ComponentEntity => entity.kind === "component" && entity.page);
  const lower = name.toLowerCase();
  const found =
    pages.find((page) => page.name === name || page.name === `${name}Page`) ??
    pages.find((page) => page.name.toLowerCase() === lower || page.name.toLowerCase() === `${lower}page`);
  if (found) {
    return found;
  }
  const component = model.entities.find((entity) => entity.kind === "component" && entity.name.toLowerCase().startsWith(lower));
  throw new CommandError(
    "ENTITY_NOT_FOUND",
    `No page named '${name}'.${component ? ` '${component.name}' is a component, not a @Page.` : ""}`,
    { kind: "page", name, similar: pages.filter((page) => page.name.toLowerCase().includes(lower)).map((page) => page.name) },
    [...(component ? [`mds component inspect ${component.name}`] : []), "mds page list"],
  );
}

const pageInspect: CommandSpec = {
  id: "page.inspect",
  summary: "Summarize a Page: its routes and how each is rendered (static or SPA), head(), static paths(), islands, and everything component inspect shows.",
  arguments: [{ name: "name", description: "Page class name; the 'Page' suffix is optional." }],
  options: [REFRESH],
  output: "{ page: ComponentEntity, routes: RouteRow[], usedBy: EntityId[], index }",
  sideEffects: `May write ${INDEX_PATH} when the index is missing or stale.`,
  related: ["page.list", "component.inspect", "route.resolve"],
  run(context, args, options) {
    const loaded = load(context, options);
    const page = resolvePage(loaded.model, args[0]!);
    const diagnostics = diagnosticsFor(loaded, page.id);
    const { rows, extra, next } = componentDetails(page, loaded.model);
    return {
      result: { page, routes: renderModes(loaded.model, page.id), ...extra, index: indexNote(loaded) },
      text: table(`${page.name}  (page)`, [["Source", where(page)], ...rows], diagnostics),
      diagnostics,
      next: [...new Set(next)].slice(0, 5),
    };
  },
};

const pageList: CommandSpec = {
  id: "page.list",
  summary: "List every Page with its routes, render modes, and whether it implements head().",
  arguments: [],
  options: [REFRESH],
  output: "{ pages: Array<{ id, name, source, module, routes: Array<{ path, render }>, head, staticPaths, islands }>, index }",
  sideEffects: `May write ${INDEX_PATH} when the index is missing or stale.`,
  related: ["page.inspect", "route.list"],
  run(context, _args, options) {
    const loaded = load(context, options);
    const pages = loaded.model.entities.filter((entity): entity is ComponentEntity => entity.kind === "component" && entity.page);
    const rows = pages.map((page) => ({
      id: page.id,
      name: page.name,
      source: page.source,
      module: page.module,
      routes: renderModes(loaded.model, page.id).map((row) => ({ path: row.path, render: row.render })),
      head: page.head,
      staticPaths: page.staticPaths,
      islands: page.islands,
    }));
    const text = rows.length
      ? rows
          .map((row) => {
            const routes = row.routes.length ? row.routes.map((route) => `${route.path} (${route.render})`).join(", ") : "(not routed)";
            return `${row.name.padEnd(24)} ${routes}${row.head ? "" : "  [no head()]"}`;
          })
          .join("\n")
      : "No pages found. Declare navigation destinations with @Page.";
    return { result: { pages: rows, index: indexNote(loaded) }, text, next: rows[0] ? [`mds page inspect ${rows[0].name}`] : [] };
  },
};

const abstractComponentInspect = inspectCommand(
  "abstract-component",
  "Summarize an Abstract Component: default view, members, abstract members, dependencies, and subclasses.",
  "{ abstractComponent: AbstractComponentEntity, subclasses: EntityId[], index }",
  ["abstract-component.list", "component.inspect"],
  (abstract, model) => {
    const subclasses = subclassesOf(model, abstract.id);
    return {
      rows: [
        ["View", abstract.view?.file ?? "(none)"],
        ["Extends", abstract.extends ?? "(none)"],
        ["Abstract", list(abstract.abstractMembers)],
        ["Inputs", formatMembers(abstract.inputs)],
        ["Outputs", formatMembers(abstract.outputs)],
        ["Dependencies", list(abstract.dependencies.map(formatDependency))],
        ["Behaviors", list(abstract.behaviors.map(displayName))],
        ["Lifecycle", list(abstract.lifecycle)],
        ["Subclasses", list(subclasses.map(displayName))],
      ],
      extra: { subclasses },
      next: subclasses.map(inspectId),
    };
  },
);

const behaviorInspect = inspectCommand(
  "behavior",
  "Summarize a Behavior: module, view, dependencies, owning Components, and components used in its view.",
  "{ behavior: BehaviorEntity, index }",
  ["behavior.list", "component.inspect"],
  (behavior) => ({
    rows: [
      ["Module", behavior.module ? displayName(behavior.module) : "(not declared by any module)"],
      ["View", behavior.view?.file ?? "(none)"],
      ["Dependencies", list(behavior.dependencies.map(formatDependency))],
      ["Owned by", list(behavior.ownedBy.map(displayName))],
      ["Uses", list(behavior.uses.map(displayName))],
    ],
    extra: {},
    next: [...behavior.ownedBy.map(inspectId), ...(behavior.module ? [inspectId(behavior.module)] : [])],
  }),
);

const partialInspect = inspectCommand(
  "partial",
  "Summarize a Partial View: registering module, element name, inputs, and where it is used.",
  "{ partial: PartialEntity, usedBy: EntityId[], index }",
  ["partial.list", "module.inspect"],
  (partial, model) => {
    const used = usedBy(model, partial.id);
    return {
      rows: [
        ["Module", partial.module ? displayName(partial.module) : "(not registered by any module)"],
        ["Element", `<${partial.element}>`],
        ["Inputs", list(partial.inputs.map((input) => `${input.name}: ${input.type}${input.default !== null ? ` = ${input.default}` : ""}`))],
        ["Uses", list(partial.uses.map(displayName))],
        ["Used by", list(used.map(displayName))],
      ],
      extra: { usedBy: used },
      next: [...used.map(inspectId), ...(partial.module ? [inspectId(partial.module)] : [])],
    };
  },
);

const moduleInspect = inspectCommand(
  "module",
  "Summarize a Module: declared components, Behaviors, partials, services, imports, exports, and importers.",
  "{ module: ModuleEntity, importedBy: EntityId[], index }",
  ["module.list", "component.inspect"],
  (module, model) => {
    const importedBy = modulesImporting(model, module.id);
    return {
      rows: [
        ["Components", list(module.components.map(displayName))],
        ["Behaviors", list(module.behaviors.map(displayName))],
        ["Partials", list(module.partials.map(displayName))],
        ["Services", list(module.services.map(displayName))],
        ["Pipes", list(module.pipes.map(displayName))],
        ["Imports", list(module.imports.map(displayName))],
        ["Exports", list(module.exports.map(displayName))],
        ["Router", module.router ? displayName(module.router) : "(none)"],
        ["Loaded by", module.loadedBy.length ? `${list(module.loadedBy)} (lazy)` : "(eager)"],
        ["Imported by", list(importedBy.map(displayName))],
      ],
      extra: { importedBy },
      next: [...(module.router ? [inspectId(module.router)] : []), ...module.components.map(inspectId)],
    };
  },
);

const serviceInspect = inspectCommand(
  "service",
  "Summarize a Service: where it is provided, its dependencies, and who injects it.",
  "{ service: ServiceEntity, injectedBy: EntityId[], index }",
  ["service.list", "module.inspect"],
  (service, model) => {
    const injectedBy = model.entities
      .filter((entity) => "dependencies" in entity && entity.dependencies.some((dependency) => dependency.target === service.id))
      .map((entity) => entity.id);
    return {
      rows: [
        ["Provided by", list(service.providedBy.map(displayName))],
        ["Dependencies", list(service.dependencies.map(formatDependency))],
        ["Injected by", list(injectedBy.map(displayName))],
      ],
      extra: { injectedBy },
      next: injectedBy.map(inspectId),
    };
  },
);

const routerInspect = inspectCommand(
  "router",
  "Summarize a Router: owning module, where it is mounted, and its route tree.",
  "{ router: RouterEntity, index }",
  ["route.list", "route.resolve", "module.inspect"],
  (router) => {
    const lines: string[] = [];
    const draw = (routes: readonly RouteEntry[], indent: string) => {
      for (const route of routes) {
        const target = route.component
          ? displayName(route.component)
          : route.lazy
            ? `lazy ${route.lazy.module ? displayName(route.lazy.module) : route.lazy.specifier}`
            : "(group)";
        const guards = route.guards.length ? `  [${route.guards.map(displayName).join(", ")}]` : "";
        lines.push(`${indent}${route.fullPath}  ->  ${target}${guards}`);
        draw(route.children, `${indent}  `);
      }
    };
    draw(router.routes, "    ");
    return {
      rows: [
        ["Module", router.module ? displayName(router.module) : "(not declared by any module)"],
        ["Mounted at", list(router.mountedAt)],
        ["Routes", `\n${lines.join("\n")}`],
      ],
      extra: {},
      next: [
        "mds route list",
        ...router.routes.flatMap((route) => (route.lazy?.module ? [inspectId(route.lazy.module)] : [])),
      ],
    };
  },
);

const guardInspect = inspectCommand(
  "guard",
  "Summarize a Guard: dependencies and the routes it protects.",
  "{ guard: GuardEntity, index }",
  ["guard.list", "route.list"],
  (guard) => ({
    rows: [
      ["Dependencies", list(guard.dependencies.map(formatDependency))],
      ["Protects", list(guard.usedBy)],
    ],
    extra: {},
    next: guard.usedBy.slice(0, 2).map((route) => `mds route resolve ${route}`),
  }),
);

const pipeInspect = inspectCommand(
  "pipe",
  "Summarize a Pipe: template name, purity, transform() signature, declaring module, dependencies, and the views using it.",
  "{ pipe: PipeEntity, index }",
  ["pipe.list", "module.inspect", "component.inspect"],
  (pipe) => ({
    rows: [
      ["Template", `value | ${pipe.pipeName}`],
      ["Signature", pipe.signature ?? "(no transform method)"],
      ["Pure", pipe.pure ? "yes (re-runs only when the value or arguments change)" : "no (re-runs on every check)"],
      ["Module", pipe.module ? displayName(pipe.module) : "(not declared by any module)"],
      ["Dependencies", list(pipe.dependencies.map(formatDependency))],
      ["Used by", list(pipe.usedBy.map(displayName))],
    ],
    extra: {},
    next: [...(pipe.module ? [inspectId(pipe.module)] : []), ...pipe.usedBy.map(inspectId)],
  }),
);

/** `mds pipe list` also names the built-in pipes, which are available in every view. */
function withBuiltInPipes(spec: CommandSpec): CommandSpec {
  return {
    ...spec,
    summary: "List every application Pipe with its source location, and the built-in pipes available in every view.",
    output: "{ pipes: Array<{ id, name, source, module }>, builtIns: string[], index }",
    run(context, args, options) {
      const result = spec.run(context, args, options);
      const builtIns = Object.keys(BUILT_IN_PIPE_CLASSES);
      return {
        ...result,
        result: { ...(result.result as object), builtIns },
        text: `${result.text}
Built-in: ${builtIns.join(", ")}`,
      };
    },
  };
}

const modelInspect = inspectCommand(
  "model",
  "Summarize a Model: its form (class, interface, or type), fields, and the entities that use it.",
  "{ model: ModelEntity, index }",
  ["model.list", "component.inspect"],
  (model) => ({
    rows: [
      ["Form", model.form === "class" ? "@Model class" : `${model.form} (/** @model */)`],
      ["Fields", model.fields.length ? `\n${model.fields.map((field) => `    ${field.name}: ${field.type}`).join("\n")}` : "(none)"],
      ["Used by", list(model.usedBy.map(displayName))],
    ],
    extra: {},
    next: model.usedBy.map(inspectId),
  }),
);

const applicationInspect: CommandSpec = {
  id: "application.inspect",
  summary: "Summarize how the application starts: root module, mounted root components, entry file, and root router.",
  arguments: [],
  options: [REFRESH],
  output: "{ application: { module, roots, entry } | null, router: EntityId | null, index }",
  sideEffects: `May write ${INDEX_PATH} when the index is missing or stale.`,
  related: ["module.inspect", "route.list"],
  run(context, _args, options) {
    const loaded = load(context, options);
    const application = loaded.model.application ?? null;
    const router = rootRouter(loaded.model)?.id ?? null;
    if (!application?.module) {
      return {
        result: { application, router, index: indexNote(loaded) },
        text: "No bootstrap found. Create the application in source: new Application(AppModule).mount(AppComponent, element).",
        next: ["mds module list"],
      };
    }
    const text = table(
      "Application",
      [
        ["Root module", displayName(application.module)],
        ["Mounted", list(application.roots.map(displayName))],
        ["Entry", application.entry ? `${application.entry.file}:${application.entry.line}` : "(unknown)"],
        ["Router", router ? displayName(router) : "(none)"],
      ],
      [],
    );
    return {
      result: { application, router, index: indexNote(loaded) },
      text,
      next: [inspectId(application.module), ...application.roots.map(inspectId), ...(router ? ["mds route list"] : [])],
    };
  },
};

const routeList: CommandSpec = {
  id: "route.list",
  summary: "List every route reachable from the root router, across lazy boundaries.",
  arguments: [],
  options: [REFRESH],
  output: "{ routes: Array<{ path, component, depth, guards, lazyModules, loads, router, render: 'static' | 'spa', source }>, index }",
  sideEffects: `May write ${INDEX_PATH} when the index is missing or stale.`,
  related: ["route.resolve", "router.inspect"],
  run(context, _args, options) {
    const loaded = load(context, options);
    const rows = flattenRoutes(loaded.model);
    const text = rows.length
      ? rows
          .map((row) => {
            const target = row.component
              ? `${displayName(row.component)} @${row.depth}`
              : row.loads
                ? `loads ${displayName(row.loads)}`
                : "(group)";
            const guards = row.guards.length ? `  [${row.guards.map(displayName).join(", ")}]` : "";
            const lazy = row.lazyModules.length ? `  lazy: ${row.lazyModules.map(displayName).join(" > ")}` : "";
            return `${row.path.padEnd(28)} ${row.render.padEnd(7)}${target}${guards}${lazy}`;
          })
          .join("\n")
      : "No routes found. Declare a @Router and register it with @Module({ router }).";
    return { result: { routes: rows, index: indexNote(loaded) }, text, next: rows.length ? [`mds route resolve ${rows[0]!.path}`] : [] };
  },
};

const routeResolve: CommandSpec = {
  id: "route.resolve",
  summary: "Resolve a URL as the runtime would: matched routes, parameters, guards, lazy modules, and the component per outlet.",
  arguments: [{ name: "url", description: "A URL path, e.g. /users/42 (the leading slash is optional)." }],
  options: [REFRESH],
  output: "{ url, matched, steps, params, outlets: EntityId[], guards: EntityId[], lazyModules: EntityId[], render: 'static' | 'spa', index }",
  sideEffects: `May write ${INDEX_PATH} when the index is missing or stale.`,
  related: ["route.list", "component.inspect"],
  run(context, args, options) {
    if (/^[A-Za-z]:[\\/]/.test(args[0]!)) {
      throw new CommandError(
        "URL_LOOKS_LIKE_FILE_PATH",
        `'${args[0]}' looks like a Windows file path, not a URL. Git Bash rewrites arguments that start with '/'.`,
        { received: args[0] },
        ["mds route resolve admin/audit   (leading slash is optional)", "MSYS_NO_PATHCONV=1 mds route resolve /admin/audit"],
      );
    }
    const loaded = load(context, options);
    const resolution = resolveRoute(loaded.model, args[0]!);
    if (!resolution.matched) {
      throw new CommandError("ROUTE_NOT_MATCHED", `No route matches '${resolution.url}'.`, { url: resolution.url }, ["mds route list"]);
    }
    const text = [
      `${resolution.url}`,
      ...resolution.steps.map((step) => {
        const params = Object.keys(step.params).length ? `  ${JSON.stringify(step.params)}` : "";
        const target = step.component ? `${displayName(step.component)} @outlet ${step.depth}` : step.loads ? `loads ${displayName(step.loads)}` : "(group)";
        const guards = step.guards.length ? `  guards: ${step.guards.map(displayName).join(", ")}` : "";
        return `  ${step.path.padEnd(26)} ${target}${params}${guards}`;
      }),
      `Inputs: ${JSON.stringify(resolution.params)}`,
      `Render: ${resolution.render === "static" ? "static (HTML file written at build time)" : "spa (rendered in the browser)"}`,
    ].join("\n");
    return {
      result: { ...resolution, index: indexNote(loaded) },
      text,
      next: resolution.outlets.slice(-1).map(inspectId),
    };
  },
};

// ---- index & verification -------------------------------------------------

const indexStatusCommand: CommandSpec = {
  id: "index.status",
  summary: "Report whether the semantic index matches current source.",
  arguments: [],
  options: [],
  output: "{ state: 'fresh' | 'stale' | 'missing', changed: string[], added: string[], removed: string[] }",
  sideEffects: "none",
  related: ["index.refresh"],
  run(context) {
    const status = indexStatus(context.root, readIndex(context.root));
    const lines = [`Index: ${status.state}`];
    for (const [label, files] of [["changed", status.changed], ["added", status.added], ["removed", status.removed]] as const) {
      files.forEach((file) => lines.push(`  ${label}: ${file}`));
    }
    return { result: status, text: lines.join("\n"), next: status.state === "fresh" ? [] : ["mds index refresh"] };
  },
};

const indexRefresh: CommandSpec = {
  id: "index.refresh",
  summary: "Re-analyze the project and write the semantic index.",
  arguments: [],
  options: [],
  output: "{ path, entities: Record<EntityKind, number>, errors: number, warnings: number }",
  sideEffects: `Writes ${INDEX_PATH}.`,
  related: ["index.status", "verify"],
  run(context) {
    const { model } = loadModel(context.root, { refresh: true });
    const entities: Record<string, number> = {
      module: 0,
      component: 0,
      "abstract-component": 0,
      behavior: 0,
      partial: 0,
      service: 0,
      router: 0,
      guard: 0,
      pipe: 0,
      model: 0,
    };
    model.entities.forEach((entity) => entities[entity.kind]!++);
    const errors = model.diagnostics.filter((diagnostic) => diagnostic.severity === "error").length;
    const warnings = model.diagnostics.length - errors;
    const text = [
      `Wrote ${INDEX_PATH}`,
      `  ${Object.entries(entities).map(([kind, count]) => `${count} ${kind}`).join(", ")}`,
      `  ${errors} errors, ${warnings} warnings`,
    ].join("\n");
    return { result: { path: INDEX_PATH, entities, errors, warnings }, text, next: errors ? ["mds verify"] : [] };
  },
};

/** The entities and files a targeted `verify` covers, or `null` for the whole project. */
/** Files changed since a git ref (default HEAD: staged and unstaged), plus untracked files; relative to the project root. */
function changedFiles(root: string, since: string): string[] {
  const git = (...args: string[]) => {
    const result = spawnSync("git", args, { cwd: root, encoding: "utf8" });
    if (result.error || result.status !== 0) {
      throw new CommandError(
        "GIT_FAILED",
        `--changed needs git: 'git ${args.join(" ")}' failed${result.stderr ? `: ${result.stderr.trim().split("\n")[0]!.replace(/\.+$/, "")}` : ""}.`,
        { since },
        ["mds verify"],
      );
    }
    return result.stdout.split("\n").map((line) => line.trim()).filter(Boolean);
  };
  const indexDirectory = `${path.posix.dirname(INDEX_PATH)}/`;
  return [...new Set([...git("diff", "--name-only", "--relative", since), ...git("ls-files", "--others", "--exclude-standard")])]
    .map((file) => file.split(path.sep).join("/"))
    .filter((file) => !file.startsWith(indexDirectory));
}

/** Entity ids an entity's source or views refer to. */
function referencedIds(entity: Entity): string[] {
  const ids: string[] = [];
  const add = (values: readonly (string | null | undefined)[] | undefined) => values?.forEach((value) => value && ids.push(value));
  if ("dependencies" in entity) add(entity.dependencies.map((dependency) => dependency.target));
  if ("uses" in entity) add(entity.uses);
  if ("pipes" in entity && entity.kind !== "module") add(entity.pipes as readonly string[]);
  if ("base" in entity) add([entity.base]);
  if (entity.kind === "component") add([...entity.partials, ...entity.islands, ...entity.services, entity.viewInheritedFrom]);
  if (entity.kind === "module") add([...entity.components, ...entity.behaviors, ...entity.partials, ...entity.services, ...entity.pipes, ...entity.imports, entity.router]);
  if (entity.kind === "router") {
    const visit = (routes: readonly RouteEntry[]) =>
      routes.forEach((route) => {
        add([route.component, ...route.guards, route.lazy?.module]);
        visit(route.children);
      });
    visit(entity.routes);
  }
  return ids;
}

function filesOf(entity: Entity): string[] {
  const files = [entity.source.file];
  const view = "renderedView" in entity ? entity.renderedView : "view" in entity ? entity.view : null;
  if (view) files.push(view.file);
  if ("styles" in entity && entity.styles) files.push(entity.styles.file);
  return files;
}

function verifyScope(model: SemanticModel, options: ParsedOptions, root: string): { label: string; entities: Set<string>; files: Set<string> } | null {
  const target = typeof options["for"] === "string" ? options["for"] : null;
  const moduleName = typeof options["module"] === "string" ? options["module"] : null;
  const since = typeof options["since"] === "string" ? options["since"] : null;
  const changed = options["changed"] === true || since !== null;
  if (!target && !moduleName && !changed) {
    return null;
  }
  const entities = new Set<string>();
  const extraFiles = new Set<string>();
  let changedLabel: string | null = null;
  if (changed) {
    const files = new Set(changedFiles(root, since ?? "HEAD"));
    files.forEach((file) => extraFiles.add(file));
    const touched = new Set(model.entities.filter((entity) => filesOf(entity).some((file) => files.has(file))).map((entity) => entity.id));
    touched.forEach((id) => entities.add(id));
    // Direct dependents: a changed service can break the components that inject it.
    for (const entity of model.entities) {
      if (referencedIds(entity).some((id) => touched.has(id))) {
        entities.add(entity.id);
      }
    }
    changedLabel = `${files.size} changed file(s) since ${since ?? "HEAD"}: ${touched.size} entit${touched.size === 1 ? "y" : "ies"} and ${entities.size - touched.size} dependent(s)`;
  }
  if (moduleName) {
    const module = resolveEntity(model, "module", moduleName);
    [module.id, ...module.components, ...module.behaviors, ...module.partials, ...module.services, ...module.pipes, ...(module.router ? [module.router] : [])].forEach((id) =>
      entities.add(id),
    );
  }
  if (target) {
    const colon = target.indexOf(":");
    const entity =
      colon > 0
        ? resolveEntity(model, target.slice(0, colon) as EntityKind, target.slice(colon + 1))
        : model.entities.find((candidate) => candidate.name === target) ?? findAnyEntity(model, target);
    entities.add(entity.id);
  }
  const files = new Set<string>(extraFiles);
  for (const entity of model.entities) {
    if (entities.has(entity.id)) {
      filesOf(entity).forEach((file) => files.add(file));
    }
  }
  return { label: [moduleName && `module ${moduleName}`, target && `entity ${target}`, changedLabel].filter(Boolean).join(", "), entities, files };
}

function findAnyEntity(model: SemanticModel, name: string): Entity {
  const lower = name.toLowerCase();
  const found = model.entities.filter((entity) => entity.name.toLowerCase() === lower || entity.name.toLowerCase().replace(/(component|page|service|pipe|behavior|module|router|guard)$/, "") === lower);
  if (found.length !== 1) {
    throw new CommandError(found.length ? "AMBIGUOUS_NAME" : "ENTITY_NOT_FOUND", found.length ? `'${name}' matches ${found.map((entity) => entity.id).join(", ")}.` : `No entity named '${name}'.`, { name }, ["mds capabilities"]);
  }
  return found[0]!;
}

const verify: CommandSpec = {
  id: "verify",
  summary: "Check TypeScript, templates, and framework architecture rules, for the whole project or one area. Exits non-zero on errors.",
  arguments: [],
  options: [
    REFRESH,
    { name: "for", type: "string", description: "Only diagnostics about this entity and its files, e.g. component:UserEditor or UserEditor." },
    { name: "module", type: "string", description: "Only diagnostics about this module and everything it declares or registers." },
    { name: "changed", type: "boolean", description: "Only diagnostics about files changed in git (staged, unstaged, and untracked), the entities they define, and those entities' direct dependents." },
    { name: "since", type: "string", description: "With --changed: compare against this git ref instead of HEAD (implies --changed), e.g. main." },
  ],
  output: "{ passed: boolean, errors: number, warnings: number, scope: string, index }",
  sideEffects: `May write ${INDEX_PATH} when the index is missing or stale.`,
  related: ["index.refresh", "component.inspect"],
  run(context, _args, options) {
    const loaded = load(context, options);
    const area = verifyScope(loaded.model, options, context.root);
    const diagnostics = loaded.model.diagnostics.filter(
      (diagnostic) => !area || (diagnostic.entity && area.entities.has(diagnostic.entity)) || (diagnostic.location && area.files.has(diagnostic.location.file)),
    );
    const errors = diagnostics.filter((diagnostic) => diagnostic.severity === "error").length;
    const warnings = diagnostics.length - errors;
    const passed = errors === 0;
    const text = [
      ...diagnostics.map(formatDiagnostic),
      `${passed ? "PASS" : "FAIL"}: ${errors} errors, ${warnings} warnings${area ? ` (${area.label})` : ""}`,
    ].join("\n");
    const entities = [...new Set(diagnostics.map((diagnostic) => diagnostic.entity).filter((id): id is string => !!id))];
    return {
      result: { passed, errors, warnings, scope: area?.label ?? "project", index: indexNote(loaded) },
      text,
      diagnostics,
      next: [
        ...entities.slice(0, 3).map((id) => `mds ${id.slice(0, id.indexOf(":"))} inspect ${displayName(id)}`),
        ...(diagnostics.length ? ["mds repair list", `mds docs show error-codes --section ${diagnostics[0]!.code}`] : []),
      ],
      exitCode: passed ? 0 : 1,
    };
  },
};

// ---- guidance -----------------------------------------------------------------

/**
 * Command groups for `mds guide`, derived from the registry so the guide never
 * goes stale. Operations shared by many entity kinds are listed once with the
 * kinds they apply to, to keep the guide short.
 */
function commandGroups(): Record<string, string[]> {
  const groups: Record<string, string[]> = { learn: [], understand: [], create: [], change: [], wire: [], check: [], test: [] };
  const kindsFor = new Map<string, string[]>();
  const inspectable = new Set(COMMANDS.filter((spec) => spec.id.endsWith(".inspect")).map((spec) => spec.id.split(".")[0]!));
  for (const spec of COMMANDS) {
    const [entity, operation = ""] = spec.id.split(".");
    if (entity === "project" || entity === "guide" || entity === "capabilities" || entity === "describe" || entity === "index") {
      continue;
    }
    if (operation === "create" || operation === "remove" || operation === "rename" || operation === "references" || ((operation === "inspect" || operation === "list") && inspectable.has(entity!))) {
      if (entity !== "application" && entity !== "route" && entity !== "test") {
        const key = operation === "create" || operation === "remove" || operation === "rename" || operation === "references" ? operation : "inspect";
        kindsFor.set(key, [...new Set([...(kindsFor.get(key) ?? []), entity!])]);
        continue;
      }
    }
    const short = ["mds", ...spec.id.split("."), ...spec.arguments.map((argument) => `<${argument.name}>`)].join(" ");
    const group =
      entity === "docs"
        ? "learn"
        : entity === "test"
          ? "test"
          : entity === "verify" || entity === "repair" || entity === "rule"
            ? "check"
            : operation === "remove"
              ? "change"
              : /^(include-|import|export|add|guard)/.test(operation)
                ? "wire"
                : "understand";
    groups[group]!.push(short);
  }
  groups["understand"]!.unshift(
    `mds <kind> inspect <name>, mds <kind> list    kinds: ${(kindsFor.get("inspect") ?? []).join(", ")}`,
    `mds <kind> references <name>    kinds: ${(kindsFor.get("references") ?? []).join(", ")}`,
  );
  groups["create"]!.unshift(`mds <kind> create <name>    kinds: ${(kindsFor.get("create") ?? []).join(", ")}`);
  groups["change"]!.unshift(
    `mds <kind> rename <name> <new-name>    kinds: ${(kindsFor.get("rename") ?? []).join(", ")}`,
    `mds <kind> remove <name>    kinds: ${(kindsFor.get("remove") ?? []).join(", ")}`,
  );
  return groups;
}

const guide: CommandSpec = {
  id: "guide",
  summary: "How to work on this project with mds: a step-by-step workflow, the commands for each step, and a current project summary. Start here.",
  arguments: [],
  options: [REFRESH],
  output: "{ project: { rootModule, mounted, entities, pages, routes, diagnostics, tests } | null, docs: string, workflow: string[], commands: Record<'learn' | 'understand' | 'create' | 'change' | 'wire' | 'check' | 'test', string[]> }",
  sideEffects: `May write ${INDEX_PATH} when the index is missing or stale.`,
  related: ["docs.show", "capabilities", "describe", "application.inspect", "verify"],
  run(context, _args, options) {
    let project: Record<string, unknown> | null = null;
    const summary: string[] = [];
    let example = { page: "<Page>", component: "<Component>", module: "<Module>" };
    try {
      const loaded = load(context, options);
      const model = loaded.model;
      const counts: Record<string, number> = {};
      model.entities.forEach((entity) => (counts[entity.kind] = (counts[entity.kind] ?? 0) + 1));
      const pages = model.entities.filter((entity) => entity.kind === "component" && entity.page);
      const rows = flattenRoutes(model).filter((row) => row.component);
      const errors = model.diagnostics.filter((diagnostic) => diagnostic.severity === "error").length;
      const warnings = model.diagnostics.length - errors;
      const rootModule = model.application?.module ? displayName(model.application.module) : null;
      example = {
        page: pages[0]?.name ?? example.page,
        component: model.entities.find((entity) => entity.kind === "component" && !entity.page)?.name ?? example.component,
        module: rootModule ?? model.entities.find((entity) => entity.kind === "module")?.name ?? example.module,
      };
      project = {
        rootModule,
        mounted: (model.application?.roots ?? []).map(displayName),
        entities: counts,
        pages: pages.length,
        routes: { static: rows.filter((row) => row.render === "static").length, spa: rows.filter((row) => row.render === "spa").length },
        diagnostics: { errors, warnings },
        tests: model.tests?.length ?? 0,
      };
      summary.push(
        `Project: root module ${rootModule ?? "(no bootstrap found)"}${project["mounted"] && (project["mounted"] as string[]).length ? `, mounting ${(project["mounted"] as string[]).join(", ")}` : ""}`,
        `  ${Object.entries(counts).map(([kind, count]) => `${count} ${kind}`).join(", ")}`,
        `  ${rows.length} routes (${(project["routes"] as { static: number }).static} static), ${project["tests"]} test file(s), ${errors} error(s), ${warnings} warning(s)`,
        "",
      );
    } catch (error) {
      if (!(error instanceof ProjectConfigError)) {
        throw error;
      }
      summary.push("No Midas project here (no tsconfig.json). Create one with: mds project create <name> [--template app|site]", "");
    }
    const workflow = [
      `1. Learn Midas first: mds docs show ${ESSENTIALS} has the decorators, view syntax, routing, data loading, and test patterns. mds docs search "<words>" finds the rest.`,
      `2. Orient: mds application inspect, mds route list, mds page list (or mds <kind> list).`,
      `3. Inspect before changing: mds page inspect ${example.page}, mds component inspect ${example.component}, mds module inspect ${example.module}. They show dependencies, users, routes, and diagnostics; mds <kind> references <name> lists every file and line that uses one.`,
      `4. Create and wire with the commands below instead of writing skeletons or registrations by hand. Add --dry-run to preview a diff.`,
      `5. Implement: edit logic, markup, and styles directly in the files mds created.`,
      `6. Check: mds verify --changed (or --for <Entity>, or the whole project); when it reports problems, mds repair list, then mds repair apply. mds docs show error-codes --section <CODE> explains any code.`,
      `7. Test: mds test run --for <Entity> runs the tests that reach it and reports failures; mds test create <Entity> writes a first test.`,
    ];
    const commands = commandGroups();
    const text = [
      ...summary,
      `Midas ${cliVersion()}`,
      "",
      `New to Midas? Read this first: mds docs show ${ESSENTIALS}`,
      "",
      "Workflow",
      ...workflow.map((step) => `  ${step}`),
      "",
      ...Object.entries(commands).flatMap(([group, list]) => [`${group[0]!.toUpperCase()}${group.slice(1)}`, ...list.map((command) => `  ${command}`), ""]),
      "Every command: --json for structured output; mds describe <command> for options. Actions verify the project after applying.",
    ].join("\n");
    return { result: { project, docs: `mds docs show ${ESSENTIALS}`, workflow, commands }, text, next: [`mds docs show ${ESSENTIALS}`, "mds application inspect"] };
  },
};

// ---- self-description -------------------------------------------------------

export const GLOBAL_OPTIONS: readonly OptionSpec[] = [
  { name: "json", type: "boolean", description: "Print a stable JSON envelope instead of text." },
  { name: "root", type: "string", description: "Project root containing tsconfig.json. Defaults to the current directory." },
  { name: "version", type: "boolean", description: "Print the mds version (use on its own: mds --version)." },
];

const capabilities: CommandSpec = {
  id: "capabilities",
  summary: "List the entity types and operations this CLI supports.",
  arguments: [],
  options: [],
  output: "{ grammar, entities: Record<entity, operation[]>, commands: Array<{ id, usage, summary }>, globalOptions }",
  sideEffects: "none",
  related: ["describe"],
  run() {
    const entities: Record<string, string[]> = {};
    for (const spec of COMMANDS) {
      const [entity, operation] = spec.id.split(".");
      if (operation) {
        (entities[entity!] ??= []).push(operation);
      }
    }
    const commands = COMMANDS.map((spec) => ({ id: spec.id, usage: usage(spec), summary: spec.summary }));
    const text = [
      "mds <entity> <operation> [target] [options]",
      "",
      ...commands.map((command) => `  ${command.usage}\n      ${command.summary}`),
      "",
      "Global options: --json, --root <dir>",
      "Describe one operation: mds describe <entity.operation>",
    ].join("\n");
    return {
      result: { grammar: "mds <entity> <operation> [target] [options]", entities, commands, globalOptions: GLOBAL_OPTIONS },
      text,
      next: ["mds describe component.inspect"],
    };
  },
};

const describe: CommandSpec = {
  id: "describe",
  summary: "Describe one operation: purpose, arguments, options, output, side effects, and related operations.",
  arguments: [{ name: "operation", description: "Operation id, e.g. component.inspect." }],
  options: [],
  output: "{ id, usage, summary, arguments, options, output, sideEffects, related }",
  sideEffects: "none",
  related: ["capabilities"],
  run(_context, args) {
    const id = args[0]!.replace(/\s+/g, ".");
    const spec = COMMANDS.find((candidate) => candidate.id === id);
    if (!spec) {
      throw new CommandError("UNKNOWN_OPERATION", `No operation '${id}'.`, { id }, ["mds capabilities"]);
    }
    const description = {
      id: spec.id,
      usage: usage(spec),
      summary: spec.summary,
      arguments: spec.arguments,
      options: [...spec.options, ...GLOBAL_OPTIONS],
      output: spec.output,
      sideEffects: spec.sideEffects,
      related: spec.related,
    };
    const text = [
      usage(spec),
      "",
      spec.summary,
      "",
      ...(spec.arguments.length ? ["Arguments:", ...spec.arguments.map((a) => `  ${a.name}  ${a.description}`), ""] : []),
      "Options:",
      ...description.options.map((o) => `  --${o.name}  ${o.description}`),
      "",
      `Output (--json result): ${spec.output}`,
      `Side effects: ${spec.sideEffects}`,
      `Related: ${spec.related.join(", ") || "(none)"}`,
    ].join("\n");
    return { result: description, text };
  },
};

export const COMMANDS: readonly CommandSpec[] = [
  guide,
  capabilities,
  describe,
  ...DOCS_COMMANDS,
  projectCreate,
  componentInspect,
  listCommand("component"),
  pageInspect,
  pageList,
  abstractComponentInspect,
  listCommand("abstract-component"),
  behaviorInspect,
  listCommand("behavior"),
  partialInspect,
  listCommand("partial"),
  moduleInspect,
  listCommand("module"),
  serviceInspect,
  listCommand("service"),
  routerInspect,
  listCommand("router"),
  guardInspect,
  listCommand("guard"),
  pipeInspect,
  withBuiltInPipes(listCommand("pipe")),
  modelInspect,
  listCommand("model"),
  applicationInspect,
  routeList,
  routeResolve,
  ...ACTION_COMMANDS,
  indexStatusCommand,
  indexRefresh,
  verify,
];

export type { CommandContext, CommandResult };
