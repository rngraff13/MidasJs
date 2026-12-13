---
title: CLI reference
summary: Every mds command, generated from the command registry.
---

This page is generated from the `mds` command registry by `npm run docs:reference`. The same information is available from the CLI itself: `mds capabilities` lists every command and `mds describe <command>` explains one.

Grammar: `mds <entity> <operation> [target] [options]`.

## Global options

| Option | Description |
|---|---|
| `--json` | Print a stable JSON envelope instead of text. |
| `--root` | Project root containing tsconfig.json. Defaults to the current directory. |
| `--version` | Print the mds version (use on its own: mds --version). |

With `--json`, every command prints `{ ok, command, result, diagnostics, next }`; failures print `{ ok: false, error: { code, message, details } }` with exit code 2 (70 for internal errors). Actions that leave errors behind, and `verify` when it finds errors, exit with 1.

## General

### mds guide

How to work on this project with mds: a step-by-step workflow, the commands for each step, and a current project summary. Start here.

```bash
mds guide [--refresh]
```

| Option | Description |
|---|---|
| `--refresh` | Re-analyze source even if the index is fresh. Stale indexes are always re-analyzed. |

Output (`--json` result): `{ project: { rootModule, mounted, entities, pages, routes, diagnostics, tests } | null, docs: string, workflow: string[], commands: Record<'learn' | 'understand' | 'create' | 'change' | 'wire' | 'check' | 'test', string[]> }`

Side effects: May write .midas/index.json when the index is missing or stale.

### mds capabilities

List the entity types and operations this CLI supports.

```bash
mds capabilities
```

Output (`--json` result): `{ grammar, entities: Record<entity, operation[]>, commands: Array<{ id, usage, summary }>, globalOptions }`

Side effects: none

### mds describe

Describe one operation: purpose, arguments, options, output, side effects, and related operations.

```bash
mds describe <operation>
```

| Argument | Description |
|---|---|
| `operation` | Operation id, e.g. component.inspect. |

Output (`--json` result): `{ id, usage, summary, arguments, options, output, sideEffects, related }`

Side effects: none

### mds verify

Check TypeScript, templates, and framework architecture rules, for the whole project or one area. Exits non-zero on errors.

```bash
mds verify [--refresh] [--for <value>] [--module <value>] [--changed] [--since <value>]
```

| Option | Description |
|---|---|
| `--refresh` | Re-analyze source even if the index is fresh. Stale indexes are always re-analyzed. |
| `--for <value>` | Only diagnostics about this entity and its files, e.g. component:UserEditor or UserEditor. |
| `--module <value>` | Only diagnostics about this module and everything it declares or registers. |
| `--changed` | Only diagnostics about files changed in git (staged, unstaged, and untracked), the entities they define, and those entities' direct dependents. |
| `--since <value>` | With --changed: compare against this git ref instead of HEAD (implies --changed), e.g. main. |

Output (`--json` result): `{ passed: boolean, errors: number, warnings: number, scope: string, index }`

Side effects: May write .midas/index.json when the index is missing or stale.

## docs

### mds docs list

List the documentation pages (guide and reference) for this version of Midas. Start with 'mds docs show essentials'.

```bash
mds docs list
```

Output (`--json` result): `{ start: string, pages: Array<{ kind: 'guide' | 'reference', topic, title, summary, command }> }`

Side effects: none

### mds docs show

Print a documentation page as Markdown, or one of its sections. 'essentials' covers the syntax and APIs needed to start.

```bash
mds docs show <topic> [--section <value>]
```

| Argument | Description |
|---|---|
| `topic` | Page topic from 'mds docs list', e.g. essentials, routing, template-syntax. |

| Option | Description |
|---|---|
| `--section <value>` | Show only this section: its anchor (route-parameters) or words from its heading. |

Output (`--json` result): `{ kind, topic, title, summary, section: string | null, sections: Array<{ heading, anchor }>, markdown }`

Side effects: none

### mds docs search

Find documentation sections that contain every word of a query, e.g. mds docs search "route parameter".

```bash
mds docs search <query>
```

| Argument | Description |
|---|---|
| `query` | Words to look for; quote several words. |

Output (`--json` result): `{ query, hits: Array<{ topic, title, heading, snippet, command }> }`

Side effects: none

## project

### mds project create

Create a new Midas project from a template, including AGENTS.md so coding agents know to use mds.

```bash
mds project create <name> [--template <value>] [--dir <value>] [--minimal] [--dry-run]
```

| Argument | Description |
|---|---|
| `name` | Package name, lowercase with hyphens, e.g. 'my-app'. Also the directory name unless --dir is given. |

| Option | Description |
|---|---|
| `--template <value>` | Template: 'app' (A single-page application: routed Pages, a Service, and a test.); 'site' (A static, SEO-friendly site: Pages rendered to HTML at build time, head() metadata, a sitemap, and a test.) Default 'app'. |
| `--dir <value>` | Directory to create, relative to the current directory. Defaults to the name. |
| `--minimal` | Start bare: a root Component, a home page, and a not-found page; no example Service, test, or About page. |
| `--dry-run` | List the files that would be created without writing anything. |

Output (`--json` result): `{ name, template, minimal, directory, dryRun, files: string[], next: string[] }`

Side effects: Creates a new directory with the project's files. Never writes into a non-empty directory. Does not install dependencies.

## component

### mds component inspect

Summarize a Component (or Page): module, view (own or inherited), inputs, outputs, dependencies, Behaviors, composition, routes, and diagnostics.

```bash
mds component inspect <name> [--refresh]
```

| Argument | Description |
|---|---|
| `name` | Component class name; the 'Component' suffix is optional. |

| Option | Description |
|---|---|
| `--refresh` | Re-analyze source even if the index is fresh. Stale indexes are always re-analyzed. |

Output (`--json` result): `{ component: ComponentEntity, usedBy: EntityId[], index }`

Side effects: May write .midas/index.json when the index is missing or stale.

### mds component list

List every component with its source location.

```bash
mds component list [--refresh]
```

| Option | Description |
|---|---|
| `--refresh` | Re-analyze source even if the index is fresh. Stale indexes are always re-analyzed. |

Output (`--json` result): `{ components: Array<{ id, name, source, module? }>, index }`

Side effects: May write .midas/index.json when the index is missing or stale.

### mds component create

Create a Component (class and view) and declare it in a module.

```bash
mds component create <name> [--module <value>] [--dir <value>] [--selector <value>] [--extends <value>] [--view] [--export] [--dry-run]
```

| Argument | Description |
|---|---|
| `name` | PascalCase name; the 'Component' suffix is optional. |

| Option | Description |
|---|---|
| `--module <value>` | The module that declares or registers the entity (required). |
| `--dir <value>` | Directory for new files, relative to the project root. Defaults to the module's directory. |
| `--selector <value>` | Element name; defaults to the kebab-case name (must contain a hyphen). |
| `--extends <value>` | Extend this Abstract Component; its abstract members are stubbed, and its view is inherited unless --view is given. |
| `--view` | With --extends: create an own view instead of inheriting the base's. |
| `--export` | Also add the entity to the module's exports. |
| `--dry-run` | Show the planned changes as a diff without writing anything. |

Output (`--json` result): `{ summary, dryRun, changes: Array<{ file, kind: 'create' | 'modify' | 'delete', descriptions }>, diff?: string, verification?: { errors, warnings } }`

Side effects: Writes source files (never overwrites existing files), then re-analyzes and writes .midas/index.json. With --dry-run, writes nothing.

### mds component references

List every place that uses a Component, with file and line: views, routes, registrations, imports, injections, tests, and other code.

```bash
mds component references <name>
```

| Argument | Description |
|---|---|
| `name` | Component class name; the kind suffix is optional. |

Output (`--json` result): `{ entity, references: Array<{ kind: 'import' | 'registration' | 'injection' | 'view' | 'route' | 'extends' | 'test' | 'code', file, line, column, text }>, counts: Record<kind, number> }`

Side effects: None, unless the index is missing or stale (then writes .midas/index.json).

### mds component remove

Remove a Component: unregister it and delete its files. Refuses while it is still used, listing each use.

```bash
mds component remove <name> [--dry-run]
```

| Argument | Description |
|---|---|
| `name` | Component class name; the kind suffix is optional. |

| Option | Description |
|---|---|
| `--dry-run` | Show the planned changes as a diff without writing anything. |

Output (`--json` result): `{ summary, dryRun, changes: Array<{ file, kind: 'create' | 'modify' | 'delete', descriptions }>, diff?: string, verification?: { errors, warnings } }`

Side effects: Unregisters the entity from modules and component services, deletes its source, view, styles, and colocated .spec.ts file, then re-analyzes and writes the index. Refuses (ENTITY_IN_USE) while anything else uses it. With --dry-run, writes nothing.

### mds component rename

Rename a Component everywhere: class, references, files, and view usages.

```bash
mds component rename <name> <new-name> [--selector <value>] [--dry-run]
```

| Argument | Description |
|---|---|
| `name` | Current Component class name; the kind suffix is optional. |
| `new-name` | New PascalCase class name, including any kind suffix (e.g. TaskItemComponent). |

| Option | Description |
|---|---|
| `--selector <value>` | New selector. Default: follows the new name when the old selector followed the old name; otherwise unchanged. |
| `--dry-run` | Show the planned changes as a diff without writing anything. |

Output (`--json` result): `{ summary, dryRun, changes: Array<{ file, kind: 'create' | 'modify' | 'delete', descriptions }>, diff?: string, verification?: { errors, warnings } }`

Side effects: Renames the class and every reference (TypeScript language service), moves files named after it and updates their imports, and updates selectors, pipe names, or partial elements in views; then re-analyzes and writes the index. With --dry-run, writes nothing.

## page

### mds page inspect

Summarize a Page: its routes and how each is rendered (static or SPA), head(), static paths(), islands, and everything component inspect shows.

```bash
mds page inspect <name> [--refresh]
```

| Argument | Description |
|---|---|
| `name` | Page class name; the 'Page' suffix is optional. |

| Option | Description |
|---|---|
| `--refresh` | Re-analyze source even if the index is fresh. Stale indexes are always re-analyzed. |

Output (`--json` result): `{ page: ComponentEntity, routes: RouteRow[], usedBy: EntityId[], index }`

Side effects: May write .midas/index.json when the index is missing or stale.

### mds page list

List every Page with its routes, render modes, and whether it implements head().

```bash
mds page list [--refresh]
```

| Option | Description |
|---|---|
| `--refresh` | Re-analyze source even if the index is fresh. Stale indexes are always re-analyzed. |

Output (`--json` result): `{ pages: Array<{ id, name, source, module, routes: Array<{ path, render }>, head, staticPaths, islands }>, index }`

Side effects: May write .midas/index.json when the index is missing or stale.

### mds page create

Create a Page (class with head() and a view), declare it in a module, and optionally route to it.

```bash
mds page create <name> [--module <value>] [--dir <value>] [--route <value>] [--static] [--extends <value>] [--view] [--dry-run]
```

| Argument | Description |
|---|---|
| `name` | PascalCase name; the 'Page' suffix is optional. |

| Option | Description |
|---|---|
| `--module <value>` | The module that declares or registers the entity (required). |
| `--dir <value>` | Directory for new files, relative to the project root. Defaults to the module's directory. |
| `--route <value>` | Add a route with this path to the module's router. |
| `--static` | With --route: render the route as static HTML at build time. |
| `--extends <value>` | Extend this Abstract Component; its abstract members are stubbed, and its view is inherited unless --view is given. |
| `--view` | With --extends: create an own view instead of inheriting the base's. |
| `--dry-run` | Show the planned changes as a diff without writing anything. |

Output (`--json` result): `{ summary, dryRun, changes: Array<{ file, kind: 'create' | 'modify' | 'delete', descriptions }>, diff?: string, verification?: { errors, warnings } }`

Side effects: Writes source files (never overwrites existing files), then re-analyzes and writes .midas/index.json. With --dry-run, writes nothing.

### mds page references

List every place that uses a Page, with file and line: views, routes, registrations, imports, injections, tests, and other code.

```bash
mds page references <name>
```

| Argument | Description |
|---|---|
| `name` | Page class name; the kind suffix is optional. |

Output (`--json` result): `{ entity, references: Array<{ kind: 'import' | 'registration' | 'injection' | 'view' | 'route' | 'extends' | 'test' | 'code', file, line, column, text }>, counts: Record<kind, number> }`

Side effects: None, unless the index is missing or stale (then writes .midas/index.json).

### mds page remove

Remove a Page: unregister it and delete its files. Refuses while it is still used, listing each use.

```bash
mds page remove <name> [--dry-run]
```

| Argument | Description |
|---|---|
| `name` | Page class name; the kind suffix is optional. |

| Option | Description |
|---|---|
| `--dry-run` | Show the planned changes as a diff without writing anything. |

Output (`--json` result): `{ summary, dryRun, changes: Array<{ file, kind: 'create' | 'modify' | 'delete', descriptions }>, diff?: string, verification?: { errors, warnings } }`

Side effects: Unregisters the entity from modules and component services, deletes its source, view, styles, and colocated .spec.ts file, then re-analyzes and writes the index. Refuses (ENTITY_IN_USE) while anything else uses it. With --dry-run, writes nothing.

### mds page rename

Rename a Page everywhere: class, references, files, and view usages.

```bash
mds page rename <name> <new-name> [--dry-run]
```

| Argument | Description |
|---|---|
| `name` | Current Page class name; the kind suffix is optional. |
| `new-name` | New PascalCase class name, including any kind suffix (e.g. TaskItemComponent). |

| Option | Description |
|---|---|
| `--dry-run` | Show the planned changes as a diff without writing anything. |

Output (`--json` result): `{ summary, dryRun, changes: Array<{ file, kind: 'create' | 'modify' | 'delete', descriptions }>, diff?: string, verification?: { errors, warnings } }`

Side effects: Renames the class and every reference (TypeScript language service), moves files named after it and updates their imports, and updates selectors, pipe names, or partial elements in views; then re-analyzes and writes the index. With --dry-run, writes nothing.

## abstract-component

### mds abstract-component inspect

Summarize an Abstract Component: default view, members, abstract members, dependencies, and subclasses.

```bash
mds abstract-component inspect <name> [--refresh]
```

| Argument | Description |
|---|---|
| `name` | Abstract Component class name; the 'Component' suffix is optional. |

| Option | Description |
|---|---|
| `--refresh` | Re-analyze source even if the index is fresh. Stale indexes are always re-analyzed. |

Output (`--json` result): `{ abstractComponent: AbstractComponentEntity, subclasses: EntityId[], index }`

Side effects: May write .midas/index.json when the index is missing or stale.

### mds abstract-component list

List every abstract-component with its source location.

```bash
mds abstract-component list [--refresh]
```

| Option | Description |
|---|---|
| `--refresh` | Re-analyze source even if the index is fresh. Stale indexes are always re-analyzed. |

Output (`--json` result): `{ abstractComponents: Array<{ id, name, source, module? }>, index }`

Side effects: May write .midas/index.json when the index is missing or stale.

### mds abstract-component create

Create an Abstract Component (an abstract class with an optional default view) for Components to extend.

```bash
mds abstract-component create <name> [--dir <value>] [--module <value>] [--no-view] [--dry-run]
```

| Argument | Description |
|---|---|
| `name` | PascalCase class name, e.g. 'EntityEditorBase'. |

| Option | Description |
|---|---|
| `--dir <value>` | Directory for new files, relative to the project root. Defaults to the module's directory. |
| `--module <value>` | Put the files in this module's directory (the entity is not registered). |
| `--no-view` | Do not create a view. |
| `--dry-run` | Show the planned changes as a diff without writing anything. |

Output (`--json` result): `{ summary, dryRun, changes: Array<{ file, kind: 'create' | 'modify' | 'delete', descriptions }>, diff?: string, verification?: { errors, warnings } }`

Side effects: Writes source files (never overwrites existing files), then re-analyzes and writes .midas/index.json. With --dry-run, writes nothing.

### mds abstract-component references

List every place that uses a Abstract Component, with file and line: views, routes, registrations, imports, injections, tests, and other code.

```bash
mds abstract-component references <name>
```

| Argument | Description |
|---|---|
| `name` | Abstract Component class name; the kind suffix is optional. |

Output (`--json` result): `{ entity, references: Array<{ kind: 'import' | 'registration' | 'injection' | 'view' | 'route' | 'extends' | 'test' | 'code', file, line, column, text }>, counts: Record<kind, number> }`

Side effects: None, unless the index is missing or stale (then writes .midas/index.json).

### mds abstract-component remove

Remove a Abstract Component: unregister it and delete its files. Refuses while it is still used, listing each use.

```bash
mds abstract-component remove <name> [--dry-run]
```

| Argument | Description |
|---|---|
| `name` | Abstract Component class name; the kind suffix is optional. |

| Option | Description |
|---|---|
| `--dry-run` | Show the planned changes as a diff without writing anything. |

Output (`--json` result): `{ summary, dryRun, changes: Array<{ file, kind: 'create' | 'modify' | 'delete', descriptions }>, diff?: string, verification?: { errors, warnings } }`

Side effects: Unregisters the entity from modules and component services, deletes its source, view, styles, and colocated .spec.ts file, then re-analyzes and writes the index. Refuses (ENTITY_IN_USE) while anything else uses it. With --dry-run, writes nothing.

### mds abstract-component rename

Rename a Abstract Component everywhere: class, references, files, and view usages.

```bash
mds abstract-component rename <name> <new-name> [--dry-run]
```

| Argument | Description |
|---|---|
| `name` | Current Abstract Component class name; the kind suffix is optional. |
| `new-name` | New PascalCase class name, including any kind suffix (e.g. TaskItemComponent). |

| Option | Description |
|---|---|
| `--dry-run` | Show the planned changes as a diff without writing anything. |

Output (`--json` result): `{ summary, dryRun, changes: Array<{ file, kind: 'create' | 'modify' | 'delete', descriptions }>, diff?: string, verification?: { errors, warnings } }`

Side effects: Renames the class and every reference (TypeScript language service), moves files named after it and updates their imports, and updates selectors, pipe names, or partial elements in views; then re-analyzes and writes the index. With --dry-run, writes nothing.

## behavior

### mds behavior inspect

Summarize a Behavior: module, view, dependencies, owning Components, and components used in its view.

```bash
mds behavior inspect <name> [--refresh]
```

| Argument | Description |
|---|---|
| `name` | Behavior class name; the 'Behavior' suffix is optional. |

| Option | Description |
|---|---|
| `--refresh` | Re-analyze source even if the index is fresh. Stale indexes are always re-analyzed. |

Output (`--json` result): `{ behavior: BehaviorEntity, index }`

Side effects: May write .midas/index.json when the index is missing or stale.

### mds behavior list

List every behavior with its source location.

```bash
mds behavior list [--refresh]
```

| Option | Description |
|---|---|
| `--refresh` | Re-analyze source even if the index is fresh. Stale indexes are always re-analyzed. |

Output (`--json` result): `{ behaviors: Array<{ id, name, source, module? }>, index }`

Side effects: May write .midas/index.json when the index is missing or stale.

### mds behavior create

Create a Behavior (class and view) and declare it in a module.

```bash
mds behavior create <name> [--module <value>] [--dir <value>] [--no-view] [--dry-run]
```

| Argument | Description |
|---|---|
| `name` | PascalCase name; the 'Behavior' suffix is optional. |

| Option | Description |
|---|---|
| `--module <value>` | The module that declares or registers the entity (required). |
| `--dir <value>` | Directory for new files, relative to the project root. Defaults to the module's directory. |
| `--no-view` | Do not create a view. |
| `--dry-run` | Show the planned changes as a diff without writing anything. |

Output (`--json` result): `{ summary, dryRun, changes: Array<{ file, kind: 'create' | 'modify' | 'delete', descriptions }>, diff?: string, verification?: { errors, warnings } }`

Side effects: Writes source files (never overwrites existing files), then re-analyzes and writes .midas/index.json. With --dry-run, writes nothing.

### mds behavior references

List every place that uses a Behavior, with file and line: views, routes, registrations, imports, injections, tests, and other code.

```bash
mds behavior references <name>
```

| Argument | Description |
|---|---|
| `name` | Behavior class name; the kind suffix is optional. |

Output (`--json` result): `{ entity, references: Array<{ kind: 'import' | 'registration' | 'injection' | 'view' | 'route' | 'extends' | 'test' | 'code', file, line, column, text }>, counts: Record<kind, number> }`

Side effects: None, unless the index is missing or stale (then writes .midas/index.json).

### mds behavior remove

Remove a Behavior: unregister it and delete its files. Refuses while it is still used, listing each use.

```bash
mds behavior remove <name> [--dry-run]
```

| Argument | Description |
|---|---|
| `name` | Behavior class name; the kind suffix is optional. |

| Option | Description |
|---|---|
| `--dry-run` | Show the planned changes as a diff without writing anything. |

Output (`--json` result): `{ summary, dryRun, changes: Array<{ file, kind: 'create' | 'modify' | 'delete', descriptions }>, diff?: string, verification?: { errors, warnings } }`

Side effects: Unregisters the entity from modules and component services, deletes its source, view, styles, and colocated .spec.ts file, then re-analyzes and writes the index. Refuses (ENTITY_IN_USE) while anything else uses it. With --dry-run, writes nothing.

### mds behavior rename

Rename a Behavior everywhere: class, references, files, and view usages.

```bash
mds behavior rename <name> <new-name> [--dry-run]
```

| Argument | Description |
|---|---|
| `name` | Current Behavior class name; the kind suffix is optional. |
| `new-name` | New PascalCase class name, including any kind suffix (e.g. TaskItemComponent). |

| Option | Description |
|---|---|
| `--dry-run` | Show the planned changes as a diff without writing anything. |

Output (`--json` result): `{ summary, dryRun, changes: Array<{ file, kind: 'create' | 'modify' | 'delete', descriptions }>, diff?: string, verification?: { errors, warnings } }`

Side effects: Renames the class and every reference (TypeScript language service), moves files named after it and updates their imports, and updates selectors, pipe names, or partial elements in views; then re-analyzes and writes the index. With --dry-run, writes nothing.

## partial

### mds partial inspect

Summarize a Partial View: registering module, element name, inputs, and where it is used.

```bash
mds partial inspect <name> [--refresh]
```

| Argument | Description |
|---|---|
| `name` | Partial name: 'user-card', 'partial-user-card', or 'user-card.partial.html'. |

| Option | Description |
|---|---|
| `--refresh` | Re-analyze source even if the index is fresh. Stale indexes are always re-analyzed. |

Output (`--json` result): `{ partial: PartialEntity, usedBy: EntityId[], index }`

Side effects: May write .midas/index.json when the index is missing or stale.

### mds partial list

List every partial with its source location.

```bash
mds partial list [--refresh]
```

| Option | Description |
|---|---|
| `--refresh` | Re-analyze source even if the index is fresh. Stale indexes are always re-analyzed. |

Output (`--json` result): `{ partials: Array<{ id, name, source, module? }>, index }`

Side effects: May write .midas/index.json when the index is missing or stale.

### mds partial create

Create a Partial View file and register it in a module.

```bash
mds partial create <name> [--module <value>] [--dir <value>] [--export] [--dry-run]
```

| Argument | Description |
|---|---|
| `name` | Partial name, kebab-case ('user-card') or PascalCase ('UserCard'). |

| Option | Description |
|---|---|
| `--module <value>` | The module that declares or registers the entity (required). |
| `--dir <value>` | Directory for new files, relative to the project root. Defaults to the module's directory. |
| `--export` | Also add the entity to the module's exports. |
| `--dry-run` | Show the planned changes as a diff without writing anything. |

Output (`--json` result): `{ summary, dryRun, changes: Array<{ file, kind: 'create' | 'modify' | 'delete', descriptions }>, diff?: string, verification?: { errors, warnings } }`

Side effects: Writes source files (never overwrites existing files), then re-analyzes and writes .midas/index.json. With --dry-run, writes nothing.

### mds partial references

List every place that uses a Partial View, with file and line: views, routes, registrations, imports, injections, tests, and other code.

```bash
mds partial references <name>
```

| Argument | Description |
|---|---|
| `name` | Partial name (e.g. user-card). |

Output (`--json` result): `{ entity, references: Array<{ kind: 'import' | 'registration' | 'injection' | 'view' | 'route' | 'extends' | 'test' | 'code', file, line, column, text }>, counts: Record<kind, number> }`

Side effects: None, unless the index is missing or stale (then writes .midas/index.json).

### mds partial remove

Remove a Partial View: unregister it and delete its files. Refuses while it is still used, listing each use.

```bash
mds partial remove <name> [--dry-run]
```

| Argument | Description |
|---|---|
| `name` | Partial name (e.g. user-card). |

| Option | Description |
|---|---|
| `--dry-run` | Show the planned changes as a diff without writing anything. |

Output (`--json` result): `{ summary, dryRun, changes: Array<{ file, kind: 'create' | 'modify' | 'delete', descriptions }>, diff?: string, verification?: { errors, warnings } }`

Side effects: Unregisters the entity from modules and component services, deletes its source, view, styles, and colocated .spec.ts file, then re-analyzes and writes the index. Refuses (ENTITY_IN_USE) while anything else uses it. With --dry-run, writes nothing.

### mds partial rename

Rename a Partial View everywhere: class, references, files, and view usages.

```bash
mds partial rename <name> <new-name> [--dry-run]
```

| Argument | Description |
|---|---|
| `name` | Current partial name. |
| `new-name` | New kebab-case partial name. |

| Option | Description |
|---|---|
| `--dry-run` | Show the planned changes as a diff without writing anything. |

Output (`--json` result): `{ summary, dryRun, changes: Array<{ file, kind: 'create' | 'modify' | 'delete', descriptions }>, diff?: string, verification?: { errors, warnings } }`

Side effects: Renames the class and every reference (TypeScript language service), moves files named after it and updates their imports, and updates selectors, pipe names, or partial elements in views; then re-analyzes and writes the index. With --dry-run, writes nothing.

## module

### mds module inspect

Summarize a Module: declared components, Behaviors, partials, services, imports, exports, and importers.

```bash
mds module inspect <name> [--refresh]
```

| Argument | Description |
|---|---|
| `name` | Module class name; the 'Module' suffix is optional. |

| Option | Description |
|---|---|
| `--refresh` | Re-analyze source even if the index is fresh. Stale indexes are always re-analyzed. |

Output (`--json` result): `{ module: ModuleEntity, importedBy: EntityId[], index }`

Side effects: May write .midas/index.json when the index is missing or stale.

### mds module list

List every module with its source location.

```bash
mds module list [--refresh]
```

| Option | Description |
|---|---|
| `--refresh` | Re-analyze source even if the index is fresh. Stale indexes are always re-analyzed. |

Output (`--json` result): `{ modules: Array<{ id, name, source, module? }>, index }`

Side effects: May write .midas/index.json when the index is missing or stale.

### mds module create

Create a module: in its own directory, either imported by another module or lazily loaded at a route (with its own router).

```bash
mds module create <name> [--dir <value>] [--imported-by <value>] [--route <value>] [--router <value>] [--static] [--dry-run]
```

| Argument | Description |
|---|---|
| `name` | PascalCase name; the 'Module' suffix is optional. |

| Option | Description |
|---|---|
| `--dir <value>` | Directory for the module, relative to the project root. Defaults to a new directory beside the root module. |
| `--imported-by <value>` | Import the new module into this module. |
| `--route <value>` | Load the new module lazily at this path: creates its router and adds the lazy route. |
| `--router <value>` | With --route: the router to add the lazy route to (default: the root router). |
| `--static` | With --route: render the module's routes statically. |
| `--dry-run` | Show the planned changes as a diff without writing anything. |

Output (`--json` result): `{ summary, dryRun, changes: Array<{ file, kind: 'create' | 'modify' | 'delete', descriptions }>, diff?: string, verification?: { errors, warnings } }`

Side effects: Writes source files (never overwrites existing files), then re-analyzes and writes .midas/index.json. With --dry-run, writes nothing.

### mds module include-component

Register an existing component with a module: adds the import and the 'components' entry.

```bash
mds module include-component <module> <component> [--export] [--dry-run]
```

| Argument | Description |
|---|---|
| `module` | Module class name; the 'Module' suffix is optional. |
| `component` | Component class name; the suffix is optional. |

| Option | Description |
|---|---|
| `--export` | Also add the entity to the module's exports. |
| `--dry-run` | Show the planned changes as a diff without writing anything. |

Output (`--json` result): `{ summary, dryRun, changes: Array<{ file, kind: 'create' | 'modify' | 'delete', descriptions }>, diff?: string, verification?: { errors, warnings } }`

Side effects: Writes source files (never overwrites existing files), then re-analyzes and writes .midas/index.json. With --dry-run, writes nothing.

### mds module include-service

Register an existing service with a module: adds the import and the 'services' entry.

```bash
mds module include-service <module> <service> [--dry-run]
```

| Argument | Description |
|---|---|
| `module` | Module class name; the 'Module' suffix is optional. |
| `service` | Service class name; the suffix is optional. |

| Option | Description |
|---|---|
| `--dry-run` | Show the planned changes as a diff without writing anything. |

Output (`--json` result): `{ summary, dryRun, changes: Array<{ file, kind: 'create' | 'modify' | 'delete', descriptions }>, diff?: string, verification?: { errors, warnings } }`

Side effects: Writes source files (never overwrites existing files), then re-analyzes and writes .midas/index.json. With --dry-run, writes nothing.

### mds module include-pipe

Register an existing pipe with a module: adds the import and the 'pipes' entry.

```bash
mds module include-pipe <module> <pipe> [--export] [--dry-run]
```

| Argument | Description |
|---|---|
| `module` | Module class name; the 'Module' suffix is optional. |
| `pipe` | Pipe class name; the suffix is optional. |

| Option | Description |
|---|---|
| `--export` | Also add the entity to the module's exports. |
| `--dry-run` | Show the planned changes as a diff without writing anything. |

Output (`--json` result): `{ summary, dryRun, changes: Array<{ file, kind: 'create' | 'modify' | 'delete', descriptions }>, diff?: string, verification?: { errors, warnings } }`

Side effects: Writes source files (never overwrites existing files), then re-analyzes and writes .midas/index.json. With --dry-run, writes nothing.

### mds module include-behavior

Register an existing behavior with a module: adds the import and the 'behaviors' entry.

```bash
mds module include-behavior <module> <behavior> [--export] [--dry-run]
```

| Argument | Description |
|---|---|
| `module` | Module class name; the 'Module' suffix is optional. |
| `behavior` | Behavior class name; the suffix is optional. |

| Option | Description |
|---|---|
| `--export` | Also add the entity to the module's exports. |
| `--dry-run` | Show the planned changes as a diff without writing anything. |

Output (`--json` result): `{ summary, dryRun, changes: Array<{ file, kind: 'create' | 'modify' | 'delete', descriptions }>, diff?: string, verification?: { errors, warnings } }`

Side effects: Writes source files (never overwrites existing files), then re-analyzes and writes .midas/index.json. With --dry-run, writes nothing.

### mds module include-partial

Register an existing Partial View file with a module.

```bash
mds module include-partial <module> <file> [--export] [--dry-run]
```

| Argument | Description |
|---|---|
| `module` | Module class name; the 'Module' suffix is optional. |
| `file` | The partial file, relative to the project root, e.g. src/shared/user-card.partial.html. |

| Option | Description |
|---|---|
| `--export` | Also add the entity to the module's exports. |
| `--dry-run` | Show the planned changes as a diff without writing anything. |

Output (`--json` result): `{ summary, dryRun, changes: Array<{ file, kind: 'create' | 'modify' | 'delete', descriptions }>, diff?: string, verification?: { errors, warnings } }`

Side effects: Writes source files (never overwrites existing files), then re-analyzes and writes .midas/index.json. With --dry-run, writes nothing.

### mds module import

Import one module into another, so the importer's views can use what it exports.

```bash
mds module import <module> <imported> [--dry-run]
```

| Argument | Description |
|---|---|
| `module` | The importing module. |
| `imported` | The module to import. |

| Option | Description |
|---|---|
| `--dry-run` | Show the planned changes as a diff without writing anything. |

Output (`--json` result): `{ summary, dryRun, changes: Array<{ file, kind: 'create' | 'modify' | 'delete', descriptions }>, diff?: string, verification?: { errors, warnings } }`

Side effects: Writes source files (never overwrites existing files), then re-analyzes and writes .midas/index.json. With --dry-run, writes nothing.

### mds module export

Export a component or pipe a module declares, a partial it registers, or a module it imports.

```bash
mds module export <module> <entity> [--dry-run]
```

| Argument | Description |
|---|---|
| `module` | The exporting module. |
| `entity` | Component, Pipe, imported module, or partial name (e.g. 'user-card'). |

| Option | Description |
|---|---|
| `--dry-run` | Show the planned changes as a diff without writing anything. |

Output (`--json` result): `{ summary, dryRun, changes: Array<{ file, kind: 'create' | 'modify' | 'delete', descriptions }>, diff?: string, verification?: { errors, warnings } }`

Side effects: Writes source files (never overwrites existing files), then re-analyzes and writes .midas/index.json. With --dry-run, writes nothing.

### mds module references

List every place that uses a Module, with file and line: views, routes, registrations, imports, injections, tests, and other code.

```bash
mds module references <name>
```

| Argument | Description |
|---|---|
| `name` | Module class name; the kind suffix is optional. |

Output (`--json` result): `{ entity, references: Array<{ kind: 'import' | 'registration' | 'injection' | 'view' | 'route' | 'extends' | 'test' | 'code', file, line, column, text }>, counts: Record<kind, number> }`

Side effects: None, unless the index is missing or stale (then writes .midas/index.json).

### mds module rename

Rename a Module everywhere: class, references, files, and view usages.

```bash
mds module rename <name> <new-name> [--dry-run]
```

| Argument | Description |
|---|---|
| `name` | Current Module class name; the kind suffix is optional. |
| `new-name` | New PascalCase class name, including any kind suffix (e.g. TaskItemComponent). |

| Option | Description |
|---|---|
| `--dry-run` | Show the planned changes as a diff without writing anything. |

Output (`--json` result): `{ summary, dryRun, changes: Array<{ file, kind: 'create' | 'modify' | 'delete', descriptions }>, diff?: string, verification?: { errors, warnings } }`

Side effects: Renames the class and every reference (TypeScript language service), moves files named after it and updates their imports, and updates selectors, pipe names, or partial elements in views; then re-analyzes and writes the index. With --dry-run, writes nothing.

## service

### mds service inspect

Summarize a Service: where it is provided, its dependencies, and who injects it.

```bash
mds service inspect <name> [--refresh]
```

| Argument | Description |
|---|---|
| `name` | Service class name; the 'Service' suffix is optional. |

| Option | Description |
|---|---|
| `--refresh` | Re-analyze source even if the index is fresh. Stale indexes are always re-analyzed. |

Output (`--json` result): `{ service: ServiceEntity, injectedBy: EntityId[], index }`

Side effects: May write .midas/index.json when the index is missing or stale.

### mds service list

List every service with its source location.

```bash
mds service list [--refresh]
```

| Option | Description |
|---|---|
| `--refresh` | Re-analyze source even if the index is fresh. Stale indexes are always re-analyzed. |

Output (`--json` result): `{ services: Array<{ id, name, source, module? }>, index }`

Side effects: May write .midas/index.json when the index is missing or stale.

### mds service create

Create a Service and register it in a module.

```bash
mds service create <name> [--module <value>] [--dir <value>] [--dry-run]
```

| Argument | Description |
|---|---|
| `name` | PascalCase name; the 'Service' suffix is optional. |

| Option | Description |
|---|---|
| `--module <value>` | The module that declares or registers the entity (required). |
| `--dir <value>` | Directory for new files, relative to the project root. Defaults to the module's directory. |
| `--dry-run` | Show the planned changes as a diff without writing anything. |

Output (`--json` result): `{ summary, dryRun, changes: Array<{ file, kind: 'create' | 'modify' | 'delete', descriptions }>, diff?: string, verification?: { errors, warnings } }`

Side effects: Writes source files (never overwrites existing files), then re-analyzes and writes .midas/index.json. With --dry-run, writes nothing.

### mds service references

List every place that uses a Service, with file and line: views, routes, registrations, imports, injections, tests, and other code.

```bash
mds service references <name>
```

| Argument | Description |
|---|---|
| `name` | Service class name; the kind suffix is optional. |

Output (`--json` result): `{ entity, references: Array<{ kind: 'import' | 'registration' | 'injection' | 'view' | 'route' | 'extends' | 'test' | 'code', file, line, column, text }>, counts: Record<kind, number> }`

Side effects: None, unless the index is missing or stale (then writes .midas/index.json).

### mds service remove

Remove a Service: unregister it and delete its files. Refuses while it is still used, listing each use.

```bash
mds service remove <name> [--dry-run]
```

| Argument | Description |
|---|---|
| `name` | Service class name; the kind suffix is optional. |

| Option | Description |
|---|---|
| `--dry-run` | Show the planned changes as a diff without writing anything. |

Output (`--json` result): `{ summary, dryRun, changes: Array<{ file, kind: 'create' | 'modify' | 'delete', descriptions }>, diff?: string, verification?: { errors, warnings } }`

Side effects: Unregisters the entity from modules and component services, deletes its source, view, styles, and colocated .spec.ts file, then re-analyzes and writes the index. Refuses (ENTITY_IN_USE) while anything else uses it. With --dry-run, writes nothing.

### mds service rename

Rename a Service everywhere: class, references, files, and view usages.

```bash
mds service rename <name> <new-name> [--dry-run]
```

| Argument | Description |
|---|---|
| `name` | Current Service class name; the kind suffix is optional. |
| `new-name` | New PascalCase class name, including any kind suffix (e.g. TaskItemComponent). |

| Option | Description |
|---|---|
| `--dry-run` | Show the planned changes as a diff without writing anything. |

Output (`--json` result): `{ summary, dryRun, changes: Array<{ file, kind: 'create' | 'modify' | 'delete', descriptions }>, diff?: string, verification?: { errors, warnings } }`

Side effects: Renames the class and every reference (TypeScript language service), moves files named after it and updates their imports, and updates selectors, pipe names, or partial elements in views; then re-analyzes and writes the index. With --dry-run, writes nothing.

## router

### mds router inspect

Summarize a Router: owning module, where it is mounted, and its route tree.

```bash
mds router inspect <name> [--refresh]
```

| Argument | Description |
|---|---|
| `name` | Router class name; the 'Router' suffix is optional. |

| Option | Description |
|---|---|
| `--refresh` | Re-analyze source even if the index is fresh. Stale indexes are always re-analyzed. |

Output (`--json` result): `{ router: RouterEntity, index }`

Side effects: May write .midas/index.json when the index is missing or stale.

### mds router list

List every router with its source location.

```bash
mds router list [--refresh]
```

| Option | Description |
|---|---|
| `--refresh` | Re-analyze source even if the index is fresh. Stale indexes are always re-analyzed. |

Output (`--json` result): `{ routers: Array<{ id, name, source, module? }>, index }`

Side effects: May write .midas/index.json when the index is missing or stale.

### mds router create

Create a Router with an empty route table and set it as the module's router.

```bash
mds router create <name> [--module <value>] [--dir <value>] [--dry-run]
```

| Argument | Description |
|---|---|
| `name` | PascalCase name; the 'Router' suffix is optional. |

| Option | Description |
|---|---|
| `--module <value>` | The module that declares or registers the entity (required). |
| `--dir <value>` | Directory for new files, relative to the project root. Defaults to the module's directory. |
| `--dry-run` | Show the planned changes as a diff without writing anything. |

Output (`--json` result): `{ summary, dryRun, changes: Array<{ file, kind: 'create' | 'modify' | 'delete', descriptions }>, diff?: string, verification?: { errors, warnings } }`

Side effects: Writes source files (never overwrites existing files), then re-analyzes and writes .midas/index.json. With --dry-run, writes nothing.

### mds router references

List every place that uses a Router, with file and line: views, routes, registrations, imports, injections, tests, and other code.

```bash
mds router references <name>
```

| Argument | Description |
|---|---|
| `name` | Router class name; the kind suffix is optional. |

Output (`--json` result): `{ entity, references: Array<{ kind: 'import' | 'registration' | 'injection' | 'view' | 'route' | 'extends' | 'test' | 'code', file, line, column, text }>, counts: Record<kind, number> }`

Side effects: None, unless the index is missing or stale (then writes .midas/index.json).

### mds router rename

Rename a Router everywhere: class, references, files, and view usages.

```bash
mds router rename <name> <new-name> [--dry-run]
```

| Argument | Description |
|---|---|
| `name` | Current Router class name; the kind suffix is optional. |
| `new-name` | New PascalCase class name, including any kind suffix (e.g. TaskItemComponent). |

| Option | Description |
|---|---|
| `--dry-run` | Show the planned changes as a diff without writing anything. |

Output (`--json` result): `{ summary, dryRun, changes: Array<{ file, kind: 'create' | 'modify' | 'delete', descriptions }>, diff?: string, verification?: { errors, warnings } }`

Side effects: Renames the class and every reference (TypeScript language service), moves files named after it and updates their imports, and updates selectors, pipe names, or partial elements in views; then re-analyzes and writes the index. With --dry-run, writes nothing.

## guard

### mds guard inspect

Summarize a Guard: dependencies and the routes it protects.

```bash
mds guard inspect <name> [--refresh]
```

| Argument | Description |
|---|---|
| `name` | Guard class name; the 'Guard' suffix is optional. |

| Option | Description |
|---|---|
| `--refresh` | Re-analyze source even if the index is fresh. Stale indexes are always re-analyzed. |

Output (`--json` result): `{ guard: GuardEntity, index }`

Side effects: May write .midas/index.json when the index is missing or stale.

### mds guard list

List every guard with its source location.

```bash
mds guard list [--refresh]
```

| Option | Description |
|---|---|
| `--refresh` | Re-analyze source even if the index is fresh. Stale indexes are always re-analyzed. |

Output (`--json` result): `{ guards: Array<{ id, name, source, module? }>, index }`

Side effects: May write .midas/index.json when the index is missing or stale.

### mds guard create

Create a Guard implementing canActivate(). Guards are not registered; put one on a route with 'mds route guard'.

```bash
mds guard create <name> [--dir <value>] [--module <value>] [--dry-run]
```

| Argument | Description |
|---|---|
| `name` | PascalCase name; the 'Guard' suffix is optional. |

| Option | Description |
|---|---|
| `--dir <value>` | Directory for new files, relative to the project root. Defaults to the module's directory. |
| `--module <value>` | Put the files in this module's directory (the entity is not registered). |
| `--dry-run` | Show the planned changes as a diff without writing anything. |

Output (`--json` result): `{ summary, dryRun, changes: Array<{ file, kind: 'create' | 'modify' | 'delete', descriptions }>, diff?: string, verification?: { errors, warnings } }`

Side effects: Writes source files (never overwrites existing files), then re-analyzes and writes .midas/index.json. With --dry-run, writes nothing.

### mds guard references

List every place that uses a Guard, with file and line: views, routes, registrations, imports, injections, tests, and other code.

```bash
mds guard references <name>
```

| Argument | Description |
|---|---|
| `name` | Guard class name; the kind suffix is optional. |

Output (`--json` result): `{ entity, references: Array<{ kind: 'import' | 'registration' | 'injection' | 'view' | 'route' | 'extends' | 'test' | 'code', file, line, column, text }>, counts: Record<kind, number> }`

Side effects: None, unless the index is missing or stale (then writes .midas/index.json).

### mds guard remove

Remove a Guard: unregister it and delete its files. Refuses while it is still used, listing each use.

```bash
mds guard remove <name> [--dry-run]
```

| Argument | Description |
|---|---|
| `name` | Guard class name; the kind suffix is optional. |

| Option | Description |
|---|---|
| `--dry-run` | Show the planned changes as a diff without writing anything. |

Output (`--json` result): `{ summary, dryRun, changes: Array<{ file, kind: 'create' | 'modify' | 'delete', descriptions }>, diff?: string, verification?: { errors, warnings } }`

Side effects: Unregisters the entity from modules and component services, deletes its source, view, styles, and colocated .spec.ts file, then re-analyzes and writes the index. Refuses (ENTITY_IN_USE) while anything else uses it. With --dry-run, writes nothing.

### mds guard rename

Rename a Guard everywhere: class, references, files, and view usages.

```bash
mds guard rename <name> <new-name> [--dry-run]
```

| Argument | Description |
|---|---|
| `name` | Current Guard class name; the kind suffix is optional. |
| `new-name` | New PascalCase class name, including any kind suffix (e.g. TaskItemComponent). |

| Option | Description |
|---|---|
| `--dry-run` | Show the planned changes as a diff without writing anything. |

Output (`--json` result): `{ summary, dryRun, changes: Array<{ file, kind: 'create' | 'modify' | 'delete', descriptions }>, diff?: string, verification?: { errors, warnings } }`

Side effects: Renames the class and every reference (TypeScript language service), moves files named after it and updates their imports, and updates selectors, pipe names, or partial elements in views; then re-analyzes and writes the index. With --dry-run, writes nothing.

## pipe

### mds pipe inspect

Summarize a Pipe: template name, purity, transform() signature, declaring module, dependencies, and the views using it.

```bash
mds pipe inspect <name> [--refresh]
```

| Argument | Description |
|---|---|
| `name` | Pipe class name (the 'Pipe' suffix is optional) or its template name, e.g. 'currency'. |

| Option | Description |
|---|---|
| `--refresh` | Re-analyze source even if the index is fresh. Stale indexes are always re-analyzed. |

Output (`--json` result): `{ pipe: PipeEntity, index }`

Side effects: May write .midas/index.json when the index is missing or stale.

### mds pipe list

List every application Pipe with its source location, and the built-in pipes available in every view.

```bash
mds pipe list [--refresh]
```

| Option | Description |
|---|---|
| `--refresh` | Re-analyze source even if the index is fresh. Stale indexes are always re-analyzed. |

Output (`--json` result): `{ pipes: Array<{ id, name, source, module }>, builtIns: string[], index }`

Side effects: May write .midas/index.json when the index is missing or stale.

### mds pipe create

Create a Pipe and declare it in a module.

```bash
mds pipe create <name> [--module <value>] [--dir <value>] [--export] [--dry-run]
```

| Argument | Description |
|---|---|
| `name` | PascalCase name; the 'Pipe' suffix is optional. |

| Option | Description |
|---|---|
| `--module <value>` | The module that declares or registers the entity (required). |
| `--dir <value>` | Directory for new files, relative to the project root. Defaults to the module's directory. |
| `--export` | Also add the entity to the module's exports. |
| `--dry-run` | Show the planned changes as a diff without writing anything. |

Output (`--json` result): `{ summary, dryRun, changes: Array<{ file, kind: 'create' | 'modify' | 'delete', descriptions }>, diff?: string, verification?: { errors, warnings } }`

Side effects: Writes source files (never overwrites existing files), then re-analyzes and writes .midas/index.json. With --dry-run, writes nothing.

### mds pipe references

List every place that uses a Pipe, with file and line: views, routes, registrations, imports, injections, tests, and other code.

```bash
mds pipe references <name>
```

| Argument | Description |
|---|---|
| `name` | Pipe class name; the kind suffix is optional. |

Output (`--json` result): `{ entity, references: Array<{ kind: 'import' | 'registration' | 'injection' | 'view' | 'route' | 'extends' | 'test' | 'code', file, line, column, text }>, counts: Record<kind, number> }`

Side effects: None, unless the index is missing or stale (then writes .midas/index.json).

### mds pipe remove

Remove a Pipe: unregister it and delete its files. Refuses while it is still used, listing each use.

```bash
mds pipe remove <name> [--dry-run]
```

| Argument | Description |
|---|---|
| `name` | Pipe class name; the kind suffix is optional. |

| Option | Description |
|---|---|
| `--dry-run` | Show the planned changes as a diff without writing anything. |

Output (`--json` result): `{ summary, dryRun, changes: Array<{ file, kind: 'create' | 'modify' | 'delete', descriptions }>, diff?: string, verification?: { errors, warnings } }`

Side effects: Unregisters the entity from modules and component services, deletes its source, view, styles, and colocated .spec.ts file, then re-analyzes and writes the index. Refuses (ENTITY_IN_USE) while anything else uses it. With --dry-run, writes nothing.

### mds pipe rename

Rename a Pipe everywhere: class, references, files, and view usages.

```bash
mds pipe rename <name> <new-name> [--dry-run]
```

| Argument | Description |
|---|---|
| `name` | Current Pipe class name; the kind suffix is optional. |
| `new-name` | New PascalCase class name, including any kind suffix (e.g. TaskItemComponent). |

| Option | Description |
|---|---|
| `--dry-run` | Show the planned changes as a diff without writing anything. |

Output (`--json` result): `{ summary, dryRun, changes: Array<{ file, kind: 'create' | 'modify' | 'delete', descriptions }>, diff?: string, verification?: { errors, warnings } }`

Side effects: Renames the class and every reference (TypeScript language service), moves files named after it and updates their imports, and updates selectors, pipe names, or partial elements in views; then re-analyzes and writes the index. With --dry-run, writes nothing.

## model

### mds model inspect

Summarize a Model: its form (class, interface, or type), fields, and the entities that use it.

```bash
mds model inspect <name> [--refresh]
```

| Argument | Description |
|---|---|
| `name` | Model name: a @Model class, or an interface or type alias marked /** @model */. |

| Option | Description |
|---|---|
| `--refresh` | Re-analyze source even if the index is fresh. Stale indexes are always re-analyzed. |

Output (`--json` result): `{ model: ModelEntity, index }`

Side effects: May write .midas/index.json when the index is missing or stale.

### mds model list

List every model with its source location.

```bash
mds model list [--refresh]
```

| Option | Description |
|---|---|
| `--refresh` | Re-analyze source even if the index is fresh. Stale indexes are always re-analyzed. |

Output (`--json` result): `{ models: Array<{ id, name, source, module? }>, index }`

Side effects: May write .midas/index.json when the index is missing or stale.

### mds model create

Create a Model: a @Model class, or with --interface an interface marked /** @model */.

```bash
mds model create <name> [--dir <value>] [--module <value>] [--interface] [--dry-run]
```

| Argument | Description |
|---|---|
| `name` | PascalCase name. |

| Option | Description |
|---|---|
| `--dir <value>` | Directory for new files, relative to the project root. Defaults to the module's directory. |
| `--module <value>` | Put the files in this module's directory (the entity is not registered). |
| `--interface` | Declare an interface instead of a class. |
| `--dry-run` | Show the planned changes as a diff without writing anything. |

Output (`--json` result): `{ summary, dryRun, changes: Array<{ file, kind: 'create' | 'modify' | 'delete', descriptions }>, diff?: string, verification?: { errors, warnings } }`

Side effects: Writes source files (never overwrites existing files), then re-analyzes and writes .midas/index.json. With --dry-run, writes nothing.

### mds model references

List every place that uses a Model, with file and line: views, routes, registrations, imports, injections, tests, and other code.

```bash
mds model references <name>
```

| Argument | Description |
|---|---|
| `name` | Model class name; the kind suffix is optional. |

Output (`--json` result): `{ entity, references: Array<{ kind: 'import' | 'registration' | 'injection' | 'view' | 'route' | 'extends' | 'test' | 'code', file, line, column, text }>, counts: Record<kind, number> }`

Side effects: None, unless the index is missing or stale (then writes .midas/index.json).

### mds model remove

Remove a Model: unregister it and delete its files. Refuses while it is still used, listing each use.

```bash
mds model remove <name> [--dry-run]
```

| Argument | Description |
|---|---|
| `name` | Model class name; the kind suffix is optional. |

| Option | Description |
|---|---|
| `--dry-run` | Show the planned changes as a diff without writing anything. |

Output (`--json` result): `{ summary, dryRun, changes: Array<{ file, kind: 'create' | 'modify' | 'delete', descriptions }>, diff?: string, verification?: { errors, warnings } }`

Side effects: Unregisters the entity from modules and component services, deletes its source, view, styles, and colocated .spec.ts file, then re-analyzes and writes the index. Refuses (ENTITY_IN_USE) while anything else uses it. With --dry-run, writes nothing.

### mds model rename

Rename a Model everywhere: class, references, files, and view usages.

```bash
mds model rename <name> <new-name> [--dry-run]
```

| Argument | Description |
|---|---|
| `name` | Current Model class name; the kind suffix is optional. |
| `new-name` | New PascalCase class name, including any kind suffix (e.g. TaskItemComponent). |

| Option | Description |
|---|---|
| `--dry-run` | Show the planned changes as a diff without writing anything. |

Output (`--json` result): `{ summary, dryRun, changes: Array<{ file, kind: 'create' | 'modify' | 'delete', descriptions }>, diff?: string, verification?: { errors, warnings } }`

Side effects: Renames the class and every reference (TypeScript language service), moves files named after it and updates their imports, and updates selectors, pipe names, or partial elements in views; then re-analyzes and writes the index. With --dry-run, writes nothing.

## application

### mds application inspect

Summarize how the application starts: root module, mounted root components, entry file, and root router.

```bash
mds application inspect [--refresh]
```

| Option | Description |
|---|---|
| `--refresh` | Re-analyze source even if the index is fresh. Stale indexes are always re-analyzed. |

Output (`--json` result): `{ application: { module, roots, entry } | null, router: EntityId | null, index }`

Side effects: May write .midas/index.json when the index is missing or stale.

## route

### mds route list

List every route reachable from the root router, across lazy boundaries.

```bash
mds route list [--refresh]
```

| Option | Description |
|---|---|
| `--refresh` | Re-analyze source even if the index is fresh. Stale indexes are always re-analyzed. |

Output (`--json` result): `{ routes: Array<{ path, component, depth, guards, lazyModules, loads, router, render: 'static' | 'spa', source }>, index }`

Side effects: May write .midas/index.json when the index is missing or stale.

### mds route resolve

Resolve a URL as the runtime would: matched routes, parameters, guards, lazy modules, and the component per outlet.

```bash
mds route resolve <url> [--refresh]
```

| Argument | Description |
|---|---|
| `url` | A URL path, e.g. /users/42 (the leading slash is optional). |

| Option | Description |
|---|---|
| `--refresh` | Re-analyze source even if the index is fresh. Stale indexes are always re-analyzed. |

Output (`--json` result): `{ url, matched, steps, params, outlets: EntityId[], guards: EntityId[], lazyModules: EntityId[], render: 'static' | 'spa', index }`

Side effects: May write .midas/index.json when the index is missing or stale.

### mds route add

Add a route (to the root router by default, ahead of any '**' route). A module target becomes a lazily loaded route.

```bash
mds route add <path> <target> [--router <value>] [--parent <value>] [--static] [--dry-run]
```

| Argument | Description |
|---|---|
| `path` | Route path, e.g. 'pricing' or 'users/:id' (relative to --parent when given; a leading slash is optional). |
| `target` | The Page or Component to render, or a Module to load lazily. |

| Option | Description |
|---|---|
| `--router <value>` | Router class name; defaults to the application's root router. |
| `--parent <value>` | Add inside this group route, named by its component (e.g. SiteLayout) or full path. |
| `--static` | Render the route as static HTML at build time. |
| `--dry-run` | Show the planned changes as a diff without writing anything. |

Output (`--json` result): `{ summary, dryRun, changes: Array<{ file, kind: 'create' | 'modify' | 'delete', descriptions }>, diff?: string, verification?: { errors, warnings } }`

Side effects: Writes source files (never overwrites existing files), then re-analyzes and writes .midas/index.json. With --dry-run, writes nothing.

### mds route guard

Put a Guard on an existing route. Static routes cannot be guarded.

```bash
mds route guard <route> <guard> [--dry-run]
```

| Argument | Description |
|---|---|
| `route` | The route, by full path (e.g. /admin) or by the component it renders. |
| `guard` | Guard class name; the 'Guard' suffix is optional. |

| Option | Description |
|---|---|
| `--dry-run` | Show the planned changes as a diff without writing anything. |

Output (`--json` result): `{ summary, dryRun, changes: Array<{ file, kind: 'create' | 'modify' | 'delete', descriptions }>, diff?: string, verification?: { errors, warnings } }`

Side effects: Writes source files (never overwrites existing files), then re-analyzes and writes .midas/index.json. With --dry-run, writes nothing.

### mds route remove

Remove a route (and its child routes) from its router. The routed Page or Component is kept.

```bash
mds route remove <route> [--dry-run]
```

| Argument | Description |
|---|---|
| `route` | The route, by full path (e.g. /pricing) or by the component it renders. |

| Option | Description |
|---|---|
| `--dry-run` | Show the planned changes as a diff without writing anything. |

Output (`--json` result): `{ summary, dryRun, changes: Array<{ file, kind: 'create' | 'modify' | 'delete', descriptions }>, diff?: string, verification?: { errors, warnings } }`

Side effects: Edits the router's source, then re-analyzes and writes the index. With --dry-run, writes nothing.

## repair

### mds repair list

List known repairs for the project's current diagnostics, each with its equivalent command.

```bash
mds repair list
```

Output (`--json` result): `{ repairs: Array<{ code, entity, description, command, applicable, reason? }> }`

Side effects: May write .midas/index.json when the index is missing or stale.

### mds repair apply

Apply every applicable repair (or those matching --code / --entity) as one change.

```bash
mds repair apply [--code <value>] [--entity <value>] [--dry-run]
```

| Option | Description |
|---|---|
| `--code <value>` | Only repairs for this diagnostic code, e.g. SERVICE_NOT_REGISTERED. |
| `--entity <value>` | Only repairs for this entity, e.g. component:UserEditor or UserEditor. |
| `--dry-run` | Show the planned changes as a diff without writing anything. |

Output (`--json` result): `{ summary, dryRun, changes: Array<{ file, kind: 'create' | 'modify' | 'delete', descriptions }>, diff?: string, verification?: { errors, warnings }, repairs }`

Side effects: Writes source files (never overwrites existing files), then re-analyzes and writes .midas/index.json. With --dry-run, writes nothing.

## test

### mds test create

Write a starting test next to a Component, Page, Service, Pipe, or Guard: a passing smoke test plus it.todo entries for its inputs, outputs, and methods.

```bash
mds test create <entity> [--dry-run]
```

| Argument | Description |
|---|---|
| `entity` | Class name; the kind suffix is optional. |

| Option | Description |
|---|---|
| `--dry-run` | Show the planned changes as a diff without writing anything. |

Output (`--json` result): `{ summary, dryRun, changes: Array<{ file, kind: 'create' | 'modify' | 'delete', descriptions }>, diff?: string, verification?: { errors, warnings } }`

Side effects: Creates <source>.spec.ts (never overwrites), then re-analyzes and writes .midas/index.json. With --dry-run, writes nothing.

### mds test relevant

Find the tests relevant to a change in an entity: tests importing it, then tests of the entities that depend on it.

```bash
mds test relevant <entity> [--direct]
```

| Argument | Description |
|---|---|
| `entity` | An entity, e.g. component:UserEditor, UserEditor, or partial:user-card. |

| Option | Description |
|---|---|
| `--direct` | Only tests that import the entity itself. |

Output (`--json` result): `{ entity, tests: Array<{ file, distance, via }>, run: string | null }`

Side effects: May write .midas/index.json when the index is missing or stale.

### mds test list

List test files and the entities each imports.

```bash
mds test list
```

Output (`--json` result): `{ tests: Array<{ file, imports: EntityId[] }> }`

Side effects: May write .midas/index.json when the index is missing or stale.

### mds test coverage

Show which Components, Pages, Services, Pipes, Guards, and Behaviors have tests: imported by a test, reached only through tests of their dependents, or not tested. Coverage by entity, not by line.

```bash
mds test coverage [--untested]
```

| Option | Description |
|---|---|
| `--untested` | Only entities no test reaches. |

Output (`--json` result): `{ entities: Array<{ id, status: 'direct' | 'indirect' | 'none', tests: string[], indirect: string[] }>, summary: { direct, indirect, none } }`

Side effects: May write .midas/index.json when the index is missing or stale.

### mds test run

Run tests with the project's test runner and report counts and failures: the tests relevant to an entity (as test relevant finds them), or every test.

```bash
mds test run [--for <value>] [--direct]
```

| Option | Description |
|---|---|
| `--for <value>` | Only the tests relevant to this entity, e.g. BookService or component:BookCard. |
| `--direct` | With --for: only tests that import the entity itself. |

Output (`--json` result): `{ command, passed: boolean, total, failed, skipped, failures: Array<{ file, test, message }>, files: string[] }`

Side effects: Runs the project's tests (Vitest or Jest), which may do anything the tests do. Writes nothing itself except a temporary report file, which it deletes.

## rule

### mds rule list

List the project's architecture rules (from midas.config.json) and their current violations. mds verify reports violations as ARCHITECTURE_RULE.

```bash
mds rule list
```

Output (`--json` result): `{ file: string | null, rules: Array<{ name, kind: 'imports' | 'injections' | 'colocation', description, severity, violations: number }>, problems: Diagnostic[] }`

Side effects: May write .midas/index.json when the index is missing or stale.

## index

### mds index status

Report whether the semantic index matches current source.

```bash
mds index status
```

Output (`--json` result): `{ state: 'fresh' | 'stale' | 'missing', changed: string[], added: string[], removed: string[] }`

Side effects: none

### mds index refresh

Re-analyze the project and write the semantic index.

```bash
mds index refresh
```

Output (`--json` result): `{ path, entities: Record<EntityKind, number>, errors: number, warnings: number }`

Side effects: Writes .midas/index.json.
