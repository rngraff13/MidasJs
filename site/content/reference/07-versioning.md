---
title: Versioning and stability
summary: What the 1.0 compatibility promise covers, how deprecations work, and what may change in any release.
---

From 1.0.0, Midas follows [semantic versioning](https://semver.org). An application written for 1.0 keeps building and running on every later 1.x release. Breaking changes wait for 2.0, and the changelog explains how to migrate.

## Packages are released together

`@midasjs/core`, `@midasjs/compiler`, `@midasjs/cli`, and `create-midas` always share one version number. Install matching versions; the packages depend on each other at exactly their own version.

## What is covered

A minor or patch release does not break:

- **The runtime API**: every export of `@midasjs/core` and `@midasjs/core/testing` ([core API](/reference/core-api)), including decorator options and lifecycle hooks.
- **The build plugin**: `midas()` from `@midasjs/compiler/vite` and its options.
- **Views**: the [template syntax](/reference/template-syntax), including Partial View headers.
- **Project conventions**: file names, `mds` entity names, and the structure the project templates create.
- **The `mds` command line**: command names, arguments, and options, as `mds capabilities` lists them.
- **`mds --json` output**: within `schemaVersion` 1, fields are added but never renamed, removed, or given a different type. The envelope's schema ships in `@midasjs/cli/schema/envelope.schema.json`.
- **[Error codes](/reference/error-codes)**: a code never changes meaning or disappears while the condition it reports can still happen.

The repository checks the first and fifth points in CI: a report of the public types (`api/`) and a snapshot of every command's `--json` structure must match, so changes to them are deliberate.

## What is not covered

These may change in any release:

- Entry points for the packages' own use: `@midasjs/core/internal`, `@midasjs/core/routing`, `@midasjs/compiler` (its main entry), and the library entry of `@midasjs/cli`. Applications do not need them.
- Anything marked `@internal`, and members that are not in the published types.
- The wording of messages, and the text (non-`--json`) output of `mds`. Match on codes and `--json` fields, not on text.
- The semantic index file (`.midas/index.json`) and the compiled output of views. Both are regenerated.
- The exact code `mds` generates, as long as it follows the project conventions.
- New diagnostics. A release may report a problem that earlier releases missed. It does not stop a working application from running, but `mds verify` may begin to warn.

## Additions

Minor releases add features: new exports, decorator options, template features, `mds` commands and options, `--json` fields, and error codes. Code that switches over all error codes, or over all fields of a result, should expect new ones.

## Deprecation

When something covered here needs to change, it is deprecated first:

1. It is marked `@deprecated` in its doc comment (editors show it crossed out) and in the documentation, with what to use instead.
2. It keeps working for the rest of the major version.
3. It is removed in the next major version, and the changelog lists it with the replacement.

## Supported platforms

Each release states the Node.js versions it supports in `engines`. Support for a Node.js version that has reached its end of life may be dropped in a minor release, and the changelog says so. The supported TypeScript version range follows the same rule.
