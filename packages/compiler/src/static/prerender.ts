import type { DiagnosticCode } from "@midasjs/core/internal";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type * as CoreInternal from "@midasjs/core/internal";
import type { Application } from "@midasjs/core";
import type { InlineConfig, Plugin, ResolvedConfig, ViteDevServer } from "vite";
import { loadJsdom, type JsdomModule } from "./jsdom-types.js";

/** `midas({ static: { ... } })` options. */
export interface StaticOptions {
  /**
   * Absolute site origin, e.g. `https://example.com`. Required for
   * `sitemap.xml`; also used to make relative canonical and Open Graph URLs absolute.
   */
  readonly siteUrl?: string;
  /** The application entry module. Defaults to the first module script in `index.html`. */
  readonly entry?: string;
  /** Milliseconds to wait for a page to become stable. Default 10000. */
  readonly timeout?: number;
}

export interface StaticDiagnostic {
  readonly code: DiagnosticCode;
  readonly severity: "error" | "warning";
  readonly message: string;
  readonly url?: string;
}

export interface StaticPageResult {
  readonly url: string;
  /** Output file relative to the output directory. */
  readonly file: string;
  readonly title: string;
  readonly description: string | null;
  readonly islands: readonly string[];
  readonly indexable: boolean;
}

export interface StaticBuildResult {
  readonly pages: readonly StaticPageResult[];
  readonly shellCopies: readonly string[];
  readonly diagnostics: readonly StaticDiagnostic[];
  readonly sitemap: boolean;
}

type Core = typeof CoreInternal;

interface RenderedPage {
  readonly url: string;
  readonly notFound: boolean;
  readonly html: string;
  readonly title: string;
  readonly description: string | null;
  readonly robots: string | null;
  readonly h1: number;
  /** Island selector -> [component file, module file] (root-relative). */
  readonly islands: ReadonlyMap<string, IslandSource>;
}

interface IslandSource {
  readonly component: { readonly name: string; readonly file: string };
  readonly module: { readonly name: string; readonly file: string };
}

/** Globals installed from the page's DOM while an application renders. */
const DOM_GLOBALS = [
  "window", "document", "navigator", "location", "history", "Node", "Element", "HTMLElement", "SVGElement", "Text",
  "Comment", "DocumentFragment", "Event", "CustomEvent", "MouseEvent", "KeyboardEvent", "InputEvent", "getComputedStyle",
  "requestAnimationFrame", "cancelAnimationFrame", "localStorage", "sessionStorage",
];

const VIRTUAL_ISLANDS = "virtual:midas-islands/";

const NESTED = Symbol.for("midas.static.nested");

/** Whether a static build is running (nested Vite servers and builds must not start another). */
export function insideStaticBuild(): boolean {
  return (globalThis as Record<symbol, unknown>)[NESTED] === true;
}

function setNested(value: boolean): void {
  (globalThis as Record<symbol, unknown>)[NESTED] = value;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Output file for a rendered URL: `/` -> `index.html`, `/a/b` -> `a/b/index.html`. */
export function outputFileFor(url: string, notFound = false): string {
  if (notFound) {
    return "404.html";
  }
  const segments = url.split("/").filter(Boolean).map((segment) => decodeURIComponent(segment));
  return [...segments, "index.html"].join("/");
}

function escapeXml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function toRootRelative(root: string, file: string): string {
  const relative = path.relative(root, file).split(path.sep).join("/");
  return relative.startsWith("..") ? file.split(path.sep).join("/") : `/${relative}`;
}

/**
 * Renders a built application's static routes to HTML. Runs after the client
 * build (from the Vite plugin's `closeBundle`):
 *
 * 1. loads the app's own entry in a Vite SSR server, once per URL, against a
 *    DOM created from the built `index.html`;
 * 2. waits for `whenStable()`, removes the application's scripts, and records islands;
 * 3. bundles each distinct island set in a second client build;
 * 4. writes pages, shell copies for SPA routes, `sitemap.xml`, and `robots.txt`.
 */
export async function buildStaticSite(config: ResolvedConfig, options: StaticOptions): Promise<StaticBuildResult> {
  const { createServer, build } = await import("vite");
  const { JSDOM } = await loadJsdom();
  const root = config.root;
  const outDir = path.resolve(root, config.build.outDir);
  const base = config.base.endsWith("/") ? config.base : `${config.base}/`;
  /** The base as a path prefix: `/docs/` -> `/docs`, `/` -> ``. */
  const basePath = base.replace(/\/+$/, "");
  const siteUrl = options.siteUrl?.replace(/\/+$/, "");
  const timeout = options.timeout ?? 10_000;
  const diagnostics: StaticDiagnostic[] = [];
  const shell = await readFile(path.join(outDir, "index.html"), "utf8");
  const entry = options.entry ?? (await entryFromIndexHtml(root));

  const nestedConfig: InlineConfig = {
    ...config.inlineConfig,
    configFile: config.configFile ?? false,
    root,
    mode: config.mode,
    logLevel: "warn",
  };

  setNested(true);
  let server: ViteDevServer | undefined;
  try {
    // The renderer and the application must share one instance of @midasjs/core (its
    // static-render state and module registry). Vite externalizes dependencies from
    // node_modules for SSR, which would give the app Node's copy and the renderer
    // Vite's; loading @midasjs/core through Vite for both keeps them the same.
    const noExternal = nestedConfig.ssr?.noExternal;
    server = await createServer({
      ...nestedConfig,
      ssr: {
        ...nestedConfig.ssr,
        noExternal: noExternal === true ? true : [...(Array.isArray(noExternal) ? noExternal : noExternal ? [noExternal] : []), /^@midasjs\/core(\/|$)/],
      },
      server: { middlewareMode: true, hmr: false, ws: false, watch: null },
      appType: "custom",
    });
    const core = (await server.ssrLoadModule("@midasjs/core/internal")) as Core;
    let renderCount = 0;
    const render = (url: string, notFound: boolean) =>
      renderPage({ JSDOM, server: server!, core, shell, entry, url, notFound, root, siteUrl, basePath, timeout, run: ++renderCount });

    // Discovery: run the app once to find its root module, then plan the static routes.
    const discovery = await render("/", false);
    if (!discovery.rootModule) {
      diagnostics.push({ code: "STATIC_NO_APPLICATION", severity: "error", message: `Entry '${entry}' did not create a Midas Application.` });
      return { pages: [], shellCopies: [], diagnostics, sitemap: false };
    }
    let plan: Awaited<ReturnType<Core["planStaticRoutes"]>>;
    try {
      plan = await core.planStaticRoutes(discovery.rootModule);
    } catch (error) {
      diagnostics.push({ code: "STATIC_PLAN_FAILED", severity: "error", message: messageOf(error) });
      return { pages: [], shellCopies: [], diagnostics, sitemap: false };
    }

    const rendered: RenderedPage[] = [];
    for (const page of plan.pages) {
      const result = page.url === "/" && !page.notFound ? discovery : await render(page.url, page.notFound);
      diagnostics.push(...result.diagnostics);
      if (result.page) {
        rendered.push(result.page);
      }
    }
    await server.close();
    server = undefined;

    if (diagnostics.some((diagnostic) => diagnostic.severity === "error")) {
      return { pages: [], shellCopies: [], diagnostics, sitemap: false };
    }

    // ---- islands: one entry per distinct island set ----------------------
    const sets = new Map<string, Map<string, IslandSource>>();
    for (const page of rendered) {
      if (page.islands.size > 0) {
        sets.set([...page.islands.keys()].sort().join(","), new Map(page.islands));
      }
    }
    const scripts = new Map<string, string>();
    if (sets.size > 0) {
      const keys = [...sets.keys()];
      const input = Object.fromEntries(keys.map((key, index) => [`islands-${index}`, `${VIRTUAL_ISLANDS}${index}`]));
      const islandsPlugin: Plugin = {
        name: "midas:islands",
        resolveId: (id) => (id.startsWith(VIRTUAL_ISLANDS) ? `\0${id}` : null),
        load: (id) => {
          if (!id.startsWith(`\0${VIRTUAL_ISLANDS}`)) {
            return null;
          }
          return islandEntryCode([...sets.get(keys[Number(id.slice(VIRTUAL_ISLANDS.length + 1))]!)!.values()]);
        },
      };
      const output = await build({
        ...nestedConfig,
        plugins: [...(nestedConfig.plugins ?? []), islandsPlugin],
        build: {
          ...nestedConfig.build,
          outDir,
          emptyOutDir: false,
          copyPublicDir: false,
          rolldownOptions: { input },
        },
      });
      const outputs = (Array.isArray(output) ? output : [output]) as Array<{ output?: ReadonlyArray<{ type: string; isEntry?: boolean; name?: string; fileName: string }> }>;
      for (const chunk of outputs.flatMap((result) => result.output ?? [])) {
        if (chunk.type === "chunk" && chunk.isEntry && chunk.name?.startsWith("islands-")) {
          scripts.set(keys[Number(chunk.name.slice("islands-".length))]!, `${base}${chunk.fileName}`);
        }
      }
    }

    // ---- write pages ------------------------------------------------------
    const pages: StaticPageResult[] = [];
    const written = new Set<string>();
    for (const page of rendered) {
      const file = outputFileFor(page.url, page.notFound);
      let html = page.html;
      const key = [...page.islands.keys()].sort().join(",");
      const script = scripts.get(key);
      if (script) {
        const tag = `<script type="module" src="${script}"></script>`;
        const at = html.lastIndexOf("</body>");
        html = at === -1 ? html + tag : `${html.slice(0, at)}${tag}${html.slice(at)}`;
      }
      await writeOutput(outDir, file, html);
      written.add(file);
      const indexable = !page.notFound && !/noindex/i.test(page.robots ?? "");
      pages.push({ url: page.notFound ? "/404.html" : page.url, file, title: page.title, description: page.description, islands: [...page.islands.keys()], indexable });
    }

    // ---- SPA shell copies -------------------------------------------------
    const shellCopies: string[] = [];
    if (written.has("index.html")) {
      await writeOutput(outDir, "spa.html", shell);
      shellCopies.push("spa.html");
    }
    for (const spaPath of plan.spaPaths) {
      const file = outputFileFor(spaPath);
      if (!written.has(file) && file !== "index.html") {
        await writeOutput(outDir, file, shell);
        shellCopies.push(file);
      }
    }

    // ---- SEO report, sitemap, robots -------------------------------------
    diagnostics.push(...seoReport(rendered));
    let sitemap = false;
    if (siteUrl) {
      const urls = pages.filter((page) => page.indexable).map((page) => `  <url><loc>${escapeXml(siteUrl + basePath + (page.url === "/" ? "/" : page.url))}</loc></url>`);
      await writeOutput(outDir, "sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`);
      sitemap = true;
    } else {
      diagnostics.push({ code: "STATIC_NO_SITE_URL", severity: "warning", message: "Set midas({ static: { siteUrl } }) to generate sitemap.xml and absolute canonical URLs." });
    }
    if (!existsSync(path.join(outDir, "robots.txt"))) {
      await writeOutput(outDir, "robots.txt", `User-agent: *\nAllow: /\n${sitemap ? `Sitemap: ${siteUrl}${basePath}/sitemap.xml\n` : ""}`);
    }
    return { pages, shellCopies, diagnostics, sitemap };
  } finally {
    await server?.close();
    setNested(false);
  }
}

async function writeOutput(outDir: string, file: string, content: string): Promise<void> {
  const target = path.join(outDir, file);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, content);
}

async function entryFromIndexHtml(root: string): Promise<string> {
  const html = await readFile(path.join(root, "index.html"), "utf8");
  const match = /<script\b[^>]*type=["']module["'][^>]*\bsrc=["']([^"']+)["']/i.exec(html) ?? /<script\b[^>]*\bsrc=["']([^"']+)["'][^>]*type=["']module["']/i.exec(html);
  if (!match) {
    throw new Error("midas static: index.html has no module script; set midas({ static: { entry } }).");
  }
  return match[1]!;
}

function islandEntryCode(islands: readonly IslandSource[]): string {
  const imports: string[] = [`import { bootIslands } from "@midasjs/core/internal";`];
  const entries: string[] = [];
  islands.forEach((island, index) => {
    imports.push(`import { ${island.component.name} as c${index} } from ${JSON.stringify(island.component.file)};`);
    imports.push(`import { ${island.module.name} as m${index} } from ${JSON.stringify(island.module.file)};`);
    entries.push(`[c${index}, m${index}]`);
  });
  return `${imports.join("\n")}\nbootIslands([${entries.join(", ")}]);\n`;
}

interface RenderInput {
  readonly JSDOM: JsdomModule["JSDOM"];
  readonly server: ViteDevServer;
  readonly core: Core;
  readonly shell: string;
  readonly entry: string;
  readonly url: string;
  readonly notFound: boolean;
  readonly root: string;
  readonly siteUrl: string | undefined;
  /** Vite's base without the trailing slash (`` at the root). */
  readonly basePath: string;
  readonly timeout: number;
  readonly run: number;
}

interface RenderOutput {
  readonly page: RenderedPage | null;
  readonly rootModule: (new (...args: never[]) => object) | null;
  readonly diagnostics: readonly StaticDiagnostic[];
}

async function renderPage(input: RenderInput): Promise<RenderOutput> {
  const { core, url, notFound } = input;
  const label = notFound ? "404.html" : url;
  const dom = new input.JSDOM(input.shell, { url: `http://midas.local${input.basePath}${url}`, pretendToBeVisual: true });
  const window = dom.window;
  const diagnostics: StaticDiagnostic[] = [];
  const error = (code: DiagnosticCode, message: string) => diagnostics.push({ code, severity: "error", message: `${label}: ${message}`, url });

  const restore = installGlobals(window);
  const state = core.beginStaticRender();
  let applications: readonly Application[] = [];
  try {
    try {
      // A unique query re-runs the entry for every page while its imports stay cached.
      await input.server.ssrLoadModule(`${input.entry}?midas-static=${input.run}`);
    } catch (thrown) {
      state.errors.push(thrown);
    }
    applications = [...state.applications];
    const stable = Promise.all(applications.map((application) => application.whenStable()));
    const timedOut = await Promise.race([stable.then(() => false), new Promise<boolean>((resolve) => setTimeout(() => resolve(true), input.timeout))]);
    if (timedOut) {
      error("STATIC_RENDER_TIMEOUT", `did not become stable within ${input.timeout} ms.`);
    }
  } finally {
    core.endStaticRender();
  }

  const application = applications[0];
  for (const thrown of state.errors) {
    error("STATIC_RENDER_ERROR", messageOf(thrown));
  }
  if (application?.navigation.enabled) {
    const expected = notFound ? core.NOT_FOUND_URL : url;
    if (application.navigation.url !== expected) {
      error("STATIC_ROUTE_REDIRECTED", `rendering ended at '${application.navigation.url}' instead of '${expected}'.`);
    }
  }

  const document = window.document;
  const islands = new Map<string, IslandSource>();
  for (const element of Array.from(document.querySelectorAll("[data-midas-island]"))) {
    const source = state.islands.get(element.localName);
    const componentFile = source && core.compiledDefinition(source.component)?.source;
    const moduleFile = source && core.compiledDefinition(source.module)?.source;
    if (!source || !componentFile || !moduleFile) {
      error("STATIC_ISLAND_UNRESOLVED", `island <${element.localName}> could not be traced to its source files.`);
      continue;
    }
    islands.set(element.localName, {
      component: { name: source.component.name, file: toRootRelative(input.root, componentFile) },
      module: { name: source.module.name, file: toRootRelative(input.root, moduleFile) },
    });
  }

  // Static pages ship no application JavaScript.
  for (const element of Array.from(document.querySelectorAll('script[type="module"], link[rel="modulepreload"]'))) {
    element.remove();
  }
  if (input.siteUrl) {
    absolutize(document, input.siteUrl, input.basePath);
  }
  const meta = (name: string) => document.head.querySelector(`meta[name="${name}"]`)?.getAttribute("content") ?? null;
  const page: RenderedPage = {
    url,
    notFound,
    html: `<!DOCTYPE html>\n${document.documentElement.outerHTML}\n`,
    title: document.title,
    description: meta("description"),
    robots: meta("robots"),
    h1: document.querySelectorAll("h1").length,
    islands,
  };

  for (const app of applications) {
    app.destroy();
  }
  restore();
  window.close();
  return { page, rootModule: application ? (application.rootModule as RenderOutput["rootModule"]) : null, diagnostics };
}

function absolutize(document: Document, siteUrl: string, basePath: string): void {
  // head() URLs are app-relative ("/pricing"); the published URL includes the base.
  const fix = (element: Element, attribute: string) => {
    const value = element.getAttribute(attribute);
    if (value && value.startsWith("/") && !value.startsWith("//")) {
      const published = basePath && !value.startsWith(`${basePath}/`) ? `${basePath}${value}` : value;
      element.setAttribute(attribute, `${siteUrl}${published}`);
    }
  };
  document.head.querySelectorAll('link[rel="canonical"]').forEach((element) => fix(element, "href"));
  document.head.querySelectorAll('meta[property="og:url"], meta[property="og:image"], meta[name="twitter:image"]').forEach((element) => fix(element, "content"));
}

function installGlobals(window: Window & typeof globalThis): () => void {
  const target = globalThis as Record<string, unknown>;
  const saved = new Map<string, PropertyDescriptor | undefined>();
  for (const key of DOM_GLOBALS) {
    if (!(key in window)) {
      continue;
    }
    saved.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    const value = (window as unknown as Record<string, unknown>)[key];
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value: typeof value === "function" && /^[a-z]/.test(key) ? (value as (...args: unknown[]) => unknown).bind(window) : value,
    });
  }
  return () => {
    for (const [key, descriptor] of saved) {
      if (descriptor) {
        Object.defineProperty(globalThis, key, descriptor);
      } else {
        delete target[key];
      }
    }
  };
}

function seoReport(pages: readonly RenderedPage[]): StaticDiagnostic[] {
  const diagnostics: StaticDiagnostic[] = [];
  const titles = new Map<string, string[]>();
  for (const page of pages) {
    if (page.notFound) {
      continue;
    }
    const warn = (code: DiagnosticCode, message: string) => diagnostics.push({ code, severity: "warning", message: `${page.url}: ${message}`, url: page.url });
    if (!page.title.trim()) {
      warn("SEO_MISSING_TITLE", "no <title>.");
    } else {
      titles.set(page.title, [...(titles.get(page.title) ?? []), page.url]);
    }
    if (!page.description?.trim()) {
      warn("SEO_MISSING_DESCRIPTION", "no meta description.");
    }
    if (page.h1 !== 1) {
      warn("SEO_H1", page.h1 === 0 ? "no <h1>." : `${page.h1} <h1> elements; use one per page.`);
    }
  }
  for (const [title, urls] of titles) {
    if (urls.length > 1) {
      diagnostics.push({ code: "SEO_DUPLICATE_TITLE", severity: "warning", message: `${urls.join(", ")} share the title '${title}'.` });
    }
  }
  return diagnostics;
}
