---
title: Pages and routes
summary: Add a list page and a detail page, with a route parameter that arrives as a typed input.
---

A **page** is a component that a route renders. In this chapter you add the two pages of the books feature: a list at `/books` and a detail page at `/books/:id`.

## The list page

Create the page and route it at the root of the books module (`''` means `/books` itself):

```mds
npx mds page create BookList --module Books --route ''
```

The page needs a few more operations from the service: filtering by status, changing a status, and rating. Update `BookService`:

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
}
```

Now the page. Its class holds what the view needs: the current filter and the two form fields.

```file src/books/book-list.page.ts
import { Page, type HasHead, type HeadDefinition } from "@midasjs/core";
import type { BookStatus } from "./book.js";
import { BookService } from "./book.service.js";

@Page({ view: "./book-list.page.html" })
export class BookListPage implements HasHead {
  readonly filters: readonly (BookStatus | "all")[] = ["all", "want", "reading", "done"];
  filter: BookStatus | "all" = "all";
  title = "";
  author = "";

  constructor(readonly books: BookService) {}

  get canAdd(): boolean {
    return this.title.trim() !== "" && this.author.trim() !== "";
  }

  add(): void {
    if (this.canAdd) {
      this.books.add(this.title, this.author);
      this.title = "";
      this.author = "";
    }
  }

  head(): HeadDefinition {
    return { title: "Books | Reading List" };
  }
}
```

The view uses the main template bindings. `[(value)]` binds an input both ways, `(submit)` and `(click)` handle events, `[disabled]` sets a property, and `*for` repeats an element for each item:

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

<article class="book-row" *for="let book of books.withStatus(filter)">
  <a [link]="'/books/' + book.id">{{ book.title }}</a>, {{ book.author }} ({{ book.status }})
</article>
<p class="empty" *if="books.withStatus(filter).length === 0">No books here yet.</p>
```

## The detail page and its parameter

The detail route has a parameter: `:id`. In Midas, a route parameter arrives as an `@Input()` of the same name on the page.

```mds
npx mds page create BookDetail --module Books --route :id
```

`mds` added the route and noticed something missing; check with:

```mds
npx mds verify
```

It reports `ROUTE_PARAM_NOT_INPUT`: the route captures `:id`, but the page has no `id` input yet. This is a problem `mds` knows how to fix:

```mds
npx mds repair apply
```

Now fill in the page. It looks its book up from the `id` input:

```file src/books/book-detail.page.ts
import { Input, Page, type HasHead, type HeadDefinition } from "@midasjs/core";
import type { Book, BookStatus } from "./book.js";
import { BookService } from "./book.service.js";

@Page({ view: "./book-detail.page.html" })
export class BookDetailPage implements HasHead {
  /** The `:id` route parameter. */
  @Input() id = "";

  readonly statuses: readonly BookStatus[] = ["want", "reading", "done"];

  constructor(readonly books: BookService) {}

  get book(): Book | undefined {
    return this.books.find(this.id);
  }

  head(): HeadDefinition {
    return { title: `${this.book?.title ?? "Book not found"} | Reading List` };
  }
}
```

```file src/books/book-detail.page.html
<p><a link="/books">&larr; All books</a></p>

<div *if="book">
  <h1>{{ book!.title }}</h1>
  <p class="author">by {{ book!.author }} &middot; added {{ book!.addedOn }}</p>

  <h2>Status</h2>
  <div class="filters">
    <button type="button" *for="let status of statuses" [class.active]="book!.status === status"
            (click)="books.setStatus(book!, status)">{{ status }}</button>
  </div>

  <h2>Rating</h2>
  <div class="rating">
    <button type="button" *for="let value of [1, 2, 3, 4, 5]" (click)="books.rate(book!, value)">{{ value }}</button>
    <span *if="book!.rating">Rated {{ book!.rating }} out of 5</span>
  </div>
</div>

<h1 *if="!book">No book with id {{ id }}</h1>
```

Each page also describes its document `<head>` with `head()`; the browser tab follows as you navigate.

## Test the new operations

Add a test for rating to the service's spec:

```file src/books/book.service.spec.ts
import { describe, expect, it } from "vitest";
import { BookService } from "./book.service.js";

describe("BookService", () => {
  it("adds books to the want list", () => {
    const books = new BookService();
    const book = books.add("  Refactoring ", "Martin Fowler", "2026-12-01");
    expect(book).toMatchObject({ title: "Refactoring", status: "want", rating: null, addedOn: "2026-12-01" });
    expect(books.withStatus("want")).toContain(book);
  });

  it("rating a book finishes it, and un-finishing clears the rating", () => {
    const books = new BookService();
    const book = books.find("3")!;
    books.rate(book, 4.4);
    expect(book).toMatchObject({ status: "done", rating: 4 });
    books.setStatus(book, "reading");
    expect(book.rating).toBeNull();
  });
});
```

```mds
npx mds verify
npx mds route list
```

## Checkpoint

`/books` lists your books: add one, filter by status, and open one to change its status or rate it. Next, you make the list look like more than plain text.

Learn more: [Routing](/guide/routing), [Pages and head metadata](/guide/pages-and-head), [Components and templates](/guide/components-and-templates), [Template syntax](/reference/template-syntax).
