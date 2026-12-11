# @midasjs/core

The runtime for Midas.js, a TypeScript-first, object-oriented frontend framework.

Applications are built from classes:

- modules, components, services, pipes, routers, and guards, each declared with a decorator;
- constructor dependency injection;
- HTML views compiled ahead of time and type-checked against their classes.

> **Beta.** Midas.js is in public beta (`0.1.0-beta`). APIs are settled but may still change before 0.1.0.

## Get started

The quickest start is a generated project:

```bash
npm create midas@beta my-app
```

To add Midas to an existing Vite project:

```bash
npm install @midasjs/core@beta
npm install --save-dev @midasjs/compiler@beta @midasjs/cli@beta vite
```

## Example

```ts
// app.component.ts
import { Component, Module, Application } from "@midasjs/core";

@Component({ selector: "app-root", view: "./app.component.html" })
export class AppComponent {
  name = "world";
}

@Module({ components: [AppComponent] })
export class AppModule {}

new Application(AppModule).mount(AppComponent, document.getElementById("app")!);
```

```html
<!-- app.component.html -->
<h1>Hello, {{ name }}!</h1>
<input [(value)]="name" />
```

The Vite plugin in `@midasjs/compiler` compiles views.

## What's included

Decorators:

- `@Module`
- `@Component` and `@AbstractComponent`
- `@Page`
- `@Behavior`
- `@Service`
- `@Router` and `@Guard`
- `@Pipe`
- `@Model`

Also: dependency injection, change detection, routing with lazy modules, and head and SEO metadata.

## Packages

| Package | Purpose |
| --- | --- |
| `@midasjs/core` | Runtime |
| [`@midasjs/compiler`](https://www.npmjs.com/package/@midasjs/compiler) | Vite plugin, ahead-of-time templates, static rendering |
| [`@midasjs/cli`](https://www.npmjs.com/package/@midasjs/cli) | The `mds` command line |
| [`create-midas`](https://www.npmjs.com/package/create-midas) | Project generator |

Requires Node.js `^22.22.2`, `^24.15.0`, or `>=26`. MIT licensed.
