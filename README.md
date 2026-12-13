# Midas.js

An opinionated, TypeScript-first, object-oriented frontend framework designed for both human developers and AI coding agents.

> **Release candidate.** Midas.js is at `1.0.0-rc`: the public API is what 1.0 will ship (see the [versioning policy](site/content/reference/07-versioning.md)). Feedback is welcome.

Midas is a frontend framework in the same category as Angular or React. What sets it apart: its architecture, conventions, and tooling are designed so that humans and coding agents can both work on the same codebase effectively.

- **Classes, decorators, and constructor injection.** Modules, Components, Pages, Services, Behaviors, Pipes, Guards, Routers, and Models, with hierarchical dependency injection.
- **HTML views, compiled ahead of time and type-checked** against their component classes.
- **Inheritance and composition:** Abstract Components for specialization; Behaviors and Partial Views for assembly.
- **Routing:** nested routes, layouts, guards, and lazily loaded modules with their own injectors.
- **One project for your site and your app:** routes marked `render: "static"` become SEO-friendly HTML at build time, with `head()` metadata, a sitemap, and islands for interactivity. The rest stays a single-page app.
- **The AUI (`mds`):** a semantic command line that knows your application's architecture. It can inspect, create, wire, verify, and repair framework structure, and every command has structured `--json` output for agents.

## Quick start

```bash
npm create midas@next my-app
```

```bash
cd my-app
npm install
npm run dev
```

For a static, SEO-friendly site, use `npm create midas@next my-site -- --template site`.

Then follow the **tutorial**: the [documentation site](https://rngraff13.github.io/MidasJs/) (source in [`site/`](site)) builds a reading-list app step by step, with a guide for each part of Midas and a full API and CLI reference. The finished app is [`examples/tutorial`](examples/tutorial). [Getting started](docs/getting-started.md) is the short version.

## A taste

```ts
@Page({ view: "./user.page.html" })
export class UserPage implements HasHead, OnInit {
  @Input() id = "";                  // the :id route parameter
  user?: User;

  constructor(private readonly users: UserService) {}

  async onInit() {
    this.user = await this.users.find(this.id);
  }

  head(): HeadDefinition {
    return { title: this.user?.name ?? "User" };
  }
}
```

```html
<h1>{{ user?.name }}</h1>
<p *if="user">Joined {{ user!.joined | date("long") }}</p>
<user-card *for="let friend of user?.friends" [user]="friend"></user-card>
```

```bash
npx mds page inspect User      # module, view, inputs, dependencies, routes, diagnostics
npx mds route add users/:id User --dry-run
npx mds verify --for UserPage
```

## Working with coding agents

Every generated project contains an `AGENTS.md` (and a `CLAUDE.md` that imports it). It tells coding agents to start each task with `npx mds guide`, which prints a workflow and a live summary of the project. Agents then use `mds` for architecture work, such as creating entities, registering them with modules, adding routes, and verifying. They edit application logic and markup directly. See [AUI.md](AUI.md) for the concept.

## Known limitations

Midas is usable today, but some things you might expect are not there yet:

- **Editors other than VS Code.** The [VS Code extension](site/content/guide/14-editor-support.md) gives template errors, completions, hovers, and go to definition; other editors need to be set up to run `@midasjs/language-server` themselves. Renaming across templates and TypeScript is not supported yet.
- **Server rendering per request and hydration.** Static pages are rendered at build time; interactive parts of static pages are islands that re-render in the browser.
- **Performance tuning.** Change detection is simple dirty checking. There is a rendering baseline (`npm run perf`), but no optimization work yet; moving rows within large `*for` lists is the slowest case measured.
- **Form extras.** Forms have fields, validators, and typed control binding, but no asynchronous validators or dynamic field arrays yet.
- **Ecosystem.** There are no third-party component libraries or devtools yet.

## Documentation

- [Getting started](docs/getting-started.md)
- [Documentation site](https://rngraff13.github.io/MidasJs/): guide, tutorial, and reference
- [Versioning and stability](site/content/reference/07-versioning.md): what the compatibility promise covers
- [PROJECT.md](PROJECT.md): product philosophy
- [AUI.md](AUI.md): the Agent User Interface concept
- [CHANGELOG.md](CHANGELOG.md)

## Packages

| Package | Contents |
|---|---|
| `@midasjs/core` | Runtime: decorators, DI, views, change detection, routing, head metadata |
| `@midasjs/compiler` | Vite plugin (AOT views, static rendering), semantic model, analyzer |
| `@midasjs/cli` | `mds`: the CLI and AUI |
| `@midasjs/language-server` | Template diagnostics, completions, hovers, and definitions for editors |
| `create-midas` | `npm create midas` |
| `packages/vscode` | The Midas.js VS Code extension (published to the VS Code Marketplace, not npm) |

## Developing Midas

Requires Node.js 22.22.2 or later, 24.15 or later, or 26 or later.

```bash
npm install
npm run build
npm test
npm run typecheck
```

- `examples/basics` shows every feature: a static marketing site and an SPA in one project.
- `examples/tutorial` is the tutorial's reading-list app, regenerated from the tutorial's chapters (`npm run tutorial:check`).
- `site/` is the documentation site (tutorial, guide, and reference), itself a Midas app (`npm run dev -w site`). Its pages are Markdown in `site/content/`.
- `benchmarks/agent-apps` has a coding agent build the same app in Midas, React, and Angular, and compares the results. `npm run setup` there gets a machine ready; you can re-score the published runs or run your own with other models.

```bash
npm run dev -w examples/basics
```

```bash
npm run build -w examples/basics
```

```bash
npm run preview -w examples/basics
```

```bash
npm run mds -w examples/basics -- guide
```

```text
packages/core          @midasjs/core       runtime
packages/compiler      @midasjs/compiler   analysis, AOT templates, semantic model, Vite plugin
packages/cli              @midasjs/cli              the mds CLI and AUI
packages/language-server  @midasjs/language-server  editor support (LSP)
packages/vscode           midasjs-vscode            VS Code extension
packages/create-midas     create-midas              npm create midas
examples/basics                          example application
```

## License

[MIT](LICENSE)
