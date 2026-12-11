---
title: Overview
summary: What Midas is, its building blocks, and how a Midas app fits together.
---

Midas.js is a frontend framework for building web applications in TypeScript. It is **object-oriented**: an app is made of classes marked with decorators, wired together by constructor injection, with HTML views compiled ahead of time. It is **opinionated**: there is one conventional way to structure an app, so any Midas codebase looks familiar.

Midas is designed for humans and coding agents working on the same codebase. Its command line, `mds`, understands your app's architecture: it can describe any part of it, make structural changes correctly, and check the result.

## The building blocks

| Building block | Decorator | What it is for |
|---|---|---|
| Module | `@Module` | A boundary: declares the parts of a feature and what other modules may use |
| Component | `@Component` | An independent piece of UI with a class and a view |
| Page | `@Page` | A component that a route renders, with head metadata |
| Abstract component | `@AbstractComponent` | A base class that components specialize |
| Behavior | `@Behavior` | A reusable interaction owned by a component |
| Partial view | `.partial.html` | Reusable markup with typed inputs and no class |
| Service | `@Service` | State and logic, injected into components |
| Router | `@Router` | A module's route table |
| Guard | `@Guard` | Decides whether a navigation may happen |
| Pipe | `@Pipe` | Formats a value in a view |
| Model | `@Model`, `/** @model */` | Describes data |

Two rules organize them. Use **inheritance** (abstract components) to specialize, and **composition** (behaviors, partial views, child components) to assemble.

## How an app fits together

```ts
// main.ts
new Application(AppModule).mount(AppComponent, document.getElementById("app")!);
```

- `AppModule` is the **root module**. It declares the app's root-level components and registers app-wide services. It imports or lazily loads **feature modules**, each owning one area of the app.
- `AppComponent` is the **root component**. Its view contains a `<router-outlet>` where the router renders the current page.
- Each module may have a **router**. The root module's router maps URLs to pages, or to lazily loaded feature modules with routers of their own.

## Views and change detection

Views are HTML with a small set of bindings (`{{ }}`, `[property]`, `(event)`, `[(value)]`, `*if`, `*for`). The compiler turns them into code ahead of time and type-checks every expression against the component's class.

When something might have changed (after an event handler runs, after a promise from a lifecycle hook settles, or after a navigation), Midas checks the bindings and updates only what changed. There are no signals or observables to manage. For changes Midas cannot see, such as timers, inject `ChangeDetector` and call `markForCheck()`.

## Where to go next

- The [tutorial](/tutorial) builds an app step by step.
- [Components and templates](/guide/components-and-templates) and [Modules](/guide/modules) cover the core concepts in depth.
- [Working with coding agents](/guide/working-with-agents) explains `mds`.
