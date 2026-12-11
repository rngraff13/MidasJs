# Agent instructions

This is a Midas.js application: TypeScript-first and object-oriented, with HTML views.

Midas includes an Agent User Interface (AUI): the `mds` command. It knows the application's
architecture (modules, components, pages, services, routes, tests) and makes structural changes
correctly. Use it instead of reading and wiring framework code by hand.

- **Start every task with `npx mds guide`.** It prints the workflow and a current summary of this project.
- **Inspect before changing:** `npx mds <kind> inspect <Name>` shows dependencies, users, routes, and diagnostics.
- **Create and wire with `mds`** (`component create`, `page create`, `service create`, `module import`,
  `route add`, …) instead of writing skeletons or registrations by hand. Add `--dry-run` to preview.
- **After changing code, run `npx mds verify`** (or `--for <Entity>`). If it reports problems, run `npx mds repair list`.
- **Find the tests to run** with `npx mds test relevant <Entity>`.
- Add `--json` to any command for structured output; `npx mds capabilities` lists every command.

Write application logic, markup, and styles by editing files directly; `mds` handles the framework structure.
