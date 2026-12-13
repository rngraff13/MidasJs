# Contributing to Midas.js

Thanks for your interest. Midas is at its 1.0 release candidate, so issues and focused pull requests are especially useful right now.

## Setup

Requires Node.js 22.22.2 or later, 24.15 or later, or 26 or later.

```bash
npm install
npm run build
npm test
npm run typecheck
```

## Before opening a pull request

- Add or update tests next to the code you change (`packages/*/test`). Core behavior is tested through real compiled fixtures in `test/fixtures`.
- Run the checks above. If you touched packaging, the Vite plugin, or static rendering, also run `npm run smoke`. It installs the packed packages into a fresh project outside the workspace.
- Keep the example app valid: `npm run build -w examples/basics` and `npx mds verify --root examples/basics`.
- If you changed a public export, a doc comment in `@midasjs/core`, or an `mds` command, regenerate the reference pages with `npm run docs:reference`. CI fails when they are stale.

## Documentation

The documentation site lives in `site/` and is itself a Midas app. Its pages are Markdown in `site/content/`:

- `tutorial/`: the tutorial chapters. They are executable: ` ```mds ` blocks are commands, ` ```file <path> ` blocks are the full new content of a file, and ` ```delete ` blocks list files to remove. `npm run tutorial:check` replays every chapter against a fresh project, requires `mds verify` to pass after each one, and checks that the result is `examples/tutorial`. After editing a chapter, run `npm run tutorial:check -- --update` to regenerate `examples/tutorial/src` and the site's change highlighting (`previous.json`).
- `guide/`: one guide per topic.
- `reference/`: hand-written pages, plus `04-core-api.md` and `05-cli.md`, which `npm run docs:reference` generates.

Files are named `NN-slug.md`: the number orders the section, the slug is the URL. Link between pages with root paths such as `/guide/routing`; a test checks that every link points to a page that exists. Preview with `npm run dev -w site`.

## How the project is organized

- `PROJECT.md` and `AUI.md` describe the philosophy. Read them before proposing changes to the programming model.
- A change to the public programming model needs discussion first: open an issue.

## Principles to keep in mind

- TypeScript first, object-oriented, explicit. No hooks, signals, or global stores in the core.
- Source code is canonical; the semantic model is derived from it.
- Human and agent usability are co-equal. AUI (`mds`) changes should come with structured `--json` output and stable error codes.
