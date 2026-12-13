import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import type { Plugin, ResolvedConfig } from "vite";
import { buildStaticSite, insideStaticBuild, type StaticDiagnostic, type StaticOptions } from "./static/prerender.js";
import { scopeCss } from "./styles/scope.js";
import { SCOPE_QUERY, transformModule } from "./transform/transform.js";

export type { StaticOptions } from "./static/prerender.js";

export interface MidasPluginOptions {
  /**
   * Render `render: "static"` routes to HTML during `vite build`, with islands,
   * `sitemap.xml`, and `robots.txt`.
   */
  readonly static?: boolean | StaticOptions;
}

function readFile(fileName: string): string | undefined {
  try {
    return readFileSync(fileName, "utf8");
  } catch {
    return undefined;
  }
}

function format(diagnostic: StaticDiagnostic): string {
  return `[${diagnostic.code}] ${diagnostic.message}`;
}

/** Vite (and Vitest) plugin that runs the Midas build step on TypeScript modules. */
export function midas(options: MidasPluginOptions = {}): Plugin {
  const staticOptions: StaticOptions | null = options.static ? (options.static === true ? {} : options.static) : null;
  let config: ResolvedConfig | undefined;
  return {
    name: "midas",
    enforce: "pre",
    config(userConfig) {
      // Checked before Vite normalizes it: Vite turns "C:/Program Files/Git/docs/" into a plausible-looking path.
      const base = userConfig.base;
      if (base && /^[A-Za-z]:[\\/]/.test(base)) {
        throw new Error(
          `midas: Vite base '${base}' looks like a Windows file path. Git Bash rewrites values that start with '/' (for example MIDAS_BASE=/docs/); set MSYS_NO_PATHCONV=1 or use a value without a leading slash.`,
        );
      }
    },
    configResolved(resolved) {
      config = resolved;
    },
    transformIndexHtml() {
      // Tell the router the path the app is served under (Vite's `base`).
      const base = config?.base ?? "/";
      return base === "/" || base === "" || base === "./" ? [] : [{ tag: "meta", attrs: { name: "midas-base", content: base }, injectTo: "head-prepend" }];
    },
    transform(code, id, transformOptions) {
      const [fileName = "", query] = id.split("?");
      // A Component's `styles` file: scope its rules before Vite's CSS pipeline runs.
      const scope = query === undefined ? null : new URLSearchParams(query).get(SCOPE_QUERY);
      if (scope) {
        return { code: scopeCss(code, scope), map: null };
      }
      // `?raw` (and similar) imports are file contents, not modules to compile.
      if (query !== undefined && /(^|&)(raw|url|inline)(&|$)/.test(query)) {
        return null;
      }
      if (!fileName.endsWith(".ts") || fileName.endsWith(".d.ts") || fileName.includes("/node_modules/")) {
        return null;
      }
      const result = transformModule(code, fileName, { readFile }, { recordSource: transformOptions?.ssr === true });
      if (!result) {
        return null;
      }
      for (const viewFile of result.viewFiles) {
        this.addWatchFile(viewFile);
      }
      return { code: result.code, map: result.map ?? null };
    },
    async closeBundle() {
      if (!staticOptions || !config || config.command !== "build" || config.build.ssr || insideStaticBuild()) {
        return;
      }
      const logger = config.logger;
      const result = await buildStaticSite(config, staticOptions);
      for (const diagnostic of result.diagnostics) {
        if (diagnostic.severity === "warning") {
          logger.warn(`midas: ${format(diagnostic)}`);
        }
      }
      const errors = result.diagnostics.filter((diagnostic) => diagnostic.severity === "error");
      if (errors.length > 0) {
        throw new Error(`midas: static rendering failed:\n${errors.map(format).join("\n")}`);
      }
      const islands = result.pages.filter((page) => page.islands.length > 0).length;
      logger.info(
        `midas: rendered ${result.pages.length} static page(s)` +
          (islands ? `, ${islands} with islands` : "") +
          (result.shellCopies.length ? `; SPA shell copies: ${result.shellCopies.join(", ")}` : "") +
          (result.sitemap ? "; wrote sitemap.xml" : ""),
      );
    },
    configurePreviewServer(server) {
      // Behave like a static host: `/blog` serves `blog/index.html`, and URLs without a
      // file of their own fall back to the SPA shell (`spa.html` when `/` is a static page).
      const outDir = path.resolve(server.config.root, server.config.build.outDir);
      const shell = path.join(outDir, "spa.html");
      const base = server.config.base.replace(/\/+$/, "");
      server.middlewares.use((request, _response, next) => {
        const [requested = "/", query] = (request.url ?? "/").split("?");
        const accept = request.headers.accept ?? "";
        const underBase = !base || requested === base || requested.startsWith(`${base}/`);
        const pathname = underBase ? requested.slice(base.length) || "/" : requested;
        if (!staticOptions || !underBase || pathname === "/" || path.extname(pathname) !== "" || !accept.includes("text/html")) {
          next();
          return;
        }
        const index = `${pathname.replace(/\/+$/, "")}/index.html`;
        const candidate = path.join(outDir, decodeURIComponent(index));
        if (existsSync(candidate) && statSync(candidate).isFile()) {
          request.url = `${base}${index}${query ? `?${query}` : ""}`;
        } else if (existsSync(shell)) {
          request.url = `${base}/spa.html`;
        }
        next();
      });
    },
  };
}
