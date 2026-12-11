import type { Type } from "../types.js";

/** Information a Guard receives about the navigation being attempted. */
export interface NavigationContext {
  /** The full target URL path, e.g. `/users/42`. */
  readonly url: string;
  /** All parameters captured so far along the matched route chain. */
  readonly params: Readonly<Record<string, string>>;
  /** The route pattern being guarded, relative to its router, e.g. `users/:id`. */
  readonly path: string;
}

/** `true` allows, `false` cancels, a string redirects to that URL. */
export type GuardResult = boolean | string;

/** The routing-policy contract implemented by `@Guard()` classes. */
export interface CanActivate {
  canActivate(context: NavigationContext): GuardResult | Promise<GuardResult>;
}

/** Route parameter values, e.g. `{ slug: "hello-world" }`. */
export type RouteParams = Readonly<Record<string, string>>;

/**
 * Optional static member of a routed Page or Component: the parameter values
 * to render for a parameterized `render: "static"` route at build time.
 *
 * ```ts
 * static paths(): RouteParams[] { return posts.map((post) => ({ slug: post.slug })); }
 * ```
 */
export type StaticPaths = () => readonly RouteParams[] | Promise<readonly RouteParams[]>;

/** A route in a `@Router({ routes })` table. Must be statically analyzable. */
export interface Route {
  /** Path relative to the parent route: literals, `:param`, or `**`. */
  readonly path: string;
  /** Component rendered into the next `<router-outlet>`. */
  readonly component?: Type;
  /** Guards run, in order, before this route activates (or loads). */
  readonly guards?: readonly Type<CanActivate>[];
  /** Nested routes. */
  readonly children?: readonly Route[];
  /** Lazily loaded module: `() => import("./feature.module.js")`. Its router supplies the children. */
  readonly load?: () => Promise<Readonly<Record<string, unknown>>>;
  /** `"static"`: rendered to HTML at build time, for this route and its descendants. */
  readonly render?: "static";
}

export interface RouterOptions {
  readonly routes: readonly Route[];
}
