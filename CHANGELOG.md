# Changelog

## 1.0.0-rc.1

The release candidate for 1.0: the public API, CLI, and `--json` output are what 1.0 will ship, and from 1.0 they follow the [versioning policy](site/content/reference/07-versioning.md). Published with the `next` dist-tag (`npm create midas@next`). Everything from 0.1.0-beta.0 still works, except the one change listed under "Changed". (0.1.0-beta.1 was not published; its changes are included here.)

### Stability

- **Versioning policy** (reference page "Versioning"): what semver covers from 1.0 (runtime API, build plugin, template syntax, project conventions, CLI commands and `--json` output, error codes), what it does not, and how deprecations work.
- **Error code catalog.** Every diagnostic and error has a stable, documented code (reference page "Error codes", `mds docs show error-codes --section <CODE>`). Failed commands and `mds verify` point to the explanation.
- **Versioned `--json` output.** Every envelope has `schemaVersion: 1`; the envelope's JSON Schema ships in `@midasjs/cli/schema/envelope.schema.json`.
- The public API of `@midasjs/core`, `@midasjs/core/testing`, and `@midasjs/compiler/vite` is recorded in `api/` and checked in CI, so changes to it are deliberate.

### Editor support (`@midasjs/language-server`, VS Code extension)

- **Template errors as you type**, from unsaved text: every check `mds verify` makes, linked to the error-code reference.
- **Completions** in views and partials: class members, `*for` variables, `$index`, `$event`, members after `.` with their types, pipe names, component and partial tags, component inputs, outputs, and two-way bindings, and DOM properties and events on native elements.
- **Hover** with types, and **go to definition** from templates to members, components, inputs, pipes, and `*for` variables.
- The VS Code extension bundles the server and validates `midas.config.json`. Other editors can run `midas-language-server --stdio`. The server uses the project's own `@midasjs/compiler`, so it reports what that project's `mds verify` reports.

### Framework (`@midasjs/core`, `@midasjs/compiler`)

- **Testing API** (`@midasjs/core/testing`). `ComponentTester` mounts one component with its module and inputs. `AppTester.start` runs a whole application at a URL, with routing. Both offer `click`, `type`, `check`, `select`, `dispatch`, `text`, and `settle`. An error thrown by the component fails the action that caused it. `services` registers real services and `replace` swaps in fakes.
- **`onChanges(changes)`** lifecycle hook. It runs when a parent changes inputs, receives the previous and current value of each changed input, and is typed with `InputChanges<this>`.
- **Scoped styles.** The `styles` option on Components, Pages, Abstract Components, and Behaviors names a CSS file that applies only to that view, with `:host` for the host element. Styles follow the view through inheritance.
- **Forms.** `Field` and `Form` classes, `Validators` (`required`, `minLength`, `maxLength`, `pattern`, `email`, `min`, `max`), and custom validator functions. The `[field]` binding works on `<input>`, `<textarea>`, and `<select>`: it converts values for numbers, checkboxes, radios, and multi-selects, tracks touched, and sets `disabled` and `aria-invalid`. The compiler checks each Field's type against its control.
- `<option [value]>` and radio `[value]` keep typed values (objects, numbers, `null`) for `[field]` and two-way binding.
- A rendering performance baseline (`npm run perf` in the repository).

### Changed

- The decorator metadata readers (`componentMetadata`, `moduleMetadata`, `kindOf`, `pipeName`, `pageSelector`, and related) moved from `@midasjs/core` to `@midasjs/core/internal`. They are for build tooling, not applications. Framework-internal members such as `Injector.replace` no longer appear in the published types.

### CLI (`@midasjs/cli`, `create-midas`)

- `mds <kind> rename <Old> <New>` renames an entity everywhere: the class and its references, its files (to match the new name), imports of the moved files, and selectors or pipe names in views. Components accept `--selector`.
- `mds <kind> remove <Name>` deletes an entity's files and registrations, and refuses while anything still uses it. `mds route remove <route>` removes a route.
- `mds test create <Entity>` writes a starting test for a Component, Page, Service, Pipe, or Guard.
- `mds verify --changed` (or `--since <ref>`) checks only the entities in files changed according to `git`, plus their dependents.
- `mds project create --minimal` / `npm create midas -- --minimal` starts with a single home page and no sample service, test, or about page.
- `mds docs list`, `mds docs show <topic> [--section <heading>]`, and `mds docs search <query>` serve the guide and reference for the installed version. The pages are bundled into the package.
- A new essentials page (`mds docs show essentials`, also on the documentation site) covers the decorators, view syntax, routing, data loading, and tests needed to start.
- `mds guide` and the generated `AGENTS.md` point agents to the essentials before they write code; `create` commands for entities with views suggest `mds docs show template-syntax`.
- Fresh checkouts link the `mds` command after `npm run build` (it was missing until a reinstall).
- The generated `AGENTS.md` mentions rename, remove, `verify --changed`, and `test create`.
- `mds <kind> references <Name>` lists every file and line that uses an entity, grouped as imports, registrations, injections, view uses, routes, `extends`, and tests.
- `mds test run [--for <Entity>] [--direct]` runs the tests that reach an entity (Vitest or Jest) and reports each failure with its message and location. `mds test coverage` shows which components, pages, services, pipes, guards, and behaviors tests reach directly, only through their dependents, or not at all.
- **Architecture rules.** Project rules in `midas.config.json` (which modules a module may import, which services an entity may inject, files kept in their module's folder) are checked by `mds verify` as `ARCHITECTURE_RULE`; `mds rule list` shows them. See the guide page "Architecture rules".
- Documentation site headings have anchors, so links such as `/reference/error-codes#template-type` go to the entry.

### Agent app benchmark (`benchmarks/agent-apps`)

- `npm run setup` checks the prerequisites, creates the starters, and checks the harness against the reference app, in one step.
- Trials run a clean agent: only file and shell tools, and none of the user's MCP servers, skills, or settings.
- Runs record the agent version, the starters' exact package versions, the harness commit, and a hash of the task. Each trial also saves the agent's changes as a patch.
- `npm run publish-run` publishes a run to `published/` with local paths removed. `npm run rescore` rebuilds published trials from their patches and scores them again, and `npm run compare` compares runs side by side.
- `npm run bench -- --resume` finishes an interrupted run; `--config <file>` selects another agent setup.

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
