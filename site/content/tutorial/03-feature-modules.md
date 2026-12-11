---
title: Feature modules and lazy loading
summary: Give the books feature a module of its own, loaded only when someone visits it.
---

So far everything lives in the root module. As an app grows, that becomes one big bag of parts. Midas apps are organized into **feature modules**: one per area of the app, each declaring its own pages and components.

## Create the books module

A feature module can be **lazily loaded**: its code is downloaded the first time someone visits one of its URLs. One command creates the module, gives it a router, and adds the lazy route to the app's router:

```mds
npx mds module create Books --route books
```

Here is what `mds` changed in `src/app.router.ts`:

```ts
{ path: "books", load: () => import("./books/books.module.js") },
```

The new module lives in `src/books/books.module.ts`, with its own (still empty) route table in `src/books/books.router.ts`. Every URL under `/books` is now handled by the books module.

## Link to it

Add navigation to the root component's view. `link` works like `href`, but navigates inside the app without reloading the page:

```file src/app.component.html
<header class="header">
  <a class="brand" link="/">{{ name }}</a>
  <nav>
    <a link="/books">Books</a>
  </nav>
</header>
<router-outlet></router-outlet>
```

```mds
npx mds verify
npx mds route list
```

`route list` now shows `/books` loading `BooksModule`.

## Checkpoint

Click **Books**: the browser downloads the books module, which has no pages yet, so you see the not-found page. In your browser's network panel you can see `books.module` arrive only when you click. In the next chapter you give it pages.

Learn more: [Modules](/guide/modules), [Routing](/guide/routing).
