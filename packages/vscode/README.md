# Midas.js for VS Code

Template support for [Midas.js](https://rngraff13.github.io/MidasJs/), the TypeScript-first, object-oriented frontend framework.

In views and partials:

- **Errors as you type.** Template type errors, unknown elements and pipes, undeclared inputs, and every other check `mds verify` makes, from unsaved text. Each error links to its explanation.
- **Completions.** Class members, `*for` variables, `$index`, `$event`, members after `.` with their types, pipe names after `|`, component and partial tags, and component inputs (`[book]`), outputs (`(selected)`), and two-way bindings in attribute position. Native elements get their DOM properties and events.
- **Hover** shows types and component inputs and outputs. **Go to definition** jumps from a template to the member, component, input, or pipe.
- **`midas.config.json`** is checked against its schema, with completion for [architecture rules](https://rngraff13.github.io/MidasJs/guide/architecture-rules).

The extension turns on for HTML files in projects that depend on `@midasjs/core` and leaves other HTML alone. It uses the project's own `@midasjs/compiler`, so it reports exactly what `mds verify` reports.

**Commands:** *Midas: Restart Language Server*. **Settings:** `midas.trace.server` logs the protocol to the *Midas.js* output channel.

Guide: [editor support](https://rngraff13.github.io/MidasJs/guide/editor-support). MIT licensed.
