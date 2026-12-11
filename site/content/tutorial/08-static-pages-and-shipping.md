---
title: Static pages and shipping
summary: Render a public page to HTML for search engines, then verify, test, and build the app.
---

Most of Reading List is an app: it runs in the browser and changes as you use it. Some pages are better as plain HTML that search engines can read, such as an About page. Midas builds both kinds from one project.

## A static page

Mark a route `render: "static"` and the build writes it as an HTML file, with its `head()` metadata and an entry in `sitemap.xml`:

```mds
npx mds page create About --module App --route about --static
```

```file src/about.page.ts
import { Page, type HasHead, type HeadDefinition } from "@midasjs/core";

/** Rendered to static HTML at build time (render: "static"). */
@Page({ view: "./about.page.html" })
export class AboutPage implements HasHead {
  head(): HeadDefinition {
    return {
      title: "About | Reading List",
      description: "The Midas.js tutorial app: a reading list built step by step.",
      canonical: "/about",
    };
  }
}
```

```file src/about.page.html
<h1>About</h1>
<p>This is the finished app from the Midas.js tutorial. Each chapter of the tutorial builds one part of it.</p>
<p>This page is static HTML written at build time. The rest of the app is a single-page application.</p>
```

```file src/app.component.html
<header class="header">
  <a class="brand" link="/">{{ name }}</a>
  <nav>
    <a link="/books">Books</a>
    <a link="/stats">Stats</a>
    <a link="/about">About</a>
  </nav>
</header>
<router-outlet></router-outlet>
```

Static pages ship no application JavaScript. Interactive pieces on a static page can be **islands**: components that are rendered into the HTML and mounted in the browser. This documentation site is built that way.

## Verify, test, and build

`mds verify` checks TypeScript, every template, and the framework's architecture rules. `mds test relevant` tells you which tests a change affects:

```mds
npx mds verify
npx mds test relevant BookService
```

Then run the tests and build:

```bash
npm test
npm run build
```

The build writes the app to `dist/`, including `dist/about/index.html` as static HTML and `sitemap.xml`.

## What you built

| Part | Midas building block |
|---|---|
| `Book` | Model |
| `BookService` | Service, shared through the root module |
| `BooksModule`, `StatsModule` | Lazily loaded feature modules with their own routers |
| `BookListPage`, `BookDetailPage`, `StatsPage`, `AboutPage` | Pages, one with a route parameter and one static |
| `BookCardComponent` | Component with an input |
| `StarsPipe` | Pipe |
| `status-badge` | Partial view |
| `ConfirmRemoveBehavior` | Behavior |
| `HasBooksGuard` | Guard |

`mds` created and wired every one of them. You wrote what only you could: the data, the logic, the markup, and the styles.

The finished app is `examples/tutorial` in the Midas repository.

Learn more: [Static pages and SEO](/guide/static-pages), [Testing](/guide/testing), [Configuration](/reference/configuration), [CLI reference](/reference/cli).
