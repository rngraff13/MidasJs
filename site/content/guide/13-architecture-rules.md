---
title: Architecture rules
summary: Write your project's own structural rules in midas.config.json; mds verify reports every violation.
---

Midas already checks the framework's rules: every component is declared by one module, services are registered, entities are visible where they are used. Architecture rules add your project's own rules, such as "feature modules do not import each other" or "pipes inject nothing". They are useful in a team, and especially with coding agents, because a rule that `mds verify` reports is a rule that gets followed.

Rules live in `midas.config.json` at the project root:

```json
{
  "$schema": "./node_modules/@midasjs/cli/schema/config.schema.json",
  "rules": [
    {
      "name": "independent-features",
      "description": "Features share code through SharedModule only.",
      "modules": "src/features/**",
      "mayImport": ["SharedModule"]
    },
    { "name": "pure-pipes", "entities": "pipe:*", "mayNotInject": ["*"] },
    { "name": "colocated", "colocate": true, "severity": "warning" }
  ]
}
```

`mds verify` reports each violation as `ARCHITECTURE_RULE`, with the rule's name and description:

```text
src/features/books/books.module.ts:6:1 error ARCHITECTURE_RULE: Rule 'independent-features': BooksModule imports ReviewsModule; it may import only 'SharedModule'. Features share code through SharedModule only.
```

`mds rule list` shows the rules and how many violations each has. The `$schema` line gives editors completion and checking for the file.

## Rules

Every rule has a `name`, and optionally a `description` (shown with each violation) and a `severity` (`"error"`, the default, or `"warning"`). Each rule is one of three kinds:

| Kind | Keys | Checks |
| --- | --- | --- |
| Imports | `modules`, and `mayImport` or `mayNotImport` | Which modules the selected modules import (`imports` in `@Module`). Lazily loaded modules are not imports. |
| Injections | `entities`, and `mayInject` or `mayNotInject` | Which services the selected entities inject through their constructors. |
| Colocation | `colocate: true`, optionally `entities` | Each entity's file is in its declaring module's directory or below it. |

`mayImport` and `mayInject` list what is allowed; anything else is a violation. An empty list (`"mayImport": []`) allows nothing. `mayNotImport` and `mayNotInject` list what is forbidden.

## Patterns

`modules`, `entities`, and the lists are patterns:

| Pattern | Matches |
| --- | --- |
| `SharedModule`, `*Service`, `Book*` | Class names. `*` matches any characters. |
| `pipe:*`, `component:*Page` | Entity ids: the kind, a colon, and the class name. |
| `src/features/**`, `src/admin/*.ts` | Source files, relative to the project root. `*` matches within a folder, `**` across folders. |

A pattern with a `/` is always a path; one with a `:` is an id; anything else is a class name.

## Examples

Keep pages thin: they get data from services in their own feature, not from the API client.

```json
{ "name": "pages-use-feature-services", "entities": "component:*Page", "mayNotInject": ["ApiClient"] }
```

Keep the shared module free of features:

```json
{ "name": "shared-stays-shared", "modules": "SharedModule", "mayImport": [] }
```

Only the admin area uses the audit service. Patterns have no negation, so select the parts of the app the rule is about:

```json
{ "name": "audit-is-admin-only", "entities": "src/features/**", "mayNotInject": ["AuditService"] }
```

Each rule is checked on its own; one rule never allows what another forbids.
