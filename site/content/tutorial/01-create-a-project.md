---
title: Create a project
summary: Start a new Midas app, run it, and learn your way around with mds.
---

In this tutorial you build **Reading List**, an app for tracking the books you want to read, are reading, and have read. Each chapter adds one part of Midas and ends with an app that runs. By the end you will have used every core building block: models, services, modules, pages, routes, components, pipes, partial views, behaviors, guards, and static pages.

You will create and wire most of the app with `mds`, the Midas command line. It knows your app's architecture: it creates files, registers them in the right module, adds routes, and checks the result. You write the parts that are yours: the logic, the markup, and the styles.

## Create the app

You need Node.js 22.22.2 or later (or 24.15+, or 26+). Create a project from the `app` template, install it, and start the development server:

```bash
npm create midas@beta reading-list
cd reading-list
npm install
npm run dev
```

Open the URL Vite prints. You see a greeting with a name field: type in it and the heading follows. That is two-way binding, which you will use again in chapter 4.

## Look around

The template gives you a small, complete app:

| File | What it is |
|---|---|
| `src/main.ts` | Creates the `Application` and mounts the root component |
| `src/app.module.ts` | The root **module**: what the app declares and registers |
| `src/app.router.ts` | The route table |
| `src/app.component.ts` / `.html` | The root **component**: a header and a `<router-outlet>` |
| `src/home.page.ts` / `.html` | A **page**: a component that a route renders |
| `src/greeting.service.ts` | A **service**, with its test |
| `AGENTS.md` | Instructions for coding agents: use `mds` |

Every Midas app has this shape. A module declares the parts of the app, a router maps URLs to pages, and the root component hosts whatever page the router chooses.

## Ask mds

Instead of opening files to find out how the app is put together, ask `mds`:

```mds
npx mds guide
npx mds application inspect
npx mds route list
```

`mds guide` summarizes the project and lists the commands for each kind of change; it is the best first command in any Midas project. `application inspect` shows how the app starts, and `route list` shows every route and how it is rendered.

## Checkpoint

You have a running app and know where things live. Next, you give it some data.

Learn more: [Overview](/guide/overview), [Working with coding agents](/guide/working-with-agents), [Project structure](/reference/project-structure), [CLI reference](/reference/cli).
