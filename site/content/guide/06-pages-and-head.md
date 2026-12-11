---
title: Pages and head metadata
summary: Pages are routed components; head() describes the document's title, description, and social metadata.
---

A page is a component that a route renders. Mark it with `@Page` instead of `@Component`:

```ts
@Page({ view: "./pricing.page.html" })
export class PricingPage implements HasHead {
  head(): HeadDefinition {
    return {
      title: "Pricing | Acme",
      description: "Plans for teams of every size.",
      canonical: "/pricing",
    };
  }
}
```

- A page needs no selector: it is derived from the class name (`PricingPage` becomes `pricing-page`).
- Pages are declared in a module's `components`, like any component.
- A page is never placed by element in a view (`PAGE_USED_AS_ELEMENT`). If you need its markup elsewhere, extract a component or a partial view.

```bash
npx mds page create Pricing --module App --route pricing
npx mds page list
```

## head()

Any root or routed component can implement `HasHead`. Midas re-evaluates `head()` after every check, so it may depend on data that loads asynchronously, and applies it to the document. In the browser the tab title follows navigation; in static pages the tags are written into the HTML.

| Field | Written as |
|---|---|
| `title` | `<title>`, and `og:title` unless set in `meta` |
| `description` | `<meta name="description">`, and `og:description` |
| `canonical` | `<link rel="canonical">`, and `og:url`. Relative URLs become absolute in static output. |
| `robots` | `<meta name="robots">`; `"noindex"` also keeps the page out of the sitemap |
| `meta` | More tags: keys with `:` (`og:image`) become `property`, others `name` |
| `structuredData` | JSON-LD objects, each in `<script type="application/ld+json">` |

## Merging

The root component's `head()` provides defaults, and the routed page overrides them, field by field. `meta` keys are merged and `structuredData` entries are combined. The tags in your `index.html` are the lowest layer.

```ts
// AppComponent: defaults for every page
head(): HeadDefinition {
  return { title: "Acme", meta: { "og:site_name": "Acme" } };
}
```
