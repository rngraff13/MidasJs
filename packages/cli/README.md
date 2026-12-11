# @midasjs/cli

`mds`, the Midas.js command line. It understands a Midas application's modules, components, services, and routes, so you can inspect, generate, wire, verify, and repair code in terms of those concepts rather than files.

> **Beta.** Midas.js is in public beta (`0.1.0-beta`). APIs are settled but may still change before 0.1.0.

```bash
npm install --save-dev @midasjs/cli@beta
```

Projects created with `npm create midas@beta` already include it.

```bash
npx mds guide                                  # workflow and project summary: start here
npx mds component inspect UserEditor           # module, view, inputs, dependencies, routes, diagnostics
npx mds page create Pricing --module App --route pricing --static --dry-run
npx mds verify                                 # TypeScript, templates, and architecture rules
npx mds repair list                            # known fixes for current diagnostics
npx mds test relevant UserService              # tests to run after a change
npx mds project create my-app --template site  # new project
```

Every command accepts `--json` and then prints a stable, machine-readable result, so scripts, CI, and coding agents can rely on it. `mds capabilities` lists every command, and `mds describe <command>` explains one.

## Packages

| Package | Purpose |
| --- | --- |
| [`@midasjs/core`](https://www.npmjs.com/package/@midasjs/core) | Runtime: decorators, dependency injection, views, routing |
| [`@midasjs/compiler`](https://www.npmjs.com/package/@midasjs/compiler) | Vite plugin, ahead-of-time templates, static rendering |
| `@midasjs/cli` | The `mds` command line |
| [`create-midas`](https://www.npmjs.com/package/create-midas) | Project generator |

Requires Node.js `^22.22.2`, `^24.15.0`, or `>=26`. MIT licensed.
