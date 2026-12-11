---
title: Models and services
summary: Describe your data with a Model, keep it in a Service, and show it on the home page.
---

A reading list is a list of books. In this chapter you describe what a book is, create a service that holds the list, and use the service from the home page.

## Describe a book

A **model** describes your data. It is plain data: fields, no methods. Create one:

```mds
npx mds model create Book --dir src/books --interface
```

`mds` created `src/books/book.ts` with a placeholder field. Replace its contents:

```file src/books/book.ts
/** Where a book is on the reading list. */
export type BookStatus = "want" | "reading" | "done";

/** @model */
export interface Book {
  id: string;
  title: string;
  author: string;
  status: BookStatus;
  /** 1 to 5 stars, once read. */
  rating: number | null;
  /** ISO date, e.g. "2026-11-20". */
  addedOn: string;
}
```

The `/** @model */` comment marks the interface as a model. Nothing changes at runtime, but `mds` now knows about it: `mds model inspect Book` will list every part of the app that uses books.

## Keep the list in a service

A **service** holds state and logic. Components receive services through their constructors, so no component has to know where the data comes from. Create one and register it in the root module:

```mds
npx mds service create Book --module App --dir src/books
```

Registering `BookService` in `AppModule` makes it a single instance for the whole app, so every part of the app sees the same list. Write the first version of the service:

```file src/books/book.service.ts
import { Service } from "@midasjs/core";
import type { Book } from "./book.js";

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

  find(id: string): Book | undefined {
    return this.books.find((book) => book.id === id);
  }

  add(title: string, author: string, today = new Date().toISOString().slice(0, 10)): Book {
    const book: Book = { id: String(this.nextId++), title: title.trim(), author: author.trim(), status: "want", rating: null, addedOn: today };
    this.books = [...this.books, book];
    return book;
  }
}
```

## Test it

Services are ordinary classes, so they test without any setup. Add a test next to the service:

```file src/books/book.service.spec.ts
import { describe, expect, it } from "vitest";
import { BookService } from "./book.service.js";

describe("BookService", () => {
  it("adds books to the want list", () => {
    const books = new BookService();
    const book = books.add("  Refactoring ", "Martin Fowler", "2026-12-01");
    expect(book).toMatchObject({ title: "Refactoring", status: "want", rating: null, addedOn: "2026-12-01" });
    expect(books.all()).toContain(book);
  });
});
```

Run it with `npm test`. Later, `mds test relevant` will tell you which tests a change affects.

## Use the service on the home page

The home page asks for `BookService` in its constructor. Midas creates the page and passes the service in: this is **dependency injection**.

```file src/home.page.ts
import { Page, type HasHead, type HeadDefinition } from "@midasjs/core";
import { BookService } from "./books/book.service.js";

@Page({ view: "./home.page.html" })
export class HomePage implements HasHead {
  constructor(readonly books: BookService) {}

  head(): HeadDefinition {
    return { title: "Reading List" };
  }
}
```

```file src/home.page.html
<h1>Your reading list</h1>
<p>You have {{ books.all().length }} books on your list.</p>
```

`{{ }}` shows a value from the page's class. Views are compiled ahead of time and type-checked against the class, so a typo such as `books.al()` is an error, not a blank page.

## Remove what you don't need

The template's greeting service has done its job. Delete it and its test:

```delete
src/greeting.service.ts
src/greeting.service.spec.ts
```

Then remove it from the root module, which now registers only `BookService`:

```file src/app.module.ts
import { Module } from "@midasjs/core";
import { AppComponent } from "./app.component.js";
import { AppRouter } from "./app.router.js";
import { BookService } from "./books/book.service.js";
import { HomePage } from "./home.page.js";
import { NotFoundPage } from "./not-found.page.js";

@Module({
  components: [AppComponent, HomePage, NotFoundPage],
  services: [BookService],
  router: AppRouter,
})
export class AppModule {}
```

Check that everything still fits together:

```mds
npx mds verify
```

## Checkpoint

The home page says "You have 3 books on your list." Next, you give the books a feature of their own.

Learn more: [Services and dependency injection](/guide/services-and-di), [Pipes and models](/guide/pipes-and-models), [Testing](/guide/testing), [Template syntax](/reference/template-syntax).
