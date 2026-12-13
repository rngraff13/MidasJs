---
title: Template syntax
summary: Every binding, structural attribute, special element, and expression rule in Midas views.
---

Views are HTML files. The compiler parses them ahead of time, checks every expression against the component's class, and generates the code that renders them.

## Bindings

| Syntax | On a native element | On a component element |
|---|---|---|
| `{{ expr }}` | Text content | Text content |
| `name="text"` | Attribute | Input `name` (string), or attribute when there is no such input |
| `[name]="expr"` | DOM property | Input `name` |
| `[attr.name]="expr"` | Attribute; `null`, `undefined`, or `false` removes it | Attribute on the host element |
| `[class.name]="expr"` | Toggles a CSS class | Toggles a CSS class on the host |
| `(name)="statements"` | DOM event; `$event` is the event | Output `name`; `$event` is the emitted value |
| `[(name)]="field"` | Two-way: `value` and `checked` on `<input>`, `value` on `<textarea>` and `<select>` | Two-way: input `name` plus output `nameChange` |
| `[field]="expr"` | Binds a [form `Field`](/guide/forms) to `<input>`, `<textarea>`, or `<select>`: value, touched, `disabled`, `aria-invalid` | Input `field` |
| `link="/path"`, `[link]="expr"` | Router link; sets `href` on `<a>` | |

`[innerHTML]`, `[outerHTML]`, `[srcdoc]`, and `on*` properties are not allowed (`UNSAFE_BINDING`): Midas never inserts HTML from strings.

## Structure

| Syntax | Meaning |
|---|---|
| `*if="expr"` | Renders the element when `expr` is truthy |
| `*for="let item of items"` | Repeats the element for each item of an iterable; `$index` is the position |

An element may have one structural attribute. Nest elements to combine them. `*for` keeps elements for items that stay in the list, so focus and input state survive reordering.

## Special elements

| Element | Meaning |
|---|---|
| `<router-outlet>` | Where the router renders the routed component |
| `<behavior [use]="field">` | Places a behavior's view (see [composition](/guide/composition)) |
| `<partial-name [input]="expr">` | Places the partial view `name.partial.html` |
| `<x-y island>` | On a static page, renders the component and mounts it in the browser (see [static pages](/guide/static-pages)) |

## Expressions

Expressions are TypeScript expressions evaluated against the component instance: `{{ title }}` reads `this.title`. They may use:

- members of the class (public and protected), locals from `*for`, `$index`, and `$event` in event handlers;
- property access, optional chaining (`?.`), non-null assertions (`!`), method calls, operators, conditionals, array and object literals, and template strings;
- pipes: `value | name(arg)`.

They may not use `new`, arrow or function expressions, `typeof`, `delete`, `await`, `++` / `--`, the comma operator, or type assertions. Assignments are allowed only in event handlers, where several statements are separated with `;`:

```html
<button (click)="count = count + 1; save()">Add</button>
```

## Pipes

`value | name`, `value | name(arg1, arg2)`, and chains `value | a | b(1)`. In templates `|` is always a pipe. It binds looser than arithmetic and comparison but tighter than `&&`, `||`, `??`, and `?:`: parenthesize when mixing. Pipes are not allowed in event handlers or two-way targets. See [pipes](/guide/pipes-and-models).

## Other rules

- Component element names contain a hyphen. A component element may not have content.
- Every non-void element needs a closing tag; `<br>`, `<input>`, `<img>`, and other void elements do not.
- Comments and whitespace-only text are dropped. Common named entities (`&amp;`, `&nbsp;`, `&larr;`, `&middot;`, ...) and numeric entities are decoded.
- Every expression is type-checked; errors point to the template line and column.
