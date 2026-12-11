---
title: Services and dependency injection
summary: Where state and logic live, how components receive them, and which instance they get.
---

A service is a class that holds state or logic. Components, pipes, guards, and other services receive services through their constructors; Midas creates the instances. This is dependency injection.

```ts
@Service()
export class CartService {
  readonly items: string[] = [];

  add(item: string): void {
    this.items.push(item);
  }
}

@Component({ selector: "cart-button", view: "./cart-button.component.html" })
export class CartButtonComponent {
  constructor(readonly cart: CartService) {}
}
```

A constructor parameter must be typed with a class. Interfaces and `import type` have no runtime value, so they cannot be injected.

## Registration and scope

A service is available only where it is registered. Where you register it decides which instance a consumer receives:

| Registered in | Instance |
|---|---|
| The root module, or a module it imports | One for the whole app |
| A lazily loaded module | One for that module, created when it loads |
| A component's `services` option | One per component instance, shared with its child components |

Prefer the narrowest scope that works: state used by one component belongs in that component; state shared by a feature belongs in a service registered by the feature's module; app-wide state belongs in the root module.

```bash
npx mds service create Cart --module Shop
npx mds module include-service App CartService
```

When a dependency cannot be resolved, `mds verify` reports `SERVICE_NOT_REGISTERED` and `mds repair apply` registers the service where every consumer can reach one shared instance.

## Framework services

| Class | What it gives you |
|---|---|
| `Navigation` | The current URL and `navigate()`, `isActive()`, `back()` (see [Routing](/guide/routing)) |
| `ChangeDetector` | `markForCheck()` and `detectChanges()`, for changes Midas cannot see |
| `Application` | The running application |

## Behaviors are different

Components also receive their [behaviors](/guide/composition) through the constructor, but a behavior is not a service: every injection creates a new instance owned by that component, and the framework disposes it with the component. Behaviors themselves may inject only `ChangeDetector`.
