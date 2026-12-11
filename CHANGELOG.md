# Changelog

## 0.1.0-beta.0

The first public beta. Requires Node.js 22.22.2 or later, 24.15 or later, or 26 or later (the range jsdom 30 supports; jsdom renders static pages and runs component tests).

### Framework (`@midasjs/core`, `@midasjs/compiler`)

- Modules, Components, Pages, Abstract Components, Behaviors, Partial Views, Services, Pipes, Guards, Routers, and Models.
- Constructor dependency injection with application, module, and component scopes; lazily loaded modules get their own injectors.
- HTML views compiled ahead of time, with type checking against component classes: interpolation, property, attribute, and class bindings, events, two-way binding, `*if` / `*for`, pipes, and links.
- Dirty-checking change detection without zone.js.
- Routing: nested routes, layouts, guards, route parameters as inputs, and nested lazy loading.
- Static pages: `render: "static"` routes rendered to HTML at build time, `head()` metadata, islands, `sitemap.xml`, and `robots.txt`.
- Behaviors: reusable interactions owned and driven by a Component. They inject only `ChangeDetector`, and their views contain native elements and Partial Views only.
- Built-in `Intl` pipes: `date`, `number`, `currency`, `percent`, `upper`, `lower`, and `json`.

### AUI (`@midasjs/cli`, `create-midas`)

- `mds` inspect and list commands for every entity, plus `application inspect` and `route resolve`.
- `create` for every primitive, module wiring, `route add` / `route guard`, and repairs. Every action supports `--dry-run` and is verified after applying.
- `mds verify` (whole project or targeted), `mds test relevant`, and the semantic index with staleness detection.
- `mds project create` / `npm create midas` with `app` and `site` templates that include `AGENTS.md`, and `mds guide`.
