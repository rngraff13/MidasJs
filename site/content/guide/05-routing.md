---
title: Routing
summary: Route tables, parameters, layouts, lazy loading, guards, links, and navigation.
---

Each module may have a router: a class whose `@Router` decorator holds a route table. The root module's router maps the app's URLs.

```ts
@Router({
  routes: [
    { path: "", component: HomePage },
    { path: "books", load: () => import("./books/books.module.js") },
    { path: "admin", guards: [SignedInGuard], load: () => import("./admin/admin.module.js") },
    { path: "about", component: AboutPage, render: "static" },
    { path: "**", component: NotFoundPage },
  ],
})
export class AppRouter {}
```

## Routes

| Property | Meaning |
|---|---|
| `path` | Segments relative to the parent route: literals, `:param`, or `**` (everything else) |
| `component` | The page or component rendered into the next `<router-outlet>` |
| `children` | Nested routes |
| `load` | `() => import("./feature.module.js")`: a lazily loaded module whose router supplies the children |
| `guards` | Guards that run before the route activates |
| `render` | `"static"` to render the route to HTML at build time (see [Static pages](/guide/static-pages)) |

Routes match in order, depth first. A route with children matches only when one of its children matches, so you can have several groups with `path: ""`. Put `**` last.

```bash
npx mds route add pricing PricingPage
npx mds route add settings Settings --parent AccountLayout
npx mds route list
npx mds route resolve books/42
```

`route resolve` shows exactly what the runtime would do for a URL: the matched routes, parameters, guards, lazy modules, and the component for each outlet.

## Parameters are inputs

A route parameter arrives as the `@Input()` of the same name on the routed component:

```ts
{ path: "books/:id", component: BookDetailPage }

@Page({ view: "./book-detail.page.html" })
export class BookDetailPage {
  @Input() id = "";
}
```

Parameters are strings. When the parameter changes, the page is recreated, so reading the input in `onInit` is enough.

## Layouts

A route with a component and children is a layout: the component's view has its own `<router-outlet>` for the child routes.

```ts
{ path: "", component: SiteLayout, children: [
  { path: "", component: HomePage },
  { path: "pricing", component: PricingPage },
] },
{ path: "", component: AppShell, children: [
  { path: "dashboard", component: DashboardPage },
] },
```

## Lazy loading

`load` routes download their module on first visit. The loaded module's router supplies the routes under that path:

```bash
npx mds module create Reports --route reports
```

## Guards

A guard is a class with `canActivate(context)`. It returns `true` to allow, `false` to cancel, or a path to redirect to, optionally as a promise. Guards run parent routes first, and before a lazy module is downloaded.

```ts
@Guard()
export class SignedInGuard implements CanActivate {
  constructor(private readonly session: SessionService) {}

  canActivate(context: NavigationContext): GuardResult {
    return this.session.signedIn || "/sign-in";
  }
}
```

```bash
npx mds guard create SignedIn
npx mds route guard admin SignedIn
```

## Links and outlets

- `<router-outlet>` is where routed components render.
- `link="/books"` and `[link]="'/books/' + book.id"` work on any element; on `<a>` they set `href`. Plain left clicks navigate inside the app; modified clicks (new tab) work normally.

## Navigating from code

Inject `Navigation`:

| Member | Meaning |
|---|---|
| `url` | The current app path, e.g. `/books/42` |
| `navigate(url, { replace? })` | Navigate; resolves `true` when it happened |
| `isActive(url, exact?)` | Whether `url` is the current URL (or an ancestor of it) |
| `back()` | Go back in history |
| `href(url)` | The `href` for a path, including the base path |

## URLs and base paths

Midas uses clean URLs through the History API by default; `new Application(AppModule, { routing: { mode: "hash" } })` uses `#/path` instead. For an app served under a subpath, set Vite's `base` (for example `base: "/docs/"`): links and history include it, while your routes and `navigation.url` stay relative to it. See [Configuration](/reference/configuration).
