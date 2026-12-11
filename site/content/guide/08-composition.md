---
title: Behaviors, partial views, and inheritance
summary: Specialize with abstract components; assemble with behaviors, partial views, and child components.
---

Midas has one tool for each kind of reuse. Use **inheritance** to specialize, and **composition** to assemble.

| You want to | Use |
|---|---|
| Share state, logic, and a default view across similar components | An abstract component |
| Reuse an interaction (confirm, toolbar, keyboard handling) inside components | A behavior |
| Reuse markup that needs no logic | A partial view |
| Reuse an independent piece of UI | A component |

## Abstract components

An abstract component is an `abstract` class that components extend. It may hold state, dependencies, lifecycle methods, abstract members, and a default view.

```ts
@AbstractComponent({ view: "./editor-base.component.html" })
export abstract class EditorBase<T> {
  abstract readonly title: string;
  abstract load(id: string): T;
}

@Component({ selector: "user-editor" })
export class UserEditorComponent extends EditorBase<User> {
  readonly title = "Edit user";
  load(id: string): User { ... }
}
```

- A component uses its own view if it declares one, otherwise the nearest base's view. Views are never merged.
- Lifecycle methods follow normal TypeScript: an override calls `super.onInit()` only if it wants the base's behavior.
- A component may not extend another concrete component.

`mds component create UserEditor --module Users --extends EditorBase` stubs the abstract members for you.

## Behaviors

A behavior is a reusable interaction with its own view, owned by a component.

```ts
@Behavior({ view: "./confirm.behavior.html" })
export class ConfirmBehavior {
  label = "Delete";
  pending = false;
  readonly confirmed = new EventEmitter<void>();

  ask(): void { this.pending = true; }
  confirm(): void { this.pending = false; this.confirmed.emit(); }
  cancel(): void { this.pending = false; }
}
```

The owning component receives a new instance through its constructor, configures it, and places its view:

```ts
constructor(readonly deleteUser: ConfirmBehavior, private readonly users: UserService) {
  deleteUser.confirmed.subscribe(() => this.users.delete(this.user));
}
```

```html
<behavior [use]="deleteUser"></behavior>
```

The rules keep behaviors from becoming mini-components:

- A behavior injects nothing but `ChangeDetector`. Its owner sets what it needs and handles its events.
- Its view contains only native elements and partial views: no components, behaviors, or router outlets.
- It has no lifecycle hooks; implement `dispose()` for cleanup, which runs when its owner is destroyed.

If something needs application data or child components, make it a component.

## Partial views

A partial view is an HTML file with a header that declares its inputs:

```html
@PartialView
@import type { User } from "../models/user.js"
@input user: User
@input compact: boolean = false

<div class="user-card" [class.compact]="compact">{{ user.name }}</div>
```

Register it in a module's `partials` (and `exports` to share it), then place it with its name prefixed by `partial-`:

```html
<partial-user-card [user]="author" [compact]="true"></partial-user-card>
```

Partials are presentation only: no event bindings, two-way bindings, or behaviors, and every identifier must be an input. Inputs are type-checked at every use.

```bash
npx mds partial create user-card --module Shared --export
```
