---
title: Working with coding agents
summary: How mds, the Agent User Interface, lets agents (and people) understand and change a Midas app.
---

Midas is built for humans and coding agents to work on the same codebase. Its Agent User Interface (AUI) is the `mds` command: a command line that understands your app's architecture. An agent asks `mds` instead of searching through files, and makes structural changes through it instead of editing registrations by hand.

## How agents find it

Every new project contains `AGENTS.md`, the file coding agents read first (and a `CLAUDE.md` that imports it). It tells them to start each task with:

```bash
npx mds guide
```

`mds guide` prints a summary of the project and the commands for each kind of change. It is generated from the CLI itself, so it is always current.

## Documentation in the CLI

Coding agents have rarely seen Midas before, so they cannot rely on what they already know, the way they can with older frameworks. `mds` carries this guide and the reference for the installed version:

```bash
npx mds docs show essentials             # the syntax and APIs needed to start, on one page
npx mds docs search "route parameter"    # sections that mention every word, best first
npx mds docs show routing --section guards
npx mds docs list
```

`AGENTS.md` and `mds guide` send agents to the [essentials](/reference/essentials) before they write code. The pages are the same Markdown as this site; links between them become `mds docs show` commands.

## The workflow

| Step | Commands |
|---|---|
| Learn | `mds docs show essentials`, `mds docs search "<words>"` |
| Orient | `mds guide`, `mds application inspect`, `mds route list`, `mds page list` |
| Inspect before changing | `mds component inspect BookCard`, `mds module inspect Books`, `mds service references BookService` |
| Create and wire | `mds page create`, `mds component create`, `mds module import`, `mds route add`, `mds route guard` |
| Implement | Edit logic, markup, and styles directly |
| Rename and remove | `mds component rename BookCard BookTile`, `mds service remove LegacyService`, `mds route remove /old` |
| Check | `mds verify`, `mds verify --changed`, `mds verify --for BookCard`, `mds repair list`, `mds repair apply`, `mds rule list` |
| Test | `mds test run --for BookService`, `mds test create BookCard`, `mds test coverage` |

## Actions are safe to try

Every command that changes code:

- plans the change first; `--dry-run` shows it as a diff and writes nothing;
- never overwrites files, and refuses changes it cannot make cleanly;
- re-checks the project afterwards and reports problems in what it changed.

```bash
npx mds page create Reviews --module Books --route reviews --dry-run
```

## Renaming and removing

Renaming by hand means finding every import, registration, selector, and file name. `mds <kind> rename` does it in one step: it renames the class and its references (through the TypeScript language service), moves the files to match the new name, fixes imports of the moved files, and updates the selector or pipe name in every view.

`mds <kind> remove` deletes an entity's files (source, view, styles, and its colocated test) and its module registrations. It refuses while anything still uses it, such as a view placing the component or a route rendering the page, and lists those places, so nothing is left broken.

## Checking only what changed

`mds verify --changed` checks the entities in files changed since the last commit (from `git`), plus the entities that depend on them. `--since <ref>` compares with another commit or branch. Use the full `mds verify` before finishing.

## Project rules

Teams have rules the framework cannot know, such as "feature modules do not import each other". Write them in `midas.config.json` and `mds verify` reports every violation, with the rule's reason, so an agent learns the rule the first time it breaks it. See [architecture rules](/guide/architecture-rules).

## Repairs

Many problems have exactly one right fix. `mds repair list` shows them with the equivalent command; `mds repair apply` applies them:

- a component, pipe, or behavior not declared by any module: declare it in the module in its directory;
- a service nobody registered: register it once, where every consumer shares one instance;
- something used where it is not visible: export it from its module and import that module;
- a route parameter without an input, a static page without `head()` or `static paths()`: add the stub.

## Structured output

Every command accepts `--json` and returns a stable envelope:

```ts
{ ok, command, result, diagnostics, next }
```

Errors have stable codes and suggested next commands; `mds docs show error-codes --section <CODE>` explains each code ([error codes](/reference/error-codes)). `mds capabilities` lists every command and `mds describe <command>` explains one. The full list is in the [CLI reference](/reference/cli).

## What mds does not do

`mds` handles framework structure. It does not write your application's logic, design your UI, or decide how a feature should work: that is your job, or your agent's.
