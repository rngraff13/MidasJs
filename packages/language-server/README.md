# @midasjs/language-server

The language server for Midas.js templates. In views (`*.component.html`, `*.page.html`, `*.behavior.html`) and partials (`*.partial.html`) it provides:

- **Errors as you type**: every check `mds verify` makes, including template type errors, from unsaved text.
- **Completions**: class members, `*for` variables, `$event`, members after `.`, pipe names, component and partial tags, and inputs, outputs, and events in attribute position.
- **Hover** with types, and **go to definition** from a template into TypeScript.

It analyzes with the project's own `@midasjs/compiler`, so the editor and `mds verify` always agree.

> **Release candidate.** Midas.js is at `1.0.0-rc`. See the [versioning policy](https://rngraff13.github.io/MidasJs/reference/versioning).

## VS Code

Install the **Midas.js** extension; it includes this server. Nothing else to set up.

## Other editors

```bash
npm install --save-dev @midasjs/language-server@next
npx midas-language-server --stdio
```

Have your editor start that command for HTML files. It finds the project from each file: the nearest folder with a `tsconfig.json` whose `package.json` depends on `@midasjs/core`.

To embed the server, `startServer(connection)` serves a `vscode-languageserver` connection.

Guide: [editor support](https://rngraff13.github.io/MidasJs/guide/editor-support). Requires Node.js `^22.22.2`, `^24.15.0`, or `>=26`. MIT licensed.
