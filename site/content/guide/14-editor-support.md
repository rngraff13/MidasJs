---
title: Editor support
summary: The VS Code extension and the language server check views as you type and complete component tags, inputs, members, and pipes.
---

Midas views are HTML files, but the editor understands them as Midas templates once the Midas extension is installed. It shows the same errors `mds verify` reports, while you type and before you save, and it completes and explains what a view can use.

## VS Code

Install the **Midas.js** extension. It turns on for HTML files in any folder whose `package.json` depends on `@midasjs/core` (or that has a `midas.config.json`), and leaves other HTML alone. VS Code's own HTML support keeps working alongside it.

In a view or partial you get:

| Feature | Where |
| --- | --- |
| Errors as you type | Template type errors (`TEMPLATE_TYPE`), unknown elements and pipes, bindings to inputs that do not exist, and every other check `mds verify` makes, including [architecture rules](/guide/architecture-rules). Each error links to its entry in the [error codes](/reference/error-codes). |
| Completion in expressions | The class's public and protected members, `*for` variables, `$index`, `$event` in event handlers, members after a `.` (with their types), and pipe names after `\|`. |
| Completion of tags | Components and partials the view's module can use, `router-outlet`, and `behavior` when the component owns a Behavior. |
| Completion of attributes | A component's inputs (`[book]`), outputs (`(selected)`), and two-way bindings (`[(value)]`); a partial's inputs; `*if` and `*for`; `[field]` on form controls; DOM properties and events on native elements. |
| Hover | The type of a member or variable, a component's inputs and outputs, a pipe's class. |
| Go to definition | From a member to its declaration, a tag to its component class, an input binding to the input, a pipe name to the pipe, a `*for` variable to its `let`. |

The extension also checks `midas.config.json` against its schema, so rule keys complete as you type.

Errors in TypeScript files come from VS Code's TypeScript support as usual. The Midas extension adds only Midas's own checks there, such as a component that no module declares.

## Other editors

The editor support is a standard language server, `@midasjs/language-server`. Any editor with LSP support can run it:

```bash
npm install --save-dev @midasjs/language-server
npx midas-language-server --stdio
```

Configure your editor to start that command for HTML files in the project. The server finds the project from each file's location: the nearest folder with a `tsconfig.json` whose `package.json` depends on `@midasjs/core`.

## How it works

The language server uses your project's own `@midasjs/compiler`, so the editor and `mds verify` always agree. For each view it builds the same type-check code the compiler uses to check templates, adds the text at the cursor, and asks TypeScript about it. That is why completions know exact types, including generic Abstract Components and the element type of `*for`.

Analysis runs on the whole project, so a change to a component's class or its module updates the errors in the views that use it. In a typical project an update takes well under a second.
