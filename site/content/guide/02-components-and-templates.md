---
title: Components and templates
summary: Classes with views - inputs, outputs, lifecycle, bindings, and change detection.
---

A component is a TypeScript class with an HTML view. It is the basic unit of UI in Midas.

```ts
import { Component, EventEmitter, Input, Output } from "@midasjs/core";

@Component({ selector: "book-rating", view: "./book-rating.component.html" })
export class BookRatingComponent {
  @Input() rating = 0;
  @Output() rated = new EventEmitter<number>();

  rate(value: number): void {
    this.rating = value;
    this.rated.emit(value);
  }
}
```

```html
<button *for="let value of [1, 2, 3, 4, 5]" (click)="rate(value)">{{ value <= rating ? "★" : "☆" }}</button>
```

Create components with `mds`, which also declares them in their module:

```bash
npx mds component create BookRating --module Books
```

## Options

| Option | Meaning |
|---|---|
| `selector` | The element name that places the component in a view. Must contain a hyphen. |
| `view` | Path to the HTML view, relative to the class file. |
| `styles` | Path to a CSS file scoped to this view (see [Styles](#styles)). |
| `services` | Services with one instance per component instance (see [Services and DI](/guide/services-and-di)). |

## Inputs and outputs

- `@Input()` marks a field a parent can set: `<book-rating [rating]="book.rating">`. A plain attribute sets a string: `<book-rating label="Rate">`.
- `@Output()` marks an `EventEmitter` field a parent can listen to: `<book-rating (rated)="save($event)">`. `$event` is the emitted value.
- Two-way binding `[(rating)]="book.rating"` works when the component has an input `rating` and an output `ratingChange`.

Inputs and outputs are checked at compile time: binding an input that does not exist, or a value of the wrong type, is an error.

## Lifecycle

| Method | When it runs |
|---|---|
| `onInit()` | Once, after the first inputs are set and before the view first renders. It may be `async`: the view updates when the promise settles. |
| `onChanges(changes)` | After a parent changes one or more inputs, before the view updates. Not called for the first values (use `onInit`). |
| `onDestroy()` | Once, when the component is removed. |

Implement the `OnInit` / `OnChanges` / `OnDestroy` interfaces to have TypeScript check the signatures. `onChanges` receives only the inputs that changed, each with its previous and current value:

```ts
export class BookCoverComponent implements OnInit, OnChanges {
  @Input() isbn = "";
  url = "";

  onInit(): void {
    this.url = coverUrl(this.isbn);
  }

  onChanges(changes: InputChanges<this>): void {
    if (changes.isbn) {
      this.url = coverUrl(changes.isbn.current);
    }
  }
}
```

Several input changes in one check arrive together in one call. Often a getter is simpler than `onChanges`: `get url() { return coverUrl(this.isbn); }` is always current.

## Change detection

Midas checks bindings after event handlers run, after lifecycle promises settle, and after navigations. A binding updates the DOM only when its value changed. For changes Midas cannot see, such as timers, sockets, or third-party callbacks, inject `ChangeDetector`:

```ts
constructor(private readonly changes: ChangeDetector) {}

onInit(): void {
  this.timer = setInterval(() => {
    this.now = new Date();
    this.changes.markForCheck();
  }, 1000);
}
```

## Host elements

A component renders inside its host element: `<book-rating>` stays in the DOM and contains the view. Style it like any element. Host elements are inline by default, so set `display: block` (or `grid`, `flex`) when a component should take a block layout.

## Styles

`styles` names a CSS file whose rules apply only to this component's view:

```ts
@Component({ selector: "book-card", view: "./book-card.component.html", styles: "./book-card.component.css" })
export class BookCardComponent {}
```

```css
/* book-card.component.css */
:host {
  display: block;
}

.title {
  font-weight: 600;
}
```

`.title` matches `.title` elements in this view only, not in other components or in child components' views. `:host` is the host element (`<book-card>`), and `:host(.selected)` matches it when it has the class. The compiler does this by adding attributes to the view's elements and to the selectors, so the CSS you write stays ordinary CSS. Only the last part of a selector is limited, so `.dark-theme .title` still reacts to an ancestor outside the component.

Styles follow the view: a component that inherits its view from an Abstract Component also gets that view's styles. Behaviors take `styles` too. Partial Views use the styles of the view they are placed in. Global styles (such as `styles.css` imported by `index.html`) apply everywhere as before.

## Templates

The full syntax is in the [template syntax reference](/reference/template-syntax). In short:

| Syntax | Meaning |
|---|---|
| `{{ expr }}` | Text |
| `[prop]="expr"` | Property, or component input |
| `[attr.name]`, `[class.name]` | Attribute, CSS class toggle |
| `(event)="statement"` | DOM event or component output |
| `[(value)]="field"` | Two-way binding |
| `*if="expr"`, `*for="let item of items"` | Structure |
| `value \| pipe(arg)` | Pipe |
| `link="/path"` | Router link |

Expressions read the component's public and protected members. They cannot call `new`, declare functions, or assign outside event handlers. Keep logic in the class.
