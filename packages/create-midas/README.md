# create-midas

Create a Midas.js project.

> **Release candidate.** Midas.js is at `1.0.0-rc`: the public API is what 1.0 will ship. See the [versioning policy](https://rngraff13.github.io/MidasJs/reference/versioning).

```bash
npm create midas@next my-app
npm create midas@next my-site -- --template site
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
