# create-midas

Create a Midas.js project.

> **Beta.** Midas.js is in public beta (`0.1.0-beta`). APIs are settled but may still change before 0.1.0.

```bash
npm create midas@beta my-app
npm create midas@beta my-site -- --template site
```

Then:

```bash
cd my-app
npm install
npm run dev
```

Templates:

- `app` (default): a single-page application.
- `site`: static, SEO-friendly pages rendered at build time, with interactive islands.

Every project comes with Vite, Vitest, example pages, a service with a test, the `mds` command line, and an `AGENTS.md` that tells coding agents how to work with the project.

Requires Node.js `^22.22.2`, `^24.15.0`, or `>=26`. MIT licensed.
