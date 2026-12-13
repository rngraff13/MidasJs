---
title: Essentials
summary: Everything you need to start writing Midas code, on one page - classes, views, routing, data, and tests.
---

This page is the short version of the guide. Read it before writing your first Midas code; each section links to the full page.

## Files and naming

| Kind | Class | Files |
|---|---|---|
| Component | `BookCardComponent` | `book-card.component.ts`, `book-card.component.html` |
| Page | `BookDetailPage` | `book-detail.page.ts`, `book-detail.page.html` |
| Service | `BookService` | `book.service.ts` |
| Module, router | `BooksModule`, `BooksRouter` | `books.module.ts`, `books.router.ts` |
| Guard, pipe | `SignedInGuard`, `ExcerptPipe` | `signed-in.guard.ts`, `excerpt.pipe.ts` |

- Relative imports end in `.js`: `import { BookService } from "./book.service.js";`.
- Create these with `mds` (`npx mds page create BookDetail --module Books --route books/:id`). It writes the files, declares them in the module, and adds the route. Then edit the files it created.

## Classes

```ts
import { Component, EventEmitter, Input, Output, type InputChanges, type OnInit } from "@midasjs/core";

@Component({ selector: "book-card", view: "./book-card.component.html", styles: "./book-card.component.css" })
export class BookCardComponent implements OnInit {
  @Input() book!: Book;                        // set by the parent: [book]="..."
  @Output() removed = new EventEmitter<Book>(); // listened to: (removed)="..."

  constructor(private readonly books: BookService) {} // dependency injection

  onInit(): void {}    // once, before the first render; may be async
  onChanges(changes: InputChanges<this>): void {} // after a parent changes inputs
  onDestroy(): void {}  // once, when removed
}
```

| Decorator | Use |
|---|---|
| `@Component({ selector, view, styles?, services? })` | A UI unit placed by its element, e.g. `<book-card>`. `styles` is CSS scoped to its view; `:host` is the element |
| `@Page({ view, styles? })` | A component a route renders; no selector, never placed by element |
| `@Service()` | State and logic, injected through constructors |
| `@Module({ components, services, pipes, behaviors, partials, imports, exports, router })` | Declares a feature's parts |
| `@Router({ routes })` | A module's route table |
| `@Guard()` | `canActivate(context)` returns `true`, `false`, or a redirect path (or a promise of one) |
| `@Pipe()` | `transform(value, ...args)` for formatting in views |
| `@Behavior({ view })`, `@AbstractComponent` | Composition and inheritance; see [composition](/guide/composition) |

Constructor parameters must be typed with classes: interfaces and `import type` cannot be injected. A service is available where a module registers it (`services: [...]`); the root module's services are app-wide. See [components](/guide/components-and-templates) and [services](/guide/services-and-di).

## Views

```html
<h1>{{ book.title }}</h1>
<img [src]="book.cover" [attr.alt]="book.title" [class.faded]="!book.available" />
<input [(value)]="query" (keydown)="onKey($event)" />
<button (click)="remove(); saved = false">Remove</button>
<p *if="results.length === 0">Nothing found.</p>
<li *for="let item of results">{{ $index + 1 }}. {{ item.title | upper }}</li>
<a link="/books">All books</a>
<a [link]="'/books/' + book.id">Details</a>
<book-rating [rating]="book.rating" (rated)="rate(book, $event)"></book-rating>
<router-outlet></router-outlet>
```

| Syntax | Meaning |
|---|---|
| `{{ expr }}` | Text |
| `[prop]="expr"`, `[attr.name]`, `[class.name]` | Property or component input, attribute, CSS class toggle |
| `(event)="statements"` | DOM event or component output; `$event` is the event or emitted value |
| `[(value)]="field"` | Two-way: `value`/`checked` on inputs, `value` on `textarea` and `select` |
| `*if="expr"`, `*for="let x of xs"` | Structure, one per element; `$index` inside `*for` |
| `value \| pipe(arg)` | Pipe: `date("long")`, `number`, `currency("EUR")`, `percent`, `upper`, `lower`, `json` |
| `link="/path"` | In-app navigation (sets `href` on `<a>`) |

Rules that catch newcomers:

- Expressions read the class's public and protected members. No arrow functions, `new`, `typeof`, or `await` in views: put logic in methods.
- Assignments only in event handlers. Pipes not in event handlers.
- `[(value)]` on an `<input>` gives a `string`. Binding it to a narrower type (a union such as `"low" | "high"`) is a type error: bind a `string` field, or use `(change)` and convert in a method.
- Every element needs a closing tag, except void elements (`<input>`, `<br>`, `<img>`). Component elements have no content.
- Component host elements are inline: give them `display: block` in CSS when needed.
- Every expression is type-checked against the class; `npx mds verify` reports errors with the template line.

Full syntax: [template syntax](/reference/template-syntax).

## Routing

```ts
@Router({
  routes: [
    { path: "", component: DashboardPage },
    { path: "books/:id", component: BookDetailPage },
    { path: "report", component: ReportPage, guards: [ReportGuard] },
    { path: "**", component: NotFoundPage },
  ],
})
export class AppRouter {}
```

- **A route parameter is an `@Input()` of the same name**, as a string: `@Input() id = "";`. The page is recreated when it changes, so read it in `onInit`.
- Navigate from code by injecting `Navigation`: `this.navigation.navigate("/books")`. `navigation.url` is the current path.
- The root component's view has the `<router-outlet>`. Routes match in order; put `**` last.

Check routing with `npx mds route list` and `npx mds route resolve books/42` (in Git Bash, leave out the leading `/`). See [routing](/guide/routing).

## Data and change detection

Midas re-checks views after event handlers, after `onInit` promises settle, and after navigation. Load data in a service and await it in `onInit`:

```ts
@Service()
export class BookService {
  books: Book[] = [];
  private loading: Promise<void> | null = null;

  load(): Promise<void> {
    this.loading ??= fetch("/api/books.json").then((r) => r.json()).then((books: Book[]) => { this.books = books; });
    return this.loading;
  }
}

@Page({ view: "./book-list.page.html" })
export class BookListPage implements OnInit {
  constructor(readonly books: BookService) {}

  async onInit(): Promise<void> {
    await this.books.load(); // the view updates when this settles
  }
}
```

Guards can await the same `load()` before deciding. For changes Midas cannot see (timers, sockets, third-party callbacks), inject `ChangeDetector` and call `markForCheck()`.

## Forms

Keep form state in `Field` and `Form` objects and bind controls with `[field]`; the compiler checks the Field's type against the control:

```ts
readonly form = new Form({
  email: new Field("", [Validators.required(), Validators.email()]),
  age: new Field<number | null>(null, [Validators.min(13)]),
});

submit(): void {
  if (this.form.validate()) { /* this.form.value is { email: string; age: number | null } */ }
}
```

```html
<form novalidate (submit)="$event.preventDefault(); submit()">
  <input type="email" [field]="form.fields.email">
  <small *if="form.fields.email.visibleError">{{ form.fields.email.visibleError }}</small>
  <input type="number" [field]="form.fields.age">
  <button type="submit">Save</button>
</form>
```

`visibleError` is the first error once the user has left the control (or after `validate()`). See [forms](/guide/forms).

## Tests

Vitest is set up; `npm test` runs it. Services are plain classes: construct and call them. For components, use `ComponentTester` in jsdom:

```ts
// @vitest-environment jsdom
import { ComponentTester } from "@midasjs/core/testing";
import { expect, it } from "vitest";

it("counts clicks", () => {
  const tester = new ComponentTester(CounterComponent, { module: SharedModule, inputs: { start: 1 } });
  tester.click("button"); // the view is updated when this returns
  expect(tester.text()).toContain("2");
  tester.destroy();
});
```

Options: `services: [...]` registers real services the module does not (for example from the root module), and `replace: [[BookService, fake]]` swaps in a stand-in. `AppTester.start(AppModule, AppComponent, { url })` runs a whole app with routing. `npx mds test create <Entity>` writes a starting test; `npx mds test relevant <Entity>` lists the tests a change affects. See [testing](/guide/testing).

## Where to look next

- `npx mds docs list` lists every page; `npx mds docs search "<words>"` finds sections.
- The API of every export: [core API](/reference/core-api). Every `mds` command: [CLI](/reference/cli).
