---
title: Testing
summary: Test services as plain classes, components in jsdom, and find the tests a change affects.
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

To test a component, create an application around the module that declares it and mount the component in a DOM. Use Vitest's `jsdom` environment:

```ts
// @vitest-environment jsdom
import { Application } from "@midasjs/core";
import { expect, it } from "vitest";
import { CounterComponent } from "./counter.component.js";
import { SharedModule } from "./shared.module.js";

it("counts clicks", () => {
  const app = new Application(SharedModule);
  const ref = app.mount(CounterComponent, document.createElement("div"));
  ref.hostElement.querySelector("button")!.click();
  app.detectChanges();
  expect(ref.hostElement.textContent).toContain("1");
  app.destroy();
});
```

`ref.instance` is the component, so you can set inputs before calling `app.detectChanges()`. A dedicated testing API is planned; this pattern will keep working.

## Which tests to run

`mds` knows which tests import what. After changing something, ask for the tests it affects: tests that import it directly come first, then tests of the things that depend on it.

```bash
npx mds test relevant BookService
```

The output ends with the command to run exactly those tests.
