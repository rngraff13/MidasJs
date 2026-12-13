# @midasjs/compiler

The Midas.js compiler. It contains:

- **The Vite plugin** (`@midasjs/compiler/vite`). It compiles HTML views ahead of time, type-checks templates against their component classes, records dependency metadata, and renders `render: "static"` routes to HTML at build time, with interactive islands and a `sitemap.xml`.
- **Source analysis.** It builds a model of the application (modules, components, services, routes, and how they relate) and checks it against the architecture rules. The `mds` command line (`@midasjs/cli`) uses this model.

> **Release candidate.** Midas.js is at `1.0.0-rc`: the public API is what 1.0 will ship. See the [versioning policy](https://rngraff13.github.io/MidasJs/reference/versioning).

```bash
npm install --save-dev @midasjs/compiler@next vite
```

```ts
// vite.config.ts
import { midas } from "@midasjs/compiler/vite";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [midas({ static: { siteUrl: "https://example.com" } })], // `static` is optional
});
```

Static rendering needs `jsdom` as a dev dependency (`npm install --save-dev jsdom`).

The quickest start is a generated project, which is already configured: `npm create midas@next my-app`.

Requires Node.js `^22.22.2`, `^24.15.0`, or `>=26`. MIT licensed.
