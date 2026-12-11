import { MidasError } from "../errors.js";
import { moduleMetadata, routerMetadata } from "../metadata.js";
import type { Type } from "../types.js";
import { joinPaths, routeParams, splitPath } from "./match.js";
import { lazyRoutes, loadLazyModule } from "./navigation.js";
import type { Route, RouteParams } from "./types.js";

/** URL rendered for a static root `**` route; written to `404.html`. */
export const NOT_FOUND_URL = "/__midas/not-found";

export interface StaticPage {
  /** The URL to render, e.g. `/blog/hello-world`. */
  readonly url: string;
  /** The route pattern from the application root, e.g. `/blog/:slug`. */
  readonly pattern: string;
  /** The static root `**` route (rendered to `404.html`). */
  readonly notFound: boolean;
}

export interface StaticRoutePlan {
  readonly pages: readonly StaticPage[];
  /** Literal paths of SPA (non-static) routes, for copies of the application shell. */
  readonly spaPaths: readonly string[];
}

type ParamsProvider = Type & { paths(): readonly RouteParams[] | Promise<readonly RouteParams[]> };

function hasStaticPaths(component: Type | undefined): component is ParamsProvider {
  return typeof (component as Partial<ParamsProvider> | undefined)?.paths === "function";
}

/**
 * Enumerates the URLs to render for `render: "static"` routes, loading lazy
 * modules and calling `static paths()` for parameterized routes. Used by the
 * build; never runs in the browser.
 */
export async function planStaticRoutes(rootModule: Type): Promise<StaticRoutePlan> {
  const router = moduleMetadata(rootModule).router;
  const pages: StaticPage[] = [];
  const spaPaths: string[] = [];
  if (!router) {
    return { pages, spaPaths };
  }

  const visit = async (routes: readonly Route[], base: string, chain: readonly Route[], inherited: boolean): Promise<void> => {
    for (const route of routes) {
      const pattern = joinPaths(base, route.path);
      const isStatic = inherited || route.render === "static";
      const lineage = [...chain, route];
      if (isStatic) {
        const guarded = lineage.find((entry) => (entry.guards ?? []).length > 0);
        if (guarded) {
          throw new MidasError(
            "STATIC_ROUTE_GUARDED",
            `Static route '${pattern}' is guarded (route '${guarded.path}'). Static files are public; remove the guard or render the route in the SPA.`,
            { route: pattern },
          );
        }
      }
      const children = route.children ?? (route.load ? lazyRoutes(await loadLazyModule(route), route) : null);
      if (children) {
        await visit(children, pattern, lineage, isStatic);
        continue;
      }
      if (route.path === "**") {
        if (isStatic && chain.length === 0) {
          pages.push({ url: NOT_FOUND_URL, pattern: "**", notFound: true });
        }
        continue;
      }
      const params = routeParams(pattern);
      if (!isStatic) {
        if (params.length === 0) {
          spaPaths.push(pattern);
        }
        continue;
      }
      if (params.length === 0) {
        pages.push({ url: pattern, pattern, notFound: false });
        continue;
      }
      const provider = [...lineage].reverse().map((entry) => entry.component).find(hasStaticPaths);
      if (!provider) {
        throw new MidasError(
          "STATIC_PATHS_MISSING",
          `Static route '${pattern}' has parameters, but no routed Component in its chain declares 'static paths()'.`,
          { route: pattern, params },
        );
      }
      for (const values of await provider.paths()) {
        const missing = params.filter((param) => typeof values[param] !== "string" || values[param] === "");
        if (missing.length > 0) {
          throw new MidasError(
            "STATIC_PATHS_INVALID",
            `${provider.name}.paths() returned ${JSON.stringify(values)}, which is missing ${missing.map((param) => `'${param}'`).join(", ")} for '${pattern}'.`,
            { route: pattern, values, missing },
          );
        }
        const url = `/${splitPath(pattern)
          .map((segment) => (segment.startsWith(":") ? encodeURIComponent(values[segment.slice(1)]!) : segment))
          .join("/")}`;
        pages.push({ url, pattern, notFound: false });
      }
    }
  };
  await visit(routerMetadata(router).routes, "/", [], false);

  const seen = new Set<string>();
  const unique = pages.filter((page) => !seen.has(page.url) && seen.add(page.url));
  return { pages: unique, spaPaths: [...new Set(spaPaths)] };
}
