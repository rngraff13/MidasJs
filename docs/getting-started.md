# Getting started

This guide builds a small application and introduces each part of Midas along the way. It assumes Node.js 22.22.2 or later (or 24.15+, or 26+) and some TypeScript.

## 1. Create a project

```bash
npm create midas@beta my-app
cd my-app
npm install
npm run dev
```

The `app` template gives you:

```text
src/
  main.ts                 creates the Application and mounts the root component
  app.module.ts           the root module: what the app declares and registers
  app.router.ts           the route table
  app.component.ts/.html  the root component: header and <router-outlet>
  home.page.ts/.html      a Page (a routed component)
  not-found.page.ts/.html the '**' route
  greeting.service.ts     a Service, and its test
AGENTS.md                 instructions for coding agents
```

Run `npx mds guide` to see the project the way an agent does: a summary and the commands for each kind of change.

## 2. Components and views

A Component is a class with a view. Views are HTML, compiled ahead of time and type-checked against the class.

```bash
npx mds component create Counter --module App --selector app-counter
```

```ts
// src/counter.component.ts
import { Component, EventEmitter, Input, Output } from "@midasjs/core";

@Component({ selector: "app-counter", view: "./counter.component.html" })
export class CounterComponent {
  @Input() start = 0;
  @Output() changed = new EventEmitter<number>();
  count = 0;

  onInit(): void {
    this.count = this.start;
  }

  increment(): void {
    this.changed.emit(++this.count);
  }
}
```

```html
<!-- src/counter.component.html -->
<button (click)="increment()">Clicked {{ count }} times</button>
```

Use it in any view of the same module: `<app-counter [start]="5" (changed)="log($event)"></app-counter>`.

| Syntax | Meaning |
|---|---|
| `{{ expr }}` | Text |
| `[prop]="expr"` | Property, or component input |
| `[attr.x]` / `[class.x]` | Attribute / class toggle |
| `(event)="statement"` | DOM event, or component output (`$event`) |
| `[(value)]="field"` | Two-way binding |
| `*if="expr"`, `*for="let item of items"` | Structure (`$index` inside `*for`) |
| `value \| name(arg)` | Pipe |
| `link="/path"` | Router link |

## 3. Modules

Modules are boundaries: they declare components, register services, and export what other modules may use.

```ts
@Module({
  components: [AppComponent, HomePage, CounterComponent],
  services: [GreetingService],
  imports: [SharedModule],
  router: AppRouter,
})
export class AppModule {}
```

`mds` keeps these registrations correct for you: `mds component create` declares the component, and `mds module import`, `mds module export`, and `mds module include-*` wire existing entities.

## 4. Services and dependency injection

Services hold logic and state. Components receive them through their constructors.

```ts
@Service()
export class CartService {
  readonly items: string[] = [];
  add(item: string): void { this.items.push(item); }
}

@Component({ selector: "cart-button", view: "./cart-button.component.html" })
export class CartButtonComponent {
  constructor(readonly cart: CartService) {}
}
```

A Service registered by a module is shared across that module's components. A Service listed in a component's `services` gets one instance per component.

## 5. Pages and routes

Pages are the components routes render. A route parameter arrives as an `@Input()` with the same name:

```bash
npx mds page create Product --module App
```

```ts
@Page({ view: "./product.page.html" })
export class ProductPage {
  @Input() id = "";    // add this before routing to products/:id
}
```

```bash
npx mds route add products/:id Product
```

If you forget the input, `mds verify` reports `ROUTE_PARAM_NOT_INPUT` and `mds repair apply` adds it.

Routes can be nested under layouts (`mds route add ... --parent Layout`), protected by Guards (`mds route guard`), and lazily loaded:

```bash
npx mds module create Admin --route admin      # a lazily loaded module with its own router
```

## 6. Static pages

Mark public routes `render: "static"` and they are rendered to HTML at build time. They get `head()` metadata, a sitemap, and no application JavaScript.

```ts
{ path: "pricing", component: PricingPage, render: "static" }
```

```ts
head(): HeadDefinition {
  return { title: "Pricing", description: "Plans and prices.", canonical: "/pricing" };
}
```

Static pages use their own layouts, or none. Interactive pieces become islands: `<signup-form island></signup-form>`. The `site` template (`npm create midas@beta my-site -- --template site`) starts from this setup.

## 7. Checking your work

```bash
npx mds verify                 # TypeScript, templates, and framework rules
npx mds repair list            # deterministic fixes for known problems
npx mds test relevant Cart     # the tests affected by a change
npm test
npm run build
```

## Working with coding agents

`AGENTS.md` tells agents to start with `npx mds guide`. From there, they inspect entities before changing them and create and wire through `mds`, previewing with `--dry-run`. They verify after each change. Every command's `--json` output is stable for tools.

## Going further

- [PROJECT.md](../PROJECT.md) and [AUI.md](../AUI.md): the philosophy
- `examples/basics` in the repository: every feature in one app
