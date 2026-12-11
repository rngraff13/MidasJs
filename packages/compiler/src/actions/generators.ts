import path from "node:path";
import { joinPaths } from "@midasjs/core/routing";
import ts from "typescript";
import { rootRouter } from "../model/route-queries.js";
import type { Entity, ModuleEntity, PartialEntity, RouteEntry, RouterEntity, SemanticModel } from "../model/schema.js";
import {
  addNamedImport,
  addRoute,
  addToArrayOption,
  addToRouteArray,
  findClass,
  setOption,
  topLevelRoutes,
} from "./source-edits.js";
import { ActionError, Workspace, type ActionPlan } from "./workspace.js";

export type CreatableKind =
  | "component"
  | "page"
  | "service"
  | "pipe"
  | "behavior"
  | "partial"
  | "module"
  | "router"
  | "guard"
  | "model"
  | "abstract-component";

export interface CreateOptions {
  /** Module that declares or registers the new entity; for guards, models, and Abstract Components, only its directory is used. */
  readonly module?: string;
  /** Directory for the new files, relative to the project root. Defaults to the module's directory. */
  readonly dir?: string;
  /** Component selector (components only). Defaults to the kebab-case name when it contains a hyphen. */
  readonly selector?: string;
  /** Also export the entity from its module (components, pipes, partials). */
  readonly export?: boolean;
  /** Pages: add a route with this path to the module's router. Modules: lazily load the module at this path. */
  readonly route?: string;
  /** With `route`: render the route statically. */
  readonly static?: boolean;
  /** Components and pages: extend this Abstract Component. */
  readonly extends?: string;
  /** Components and pages extending a base with a view, Behaviors, and Abstract Components: whether to create a view. */
  readonly view?: boolean;
  /** Modules: import the new module into this module (eager). */
  readonly importedBy?: string;
  /** Modules with `route`: the router to add the lazy route to (default: the root router). */
  readonly router?: string;
  /** Models: declare an interface marked `/** @model *\/` instead of a `@Model` class. */
  readonly interface?: boolean;
}

/** Module option an entity is registered under. */
export type ModuleList = "components" | "services" | "pipes" | "behaviors";

const SUFFIX: Readonly<Record<CreatableKind, string>> = {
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
const LIST_KIND: Readonly<Record<ModuleList, Entity["kind"]>> = { components: "component", services: "service", pipes: "pipe", behaviors: "behavior" };

/** `UserEditor` -> `user-editor`. */
export function kebabCase(name: string): string {
  return name
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1-$2")
    .toLowerCase();
}

function words(name: string): string {
  const spaced = name.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2");
  return spaced.charAt(0) + spaced.slice(1).toLowerCase();
}

/** Finds an entity by class name; the kind suffix is optional (`UserEditor` finds `UserEditorComponent`). */
export function findEntity(model: SemanticModel, kinds: readonly Entity["kind"][], name: string): Entity | undefined {
  const candidates = model.entities.filter((entity) => kinds.includes(entity.kind));
  const suffixes = ["", "Component", "Page", "Service", "Pipe", "Behavior", "Module", "Router", "Guard"];
  for (const suffix of suffixes) {
    const found = candidates.filter((entity) => entity.name === `${name}${suffix}`);
    if (found.length === 1) {
      return found[0];
    }
    if (found.length > 1) {
      throw new ActionError("AMBIGUOUS_NAME", `'${name}' matches ${found.map((entity) => entity.id).join(", ")}.`, { name });
    }
  }
  return undefined;
}

function requireEntity<K extends Entity["kind"]>(model: SemanticModel, kind: K, name: string): Extract<Entity, { kind: K }> {
  const entity = findEntity(model, [kind], name);
  if (!entity) {
    throw new ActionError("ENTITY_NOT_FOUND", `No ${kind} named '${name}'.`, { kind, name }, [`mds ${kind} list`]);
  }
  return entity as Extract<Entity, { kind: K }>;
}

function modulesOf(model: SemanticModel): ModuleEntity[] {
  return model.entities.filter((entity): entity is ModuleEntity => entity.kind === "module");
}

/** The extension a file's relative imports use (`.js`, `.ts`, or none); `.js` when it has none. */
function extensionConvention(workspace: Workspace, file: string): string {
  const relativeImports = [...workspace.read(file).matchAll(/from\s+["'](\.{1,2}\/[^"']+)["']/g)].map((match) => match[1]!);
  if (relativeImports.some((specifier) => specifier.endsWith(".js"))) {
    return ".js";
  }
  if (relativeImports.some((specifier) => specifier.endsWith(".ts"))) {
    return ".ts";
  }
  return relativeImports.length > 0 ? "" : ".js";
}

/** A relative module specifier from a file to a file, written with the given extension. */
function relativeSpecifier(fromFile: string, toFile: string, extension: string): string {
  const specifier = path.posix.relative(path.posix.dirname(fromFile), toFile).replace(/\.ts$/, extension);
  return specifier.startsWith(".") ? specifier : `./${specifier}`;
}

/** The relative import specifier from one file to another, following the importing file's extension convention. */
export function importSpecifier(workspace: Workspace, fromFile: string, toFile: string): string {
  return relativeSpecifier(fromFile, toFile, extensionConvention(workspace, fromFile));
}

/** A relative path from a module file to another file, as written in `partials` and `exports`. */
function relativeFrom(moduleFile: string, file: string): string {
  const relative = path.posix.relative(path.posix.dirname(moduleFile), file);
  return relative.startsWith(".") ? relative : `./${relative}`;
}

function importInto(workspace: Workspace, file: string, entity: Pick<Entity, "name" | "source">): void {
  if (entity.source.file !== file) {
    workspace.update(file, addNamedImport(workspace.read(file), file, entity.name, importSpecifier(workspace, file, entity.source.file)), `import ${entity.name}`);
  }
}

// ---- modules: include, import, export ----------------------------------------

/** Registers an existing entity with a module (and optionally exports it), in the workspace. */
export function includeInModule(
  workspace: Workspace,
  model: SemanticModel,
  module: ModuleEntity,
  entity: Entity,
  list: ModuleList,
  exportIt = false,
): void {
  if (entity.kind !== LIST_KIND[list]) {
    throw new ActionError("WRONG_KIND", `'${entity.name}' is a ${entity.kind}, not a ${LIST_KIND[list]}.`, { entity: entity.id });
  }
  const declaredBy = "module" in entity ? entity.module : null;
  if (list !== "services" && declaredBy && declaredBy !== module.id) {
    throw new ActionError(
      "ALREADY_DECLARED",
      `'${entity.name}' is already declared by ${declaredBy.replace(/^module:/, "")}; an entity is declared by exactly one module. Export it from there and import that module instead.`,
      { entity: entity.id, module: declaredBy },
      [`mds module export ${declaredBy.replace(/^module:/, "")} ${entity.name}`, `mds module import ${module.name} ${declaredBy.replace(/^module:/, "")}`],
    );
  }
  const moduleFile = module.source.file;
  workspace.entities.add(module.id);
  workspace.entities.add(entity.id);
  importInto(workspace, moduleFile, entity);
  workspace.update(
    moduleFile,
    addToArrayOption(workspace.read(moduleFile), moduleFile, module.name, "Module", list, entity.name),
    `add ${entity.name} to ${module.name} ${list}`,
  );
  if (exportIt && list !== "services") {
    addExport(workspace, module, entity.name, `export ${entity.name} from ${module.name}`);
  }
}

function addExport(workspace: Workspace, module: ModuleEntity, element: string, description: string): void {
  const file = module.source.file;
  workspace.update(file, addToArrayOption(workspace.read(file), file, module.name, "Module", "exports", element), description);
}

export function planInclude(root: string, model: SemanticModel, moduleName: string, entityName: string, list: ModuleList, exportIt = false): ActionPlan {
  const module = requireEntity(model, "module", moduleName);
  const entity = requireEntity(model, LIST_KIND[list], entityName);
  const workspace = new Workspace(root);
  includeInModule(workspace, model, module, entity, list, exportIt);
  const plan = workspace.plan(`Include ${entity.name} in ${module.name} ${list}${exportIt ? " and export it" : ""}`);
  return plan.changes.length ? plan : { ...plan, summary: `${entity.name} is already in ${module.name} ${list}; nothing to change` };
}

/** Adds `imported` to `module`'s imports, in the workspace. */
export function importModule(workspace: Workspace, model: SemanticModel, module: ModuleEntity, imported: Pick<ModuleEntity, "id" | "name" | "source" | "loadedBy">): void {
  if (module.id === imported.id) {
    throw new ActionError("INVALID_IMPORT", `A module cannot import itself.`, { module: module.id });
  }
  if (imported.loadedBy.length > 0) {
    throw new ActionError(
      "LAZY_MODULE",
      `${imported.name} is lazily loaded at ${imported.loadedBy.join(", ")}; importing it eagerly would bundle it up front. Export what you need from a small shared module instead.`,
      { module: imported.id, loadedBy: imported.loadedBy },
    );
  }
  workspace.entities.add(module.id);
  importInto(workspace, module.source.file, imported);
  const file = module.source.file;
  workspace.update(file, addToArrayOption(workspace.read(file), file, module.name, "Module", "imports", imported.name), `${module.name} imports ${imported.name}`);
}

export function planModuleImport(root: string, model: SemanticModel, moduleName: string, importedName: string): ActionPlan {
  const module = requireEntity(model, "module", moduleName);
  const imported = requireEntity(model, "module", importedName);
  const workspace = new Workspace(root);
  importModule(workspace, model, module, imported);
  const plan = workspace.plan(`${module.name} imports ${imported.name}`);
  return plan.changes.length ? plan : { ...plan, summary: `${module.name} already imports ${imported.name}; nothing to change` };
}

/** Exports something a module declares, registers, or imports, in the workspace. */
export function exportFromModule(workspace: Workspace, model: SemanticModel, module: ModuleEntity, entity: Entity): void {
  workspace.entities.add(module.id);
  if (entity.kind === "partial") {
    if (entity.module !== module.id) {
      throw new ActionError("NOT_DECLARED_HERE", `Partial '${entity.name}' is registered by ${entity.module ?? "no module"}, not ${module.name}.`, { entity: entity.id });
    }
    addExport(workspace, module, JSON.stringify(relativeFrom(module.source.file, entity.source.file)), `export partial ${entity.name} from ${module.name}`);
    return;
  }
  const owned =
    (entity.kind === "component" && module.components.includes(entity.id)) ||
    (entity.kind === "pipe" && module.pipes.includes(entity.id)) ||
    (entity.kind === "module" && module.imports.includes(entity.id));
  if (!owned) {
    throw new ActionError(
      "NOT_DECLARED_HERE",
      `${module.name} can only export components and pipes it declares, partials it registers, and modules it imports; '${entity.name}' is none of these.`,
      { entity: entity.id, module: module.id },
      [`mds module inspect ${module.name}`],
    );
  }
  addExport(workspace, module, entity.name, `export ${entity.name} from ${module.name}`);
}

export function planExport(root: string, model: SemanticModel, moduleName: string, entityName: string): ActionPlan {
  const module = requireEntity(model, "module", moduleName);
  const entity =
    findEntity(model, ["component", "pipe", "module"], entityName) ??
    model.entities.find((candidate) => candidate.kind === "partial" && candidate.name === entityName.replace(/^partial-/, "").replace(/\.partial\.html$/, ""));
  if (!entity) {
    throw new ActionError("ENTITY_NOT_FOUND", `No component, pipe, module, or partial named '${entityName}'.`, { name: entityName });
  }
  const workspace = new Workspace(root);
  exportFromModule(workspace, model, module, entity);
  const plan = workspace.plan(`Export ${entity.name} from ${module.name}`);
  return plan.changes.length ? plan : { ...plan, summary: `${module.name} already exports ${entity.name}; nothing to change` };
}

/** Registers a Partial View file with a module, in the workspace. */
function registerPartial(workspace: Workspace, model: SemanticModel, module: ModuleEntity, file: string, exportIt: boolean): void {
  const name = /([a-z][a-z0-9]*(?:-[a-z0-9]+)*)\.partial\.html$/.exec(file)?.[1];
  if (!name) {
    throw new ActionError("INVALID_PARTIAL_NAME", `'${file}' must be a kebab-case file named '<name>.partial.html'.`, { file });
  }
  const existing = model.entities.find((entity): entity is PartialEntity => entity.kind === "partial" && entity.source.file === file);
  if (existing?.module && existing.module !== module.id) {
    throw new ActionError("ALREADY_DECLARED", `Partial '${name}' is already registered by ${existing.module.replace(/^module:/, "")}.`, { entity: existing.id });
  }
  const element = JSON.stringify(relativeFrom(module.source.file, file));
  const moduleFile = module.source.file;
  workspace.entities.add(module.id);
  workspace.update(moduleFile, addToArrayOption(workspace.read(moduleFile), moduleFile, module.name, "Module", "partials", element), `register partial ${name} in ${module.name}`);
  if (exportIt) {
    addExport(workspace, module, element, `export partial ${name} from ${module.name}`);
  }
}

export function planIncludePartial(root: string, model: SemanticModel, moduleName: string, partialFile: string, exportIt = false): ActionPlan {
  const module = requireEntity(model, "module", moduleName);
  const file = partialFile.replace(/\\/g, "/").replace(/^\.\//, "");
  const workspace = new Workspace(root);
  if (!workspace.exists(file)) {
    throw new ActionError("FILE_NOT_FOUND", `'${file}' does not exist. Give the partial's path relative to the project root.`, { file }, [
      `mds partial create <name> --module ${module.name}`,
    ]);
  }
  registerPartial(workspace, model, module, file, exportIt);
  const plan = workspace.plan(`Register ${file} in ${module.name}`);
  return plan.changes.length ? plan : { ...plan, summary: `${module.name} already registers ${file}; nothing to change` };
}

// ---- routes --------------------------------------------------------------------

/** Components visible to a module's views and routers: its own and those exported by its imports. */
function visibleComponents(model: SemanticModel, module: ModuleEntity): Set<string> {
  const modules = new Map(modulesOf(model).map((entity) => [entity.id, entity]));
  const exported = (id: string, seen: Set<string>): string[] => {
    const target = modules.get(id);
    if (!target || seen.has(id)) {
      return [];
    }
    seen.add(id);
    return target.exports.flatMap((entry) => (entry.startsWith("module:") ? exported(entry, seen) : [entry]));
  };
  return new Set([...module.components, ...module.imports.flatMap((id) => exported(id, new Set()))]);
}

interface LocatedRoute {
  readonly route: RouteEntry;
  readonly router: RouterEntity;
  /** Whether the route is statically rendered (declared or inherited). */
  readonly render: "static" | "spa";
  /** Nesting depth within its router (0 for top-level routes). */
  readonly depth: number;
}

function allRoutes(model: SemanticModel): LocatedRoute[] {
  const result: LocatedRoute[] = [];
  for (const router of model.entities.filter((entity): entity is RouterEntity => entity.kind === "router")) {
    const visit = (routes: readonly RouteEntry[], depth: number) =>
      routes.forEach((route) => {
        result.push({ route, router, render: route.render, depth });
        visit(route.children, depth + 1);
      });
    visit(router.routes, 0);
  }
  return result;
}

function normalizeRoutePath(routePath: string): string {
  return routePath.replace(/^\/+|\/+$/g, "");
}

/**
 * A route named by its full path (`/admin/users`) or by the component it
 * renders (`SiteLayout`). Layout groups often share a path such as `/`, so a
 * component name is the unambiguous way to name them.
 */
export function findRoute(model: SemanticModel, reference: string, predicate: (located: LocatedRoute) => boolean = () => true): LocatedRoute {
  const routes = allRoutes(model).filter(predicate);
  const asPath = `/${normalizeRoutePath(reference)}`.replace(/^\/$/, "/");
  const byPath = routes.filter((located) => located.route.fullPath === asPath);
  const byComponent = routes.filter((located) => {
    const name = located.route.component?.replace(/^component:/, "");
    return name !== undefined && (name === reference || name === `${reference}Component` || name === `${reference}Page`);
  });
  // A group and its index child share a full path; the path names the outermost route.
  const shallowest = Math.min(...byPath.map((located) => located.depth));
  const outermost = byPath.filter((located) => located.depth === shallowest && located.router === byPath[0]!.router);
  const matches = byComponent.length ? byComponent : outermost.length === 1 ? outermost : byPath;
  if (matches.length === 1) {
    return matches[0]!;
  }
  if (matches.length === 0) {
    throw new ActionError("ROUTE_NOT_FOUND", `No route matches '${reference}' (by full path or component).`, { reference }, ["mds route list"]);
  }
  throw new ActionError(
    "AMBIGUOUS_ROUTE",
    `'${reference}' matches ${matches.length} routes: ${matches.map((located) => `${located.route.fullPath} -> ${located.route.component ?? located.route.lazy?.module ?? "(group)"}`).join(", ")}. Name the route by its component instead.`,
    { reference },
    ["mds route list"],
  );
}

type RouteTarget =
  | { readonly kind: "component"; readonly entity: Pick<Entity, "id" | "name" | "source"> }
  | { readonly kind: "module"; readonly entity: Pick<ModuleEntity, "id" | "name" | "source" | "router" | "imports"> };

export interface RouteOptions {
  readonly static?: boolean;
  /** Insert into this group's `children` instead of the router's top level. */
  readonly parent?: LocatedRoute;
  /** The target is being created in this same action, so it is not in the model yet. */
  readonly pending?: boolean;
}

/** Adds a route to a router (or to a parent route's children), in the workspace. */
export function addRouteTo(workspace: Workspace, model: SemanticModel, router: RouterEntity, target: RouteTarget, routePath: string, options: RouteOptions = {}): void {
  const pathText = normalizeRoutePath(routePath);
  const parent = options.parent;
  if (parent) {
    if (parent.route.lazy) {
      throw new ActionError(
        "PARENT_IS_LAZY",
        `'${parent.route.fullPath}' lazily loads ${parent.route.lazy.module?.replace(/^module:/, "") ?? "a module"}; add the route to that module's router instead.`,
        { route: parent.route.fullPath },
      );
    }
    if (parent.route.children.length === 0) {
      throw new ActionError(
        "PARENT_NOT_GROUP",
        `'${parent.route.fullPath}' has no children. Adding some would turn its component into a layout that needs a <router-outlet>; edit it by hand if that is intended.`,
        { route: parent.route.fullPath },
      );
    }
  }
  const owningRouter = parent?.router ?? router;
  const file = owningRouter.source.file;
  const base = parent ? parent.route.fullPath : (owningRouter.mountedAt[0] ?? "/");
  const fullPath = joinPaths(base, pathText);
  const lazy = target.kind === "module";
  const clash = allRoutes(model).find(
    (located) => located.route.fullPath === fullPath && (lazy ? located.route.lazy !== null : located.route.children.length === 0 && !located.route.lazy),
  );
  if (clash || (!parent && topLevelRoutes(workspace.read(file), file, owningRouter.name).some((route) => route.terminal && !lazy && route.path === pathText))) {
    throw new ActionError(
      "ROUTE_EXISTS",
      `A route for '${fullPath}' already exists${clash?.route.component ? ` (rendering ${clash.route.component.replace(/^component:/, "")})` : ""}.`,
      { router: owningRouter.id, path: fullPath },
      [`mds route resolve ${fullPath.slice(1) || "/"}`],
    );
  }
  const owner = modulesOf(model).find((module) => module.id === owningRouter.module);
  if (target.kind === "component" && owner && !options.pending && !visibleComponents(model, owner).has(target.entity.id)) {
    throw new ActionError(
      "COMPONENT_NOT_VISIBLE",
      `'${target.entity.name}' is not visible to ${owner.name}, which owns ${owningRouter.name}. Declare it there, or export it from its module and import that module.`,
      { component: target.entity.id, module: owner.id },
      [`mds component inspect ${target.entity.name}`, `mds module inspect ${owner.name}`],
    );
  }
  if (target.kind === "module" && !options.pending) {
    if (!target.entity.router) {
      throw new ActionError("MODULE_HAS_NO_ROUTER", `${target.entity.name} declares no router, so it cannot be lazily loaded.`, { module: target.entity.id }, [
        `mds router create ${target.entity.name.replace(/Module$/, "")} --module ${target.entity.name}`,
      ]);
    }
    const importer = modulesOf(model).find((module) => module.imports.includes(target.entity.id));
    if (importer) {
      throw new ActionError(
        "MODULE_IMPORTED_EAGERLY",
        `${target.entity.name} is imported by ${importer.name}, so it is already bundled up front. Remove that import before loading it lazily.`,
        { module: target.entity.id, importedBy: importer.id },
      );
    }
  }
  workspace.entities.add(owningRouter.id);
  const render = options.static ? `, render: "static"` : "";
  let element: string;
  if (target.kind === "component") {
    element = `{ path: ${JSON.stringify(pathText)}, component: ${target.entity.name}${render} }`;
  } else {
    element = `{ path: ${JSON.stringify(pathText)}${render}, load: () => import(${JSON.stringify(importSpecifier(workspace, file, target.entity.source.file))}) }`;
  }
  const description = `route '${pathText}' -> ${lazy ? `lazy ${target.entity.name}` : target.entity.name} in ${owningRouter.name}`;
  const text = workspace.read(file);
  workspace.update(
    file,
    parent ? addToRouteArray(text, file, parent.route.source.line, parent.route.source.column, "children", element) : addRoute(text, file, owningRouter.name, element),
    description,
  );
  // Imports go last: they shift lines, and route locations come from the index.
  if (target.kind === "component") {
    importInto(workspace, file, target.entity);
  }
}

export function planRouteAdd(
  root: string,
  model: SemanticModel,
  routePath: string,
  targetName: string,
  options: { readonly router?: string; readonly static?: boolean; readonly parent?: string } = {},
): ActionPlan {
  const entity = findEntity(model, ["component", "module"], targetName);
  if (!entity) {
    throw new ActionError("ENTITY_NOT_FOUND", `No component or module named '${targetName}'.`, { name: targetName }, ["mds component list", "mds module list"]);
  }
  const parent = options.parent ? findRoute(model, options.parent, (located) => located.route.children.length > 0 || located.route.lazy !== null) : undefined;
  const router = options.router ? requireEntity(model, "router", options.router) : (parent?.router ?? rootRouter(model));
  if (!router) {
    throw new ActionError("ROUTER_NOT_FOUND", "The application has no root router. Pass --router.", {}, ["mds router list"]);
  }
  const target: RouteTarget = entity.kind === "module" ? { kind: "module", entity } : { kind: "component", entity };
  const workspace = new Workspace(root);
  addRouteTo(workspace, model, router, target, routePath, { static: options.static === true, ...(parent ? { parent } : {}) });
  const full = joinPaths(parent ? parent.route.fullPath : "/", normalizeRoutePath(routePath));
  return workspace.plan(`Route '${full}' to ${entity.kind === "module" ? `lazily loaded ${entity.name}` : entity.name}${options.static ? " (static)" : ""}`);
}

/** Puts a guard on an existing route. Static routes cannot be guarded. */
export function planRouteGuard(root: string, model: SemanticModel, routeReference: string, guardName: string): ActionPlan {
  const located = findRoute(model, routeReference);
  const guard = requireEntity(model, "guard", guardName);
  if (located.render === "static") {
    throw new ActionError("ROUTE_IS_STATIC", `'${located.route.fullPath}' is rendered as a static file, which is public; it cannot be guarded.`, {
      route: located.route.fullPath,
    });
  }
  const workspace = new Workspace(root);
  const file = located.router.source.file;
  workspace.entities.add(located.router.id);
  workspace.entities.add(guard.id);
  workspace.update(
    file,
    addToRouteArray(workspace.read(file), file, located.route.source.line, located.route.source.column, "guards", guard.name),
    `guard '${located.route.fullPath}' with ${guard.name}`,
  );
  importInto(workspace, file, guard); // after the located edit: imports shift lines
  const plan = workspace.plan(`Guard '${located.route.fullPath}' with ${guard.name}`);
  return plan.changes.length ? plan : { ...plan, summary: `'${located.route.fullPath}' is already guarded by ${guard.name}; nothing to change` };
}

// ---- create --------------------------------------------------------------------

/** Stubs implementing a base class's abstract members, and the imports they need. */
function abstractStubs(workspace: Workspace, base: Entity, newFile: string): { members: string[]; imports: Array<{ name: string; specifier: string }>; typeArguments: string } {
  const text = workspace.read(base.source.file);
  const file = ts.createSourceFile(base.source.file, text, ts.ScriptTarget.Latest, true);
  const node = findClass(file, base.name);
  if (!node) {
    return { members: [], imports: [], typeArguments: "" };
  }
  const typeParameters = (node.typeParameters ?? []).map((parameter) => parameter.name.text);
  const unknownFor = (source: string) => typeParameters.reduce((result, name) => result.replace(new RegExp(`\\b${name}\\b`, "g"), "unknown"), source);
  const members: string[] = [];
  for (const member of node.members) {
    const modifiers = ts.canHaveModifiers(member) ? (ts.getModifiers(member) ?? []) : [];
    if (!modifiers.some((modifier) => modifier.kind === ts.SyntaxKind.AbstractKeyword) || !member.name) {
      continue;
    }
    let declaration = member.getText().replace(/\babstract\s+/, "").replace(/;\s*$/, "");
    const name = member.name.getText();
    if (ts.isPropertyDeclaration(member)) {
      declaration = member.questionToken || !member.type ? declaration : declaration.replace(new RegExp(`\\b${name}\\s*:`), `${name}!:`);
      members.push(`${unknownFor(declaration)};`);
    } else {
      members.push(`${unknownFor(declaration)} {\n  throw new Error("Not implemented: ${name}");\n}`);
    }
  }
  // Carry over named imports the stubs mention, re-pointed at the new file.
  const imports: Array<{ name: string; specifier: string }> = [];
  const body = members.join("\n");
  for (const statement of file.statements) {
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier)) {
      continue;
    }
    const bindings = statement.importClause?.namedBindings;
    if (!bindings || !ts.isNamedImports(bindings)) {
      continue;
    }
    for (const element of bindings.elements) {
      if (!new RegExp(`\\b${element.name.text}\\b`).test(body)) {
        continue;
      }
      const specifier = statement.moduleSpecifier.text;
      // Relative specifiers keep their written extension; only the directory changes.
      const fromNew = specifier.startsWith(".")
        ? relativeSpecifier(newFile, path.posix.join(path.posix.dirname(base.source.file), specifier), "")
        : specifier;
      imports.push({ name: element.name.text, specifier: fromNew });
    }
  }
  return { members, imports, typeArguments: typeParameters.length ? `<${typeParameters.map(() => "unknown").join(", ")}>` : "" };
}

function classBody(members: readonly string[]): string {
  if (members.length === 0) {
    return "{}";
  }
  const indented = members.map((member) => member.split("\n").map((line) => (line ? `  ${line}` : line)).join("\n"));
  return `{\n${indented.join("\n\n")}\n}`;
}

/** The directory new files go in when no module or `--dir` says otherwise: the root module's. */
function defaultDirectory(model: SemanticModel): string {
  const root = modulesOf(model).find((module) => module.id === model.application?.module) ?? modulesOf(model)[0];
  return root ? path.posix.dirname(root.source.file) : "src";
}

export function planCreate(root: string, model: SemanticModel, kind: CreatableKind, name: string, options: CreateOptions): ActionPlan {
  const suffix = SUFFIX[kind];
  const kebabInput = kind === "partial" && /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(name);
  const base = kebabInput ? name : suffix && name.endsWith(suffix) && name !== suffix ? name.slice(0, -suffix.length) : name;
  if (!kebabInput && !/^[A-Z][A-Za-z0-9]*$/.test(base)) {
    throw new ActionError("INVALID_NAME", `'${name}' must be a PascalCase name, e.g. 'UserEditor'${kind === "partial" ? " (or kebab-case, e.g. 'user-card')" : ""}.`, { name });
  }
  const className = `${base}${suffix}`;
  const fileStem = kebabInput ? base : kebabCase(base);
  const entityKind: Entity["kind"] = kind === "page" ? "component" : kind;
  const existing =
    kind === "partial"
      ? model.entities.find((entity) => entity.kind === "partial" && entity.name === fileStem)
      : model.entities.find((entity) => entity.name === className);
  if (existing) {
    throw new ActionError("ENTITY_EXISTS", `${existing.id} already exists.`, { entity: existing.id }, [`mds ${existing.kind} inspect ${existing.name}`]);
  }

  const declaring = ["component", "page", "service", "pipe", "behavior", "partial", "router"].includes(kind);
  if (declaring && !options.module) {
    throw new ActionError("MODULE_REQUIRED", `A ${kind} needs a module: pass --module.`, { kind }, [`mds ${kind} create ${name} --module <Module>`]);
  }
  const module = options.module ? requireEntity(model, "module", options.module) : undefined;
  const workspace = new Workspace(root);
  const dir = options.dir
    ? options.dir.replace(/\\/g, "/").replace(/\/+$/, "")
    : kind === "module"
      ? path.posix.join(defaultDirectory(model), fileStem)
      : module
        ? path.posix.dirname(module.source.file)
        : defaultDirectory(model);
  const fileOf = (extension: string) => path.posix.join(dir, `${fileStem}${kind === "partial" ? "" : `.${kind === "abstract-component" ? "component" : kind}`}${extension}`);
  const tsFile = fileOf(".ts");
  const htmlFile = kind === "partial" ? path.posix.join(dir, `${fileStem}.partial.html`) : fileOf(".html");
  const created = (file: string): Entity =>
    ({ id: `${entityKind}:${kind === "partial" ? fileStem : className}`, kind: entityKind, name: kind === "partial" ? fileStem : className, source: { file, line: 1, column: 1 }, module: null, router: null, imports: [], loadedBy: [] }) as unknown as Entity;

  let summary = `Create ${kind} ${kind === "partial" ? fileStem : className}`;
  switch (kind) {
    case "component":
    case "page": {
      let selector = "";
      if (kind === "component") {
        selector = options.selector ?? kebabCase(base);
        if (!selector.includes("-")) {
          throw new ActionError(
            "SELECTOR_REQUIRED",
            `The derived selector '${selector}' has no hyphen; custom element names need one. Pass --selector.`,
            { name: className },
            [`mds component create ${base} --module ${module!.name} --selector app-${selector}`],
          );
        }
        const taken = model.entities.find((entity) => entity.kind === "component" && entity.selector === selector);
        if (taken) {
          throw new ActionError("SELECTOR_TAKEN", `Selector '${selector}' is already used by ${taken.name}.`, { selector, component: taken.id });
        }
      }
      const parent = options.extends ? requireEntity(model, "abstract-component", options.extends) : undefined;
      const withView = options.view ?? !(parent && parent.view);
      const decoratorOptions = [
        ...(kind === "component" ? [`selector: "${selector}"`] : []),
        ...(withView ? [`view: "./${path.posix.basename(htmlFile)}"`] : []),
      ];
      const decorator = kind === "component" ? `@Component({ ${decoratorOptions.join(", ")} })` : `@Page(${decoratorOptions.length ? `{ ${decoratorOptions.join(", ")} }` : ""})`;
      const coreImports = [kind === "component" ? "Component" : "Page", ...(kind === "page" ? ["type HasHead", "type HeadDefinition"] : [])];
      const members: string[] = [];
      const imports: string[] = [];
      let heritage = "";
      if (parent) {
        const stubs = abstractStubs(workspace, parent, tsFile);
        members.push(...stubs.members);
        imports.push(`import { ${parent.name} } from ${JSON.stringify(relativeSpecifier(tsFile, parent.source.file, extensionConvention(workspace, parent.source.file)))};`);
        for (const entry of stubs.imports) {
          imports.push(`import type { ${entry.name} } from ${JSON.stringify(entry.specifier)};`);
        }
        heritage = ` extends ${parent.name}${stubs.typeArguments}`;
      }
      if (kind === "page") {
        members.push(`head(): HeadDefinition {\n  return { title: ${JSON.stringify(words(base))} };\n}`);
        heritage += " implements HasHead";
      }
      const source = [
        `import { ${coreImports.join(", ")} } from "@midasjs/core";`,
        ...imports,
        "",
        decorator,
        `export class ${className}${heritage} ${classBody(members)}`,
        "",
      ].join("\n");
      workspace.create(tsFile, source, `new ${kind} ${className}${parent ? ` extending ${parent.name}` : ""}`);
      if (withView) {
        workspace.create(htmlFile, kind === "page" ? `<h1>${words(base)}</h1>\n` : `<section class="${kebabCase(base)}"></section>\n`, `view of ${className}`);
      }
      const entity = created(tsFile);
      workspace.entities.add(entity.id);
      includeInModule(workspace, model, module!, entity, "components", options.export === true);
      if (kind === "page" && options.route !== undefined) {
        const router = module!.router ? (model.entities.find((candidate) => candidate.id === module!.router) as RouterEntity | undefined) : undefined;
        if (!router) {
          throw new ActionError("ROUTER_NOT_FOUND", `${module!.name} declares no router to add the route to.`, { module: module!.id }, [
            `mds router create ${module!.name.replace(/Module$/, "")} --module ${module!.name}`,
          ]);
        }
        addRouteTo(workspace, model, router, { kind: "component", entity }, options.route, { static: options.static === true, pending: true });
        summary += ` routed at '${joinPaths(router.mountedAt[0] ?? "/", normalizeRoutePath(options.route))}'`;
      }
      summary += ` in ${module!.name}`;
      break;
    }
    case "service":
    case "pipe": {
      const source =
        kind === "service"
          ? `import { Service } from "@midasjs/core";\n\n@Service()\nexport class ${className} {}\n`
          : `import { Pipe, type PipeTransform } from "@midasjs/core";\n\n@Pipe()\nexport class ${className} implements PipeTransform {\n  transform(value: unknown): unknown {\n    return value;\n  }\n}\n`;
      workspace.create(tsFile, source, `new ${kind} ${className}`);
      const entity = created(tsFile);
      workspace.entities.add(entity.id);
      includeInModule(workspace, model, module!, entity, kind === "service" ? "services" : "pipes", options.export === true);
      summary += ` in ${module!.name}`;
      break;
    }
    case "behavior": {
      const withView = options.view !== false;
      workspace.create(
        tsFile,
        `import { Behavior } from "@midasjs/core";\n\n@Behavior(${withView ? `{ view: "./${path.posix.basename(htmlFile)}" }` : ""})\nexport class ${className} {}\n`,
        `new behavior ${className}`,
      );
      if (withView) {
        workspace.create(htmlFile, `<div class="${kebabCase(base)}"></div>\n`, `view of ${className}`);
      }
      const entity = created(tsFile);
      workspace.entities.add(entity.id);
      includeInModule(workspace, model, module!, entity, "behaviors");
      summary += ` in ${module!.name}`;
      break;
    }
    case "partial": {
      workspace.create(htmlFile, `@PartialView\n\n<div class="${fileStem}"></div>\n`, `new partial ${fileStem}`);
      registerPartial(workspace, model, module!, htmlFile, options.export === true);
      summary += ` in ${module!.name}`;
      break;
    }
    case "router": {
      if (module!.router) {
        throw new ActionError("MODULE_HAS_ROUTER", `${module!.name} already declares ${module!.router.replace(/^router:/, "")}; a module has one router.`, { module: module!.id }, [
          `mds router inspect ${module!.router.replace(/^router:/, "")}`,
        ]);
      }
      workspace.create(tsFile, `import { Router } from "@midasjs/core";\n\n@Router({ routes: [] })\nexport class ${className} {}\n`, `new router ${className}`);
      const entity = created(tsFile);
      workspace.entities.add(entity.id);
      workspace.entities.add(module!.id);
      importInto(workspace, module!.source.file, entity);
      workspace.update(module!.source.file, setOption(workspace.read(module!.source.file), module!.source.file, module!.name, "Module", "router", className), `${module!.name} router: ${className}`);
      summary += ` for ${module!.name}`;
      break;
    }
    case "guard": {
      workspace.create(
        tsFile,
        `import { Guard, type CanActivate, type GuardResult, type NavigationContext } from "@midasjs/core";\n\n@Guard()\nexport class ${className} implements CanActivate {\n  canActivate(context: NavigationContext): GuardResult {\n    return context.url !== "";\n  }\n}\n`,
        `new guard ${className}`,
      );
      workspace.entities.add(`guard:${className}`);
      break;
    }
    case "model": {
      const source = options.interface
        ? `/** @model */\nexport interface ${className} {\n  id: string;\n}\n`
        : `import { Model } from "@midasjs/core";\n\n@Model()\nexport class ${className} {\n  constructor(readonly id: string) {}\n}\n`;
      workspace.create(path.posix.join(dir, `${fileStem}.ts`), source, `new model ${className}${options.interface ? " (interface)" : ""}`);
      workspace.entities.add(`model:${className}`);
      break;
    }
    case "abstract-component": {
      const withView = options.view !== false;
      workspace.create(
        tsFile,
        `import { AbstractComponent } from "@midasjs/core";\n\n@AbstractComponent(${withView ? `{ view: "./${path.posix.basename(htmlFile)}" }` : ""})\nexport abstract class ${className} {}\n`,
        `new abstract component ${className}`,
      );
      if (withView) {
        workspace.create(htmlFile, `<section class="${kebabCase(base)}"></section>\n`, `default view of ${className}`);
      }
      workspace.entities.add(`abstract-component:${className}`);
      break;
    }
    case "module": {
      if (options.importedBy && options.route !== undefined) {
        throw new ActionError("CONFLICTING_OPTIONS", "A module is either imported (--imported-by) or lazily loaded (--route), not both.", {});
      }
      const lazy = options.route !== undefined;
      const routerName = `${base}Router`;
      const routerFile = path.posix.join(dir, `${fileStem}.router.ts`);
      const moduleSource = lazy
        ? `import { Module } from "@midasjs/core";\nimport { ${routerName} } from "./${fileStem}.router.js";\n\n/** Lazily loaded at /${normalizeRoutePath(options.route!)}. */\n@Module({ router: ${routerName} })\nexport class ${className} {}\n`
        : `import { Module } from "@midasjs/core";\n\n@Module({})\nexport class ${className} {}\n`;
      workspace.create(tsFile, moduleSource, `new module ${className}`);
      const entity = created(tsFile) as unknown as ModuleEntity;
      workspace.entities.add(entity.id);
      if (lazy) {
        workspace.create(routerFile, `import { Router } from "@midasjs/core";\n\n@Router({ routes: [] })\nexport class ${routerName} {}\n`, `new router ${routerName}`);
        workspace.entities.add(`router:${routerName}`);
        const parentRouter = options.router ? requireEntity(model, "router", options.router) : rootRouter(model);
        if (!parentRouter) {
          throw new ActionError("ROUTER_NOT_FOUND", "The application has no root router to load the module from. Pass --router.", {}, ["mds router list"]);
        }
        addRouteTo(workspace, model, parentRouter, { kind: "module", entity: { ...entity, router: `router:${routerName}` } }, options.route!, {
          static: options.static === true,
          pending: true,
        });
        summary += `, lazily loaded at '/${normalizeRoutePath(options.route!)}'`;
      } else if (options.importedBy) {
        importModule(workspace, model, requireEntity(model, "module", options.importedBy), entity);
        summary += `, imported by ${options.importedBy}`;
      }
      break;
    }
  }
  return workspace.plan(summary);
}
