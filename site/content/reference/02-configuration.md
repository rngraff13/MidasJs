---
title: Configuration
summary: The Vite plugin, application options, routing options, TypeScript settings, and package scripts.
---

## Vite plugin

```ts
// vite.config.ts
import { midas } from "@midasjs/compiler/vite";
import { defineConfig } from "vitest/config";

export default defineConfig({
  base: "/",
  plugins: [midas({ static: { siteUrl: "https://example.com" } })],
});
```

`midas(options)` compiles views and dependency metadata for every TypeScript file that imports `@midasjs/core`.

| Option | Meaning |
|---|---|
| `static` | `true` or an object: render `render: "static"` routes to HTML during `vite build` |
| `static.siteUrl` | The site's origin, e.g. `https://example.com`. Needed for `sitemap.xml`; makes canonical and Open Graph URLs absolute |
| `static.entry` | The app's entry module. Default: the first module script in `index.html` |
| `static.timeout` | Milliseconds to wait for a page to finish loading. Default `10000` |

Static rendering needs `jsdom` as a dev dependency.

### Base path

Vite's `base` sets the path the app is served under. With `base: "/docs/"`, the plugin adds `<meta name="midas-base" content="/docs/">` to the page and the router includes the base in links and history. Static output, `sitemap.xml`, and canonical URLs include it as well.

## Application

```ts
new Application(AppModule, options).mount(AppComponent, document.getElementById("app")!);
```

| Option | Meaning |
|---|---|
| `onError(error)` | Receives errors from event handlers, lifecycle hooks, navigations, and checks. Default: `console.error` |
| `routing.mode` | `"history"` (default): clean URLs; `"hash"`: `#/path` URLs |
| `routing.base` | The base path, when it should not come from Vite's `base` |

| Member | Meaning |
|---|---|
| `mount(component, container)` | Renders a root component into `container` and starts routing |
| `injector` | The application's injector |
| `navigation` | The application's `Navigation` |
| `whenStable()` | Resolves when no check or tracked async work is pending |
| `detectChanges()` | Checks every mounted component now |
| `destroy()` | Destroys everything mounted and stops routing |

## TypeScript

Midas uses standard decorators. The project template's `tsconfig.json`:

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "lib": ["ES2023", "DOM", "DOM.Iterable", "ESNext.Decorators"],
    "strict": true,
    "noEmit": true,
    "skipLibCheck": true,
    "verbatimModuleSyntax": true
  },
  "include": ["src"]
}
```

Do not enable `experimentalDecorators`. `mds` reads this file to analyze the project.

## Package scripts

| Script | Runs |
|---|---|
| `npm run dev` | The Vite development server |
| `npm run build` | The production build, including static pages |
| `npm run preview` | Serves `dist/` like a static host |
| `npm test` | Vitest |
| `npx mds <command>` | The AUI (see the [CLI reference](/reference/cli)) |
