// Route matching semantics, shared by the runtime and by `@midasjs/compiler`
// (`mds route resolve`). Pure: no DOM, no framework state.

/** Anything with a route path. */
export interface RouteLike {
  readonly path: string;
}

/**
 * Children of a route:
 * - an array: nested routes (`children`, or a loaded lazy module's routes);
 * - `null`: a terminal route (no children, no `load`);
 * - `"unloaded"`: a lazy route whose module has not been loaded yet.
 */
export type ChildrenOf<R> = (route: R) => readonly R[] | null | "unloaded";

export interface MatchedRoute<R> {
  readonly route: R;
  /** Parameters captured by this route's own path. */
  readonly params: Readonly<Record<string, string>>;
  /** URL segments this route consumed. */
  readonly segments: readonly string[];
}

export type MatchResult<R> =
  | { readonly kind: "matched"; readonly chain: readonly MatchedRoute<R>[] }
  /** The last route in `chain` is lazy and must be loaded before matching can continue. */
  | { readonly kind: "load"; readonly chain: readonly MatchedRoute<R>[] }
  | { readonly kind: "none" };

/** `/users/42/?tab=1#x` -> `/users/42` (leading slash, no trailing slash, no duplicate slashes). */
export function normalizePath(url: string): string {
  const path = url.split(/[?#]/, 1)[0] ?? "";
  const segments = path.split("/").filter((segment) => segment !== "");
  return `/${segments.join("/")}`;
}

/** Path segments of a URL or route path. */
export function splitPath(path: string): string[] {
  return normalizePath(path).split("/").filter((segment) => segment !== "");
}

/** Joins a route path onto a prefix: `joinPaths("/admin", "users/:id")` -> `/admin/users/:id`. */
export function joinPaths(prefix: string, path: string): string {
  return normalizePath(`${prefix}/${path}`);
}

/** Names of `:param` segments in a route path. */
export function routeParams(path: string): string[] {
  return splitPath(path)
    .filter((segment) => segment.startsWith(":"))
    .map((segment) => segment.slice(1));
}

interface OwnMatch {
  readonly params: Record<string, string>;
  readonly consumed: string[];
  readonly rest: string[];
}

function decode(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

function matchOwn(path: string, segments: readonly string[]): OwnMatch | null {
  const pattern = splitPath(path);
  if (pattern.length === 1 && pattern[0] === "**") {
    return { params: {}, consumed: [...segments], rest: [] };
  }
  if (pattern.length > segments.length) {
    return null;
  }
  const params: Record<string, string> = {};
  for (let i = 0; i < pattern.length; i++) {
    const expected = pattern[i]!;
    const actual = segments[i]!;
    if (expected.startsWith(":")) {
      params[expected.slice(1)] = decode(actual);
    } else if (expected !== actual) {
      return null;
    }
  }
  return { params, consumed: segments.slice(0, pattern.length), rest: segments.slice(pattern.length) };
}

/**
 * Matches URL segments against a route tree: depth-first, in declaration
 * order, with backtracking. Terminal routes must consume every remaining
 * segment; routes with children match only when a child matches the rest.
 */
export function matchRoutes<R extends RouteLike>(
  routes: readonly R[],
  segments: readonly string[],
  childrenOf: ChildrenOf<R>,
): MatchResult<R> {
  for (const route of routes) {
    const own = matchOwn(route.path, segments);
    if (!own) {
      continue;
    }
    const entry: MatchedRoute<R> = { route, params: own.params, segments: own.consumed };
    const children = childrenOf(route);
    if (children === null) {
      if (own.rest.length === 0) {
        return { kind: "matched", chain: [entry] };
      }
      continue;
    }
    if (children === "unloaded") {
      return { kind: "load", chain: [entry] };
    }
    const inner = matchRoutes(children, own.rest, childrenOf);
    if (inner.kind !== "none") {
      return { kind: inner.kind, chain: [entry, ...inner.chain] };
    }
  }
  return { kind: "none" };
}
