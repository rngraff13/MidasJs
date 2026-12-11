import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { analyzeProject } from "../src/model/analyzer.js";
import { flattenRoutes, resolveRoute } from "../src/model/route-queries.js";
import type { SemanticModel } from "../src/model/schema.js";
import { outputFileFor } from "../src/static/prerender.js";
import { bindTemplate } from "../src/template/binder.js";
import { generateTemplateFunction } from "../src/template/codegen.js";
import { transformModule } from "../src/transform/transform.js";
import { midas } from "../src/vite.js";

const fixtures = fileURLToPath(new URL("./fixtures/", import.meta.url));
const coreSource = (file: string) => fileURLToPath(new URL(`../../core/src/${file}`, import.meta.url));

describe("templates: islands", () => {
  it("compiles the island marker on component elements", () => {
    const { nodes, diagnostics } = bindTemplate('<x-card island [title]="t"></x-card>');
    expect(diagnostics).toEqual([]);
    const code = generateTemplateFunction(nodes);
    expect(code).toContain('const n0 = v.component(null, "x-card");\n  v.island(n0);');
    expect(code).not.toContain('"island"');
  });

  it("rejects islands on other elements and output bindings on islands", () => {
    const codes = (source: string) => bindTemplate(source).diagnostics.map((diagnostic) => diagnostic.code);
    expect(codes("<div island></div>")).toEqual(["ISLAND_NOT_COMPONENT"]);
    expect(codes('<x-card island (closed)="close()"></x-card>')).toEqual(["ISLAND_BINDING"]);
    expect(codes('<x-card island [(value)]="v"></x-card>')).toEqual(["ISLAND_BINDING"]);
  });
});

describe("transform: pages", () => {
  const host = { readFile: (file: string) => (file.endsWith(".html") ? "<h1>x</h1>" : undefined) };
  const source = `import { Page } from "@midasjs/core";\n@Page({ view: "./a.html" })\nexport class PricingPage {}\n`;

  it("records the derived selector, since class names do not survive minification", () => {
    expect(transformModule(source, "/src/pricing.page.ts", host)!.code).toContain('selector: "pricing-page"');
  });

  it("records source files only when asked (server-side static rendering)", () => {
    expect(transformModule(source, "/src/pricing.page.ts", host)!.code).not.toContain("source:");
    expect(transformModule(source, "/src/pricing.page.ts", host, { recordSource: true })!.code).toContain('source: "/src/pricing.page.ts"');
  });
});

describe("analyzeProject: static pages", () => {
  let model: SemanticModel;
  beforeAll(() => {
    model = analyzeProject({ root: path.join(fixtures, "static") });
  }, 60_000);
  const entity = (id: string) => model.entities.find((candidate) => candidate.id === id) as unknown as Record<string, unknown>;

  it("reports no diagnostics for a valid site", () => {
    expect(model.diagnostics).toEqual([]);
  });

  it("reads the bootstrap from source", () => {
    expect(model.application).toEqual({
      module: "module:SiteModule",
      roots: ["component:SiteRoot"],
      entry: { file: "src/main.ts", line: 4, column: 1 },
    });
  });

  it("models pages, head(), static paths(), and islands", () => {
    expect(entity("component:PostPage")).toMatchObject({ page: true, head: true, staticPaths: true, selector: "post-page", routes: ["/posts/:slug"] });
    expect(entity("component:HomePage")).toMatchObject({ page: true, islands: ["component:TallyCounter"], uses: ["component:TallyCounter"] });
    expect(entity("component:SiteRoot")).toMatchObject({ page: false, head: true });
  });

  it("derives render modes, inherited across lazy boundaries", () => {
    const rows = Object.fromEntries(flattenRoutes(model).map((row) => [`${row.path} ${row.component ?? "(load)"}`, row.render]));
    expect(rows).toMatchObject({
      "/ component:HomePage": "static",
      "/posts/:slug component:PostPage": "static",
      "/docs (load)": "static",
      "/docs component:DocsPage": "static",
      "/ component:AppLayout": "spa",
      "/app component:AppPage": "spa",
      "/** component:NotFoundPage": "static",
    });
    expect(resolveRoute(model, "/docs").render).toBe("static");
    expect(resolveRoute(model, "/app/3").render).toBe("spa");
  });
});

describe("analyzeProject: static page rules", () => {
  let model: SemanticModel;
  beforeAll(() => {
    model = analyzeProject({ root: path.join(fixtures, "static-broken") });
  }, 60_000);

  it("reports each violated rule", () => {
    const codes = model.diagnostics.map((diagnostic) => `${diagnostic.code}:${diagnostic.severity}`).sort();
    expect(codes).toEqual([
      "INVALID_ROUTE:error",
      "ISLAND_BINDING:error",
      "ISLAND_NOT_COMPONENT:error",
      "PAGE_NOT_ROUTED:warning",
      "PAGE_USED_AS_ELEMENT:error",
      "STATIC_PAGE_WITHOUT_HEAD:warning",
      "STATIC_PAGE_WITHOUT_HEAD:warning",
      "STATIC_PATHS_MISSING:error",
      "STATIC_ROUTE_GUARDED:error",
      "TYPESCRIPT:error", // render: "dynamic" is also a type error
    ]);
    const message = (code: string) => model.diagnostics.find((diagnostic) => diagnostic.code === code)!.message;
    expect(message("STATIC_ROUTE_GUARDED")).toContain("AuthGuard");
    expect(message("PAGE_NOT_ROUTED")).toContain("OrphanPage");
    expect(message("INVALID_ROUTE")).toContain("'render' must be \"static\"");
  });
});

describe("static build", () => {
  const outDir = mkdtempSync(path.join(os.tmpdir(), "midas-static-"));
  const read = (file: string) => readFileSync(path.join(outDir, file), "utf8");

  beforeAll(async () => {
    const { build } = await import("vite");
    await build({
      configFile: false,
      root: path.join(fixtures, "static"),
      logLevel: "silent",
      plugins: [midas({ static: { siteUrl: "https://example.com" } })],
      resolve: {
        alias: [
          { find: /^@midasjs\/core\/internal$/, replacement: coreSource("internal.ts") },
          { find: /^@midasjs\/core\/routing$/, replacement: coreSource("routing.ts") },
          { find: /^@midasjs\/core$/, replacement: coreSource("index.ts") },
        ],
      },
      build: { outDir, emptyOutDir: true },
    });
  }, 120_000);
  afterAll(() => rmSync(outDir, { recursive: true, force: true }));

  it("maps URLs to output files", () => {
    expect(outputFileFor("/")).toBe("index.html");
    expect(outputFileFor("/blog/a%20b")).toBe("blog/a b/index.html");
    expect(outputFileFor("/anything", true)).toBe("404.html");
  });

  it("writes static pages, the 404 page, and SPA shell copies", () => {
    for (const file of ["index.html", "posts/a/index.html", "posts/b/index.html", "docs/index.html", "404.html", "spa.html", "app/index.html"]) {
      expect(existsSync(path.join(outDir, file)), file).toBe(true);
    }
    expect(read("posts/b/index.html")).toContain("<h1>Post b</h1>");
    expect(read("docs/index.html")).toContain("<h1>Docs</h1>");
    expect(read("spa.html")).toContain('<div id="root"></div>');
    expect(read("app/index.html")).toBe(read("spa.html"));
  });

  it("removes application scripts, keeps islands, and writes head metadata", () => {
    const home = read("index.html");
    expect(home).toContain("<title>Home</title>");
    expect(home).toContain('<link rel="canonical" href="https://example.com/" data-midas-head="">');
    expect(home).toContain('<meta name="description" content="The home page" data-midas-head="">');
    expect(home).toMatch(/<tally-counter data-midas-island="" data-midas-inputs="{&quot;start&quot;:5}"><button>5<\/button><\/tally-counter>/);
    const scripts = [...home.matchAll(/<script type="module"[^>]*src="([^"]+)"/g)].map((match) => match[1]!);
    expect(scripts).toHaveLength(1);
    expect(scripts[0]).toMatch(/^\/assets\/islands-0-.*\.js$/);
    expect(read(scripts[0]!.slice(1))).toContain("data-midas-island"); // the island boot code
    expect(read("posts/a/index.html")).not.toContain('type="module"');
    expect(read("404.html")).toContain('<meta name="robots" content="noindex"');
  });

  it("writes sitemap.xml without the 404 page, and robots.txt", () => {
    const sitemap = read("sitemap.xml");
    for (const url of ["https://example.com/", "https://example.com/posts/a", "https://example.com/posts/b", "https://example.com/docs"]) {
      expect(sitemap).toContain(`<loc>${url}</loc>`);
    }
    expect(sitemap).not.toContain("404");
    expect(read("robots.txt")).toContain("Sitemap: https://example.com/sitemap.xml");
  });
});

describe("static build under a base path", () => {
  const outDir = mkdtempSync(path.join(os.tmpdir(), "midas-static-base-"));
  const read = (file: string) => readFileSync(path.join(outDir, file), "utf8");

  beforeAll(async () => {
    const { build } = await import("vite");
    await build({
      configFile: false,
      root: path.join(fixtures, "static"),
      base: "/sub/",
      logLevel: "silent",
      plugins: [midas({ static: { siteUrl: "https://example.com" } })],
      resolve: {
        alias: [
          { find: /^@midasjs\/core\/internal$/, replacement: coreSource("internal.ts") },
          { find: /^@midasjs\/core\/routing$/, replacement: coreSource("routing.ts") },
          { find: /^@midasjs\/core$/, replacement: coreSource("index.ts") },
        ],
      },
      build: { outDir, emptyOutDir: true },
    });
  }, 120_000);
  afterAll(() => rmSync(outDir, { recursive: true, force: true }));

  it("prefixes links, canonical URLs, scripts, and the sitemap with the base", () => {
    const home = read("index.html");
    expect(home).toContain('<meta name="midas-base" content="/sub/">');
    expect(home).toContain('<a href="/sub/posts/a">First post</a>');
    expect(home).toContain('<link rel="canonical" href="https://example.com/sub/" data-midas-head="">');
    expect(home).toMatch(/<script type="module" src="\/sub\/assets\/islands-0-[^"]+\.js">/);
    expect(read("posts/b/index.html")).toContain("<h1>Post b</h1>");
    expect(read("sitemap.xml")).toContain("<loc>https://example.com/sub/posts/a</loc>");
    expect(read("robots.txt")).toContain("Sitemap: https://example.com/sub/sitemap.xml");
  });
});
