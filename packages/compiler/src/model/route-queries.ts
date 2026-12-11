import { matchRoutes, normalizePath, splitPath } from "@midasjs/core/routing";
import type { SourceLocation } from "../diagnostics.js";
import type { EntityId, ModuleEntity, RouteEntry, RouterEntity, SemanticModel } from "./schema.js";

/** One row of the application's flattened route table. */
export interface RouteRow {
  readonly path: string;
  readonly component: EntityId | null;
  /** Guards that run for this route, ancestors first. */
  readonly guards: readonly EntityId[];
  /** Lazy modules loaded to reach this route, outermost first. */
  readonly lazyModules: readonly EntityId[];
  /** The module this route lazily loads, if it is a lazy boundary. */
  readonly loads: EntityId | null;
  /** Outlet depth the component renders at, or `null` for routes without a component. */
  readonly depth: number | null;
  readonly router: EntityId;
  readonly render: "static" | "spa";
  readonly source: SourceLocation;
}

export interface ResolvedStep {
  readonly path: string;
  readonly params: Readonly<Record<string, string>>;
  readonly component: EntityId | null;
  readonly depth: number | null;
  readonly guards: readonly EntityId[];
  readonly loads: EntityId | null;
  readonly router: EntityId;
}

export interface RouteResolution {
  readonly url: string;
  readonly matched: boolean;
  readonly steps: readonly ResolvedStep[];
  /** All parameters, as routed components receive them. */
  readonly params: Readonly<Record<string, string>>;
  /** Component rendered at each outlet depth. */
  readonly outlets: readonly EntityId[];
  /** Guards that would run, in order. */
  readonly guards: readonly EntityId[];
  /** Lazy modules that would be loaded, in order. */
  readonly lazyModules: readonly EntityId[];
  /** How the matched URL is delivered: a static HTML file, or by the SPA. */
  readonly render: "static" | "spa" | null;
}

interface Context {
  readonly routers: ReadonlyMap<EntityId, RouterEntity>;
  readonly modules: ReadonlyMap<EntityId, ModuleEntity>;
  /** Router owning each route entry. */
  readonly owners: Map<RouteEntry, EntityId>;
}

function contextOf(model: SemanticModel): Context {
  const routers = new Map<EntityId, RouterEntity>();
  const modules = new Map<EntityId, ModuleEntity>();
  for (const entity of model.entities) {
    if (entity.kind === "router") {
      routers.set(entity.id, entity);
    } else if (entity.kind === "module") {
      modules.set(entity.id, entity);
    }
  }
  const owners = new Map<RouteEntry, EntityId>();
  const own = (routes: readonly RouteEntry[], router: EntityId) =>
    routes.forEach((route) => {
      owners.set(route, router);
      own(route.children, router);
    });
  routers.forEach((router) => own(router.routes, router.id));
  return { routers, modules, owners };
}

/** The application's root router: mounted at `/` and owned by a module nobody lazily loads. */
export function rootRouter(model: SemanticModel): RouterEntity | undefined {
  const { routers, modules } = contextOf(model);
  return [...routers.values()].find(
    (router) => router.mountedAt.includes("/") && (router.module === null || (modules.get(router.module)?.loadedBy.length ?? 0) === 0),
  );
}

function lazyRoutes(context: Context, route: RouteEntry): readonly RouteEntry[] | null {
  const module = route.lazy?.module ? context.modules.get(route.lazy.module) : undefined;
  const router = module?.router ? context.routers.get(module.router) : undefined;
  return router ? router.routes : null;
}

/** Every route reachable from the root router, depth-first, crossing lazy boundaries. */
export function flattenRoutes(model: SemanticModel): RouteRow[] {
  const context = contextOf(model);
  const root = rootRouter(model);
  const rows: RouteRow[] = [];
  const visit = (routes: readonly RouteEntry[], guards: readonly EntityId[], lazyModules: readonly EntityId[], depth: number) => {
    for (const route of routes) {
      const ownGuards = [...guards, ...route.guards];
      rows.push({
        path: route.fullPath,
        component: route.component,
        guards: ownGuards,
        lazyModules,
        loads: route.lazy?.module ?? null,
        depth: route.component ? depth : null,
        router: context.owners.get(route)!,
        render: route.render,
        source: route.source,
      });
      const nextDepth = route.component ? depth + 1 : depth;
      visit(route.children, ownGuards, lazyModules, nextDepth);
      const lazy = lazyRoutes(context, route);
      if (lazy && route.lazy?.module) {
        visit(lazy, ownGuards, [...lazyModules, route.lazy.module], nextDepth);
      }
    }
  };
  if (root) {
    visit(root.routes, [], [], 0);
  }
  return rows;
}

/**
 * Resolves a URL exactly as the runtime would (same matcher): the matched
 * route chain, parameters, guards, lazy modules, and the component per outlet.
 */
export function resolveRoute(model: SemanticModel, url: string): RouteResolution {
  const context = contextOf(model);
  const root = rootRouter(model);
  const normalized = normalizePath(url);
  const empty: RouteResolution = { url: normalized, matched: false, steps: [], params: {}, outlets: [], guards: [], lazyModules: [], render: null };
  if (!root) {
    return empty;
  }
  const result = matchRoutes(root.routes, splitPath(normalized), (route) =>
    route.children.length > 0 ? route.children : route.lazy ? lazyRoutes(context, route) ?? [] : null,
  );
  if (result.kind !== "matched") {
    return empty;
  }
  const params: Record<string, string> = {};
  const steps: ResolvedStep[] = [];
  const outlets: EntityId[] = [];
  for (const entry of result.chain) {
    Object.assign(params, entry.params);
    const route = entry.route;
    steps.push({
      path: route.fullPath,
      params: entry.params,
      component: route.component,
      depth: route.component ? outlets.length : null,
      guards: route.guards,
      loads: route.lazy?.module ?? null,
      router: context.owners.get(route)!,
    });
    if (route.component) {
      outlets.push(route.component);
    }
  }
  return {
    url: normalized,
    matched: true,
    steps,
    params,
    outlets,
    guards: steps.flatMap((step) => step.guards),
    lazyModules: steps.flatMap((step) => (step.loads ? [step.loads] : [])),
    render: result.chain.at(-1)!.route.render,
  };
}
