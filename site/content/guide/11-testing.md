---
title: Testing
summary: Test services as plain classes, components and whole applications with the testers, and find the tests a change affects.
---

New projects come with [Vitest](https://vitest.dev), configured through the same `vite.config.ts` as the app, so the Midas plugin compiles your classes and views in tests too.

```bash
npm test
```

## Services

Services are ordinary classes. Construct them and call them:

```ts
import { describe, expect, it } from "vitest";
import { BookService } from "./book.service.js";

describe("BookService", () => {
  it("adds books to the want list", () => {
    const books = new BookService();
    const book = books.add("Refactoring", "Martin Fowler");
    expect(books.all()).toContain(book);
  });
});
```

If a service has dependencies, pass them to its constructor.

## Components

`ComponentTester` from `@midasjs/core/testing` mounts one component, from the module that declares it, into a jsdom document. Then act like a user and read the result:

```ts
// @vitest-environment jsdom
import { ComponentTester } from "@midasjs/core/testing";
import { afterEach, expect, it } from "vitest";
import { BookListPage } from "./book-list.page.js";
import { BookService } from "./book.service.js";
import { BooksModule } from "./books.module.js";

let tester: ComponentTester<BookListPage> | undefined;
afterEach(() => tester?.destroy());

it("adds a book from the form", () => {
  // BooksModule is lazily loaded; BookService comes from the root module.
  tester = new ComponentTester(BookListPage, { module: BooksModule, services: [BookService] });
  const before = tester.queryAll("book-card").length;

  tester.type("input[placeholder=Title]", "Refactoring");
  tester.type("input[placeholder=Author]", "Martin Fowler");
  tester.click("button[type=submit]");

  expect(tester.queryAll("book-card")).toHaveLength(before + 1);
  expect(tester.text("book-card:last-of-type .title")).toBe("Refactoring");
});
```

Every action updates the view before it returns, and an error thrown by the component fails the test. The tester's methods:

| Method | Does |
| --- | --- |
| `query(selector)`, `get(selector)`, `queryAll(selector)` | Find elements in the component (`get` throws when nothing matches). |
| `text(selector?)` | Trimmed text of an element, or of the whole component. |
| `click(target)`, `type(target, value)`, `check(target, checked?)`, `select(target, option)` | Act like a user. `select` takes an option's text, value, or index. |
| `dispatch(target, event)` | Dispatch an `Event` or an event name such as `"blur"`. |
| `setInputs(inputs)` | Change inputs, which runs `onChanges` like a parent binding would. |
| `detectChanges()`, `await settle()` | Check now, or wait for pending promises (such as an `async onInit`) and then check. |
| `instance`, `element`, `destroy()` | The component, its host element, and cleanup. |

Targets are selectors or elements. The tester's application is built from `module` alone, so list in `services` any real services the component gets from elsewhere, such as the root module. Inputs go in the options too, and are set before `onInit`:

```ts
tester = new ComponentTester(BookCardComponent, {
  module: BooksModule,
  inputs: { book: { id: "7", title: "Dune", author: "Frank Herbert", status: "done", rating: 5, addedOn: "2026-01-02" } },
});
expect(tester.text(".author")).toBe("Frank Herbert");
```

### Replacing services

Pass `replace` to use a stand-in for a service wherever the component, or anything it renders, would inject it:

```ts
const stub = { withStatus: () => [], add: () => {} };
tester = new ComponentTester(BookListPage, { module: BooksModule, replace: [[BookService, stub]] });
expect(tester.text(".empty")).toBe("No books here yet.");
```

## Whole applications

`AppTester.start` mounts the root component of an application at a URL, with routing (including lazily loaded modules), and waits for the first navigation:

```ts
// @vitest-environment jsdom
import { AppTester } from "@midasjs/core/testing";
import { expect, it } from "vitest";
import { AppComponent } from "./app.component.js";
import { AppModule } from "./app.module.js";

it("opens a book from the list", async () => {
  const tester = await AppTester.start(AppModule, AppComponent, { url: "/books" });
  tester.click("book-card .title");
  await tester.settle();
  expect(tester.url).toMatch(/^\/books\/\d+$/);

  await tester.navigate("/about");
  expect(tester.text("h1")).toBe("About");
  tester.destroy();
});
```

`services` and `replace` work here too.

## Starting a test

`mds` writes a starting test next to a Component, Page, Service, Pipe, or Guard: a smoke test that passes, plus `it.todo` entries for its inputs, outputs, and methods.

```bash
npx mds test create BookCard
```

## Which tests to run

`mds` knows which tests import what. After changing something, run the tests it affects: tests that import it directly, then tests of the things that depend on it.

```bash
npx mds test run --for BookService
```

```text
FAIL src/books/book-list.page.spec.ts > adds a book from the form
  AssertionError: expected 3 to have a length of 4 but got 3
      at src/books/book-list.page.spec.ts:21:38

FAIL: 7 passed, 1 failed, 0 skipped (3 file(s))
```

The report lists each failure with its message and location, without the runner's full output; `--json` returns the same as data. `mds test run` with no `--for` runs every test, and `--direct` runs only the tests that import the entity itself. `mds test relevant BookService` lists the tests without running them.

## What has no tests

`mds test coverage` shows, for every Component, Page, Service, Pipe, Guard, and Behavior, whether a test imports it, whether only tests of its dependents reach it, or whether nothing does:

```text
Tests by entity: 3 tested directly, 2 only through dependents, 4 not tested.

Not tested (4):
  component:BookCardComponent
  ...
```

This is coverage by entity, not by line: it says where tests are missing, not how thorough they are. For line coverage, use Vitest's `--coverage`.
