import { Injector } from "../di/injector.js";
import { MidasError } from "../errors.js";
import { kindOf, moduleMetadata, routerMetadata } from "../metadata.js";
import type { ModuleGraph, ModuleRecord } from "../module-graph.js";
import type { Runtime } from "../runtime.js";
import type { Type } from "../types.js";
import { matchRoutes, normalizePath, splitPath, type MatchedRoute } from "./match.js";
import type { CanActivate, GuardResult, Route } from "./types.js";

export interface RoutingOptions {
  /** `history` (default) uses clean URLs via the History API; `hash` uses `#/path`. */
  readonly mode?: "history" | "hash";
  /**
   * The path the application is served under, e.g. `/docs/` for a site at
   * `example.com/docs/`. Defaults to the `<meta name="midas-base">` the Midas
   * Vite plugin writes from Vite's `base`, or `/`. Routes and `url` stay
   * relative to it; `href()` and the browser URL include it.
   */
  readonly base?: string;
}

/** `/docs/` -> `/docs`; `/` -> `` (no prefix). */
function normalizeBase(base: string): string {
  const path = normalizePath(base);
  return path === "/" ? "" : path;
}

/**
 * What one `<router-outlet>` should render. The object identity is the reuse
 * key: an outlet keeps its component while the activation object is the same.
 */
export interface Activation {
  readonly route: Route;
  readonly component: Type;
  /** Parameters captured by this route and its ancestors. */
  readonly params: Readonly<Record<string, string>>;
}

type Resolution =
  | { readonly kind: "activate"; readonly chain: readonly MatchedRoute<Route>[] }
  | { readonly kind: "redirect"; readonly url: string }
  | { readonly kind: "cancel" }
  | { readonly kind: "none" };

const MAX_REDIRECTS = 10;

function sameParams(a: Readonly<Record<string, string>>, b: Readonly<Record<string, string>>): boolean {
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((key) => a[key] === b[key]);
}

/** Loads a lazy route's file and returns its single exported `@Module`. */
export async function loadLazyModule(route: Route): Promise<Type> {
  const namespace = await route.load!();
  const modules = Object.values(namespace).filter((value): value is Type => typeof value === "function" && kindOf(value) === "module");
  if (modules.length !== 1) {
    throw new MidasError(
      "LAZY_MODULE_NOT_FOUND",
      `Lazy route '${route.path}' must load a file exporting exactly one @Module (found ${modules.length}).`,
      { path: route.path, found: modules.map((module) => module.name) },
    );
  }
  return modules[0]!;
}

/** The routes a lazily loaded module contributes as the loading route's children. */
export function lazyRoutes(module: Type, route: Route): readonly Route[] {
  const router = moduleMetadata(module).router;
  if (!router) {
    throw new MidasError("LAZY_MODULE_HAS_NO_ROUTER", `Lazily loaded module '${module.name}' declares no router.`, {
      module: module.name,
      path: route.path,
    });
  }
  return routerMetadata(router).routes;
}

/**
 * Application navigation: route matching, guards, lazy loading, browser
 * history, and the activations `<router-outlet>`s render. Injectable anywhere.
 */
export class Navigation {
  private activations: Activation[] = [];
  private currentUrl = "/";
  private navigationId = 0;
  private window: Window | null = null;
  private detach: (() => void) | null = null;
  private readonly owners = new WeakMap<Route, ModuleRecord>();
  private readonly loading = new WeakMap<Route, Promise<readonly Route[]>>();
  private readonly loaded = new WeakMap<Route, readonly Route[]>();
  private readonly guards = new WeakMap<Injector, Map<Type, CanActivate>>();
  private readonly routes: readonly Route[] | null;
  private readonly mode: "history" | "hash";
  private base: string;
  private readonly explicitBase: boolean;

  /** Created by the framework; inject it instead of constructing it. */
  constructor(
    private readonly runtime: Runtime,
    private readonly graph: ModuleGraph,
    options: RoutingOptions = {},
  ) {
    this.mode = options.mode ?? "history";
    this.explicitBase = options.base !== undefined;
    this.base = options.base !== undefined ? normalizeBase(options.base) : "";
    const router = moduleMetadata(graph.root.type).router;
    this.routes = router ? routerMetadata(router).routes : null;
    if (this.routes) {
      this.register(this.routes, graph.root);
    }
  }

  /** The current URL path, e.g. `/users/42`. */
  get url(): string {
    return this.currentUrl;
  }

  /** Whether this application handles navigation in a window (routing started on mount). */
  get started(): boolean {
    return this.window !== null;
  }

  /** Whether routing is configured (the root module declares a router). */
  get enabled(): boolean {
    return this.routes !== null;
  }

  /** Whether `url` is the current URL (`exact`) or one of its ancestors. */
  isActive(url: string, exact = false): boolean {
    const target = normalizePath(url);
    if (exact || target === "/") {
      return this.currentUrl === target;
    }
    return this.currentUrl === target || this.currentUrl.startsWith(`${target}/`);
  }

  /** The `href` for a URL in the current mode. */
  href(url: string): string {
    const path = normalizePath(url);
    if (this.mode === "hash") {
      return `#${path}`;
    }
    return this.base ? (path === "/" ? `${this.base}/` : `${this.base}${path}`) : path;
  }

  /** @internal Reads the base path from the document (`<meta name="midas-base">`) unless one was configured. */
  useDocument(document: Document): void {
    if (!this.explicitBase) {
      const meta = document.querySelector('meta[name="midas-base"]')?.getAttribute("content");
      this.base = meta ? normalizeBase(meta) : "";
    }
  }

  /** Goes back one entry in the browser history. */
  back(): void {
    this.window?.history.back();
  }

  /**
   * Navigates to `url`: matches routes, runs guards, loads lazy modules, then
   * updates history and the activations. Resolves `true` when the navigation
   * committed, `false` when it was cancelled, superseded, or matched nothing.
   */
  async navigate(url: string, options: { readonly replace?: boolean; readonly fromHistory?: boolean } = {}): Promise<boolean> {
    if (!this.routes) {
      throw new MidasError("ROUTING_NOT_CONFIGURED", "The root module declares no router.", { module: this.graph.root.type.name });
    }
    const id = ++this.navigationId;
    let target = normalizePath(url);
    let replace = options.replace ?? false;
    for (let hops = 0; ; hops++) {
      if (hops > MAX_REDIRECTS) {
        throw new MidasError("REDIRECT_LOOP", `Navigation to '${url}' redirected more than ${MAX_REDIRECTS} times.`, { url });
      }
      const resolution = await this.resolve(target);
      if (id !== this.navigationId) {
        return false; // superseded by a newer navigation
      }
      if (resolution.kind === "redirect") {
        target = normalizePath(resolution.url);
        replace = true;
        continue;
      }
      if (resolution.kind === "cancel") {
        if (options.fromHistory) {
          this.writeHistory(this.currentUrl, true);
        }
        return false;
      }
      if (resolution.kind === "none") {
        this.runtime.reportError(
          new MidasError("NAVIGATION_NO_MATCH", `No route matches '${target}'. Add a '**' route to handle unknown URLs.`, { url: target }),
        );
        return false;
      }
      this.commit(resolution.chain, target);
      if (!options.fromHistory || target !== normalizePath(url)) {
        this.writeHistory(target, replace || (options.fromHistory ?? false));
      }
      return true;
    }
  }

  // ---- framework-internal ---------------------------------------------

  /** @internal The activation for an outlet at `depth`, if any. */
  activationAt(depth: number): Activation | undefined {
    return this.activations[depth];
  }

  /** @internal Starts listening to the browser and performs the initial navigation. */
  start(window: Window): void {
    if (!this.routes || this.window) {
      return;
    }
    this.window = window;
    const onChange = () => this.runtime.run(() => this.navigate(this.readLocation(), { fromHistory: true }));
    const event = this.mode === "hash" ? "hashchange" : "popstate";
    window.addEventListener(event, onChange);
    this.detach = () => window.removeEventListener(event, onChange);
    this.runtime.run(() => this.navigate(this.readLocation(), { replace: true }));
  }

  /** @internal */
  stop(): void {
    this.detach?.();
    this.detach = null;
    this.navigationId++;
  }

  private readLocation(): string {
    const location = this.window!.location;
    if (this.mode === "hash") {
      return location.hash.replace(/^#/, "") || "/";
    }
    const path = location.pathname;
    if (this.base && (path === this.base || path.startsWith(`${this.base}/`))) {
      return path.slice(this.base.length) || "/";
    }
    return path;
  }

  private writeHistory(url: string, replace: boolean): void {
    const history = this.window?.history;
    if (!history) {
      return;
    }
    const href = this.href(url);
    if (replace) {
      history.replaceState(null, "", href);
    } else {
      history.pushState(null, "", href);
    }
  }

  private register(routes: readonly Route[], module: ModuleRecord): void {
    for (const route of routes) {
      this.owners.set(route, module);
      if (route.children) {
        this.register(route.children, module);
      }
    }
  }

  private childrenOf(route: Route): readonly Route[] | null | "unloaded" {
    if (route.children) {
      return route.children;
    }
    if (route.load) {
      return this.loaded.get(route) ?? "unloaded";
    }
    return null;
  }

  private async resolve(url: string): Promise<Resolution> {
    const segments = splitPath(url);
    const guarded = new Set<Route>();
    for (;;) {
      const result = matchRoutes(this.routes!, segments, (route) => this.childrenOf(route));
      if (result.kind === "none") {
        return { kind: "none" };
      }
      // Guards run ancestors first, and before a lazy route's module loads.
      const params: Record<string, string> = {};
      for (const entry of result.chain) {
        Object.assign(params, entry.params);
        if (guarded.has(entry.route)) {
          continue;
        }
        guarded.add(entry.route);
        for (const guard of entry.route.guards ?? []) {
          const verdict: GuardResult = await this.guardInstance(guard, entry.route).canActivate({
            url,
            params: { ...params },
            path: entry.route.path,
          });
          if (verdict === false) {
            return { kind: "cancel" };
          }
          if (typeof verdict === "string") {
            return { kind: "redirect", url: verdict };
          }
        }
      }
      if (result.kind === "load") {
        await this.load(result.chain.at(-1)!.route);
        continue;
      }
      return { kind: "activate", chain: result.chain };
    }
  }

  private guardInstance(type: Type<CanActivate>, route: Route): CanActivate {
    const injector = this.owners.get(route)!.injector;
    let instances = this.guards.get(injector);
    if (!instances) {
      instances = new Map();
      this.guards.set(injector, instances);
    }
    let instance = instances.get(type);
    if (!instance) {
      if (kindOf(type) !== "guard") {
        throw new MidasError("NOT_A_GUARD", `'${type.name}' is used as a guard but is not decorated with @Guard.`, { className: type.name });
      }
      instance = injector.instantiate(type, `guard:${type.name}`);
      instances.set(type, instance);
    }
    return instance;
  }

  private load(route: Route): Promise<readonly Route[]> {
    let pending = this.loading.get(route);
    if (!pending) {
      pending = this.loadModule(route);
      this.loading.set(route, pending);
      pending.catch(() => this.loading.delete(route));
    }
    return pending;
  }

  private async loadModule(route: Route): Promise<readonly Route[]> {
    const owner = this.owners.get(route)!;
    const addition = this.graph.addLazy(await loadLazyModule(route));
    if (addition.added.length > 0) {
      const injector = new Injector(addition.services, new Map(), owner.injector, `module:${addition.root.type.name}`);
      addition.added.forEach((record) => (record.injector = injector));
    }
    const routes = lazyRoutes(addition.root.type, route);
    this.register(routes, addition.root);
    this.loaded.set(route, routes);
    return routes;
  }

  private commit(chain: readonly MatchedRoute<Route>[], url: string): void {
    const next: Activation[] = [];
    const params: Record<string, string> = {};
    let reusing = true;
    for (const entry of chain) {
      Object.assign(params, entry.params);
      const component = entry.route.component;
      if (!component) {
        continue;
      }
      const previous = this.activations[next.length];
      reusing = reusing && previous?.route === entry.route && sameParams(previous.params, params);
      next.push(reusing ? previous! : { route: entry.route, component, params: { ...params } });
    }
    this.activations = next;
    this.currentUrl = url;
    this.runtime.scheduleCheck();
  }
}
