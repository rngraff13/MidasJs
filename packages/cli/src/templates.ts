// Project templates for `mds project create`. Each returns path -> content.

export type TemplateName = "app" | "site";

export const TEMPLATES: Readonly<Record<TemplateName, string>> = {
  app: "A single-page application: routed Pages, a Service, and a test.",
  site: "A static, SEO-friendly site: Pages rendered to HTML at build time, head() metadata, a sitemap, and a test.",
};

/** The Midas version new projects depend on: the release this CLI belongs to. */
const MIDAS_VERSION = "^0.1.0-beta.0";

function title(name: string): string {
  return name
    .split(/[-_]/)
    .filter(Boolean)
    .map((word) => word[0]!.toUpperCase() + word.slice(1))
    .join(" ");
}

export function templateFiles(name: string, template: TemplateName): Record<string, string> {
  const site = template === "site";
  const appTitle = title(name);
  const render = site ? `, render: "static"` : "";
  return {
    "package.json": `${JSON.stringify(
      {
        name,
        private: true,
        version: "0.0.0",
        type: "module",
        scripts: { dev: "vite", build: "vite build", preview: "vite preview", test: "vitest run", mds: "mds" },
        dependencies: { "@midasjs/core": MIDAS_VERSION },
        devDependencies: {
          "@midasjs/cli": MIDAS_VERSION,
          "@midasjs/compiler": MIDAS_VERSION,
          jsdom: "^30.1.1",
          typescript: "~6.0.3",
          vite: "^8.3.1",
          vitest: "^5.0.3",
        },
      },
      null,
      2,
    )}\n`,

    "tsconfig.json": `{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "lib": ["ES2023", "DOM", "DOM.Iterable", "ESNext.Decorators"],
    "strict": true,
    "noEmit": true,
    "skipLibCheck": true,
    "verbatimModuleSyntax": true,
    "types": []
  },
  "include": ["src"]
}
`,

    "vite.config.ts": `import { midas } from "@midasjs/compiler/vite";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [midas(${site ? `{
    // Routes marked render: "static" become HTML files on \`vite build\`.
    static: { siteUrl: "https://example.com" },
  }` : ""})],
});
`,

    "index.html": `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${appTitle}</title>
    <link rel="stylesheet" href="/src/styles.css" />
  </head>
  <body>
    <main id="app"></main>
    <script type="module" src="/src/main.ts"></script>
  </body>
</html>
`,

    "src/main.ts": `import { Application } from "@midasjs/core";
import { AppComponent } from "./app.component.js";
import { AppModule } from "./app.module.js";

new Application(AppModule).mount(AppComponent, document.getElementById("app")!);
`,

    "src/app.module.ts": `import { Module } from "@midasjs/core";
import { AppComponent } from "./app.component.js";
import { AppRouter } from "./app.router.js";
import { GreetingService } from "./greeting.service.js";
import { HomePage } from "./home.page.js";
import { NotFoundPage } from "./not-found.page.js";
${site ? `import { AboutPage } from "./about.page.js";\n` : ""}
@Module({
  components: [AppComponent, HomePage, ${site ? "AboutPage, " : ""}NotFoundPage],
  services: [GreetingService],
  router: AppRouter,
})
export class AppModule {}
`,

    "src/app.router.ts": `import { Router } from "@midasjs/core";
import { HomePage } from "./home.page.js";
import { NotFoundPage } from "./not-found.page.js";
${site ? `import { AboutPage } from "./about.page.js";\n` : ""}
@Router({
  routes: [
    { path: "", component: HomePage${render} },
${site ? `    { path: "about", component: AboutPage${render} },\n` : ""}    { path: "**", component: NotFoundPage${render} },
  ],
})
export class AppRouter {}
`,

    "src/app.component.ts": `import { Component, type HasHead, type HeadDefinition } from "@midasjs/core";

/** The root Component: navigation and the routed Page. */
@Component({ selector: "app-root", view: "./app.component.html" })
export class AppComponent implements HasHead {
  readonly name = ${JSON.stringify(appTitle)};

  /** Defaults for every page; Pages override them. */
  head(): HeadDefinition {
    return { title: this.name };
  }
}
`,

    "src/app.component.html": `<header class="header">
  <a class="brand" link="/">{{ name }}</a>
${site ? `  <nav><a link="/about">About</a></nav>\n` : ""}</header>
<router-outlet></router-outlet>
`,

    "src/greeting.service.ts": `import { Service } from "@midasjs/core";

/** Application state lives in Services, scoped by the module that registers them. */
@Service()
export class GreetingService {
  greet(name: string): string {
    return \`Hello, \${name.trim() || "world"}!\`;
  }
}
`,

    "src/greeting.service.spec.ts": `import { describe, expect, it } from "vitest";
import { GreetingService } from "./greeting.service.js";

describe("GreetingService", () => {
  it("greets by name, or the world", () => {
    const greetings = new GreetingService();
    expect(greetings.greet("Ada")).toBe("Hello, Ada!");
    expect(greetings.greet("  ")).toBe("Hello, world!");
  });
});
`,

    "src/home.page.ts": site
      ? `import { Page, type HasHead, type HeadDefinition } from "@midasjs/core";
import { GreetingService } from "./greeting.service.js";

@Page({ view: "./home.page.html" })
export class HomePage implements HasHead {
  constructor(readonly greetings: GreetingService) {}

  head(): HeadDefinition {
    return { title: ${JSON.stringify(appTitle)}, description: ${JSON.stringify(`${appTitle}, built with Midas.js.`)}, canonical: "/" };
  }
}
`
      : `import { Page, type HasHead, type HeadDefinition } from "@midasjs/core";
import { GreetingService } from "./greeting.service.js";

@Page({ view: "./home.page.html" })
export class HomePage implements HasHead {
  name = "";

  constructor(readonly greetings: GreetingService) {}

  head(): HeadDefinition {
    return { title: ${JSON.stringify(`Home | ${appTitle}`)} };
  }
}
`,

    "src/home.page.html": site
      ? `<h1>{{ greetings.greet(${JSON.stringify(appTitle)}) }}</h1>
<p>This page is static HTML, written at build time. Edit <code>src/home.page.html</code> to change it.</p>
`
      : `<h1>{{ greetings.greet(name) }}</h1>
<label>
  Your name
  <input [(value)]="name" placeholder="world">
</label>
`,

    ...(site
      ? {
          "src/about.page.ts": `import { Page, type HasHead, type HeadDefinition } from "@midasjs/core";

@Page({ view: "./about.page.html" })
export class AboutPage implements HasHead {
  head(): HeadDefinition {
    return { title: ${JSON.stringify(`About | ${appTitle}`)}, description: "About this site.", canonical: "/about" };
  }
}
`,
          "src/about.page.html": `<h1>About</h1>
<p>Add pages with <code>npx mds page create Contact --module App --route contact --static</code>.</p>
`,
        }
      : {}),

    "src/not-found.page.ts": `import { Page, type HasHead, type HeadDefinition } from "@midasjs/core";

@Page({ view: "./not-found.page.html" })
export class NotFoundPage implements HasHead {
  head(): HeadDefinition {
    return { title: "Page not found", robots: "noindex" };
  }
}
`,

    "src/not-found.page.html": `<h1>Page not found</h1>
<p><a link="/">Go home</a></p>
`,

    "src/styles.css": `:root {
  color-scheme: light dark;
  font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
  line-height: 1.5;
}

body {
  margin: 0;
}

main {
  max-width: 640px;
  margin: 0 auto;
  padding: 32px 16px;
}

.header {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  margin-bottom: 24px;
}

.brand {
  font-weight: 700;
  text-decoration: none;
  color: inherit;
}

label {
  display: grid;
  gap: 4px;
  max-width: 280px;
}
`,

    ".gitignore": `node_modules/
dist/
.midas/
`,

    "AGENTS.md": `# Agent instructions

This is a Midas.js application: TypeScript-first and object-oriented, with HTML views.

Midas includes an Agent User Interface (AUI): the \`mds\` command. It knows the application's
architecture (modules, components, pages, services, routes, tests) and makes structural changes
correctly. Use it instead of reading and wiring framework code by hand.

- **Start every task with \`npx mds guide\`.** It prints the workflow and a current summary of this project.
- **Inspect before changing:** \`npx mds <kind> inspect <Name>\` shows dependencies, users, routes, and diagnostics.
- **Create and wire with \`mds\`** (\`component create\`, \`page create\`, \`service create\`, \`module import\`,
  \`route add\`, …) instead of writing skeletons or registrations by hand. Add \`--dry-run\` to preview.
- **After changing code, run \`npx mds verify\`** (or \`--for <Entity>\`). If it reports problems, run \`npx mds repair list\`.
- **Find the tests to run** with \`npx mds test relevant <Entity>\`.
- Add \`--json\` to any command for structured output; \`npx mds capabilities\` lists every command.

Write application logic, markup, and styles by editing files directly; \`mds\` handles the framework structure.
`,

    "CLAUDE.md": `@AGENTS.md
`,

    "README.md": `# ${appTitle}

A Midas.js ${site ? "site" : "application"}.

\`\`\`bash
npm install
npm run dev        # development server
npm test           # tests
npm run build      # production build${site ? " (static pages, sitemap.xml)" : ""}
npx mds guide      # how to work on this project with the mds AUI
\`\`\`
`,
  };
}
