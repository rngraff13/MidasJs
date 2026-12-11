---
title: Components, pipes, and partials
summary: Split the UI into reusable pieces - a component with an input, a pipe that formats, and a partial view for shared markup.
---

The list page shows each book as a line of text. In this chapter you replace it with a book card, show ratings as stars, and give statuses a consistent badge. Each uses a different Midas building block.

## A component with an input

A **component** is an independent piece of UI with its own class and view. Create a card for one book:

```mds
npx mds component create BookCard --module Books
```

The card receives its book through an `@Input()`. It has no idea where books come from: its parent decides.

```file src/books/book-card.component.ts
import { Component, Input } from "@midasjs/core";
import type { Book } from "./book.js";

/** One book in a list. Presentational: it shows a book and links to it. */
@Component({ selector: "book-card", view: "./book-card.component.html" })
export class BookCardComponent {
  @Input() book!: Book;
}
```

```file src/books/book-card.component.html
<article class="book-card">
  <a class="title" [link]="'/books/' + book.id">{{ book.title }}</a>
  <span class="author">{{ book.author }}</span>
  <partial-status-badge [status]="book.status"></partial-status-badge>
  <span class="stars">{{ book.rating | stars }}</span>
</article>
```

The view already uses the two pieces you create next: a `stars` pipe and a `status-badge` partial. Here is a component running on this page:

```demo
counter
```

## A pipe that formats

A **pipe** formats a value in a view. `{{ book.rating | stars }}` calls the pipe's `transform(book.rating)`:

```mds
npx mds pipe create Stars --module Books
```

```file src/books/stars.pipe.ts
import { Pipe, type PipeTransform } from "@midasjs/core";

/** `{{ book.rating | stars }}` -> "★★★★☆". Empty for unrated books. */
@Pipe()
export class StarsPipe implements PipeTransform {
  transform(rating: number | null, max = 5): string {
    return rating === null ? "" : "★".repeat(rating) + "☆".repeat(Math.max(0, max - rating));
  }
}
```

Midas also ships `date`, `number`, `currency`, `percent`, `upper`, `lower`, and `json`.

## A partial view for shared markup

A **partial view** is reusable markup with typed inputs and no class. Use one when the same markup appears in several places but needs no behavior of its own:

```mds
npx mds partial create status-badge --module Books
```

```file src/books/status-badge.partial.html
@PartialView
@input status: string

<span class="badge" [class.reading]="status === 'reading'" [class.done]="status === 'done'">
  {{ status === "want" ? "Want to read" : status === "reading" ? "Reading" : "Read" }}
</span>
```

## Use them

The list page now shows a card per book:

```file src/books/book-list.page.html
<h1>Books</h1>

<form class="add-book" (submit)="$event.preventDefault(); add()">
  <input placeholder="Title" [(value)]="title">
  <input placeholder="Author" [(value)]="author">
  <button type="submit" [disabled]="!canAdd">Add</button>
</form>

<div class="filters">
  <button type="button" *for="let option of filters"
          [class.active]="filter === option" (click)="filter = option">{{ option }}</button>
</div>

<book-card *for="let book of books.withStatus(filter)" [book]="book"></book-card>
<p class="empty" *if="books.withStatus(filter).length === 0">No books here yet.</p>
```

The detail page shows stars, and the date through the built-in `date` pipe:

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
</div>

<h1 *if="!book">No book with id {{ id }}</h1>
```

## Add some style

Replace the stylesheet:

```file src/styles.css
:root {
  color-scheme: light dark;
  font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
  line-height: 1.5;
}

body {
  margin: 0;
}

main {
  max-width: 640px;
  margin: 0 auto;
  padding: 32px 16px;
}

.header {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  margin-bottom: 24px;
}

.brand {
  font-weight: 700;
  text-decoration: none;
  color: inherit;
}

nav {
  display: flex;
  gap: 16px;
}

.book-card {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 2px 12px;
  padding: 12px 0;
  border-bottom: 1px solid color-mix(in srgb, currentColor 15%, transparent);
}

.book-card .title {
  font-weight: 600;
}

.author,
.hint,
.empty {
  opacity: 0.7;
}

.badge {
  font-size: 0.8rem;
  padding: 1px 8px;
  border-radius: 999px;
  border: 1px solid currentColor;
  justify-self: start;
}

.badge.reading {
  color: #b8860b;
}

.badge.done {
  color: #2e8b57;
}

.stars {
  color: #b8860b;
  letter-spacing: 2px;
}

.add-book,
.filters,
.rating {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin: 12px 0;
}

.filters button.active {
  font-weight: 700;
  text-decoration: underline;
}

.danger {
  color: #c0392b;
}

.stats {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 4px 16px;
}
```

```mds
npx mds verify
npx mds component inspect BookCard
```

`component inspect` shows that `BookCard` uses the `stars` pipe and the `status-badge` partial, and which page uses the card.

## Checkpoint

The list shows cards with badges and stars, and the detail page shows a formatted date. Next, you add a way to remove books, safely.

Learn more: [Components and templates](/guide/components-and-templates), [Pipes and models](/guide/pipes-and-models), [Behaviors, partial views, and inheritance](/guide/composition), [Core API](/reference/core-api).
