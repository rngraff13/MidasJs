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

## The workflow

| Step | Commands |
|---|---|
| Orient | `mds guide`, `mds application inspect`, `mds route list`, `mds page list` |
| Inspect before changing | `mds component inspect BookCard`, `mds module inspect Books`, `mds service inspect BookService` |
| Create and wire | `mds page create`, `mds component create`, `mds module import`, `mds route add`, `mds route guard` |
| Implement | Edit logic, markup, and styles directly |
| Check | `mds verify`, `mds verify --for BookCard`, `mds repair list`, `mds repair apply` |
| Test | `mds test relevant BookService` |

## Actions are safe to try

Every command that changes code:

- plans the change first; `--dry-run` shows it as a diff and writes nothing;
- never overwrites files, and refuses changes it cannot make cleanly;
- re-checks the project afterwards and reports problems in what it changed.

```bash
npx mds page create Reviews --module Books --route reviews --dry-run
```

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

Errors have stable codes and suggested next commands. `mds capabilities` lists every command and `mds describe <command>` explains one. The full list is in the [CLI reference](/reference/cli).

## What mds does not do

`mds` handles framework structure. It does not write your application's logic, design your UI, or decide how a feature should work: that is your job, or your agent's.
