---
title: Behaviors
summary: Reuse an interaction - confirm before removing - without turning it into a mini-component.
---

Removing a book should ask first. "Ask before acting" is an interaction you will want in many places, so it should be reusable. That is what a **behavior** is for.

## What a behavior is

A behavior is a reusable piece of interaction with its own view. Unlike a component, it is not independent:

- The page that uses it **owns** it: the page receives it through its constructor, configures it, and decides what happens when the interaction completes.
- It injects nothing but `ChangeDetector`, so it cannot reach into your app's data. Its view contains only plain HTML and partial views.

These rules keep behaviors small. If something needs application data or child components, it is a component.

## Create it

```mds
npx mds behavior create ConfirmRemove --module Books
```

The behavior owns only the interaction: a button, a pending state, and an event when the user confirms.

```file src/books/confirm-remove.behavior.ts
import { Behavior, EventEmitter } from "@midasjs/core";

/**
 * A remove button that asks before it acts. The owning page decides what
 * removing means by subscribing to `confirmed`; the Behavior owns only the
 * interaction (Behaviors inject nothing but ChangeDetector).
 */
@Behavior({ view: "./confirm-remove.behavior.html" })
export class ConfirmRemoveBehavior {
  label = "Remove";
  pending = false;
  readonly confirmed = new EventEmitter<void>();

  ask(): void {
    this.pending = true;
  }

  confirm(): void {
    this.pending = false;
    this.confirmed.emit();
  }

  cancel(): void {
    this.pending = false;
  }

  dispose(): void {
    this.pending = false;
  }
}
```

```file src/books/confirm-remove.behavior.html
<span class="confirm-remove">
  <button type="button" class="danger" *if="!pending" (click)="ask()">{{ label }}</button>
  <span *if="pending">
    Remove this book?
    <button type="button" class="danger" (click)="confirm()">Yes, remove</button>
    <button type="button" (click)="cancel()">Keep it</button>
  </span>
</span>
```

Try it:

```demo
confirm
```

## Use it on the detail page

First, the service needs a way to remove a book:

```file src/books/book.service.ts
import { Service } from "@midasjs/core";
import type { Book, BookStatus } from "./book.js";

/**
 * The reading list. Registered in AppModule, so the whole app shares one
 * instance.
 */
@Service()
export class BookService {
  private nextId = 4;
  private books: Book[] = [
    { id: "1", title: "The Pragmatic Programmer", author: "Hunt & Thomas", status: "done", rating: 5, addedOn: "2026-10-02" },
    { id: "2", title: "Designing Data-Intensive Applications", author: "Martin Kleppmann", status: "reading", rating: null, addedOn: "2026-11-01" },
    { id: "3", title: "A Philosophy of Software Design", author: "John Ousterhout", status: "want", rating: null, addedOn: "2026-11-20" },
  ];

  all(): readonly Book[] {
    return this.books;
  }

  withStatus(status: BookStatus | "all"): readonly Book[] {
    return status === "all" ? this.books : this.books.filter((book) => book.status === status);
  }

  find(id: string): Book | undefined {
    return this.books.find((book) => book.id === id);
  }

  add(title: string, author: string, today = new Date().toISOString().slice(0, 10)): Book {
    const book: Book = { id: String(this.nextId++), title: title.trim(), author: author.trim(), status: "want", rating: null, addedOn: today };
    this.books = [...this.books, book];
    return book;
  }

  setStatus(book: Book, status: BookStatus): void {
    book.status = status;
    if (status !== "done") {
      book.rating = null;
    }
  }

  rate(book: Book, rating: number): void {
    book.status = "done";
    book.rating = Math.min(5, Math.max(1, Math.round(rating)));
  }

  remove(book: Book): void {
    this.books = this.books.filter((candidate) => candidate !== book);
  }
}
```

The page asks for the behavior in its constructor, like a service. It gets its own instance, sets the label, and decides what confirming means: remove the book and go back to the list. `Navigation` is injected the same way, to navigate from code.

```file src/books/book-detail.page.ts
import { Input, Navigation, Page, type HasHead, type HeadDefinition } from "@midasjs/core";
import type { Book, BookStatus } from "./book.js";
import { BookService } from "./book.service.js";
import { ConfirmRemoveBehavior } from "./confirm-remove.behavior.js";

@Page({ view: "./book-detail.page.html" })
export class BookDetailPage implements HasHead {
  /** The `:id` route parameter. */
  @Input() id = "";

  readonly statuses: readonly BookStatus[] = ["want", "reading", "done"];

  constructor(
    readonly books: BookService,
    private readonly navigation: Navigation,
    readonly remove: ConfirmRemoveBehavior,
  ) {
    remove.label = "Remove from list";
    remove.confirmed.subscribe(() => {
      if (this.book) {
        this.books.remove(this.book);
      }
      void this.navigation.navigate("/books");
    });
  }

  get book(): Book | undefined {
    return this.books.find(this.id);
  }

  head(): HeadDefinition {
    return { title: `${this.book?.title ?? "Book not found"} | Reading List` };
  }
}
```

`<behavior [use]="remove">` places the behavior's view in the page:

```file src/books/book-detail.page.html
<p><a link="/books">&larr; All books</a></p>

<div *if="book">
  <h1>{{ book!.title }}</h1>
  <p class="author">by {{ book!.author }} &middot; added {{ book!.addedOn | date("long") }}</p>

  <h2>Status</h2>
  <div class="filters">
    <button type="button" *for="let status of statuses" [class.active]="book!.status === status"
            (click)="books.setStatus(book!, status)">{{ status }}</button>
  </div>

  <h2>Rating</h2>
  <div class="rating">
    <button type="button" *for="let value of [1, 2, 3, 4, 5]" (click)="books.rate(book!, value)">{{ value }}</button>
    <span class="stars">{{ book!.rating | stars }}</span>
  </div>

  <behavior [use]="remove"></behavior>
</div>

<h1 *if="!book">No book with id {{ id }}</h1>
```

```mds
npx mds verify
npx mds behavior inspect ConfirmRemove
```

## Checkpoint

Open a book and remove it: the page asks first, then takes you back to the list. Next, you add statistics behind a guard.

Learn more: [Behaviors, partial views, and inheritance](/guide/composition), [Services and dependency injection](/guide/services-and-di).
