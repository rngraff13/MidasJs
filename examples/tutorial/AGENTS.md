# Agent instructions

This is a Midas.js application: TypeScript-first and object-oriented, with HTML views.

Midas is new, so you probably have not seen its APIs before. Do not guess them from Angular or
React, and do not read the compiled code in `node_modules`: the documentation for the installed
version is built into the `mds` command.

- **Start every task with `npx mds guide`.** It prints the workflow and a current summary of this project.
- **Before writing code, read `npx mds docs show essentials`:** decorators, view syntax, routing, data
  loading, and tests on one page. `npx mds docs search "<words>"` and `npx mds docs list` find the rest.

`mds` also knows the application's architecture (modules, components, pages, services, routes, tests)
and makes structural changes correctly:

- **Inspect before changing:** `npx mds <kind> inspect <Name>` shows dependencies, users, routes, and diagnostics;
  `npx mds <kind> references <Name>` lists every file and line that uses it.
- **Create and wire with `mds`** (`component create`, `page create`, `service create`, `module import`,
  `route add`, …) instead of writing skeletons or registrations by hand. Add `--dry-run` to preview.
- **Rename and remove with `mds`** (`npx mds <kind> rename <Old> <New>`, `npx mds <kind> remove <Name>`): they update
  imports, registrations, file names, and selectors in views, and refuse to remove what is still used.
- **After changing code, run `npx mds verify`** (`--changed` for what changed since the last commit, `--for <Entity>`
  for one entity). If it reports problems, run `npx mds repair list`; `npx mds docs show error-codes --section <CODE>`
  explains any code. Project rules in `midas.config.json` are checked too (`npx mds rule list`).
- **Tests:** `npx mds test run --for <Entity>` runs the tests that reach it and reports failures; `npx mds test create <Entity>`
  writes a starting test; `npx mds test coverage` shows what has no tests.
- Add `--json` to any command for structured output; `npx mds capabilities` lists every command.

Write application logic, markup, and styles by editing files directly; `mds` handles the framework structure.
