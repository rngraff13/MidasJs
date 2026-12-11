---
title: Modules
summary: Boundaries that declare a feature's parts, decide what others may use, and are the unit of lazy loading.
---

A module groups the parts of one area of your app and controls what other modules can use. Modules make an app's structure explicit: you can read a module and know what belongs to its feature.

```ts
@Module({
  components: [BookListPage, BookDetailPage, BookCardComponent],
  behaviors: [ConfirmRemoveBehavior],
  pipes: [StarsPipe],
  partials: ["./status-badge.partial.html"],
  services: [BookService],
  imports: [SharedModule],
  exports: [BookCardComponent],
  router: BooksRouter,
})
export class BooksModule {}
```

| Option | Meaning |
|---|---|
| `components` | Components and pages the module declares. Each is declared by exactly one module. |
| `behaviors`, `pipes`, `partials` | Behaviors, pipes, and partial view files the module declares. |
| `services` | Services the module registers (see [Services and DI](/guide/services-and-di)). |
| `imports` | Modules whose exports this module's views may use. |
| `exports` | Components, pipes, partials, or imported modules that importing modules may use. |
| `router` | The module's route table. |

## Scope

A view can use the components, pipes, and partials its own module declares, plus whatever its imported modules export. Using anything else is an error (`UNKNOWN_ELEMENT`, `UNKNOWN_PIPE`, `UNKNOWN_PARTIAL`). When the thing exists in another module, `mds repair apply` exports it there and imports that module.

## The root module and feature modules

- The **root module** is the one passed to `new Application(...)`. It declares the root component and registers app-wide services.
- A **feature module** owns one area of the app. It is either **imported** (bundled with the app) or **lazily loaded** at a route (downloaded on first visit).

```bash
npx mds module create Billing --imported-by App      # imported
npx mds module create Reports --route reports        # lazily loaded, with its own router
```

## Lazy loading

A lazily loaded module is the unit of code splitting: Vite emits one chunk per lazy module, containing only what it imports. It gets its own injector for the services it registers; services already registered by loaded modules are shared, never duplicated. Lazy modules may lazily load further modules.

Keep feature modules small. A large app is fast to load because it is split into small lazy modules, not because individual components load lazily.

## Working with modules through mds

| Task | Command |
|---|---|
| See what a module declares, imports, and exports | `mds module inspect Books` |
| Declare an existing component | `mds module include-component Books BookCard` |
| Register a service | `mds module include-service App BookService` |
| Import a module | `mds module import Reports Shared` |
| Export something | `mds module export Shared Avatar` |
