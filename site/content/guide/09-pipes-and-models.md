---
title: Pipes and models
summary: Format values in views with pipes; describe your data with models.
---

## Pipes

A pipe formats a value in a view. `value | name(args)` calls the pipe's `transform(value, ...args)`, and pipes chain left to right:

```html
<p>{{ post.published | date("long") }}</p>
<p>{{ price | currency("EUR") }}</p>
<p>{{ summary | excerpt(60) | upper }}</p>
```

### Built-in pipes

Built-in pipes are available in every view without registration:

| Pipe | Arguments | Example |
|---|---|---|
| `date` | `format` (`"short"`, `"medium"`, `"long"`, `"full"`, or `Intl.DateTimeFormatOptions`), `locale` | `{{ added \| date("long") }}` |
| `number` | `Intl.NumberFormatOptions`, `locale` | `{{ ratio \| number({ maximumFractionDigits: 1 }) }}` |
| `currency` | currency code (default `"USD"`), options, `locale` | `{{ total \| currency("EUR") }}` |
| `percent` | options, `locale` | `{{ 0.25 \| percent }}` |
| `upper`, `lower` | | `{{ name \| upper }}` |
| `json` | indent | `{{ state \| json }}` |

`null` and `undefined` render as empty text, and a calendar date like `"2026-11-08"` is read as that day in local time.

### Your own pipes

```ts
@Pipe()
export class ExcerptPipe implements PipeTransform {
  transform(text: string | null | undefined, length = 80): string {
    return !text || text.length <= length ? (text ?? "") : `${text.slice(0, length).trimEnd()}…`;
  }
}
```

- The template name comes from the class name (`ExcerptPipe` becomes `excerpt`), or set it with `@Pipe({ name: "short" })`.
- Pipes are **pure** by default: they run again only when the value or an argument changes. `@Pipe({ pure: false })` runs on every check, for pipes that depend on time or other state.
- Declare pipes in a module's `pipes`, and `exports` to share them. Pipes may inject services.

```bash
npx mds pipe create Excerpt --module Shared --export
```

Pipes are allowed in value bindings, not in event handlers. In an expression, `|` binds looser than arithmetic but tighter than `?:` and `&&`, so parenthesize: `{{ free ? "Free" : (price | currency) }}`.

## Models

A model describes data. It is either an interface (or type alias) with a `/** @model */` comment, or a class with `@Model()`:

```ts
/** @model */
export interface Book {
  id: string;
  title: string;
}

@Model()
export class Plan {
  constructor(readonly name: string, readonly monthly: number | null) {}
  get free(): boolean { return this.monthly === null; }
}
```

A `@Model` class may have fields, a constructor, and getters, but no methods or setters (`MODEL_HAS_BEHAVIOR`): behavior belongs in services. Models have no runtime role; they make your data visible to `mds`, which can tell you everything that uses a model:

```bash
npx mds model create Invoice --dir src/billing --interface
npx mds model inspect Book
```
