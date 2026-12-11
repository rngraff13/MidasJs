---
title: Guards
summary: Add a statistics feature in its own lazy module, protected by a guard.
---

In this chapter you add a statistics page. It lives in a second feature module and is protected by a **guard**: statistics only make sense once there are books.

## The guard

A guard decides whether a navigation may happen. Its `canActivate()` returns `true` to allow it, `false` to cancel it, or a path to redirect to:

```mds
npx mds guard create HasBooks --dir src/stats
```

```file src/stats/has-books.guard.ts
import { Guard, type CanActivate, type GuardResult } from "@midasjs/core";
import { BookService } from "../books/book.service.js";

/** Statistics need books: with an empty list, send the reader to add some. */
@Guard()
export class HasBooksGuard implements CanActivate {
  constructor(private readonly books: BookService) {}

  canActivate(): GuardResult {
    return this.books.all().length > 0 || "/books";
  }
}
```

## The stats feature

Create the module, its page, and put the guard on its route, all with `mds`:

```mds
npx mds module create Stats --route stats
npx mds page create Stats --module Stats --route ''
npx mds route guard stats HasBooks
```

Guards run before a lazy module is downloaded, so a guarded feature costs nothing until it is allowed.

The service gets one more operation:

```file src/books/book.service.ts
import { Service } from "@midasjs/core";
import type { Book, BookStatus } from "./book.js";

/**
 * The reading list. Registered in AppModule, so the lazily loaded Books and
 * Stats modules share one instance.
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

  /** Average rating of finished books, or null when none are rated. */
  averageRating(): number | null {
    const rated = this.books.filter((book) => book.rating !== null);
    return rated.length ? rated.reduce((sum, book) => sum + book.rating!, 0) / rated.length : null;
  }
}
```

The stats page uses `BookService` from the root module. Because the service is registered there, the lazily loaded Books and Stats modules share the same list.

```file src/stats/stats.page.ts
import { Page, type HasHead, type HeadDefinition } from "@midasjs/core";
import { BookService } from "../books/book.service.js";

@Page({ view: "./stats.page.html" })
export class StatsPage implements HasHead {
  constructor(readonly books: BookService) {}

  count(status: "want" | "reading" | "done"): number {
    return this.books.withStatus(status).length;
  }

  head(): HeadDefinition {
    return { title: "Statistics | Reading List" };
  }
}
```

```file src/stats/stats.page.html
<h1>Statistics</h1>
<dl class="stats">
  <dt>Want to read</dt><dd>{{ count("want") }}</dd>
  <dt>Reading</dt><dd>{{ count("reading") }}</dd>
  <dt>Read</dt><dd>{{ count("done") }}</dd>
  <dt>Average rating</dt><dd>{{ books.averageRating() === null ? "none yet" : (books.averageRating() | number({ maximumFractionDigits: 1 })) }}</dd>
</dl>
<p class="hint">This page lives in a lazily loaded module, behind a guard.</p>
```

Test the new operation:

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

  it("averages the ratings of rated books", () => {
    const books = new BookService();
    books.rate(books.find("2")!, 3);
    expect(books.averageRating()).toBe(4);
  });
});
```

## Link to it

Add **Stats** to the navigation, and a summary with links to the home page:

```file src/app.component.html
<header class="header">
  <a class="brand" link="/">{{ name }}</a>
  <nav>
    <a link="/books">Books</a>
    <a link="/stats">Stats</a>
  </nav>
</header>
<router-outlet></router-outlet>
```

```file src/home.page.html
<h1>Your reading list</h1>
<p>{{ books.withStatus("reading").length }} in progress, {{ books.withStatus("want").length }} waiting, {{ books.withStatus("done").length }} read.</p>
<p><a link="/books">Open the list</a> &middot; <a link="/stats">See statistics</a></p>
```

```mds
npx mds verify
npx mds route list
npx mds guard inspect HasBooks
```

## Checkpoint

**Stats** shows counts and an average rating. Remove every book and try **Stats** again: the guard sends you to `/books`. Last, you add a public page and ship the app.

Learn more: [Routing](/guide/routing), [Modules](/guide/modules).
