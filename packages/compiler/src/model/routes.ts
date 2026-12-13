import type { DiagnosticCode } from "@midasjs/core/internal";
import ts from "typescript";
import { joinPaths, routeParams, splitPath } from "@midasjs/core/routing";
import type { SourceLocation } from "../diagnostics.js";
import type { ExtractedClass } from "../source/extract.js";
import type { EntityId, ModuleEntity, RouteEntry, RouterEntity } from "./schema.js";

/** A class entity as the analyzer tracks it. */
export interface RouteClass {
  readonly id: EntityId;
  readonly extracted: ExtractedClass;
  readonly fileName: string;
}

/** What route analysis needs from the analyzer. */
export interface RouteContext {
  resolve(node: ts.Node): RouteClass | undefined;
  report(
    code: DiagnosticCode,
    message: string,
    entity: EntityId,
    location?: SourceLocation,
    severity?: "error" | "warning",
    data?: Readonly<Record<string, string>>,
  ): void;
  locate(node: ts.Node, owner: RouteClass): SourceLocation;
  /** Classes declared in a resolved import target, or `undefined` when the import does not resolve. */
  classesImportedBy(specifier: string, fromFile: string): readonly RouteClass[] | undefined;
  /** Input names of a component, including inherited ones. */
  inputsOf(component: RouteClass): ReadonlySet<string>;
  /** Whether a root Component (mounted with `.mount(...)`) implements `head()`, supplying defaults for every page. */
  readonly rootHead: boolean;
  /** Whether a component implements `head()` / declares `static paths()`, including inherited members. */
  traitsOf(component: RouteClass): { readonly head: boolean; readonly staticPaths: boolean };
}

/** A route parameter whose component input must accept `string`. */
export interface ParamCheck {
  readonly router: RouteClass;
  readonly component: RouteClass;
  readonly param: string;
  readonly source: SourceLocation;
}

interface ParsedRoute {
  readonly path: string;
  readonly component: RouteClass | null;
  readonly guards: readonly RouteClass[];
  readonly children: readonly ParsedRoute[] | null;
  readonly lazy: { readonly specifier: string; readonly module: RouteClass | null } | null;
  /** Declares `render: "static"`. */
  readonly renderStatic: boolean;
  readonly source: SourceLocation;
}

export interface RoutingAnalysis {
  readonly routers: readonly RouterEntity[];
  readonly componentRoutes: ReadonlyMap<EntityId, readonly string[]>;
  readonly guardUsage: ReadonlyMap<EntityId, readonly string[]>;
  readonly moduleLoadedBy: ReadonlyMap<EntityId, readonly string[]>;
  readonly paramChecks: readonly ParamCheck[];
}

function property(node: ts.ObjectLiteralExpression, name: string): ts.Expression | undefined {
  for (const element of node.properties) {
    if (ts.isPropertyAssignment(element) && (ts.isIdentifier(element.name) || ts.isStringLiteral(element.name)) && element.name.text === name) {
      return element.initializer;
    }
  }
  return undefined;
}

const ROUTE_KEYS = new Set(["path", "component", "guards", "children", "load", "render"]);

/**
 * Analyzes `@Router` route tables: shape and references, component scope,
 * parameters, lazy module targets, mounting (full paths across lazy
 * boundaries), reachability, and the semantic relationships the model exposes.
 */
export function analyzeRouting(
  context: RouteContext,
  records: readonly RouteClass[],
  modules: ReadonlyMap<EntityId, ModuleEntity>,
  owners: ReadonlyMap<EntityId, EntityId>,
  componentScopes: ReadonlyMap<EntityId, ReadonlySet<EntityId>>,
): RoutingAnalysis {
  const paramChecks: ParamCheck[] = [];
  const routerOfModule = new Map<EntityId, EntityId>();
  for (const module of modules.values()) {
    if (module.router) {
      routerOfModule.set(module.id, module.router);
    }
  }

  // ---- parse every router's table --------------------------------------
  const parsed = new Map<EntityId, readonly ParsedRoute[]>();
  for (const router of records.filter((record) => record.extracted.kind === "router")) {
    const module = owners.get(router.id);
    const scope = module ? componentScopes.get(module) : undefined;
    parsed.set(router.id, parseTable(router, scope, context, paramChecks));
  }

  // ---- mount routers: roots at "/", lazy routers under their loading route
  const lazyTargets = new Set<EntityId>();
  for (const routes of parsed.values()) {
    walk(routes, (route) => {
      if (route.lazy?.module) {
        lazyTargets.add(route.lazy.module.id);
      }
    });
  }
  const imported = new Set([...modules.values()].flatMap((module) => module.imports));
  const roots = [...modules.values()].filter((module) => !imported.has(module.id) && !lazyTargets.has(module.id));

  const mountedAt = new Map<EntityId, string[]>();
  /** Routes rendered statically (declared or inherited, across lazy boundaries). */
  const effectiveStatic = new Set<ParsedRoute>();
  const moduleLoadedBy = new Map<EntityId, string[]>();
  const componentRoutes = new Map<EntityId, string[]>();
  const guardUsage = new Map<EntityId, string[]>();
  const add = (map: Map<EntityId, string[]>, key: EntityId, value: string) => {
    const list = map.get(key) ?? [];
    if (!list.includes(value)) {
      list.push(value);
    }
    map.set(key, list);
  };

  const mount = (
    routerId: EntityId,
    prefix: string,
    visiting: ReadonlySet<EntityId>,
    ancestors: readonly ParsedRoute[],
    inheritedStatic: boolean,
  ) => {
    if (visiting.has(routerId) || mountedAt.get(routerId)?.includes(prefix)) {
      return;
    }
    add(mountedAt, routerId, prefix);
    const visit = (routes: readonly ParsedRoute[], base: string, lineage: readonly ParsedRoute[], staticAbove: boolean) => {
      for (const route of routes) {
        const full = joinPaths(base, route.path);
        const chain = [...lineage, route];
        const isStatic = staticAbove || route.renderStatic;
        if (isStatic) {
          effectiveStatic.add(route);
          checkStaticRoute(context, routerId, route, chain, full, staticAbove);
        }
        if (route.component) {
          add(componentRoutes, route.component.id, full);
        }
        route.guards.forEach((guard) => add(guardUsage, guard.id, full));
        if (route.children) {
          visit(route.children, full, chain, isStatic);
        }
        const target = route.lazy?.module;
        if (target) {
          add(moduleLoadedBy, target.id, full);
          const targetRouter = routerOfModule.get(target.id);
          if (targetRouter) {
            mount(targetRouter, full, new Set([...visiting, routerId]), chain, isStatic);
          }
        }
      }
    };
    visit(parsed.get(routerId) ?? [], prefix, ancestors, inheritedStatic);
  };
  for (const root of roots) {
    const routerId = routerOfModule.get(root.id);
    if (routerId) {
      mount(routerId, "/", new Set(), [], false);
    }
  }

  // ---- lazy-target and reachability rules -------------------------------
  const eager = new Set<EntityId>();
  const collectEager = (id: EntityId) => {
    if (eager.has(id)) {
      return;
    }
    eager.add(id);
    modules.get(id)?.imports.forEach(collectEager);
  };
  roots.forEach((root) => collectEager(root.id));
  for (const [routerId, routes] of parsed) {
    walk(routes, (route) => {
      const target = route.lazy?.module;
      if (!target) {
        return;
      }
      if (!routerOfModule.has(target.id)) {
        context.report("LAZY_MODULE_HAS_NO_ROUTER", `Lazily loaded module '${target.extracted.name}' declares no router.`, routerId, route.source);
      }
      if (eager.has(target.id)) {
        context.report(
          "LAZY_MODULE_ALSO_EAGER",
          `'${target.extracted.name}' is lazily loaded but also imported eagerly, so it is bundled up front. Remove it from 'imports'.`,
          routerId,
          route.source,
          "warning",
        );
      }
    });
    if (!mountedAt.has(routerId)) {
      const router = records.find((record) => record.id === routerId)!;
      context.report(
        "ROUTER_UNREACHABLE",
        `Router '${router.extracted.name}' is never used: its module is neither the root module nor lazily loaded.`,
        routerId,
        router.extracted.location,
        "warning",
      );
    }
  }

  // ---- entities ------------------------------------------------------------
  const routers: RouterEntity[] = [];
  for (const router of records.filter((record) => record.extracted.kind === "router")) {
    const mounts = mountedAt.get(router.id) ?? [];
    const toEntries = (routes: readonly ParsedRoute[], base: string): RouteEntry[] =>
      routes.map((route) => {
        const fullPath = joinPaths(base, route.path);
        return {
          path: route.path,
          fullPath,
          component: route.component?.id ?? null,
          guards: route.guards.map((guard) => guard.id),
          params: routeParams(route.path),
          lazy: route.lazy ? { specifier: route.lazy.specifier, module: route.lazy.module?.id ?? null } : null,
          children: route.children ? toEntries(route.children, fullPath) : [],
          render: effectiveStatic.has(route) ? "static" : "spa",
          source: route.source,
        };
      });
    routers.push({
      id: router.id,
      kind: "router",
      name: router.extracted.name,
      source: router.extracted.location,
      module: owners.get(router.id) ?? null,
      mountedAt: mounts,
      routes: toEntries(parsed.get(router.id) ?? [], mounts[0] ?? "/"),
    });
  }
  return { routers, componentRoutes, guardUsage, moduleLoadedBy, paramChecks };
}

/**
 * Rules for a statically rendered route, given its chain from the
 * application root: no guards, build-time parameter values, and head metadata.
 */
function checkStaticRoute(
  context: RouteContext,
  routerId: EntityId,
  route: ParsedRoute,
  chain: readonly ParsedRoute[],
  fullPath: string,
  inheritedStatic: boolean,
): void {
  const guarded = chain.find((entry) => entry.guards.length > 0);
  if (guarded && (!inheritedStatic || route.guards.length > 0)) {
    context.report(
      "STATIC_ROUTE_GUARDED",
      `Static route '${fullPath}' is guarded by ${guarded.guards.map((guard) => guard.extracted.name).join(", ")}. Static files are public: remove the guard or render the route in the SPA.`,
      routerId,
      route.source,
    );
  }
  const terminal = !route.children && !route.lazy;
  if (!terminal || route.path === "**") {
    return;
  }
  const components = chain.map((entry) => entry.component).filter((component): component is RouteClass => component !== null);
  if (routeParams(fullPath).length > 0 && !components.some((component) => context.traitsOf(component).staticPaths)) {
    context.report(
      "STATIC_PATHS_MISSING",
      `Static route '${fullPath}' has parameters, but no routed Component in its chain declares 'static paths()' to list their values.`,
      routerId,
      route.source,
      "error",
      { route: fullPath, ...(components.at(-1) ? { component: components.at(-1)!.id } : {}) },
    );
  }
  if (!context.rootHead && !components.some((component) => context.traitsOf(component).head)) {
    context.report(
      "STATIC_PAGE_WITHOUT_HEAD",
      `Static route '${fullPath}' renders no Component implementing head(), so it has no page-specific title or description.`,
      routerId,
      route.source,
      "warning",
      { route: fullPath, ...(components.at(-1) ? { component: components.at(-1)!.id } : {}) },
    );
  }
}

function walk(routes: readonly ParsedRoute[], visit: (route: ParsedRoute) => void): void {
  for (const route of routes) {
    visit(route);
    if (route.children) {
      walk(route.children, visit);
    }
  }
}

function parseTable(
  router: RouteClass,
  scope: ReadonlySet<EntityId> | undefined,
  context: RouteContext,
  paramChecks: ParamCheck[],
): ParsedRoute[] {
  const optionsNode = router.extracted.optionsNode;
  const routesNode = optionsNode && ts.isObjectLiteralExpression(optionsNode) ? property(optionsNode, "routes") : undefined;
  if (!routesNode || !ts.isArrayLiteralExpression(routesNode)) {
    context.report("INVALID_ROUTE", `@Router '${router.extracted.name}' needs a 'routes' array literal.`, router.id, router.extracted.location);
    return [];
  }
  return parseRoutes(routesNode, router, scope, context, paramChecks);
}

function parseRoutes(
  array: ts.ArrayLiteralExpression,
  router: RouteClass,
  scope: ReadonlySet<EntityId> | undefined,
  context: RouteContext,
  paramChecks: ParamCheck[],
): ParsedRoute[] {
  const routes: ParsedRoute[] = [];
  const seen = new Set<string>();
  let wildcardSeen = false;
  for (const element of array.elements) {
    const source = context.locate(element, router);
    const invalid = (message: string, at: ts.Node = element) => context.report("INVALID_ROUTE", message, router.id, context.locate(at, router));
    if (!ts.isObjectLiteralExpression(element)) {
      invalid("Each route must be an object literal.");
      continue;
    }
    for (const member of element.properties) {
      const key = member.name && (ts.isIdentifier(member.name) || ts.isStringLiteral(member.name)) ? member.name.text : null;
      if (!ts.isPropertyAssignment(member) || !key || !ROUTE_KEYS.has(key)) {
        invalid(`Unsupported route property${key ? ` '${key}'` : ""}. Routes accept path, component, guards, children, load, and render.`, member);
      }
    }
    const pathNode = property(element, "path");
    if (!pathNode || !ts.isStringLiteralLike(pathNode)) {
      invalid("A route needs a string literal 'path'.");
      continue;
    }
    const path = pathNode.text;
    const segments = splitPath(path);
    if (segments.includes("**") && (segments.length !== 1 || property(element, "children") || property(element, "load"))) {
      invalid("'**' must be the entire path of a route without children or load.", pathNode);
    }
    if (wildcardSeen) {
      context.report("WILDCARD_NOT_LAST", `Route '${path}' follows a '**' route and can never match.`, router.id, source, "warning");
    }
    wildcardSeen ||= path === "**";
    // Two terminal routes with the same path match exactly the same URLs, so the
    // second never wins. Groups with children (such as two `path: ""` layouts) are
    // different: they fall through when none of their children match.
    const terminal = !property(element, "children") && !property(element, "load");
    if (terminal && seen.has(path)) {
      context.report(
        "DUPLICATE_ROUTE",
        `Route '${path}' repeats an earlier route with the same path and no children, so it can never match.`,
        router.id,
        source,
        "warning",
      );
    }
    if (terminal) {
      seen.add(path);
    }

    // component
    let component: RouteClass | null = null;
    const componentNode = property(element, "component");
    if (componentNode) {
      const resolved = ts.isIdentifier(componentNode) ? context.resolve(componentNode) : undefined;
      if (!resolved || resolved.extracted.kind !== "component") {
        context.report("INVALID_REFERENCE", `'${componentNode.getText()}' in route '${path}' is not a component.`, router.id, context.locate(componentNode, router));
      } else {
        component = resolved;
        if (scope && !scope.has(resolved.id)) {
          context.report(
            "ROUTE_COMPONENT_NOT_IN_SCOPE",
            `'${resolved.extracted.name}' (route '${path}') is not visible to the module that owns ${router.extracted.name}. Declare it there or import a module that exports it.`,
            router.id,
            context.locate(componentNode, router),
            "error",
            { component: resolved.id },
          );
        }
        const inputs = context.inputsOf(resolved);
        for (const param of routeParams(path)) {
          if (!inputs.has(param)) {
            context.report(
              "ROUTE_PARAM_NOT_INPUT",
              `Route '${path}' captures ':${param}', but '${resolved.extracted.name}' has no @Input() '${param}' to receive it.`,
              router.id,
              context.locate(pathNode, router),
              "error",
              { component: resolved.id, param },
            );
          } else {
            paramChecks.push({ router, component: resolved, param, source: context.locate(pathNode, router) });
          }
        }
      }
    }

    // guards
    const guards: RouteClass[] = [];
    const guardsNode = property(element, "guards");
    if (guardsNode) {
      if (!ts.isArrayLiteralExpression(guardsNode)) {
        invalid("'guards' must be an array of @Guard classes.", guardsNode);
      } else {
        for (const guardNode of guardsNode.elements) {
          const resolved = ts.isIdentifier(guardNode) ? context.resolve(guardNode) : undefined;
          if (resolved?.extracted.kind === "guard") {
            guards.push(resolved);
          } else {
            context.report("INVALID_REFERENCE", `'${guardNode.getText()}' in route '${path}' is not a guard.`, router.id, context.locate(guardNode, router));
          }
        }
      }
    }

    // children / load
    const childrenNode = property(element, "children");
    const loadNode = property(element, "load");
    if (childrenNode && loadNode) {
      invalid("A route may have 'children' or 'load', not both.");
    }
    let children: ParsedRoute[] | null = null;
    if (childrenNode) {
      if (ts.isArrayLiteralExpression(childrenNode)) {
        children = parseRoutes(childrenNode, router, scope, context, paramChecks);
      } else {
        invalid("'children' must be an array literal of routes.", childrenNode);
      }
    }
    let lazy: ParsedRoute["lazy"] = null;
    if (loadNode) {
      const specifier = lazySpecifier(loadNode);
      if (!specifier) {
        invalid(`'load' must be written '() => import("./feature.module.js")'.`, loadNode);
      } else {
        const classes = context.classesImportedBy(specifier, router.fileName);
        const moduleClasses = classes?.filter((candidate) => candidate.extracted.kind === "module") ?? [];
        if (moduleClasses.length !== 1) {
          context.report(
            "LAZY_MODULE_NOT_FOUND",
            classes === undefined
              ? `Cannot resolve '${specifier}' for lazy route '${path}'.`
              : `'${specifier}' must declare exactly one @Module (found ${moduleClasses.length}).`,
            router.id,
            context.locate(loadNode, router),
          );
        }
        lazy = { specifier, module: moduleClasses.length === 1 ? moduleClasses[0]! : null };
      }
    }
    let renderStatic = false;
    const renderNode = property(element, "render");
    if (renderNode) {
      if (ts.isStringLiteralLike(renderNode) && renderNode.text === "static") {
        renderStatic = true;
      } else {
        invalid(`'render' must be "static" (omit it for SPA routes).`, renderNode);
      }
    }
    if (!component && !children && !loadNode && path !== "**") {
      invalid(`Route '${path}' needs a 'component', 'children', or 'load'.`);
    }
    if (path === "**" && !component) {
      invalid("A '**' route needs a 'component'.");
    }
    routes.push({ path, component, guards, children, lazy, renderStatic, source });
  }
  return routes;
}

function lazySpecifier(node: ts.Expression): string | null {
  if (!ts.isArrowFunction(node) || node.parameters.length > 0 || ts.isBlock(node.body)) {
    return null;
  }
  const body = ts.isParenthesizedExpression(node.body) ? node.body.expression : node.body;
  if (ts.isCallExpression(body) && body.expression.kind === ts.SyntaxKind.ImportKeyword && body.arguments.length === 1) {
    const argument = body.arguments[0]!;
    return ts.isStringLiteralLike(argument) ? argument.text : null;
  }
  return null;
}
