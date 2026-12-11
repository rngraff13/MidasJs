import path from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { analyzeProject } from "../src/model/analyzer.js";
import { flattenRoutes, resolveRoute } from "../src/model/route-queries.js";
import type { SemanticModel } from "../src/model/schema.js";
import { bindTemplate } from "../src/template/binder.js";
import { generateTemplateFunction } from "../src/template/codegen.js";

const fixtures = fileURLToPath(new URL("./fixtures/", import.meta.url));

describe("templates: outlets and links", () => {
  it("compiles <router-outlet> and link bindings", () => {
    const { nodes, diagnostics } = bindTemplate('<a link="/">Home</a><a [link]="\'/u/\' + id">U</a><router-outlet></router-outlet>');
    expect(diagnostics).toEqual([]);
    const code = generateTemplateFunction(nodes);
    expect(code).toContain('v.bindLink(n0, () => ("/"));');
    expect(code).toContain("v.bindLink(n1, () => ('/u/' + ctx.id));");
    expect(code).toContain("v.outlet(null);");
  });

  it("rejects attributes and content on <router-outlet>", () => {
    expect(bindTemplate('<router-outlet name="side"></router-outlet>').diagnostics[0]?.message).toContain("takes no attributes");
    expect(bindTemplate("<router-outlet>x</router-outlet>").diagnostics[0]?.message).toContain("not supported");
  });
});

describe("analyzeProject: routing", () => {
  let model: SemanticModel;
  beforeAll(() => {
    model = analyzeProject({ root: path.join(fixtures, "routing") });
  }, 60_000);

  const entity = (id: string) => model.entities.find((candidate) => candidate.id === id) as unknown as Record<string, unknown>;

  it("reports no diagnostics for a valid routed app", () => {
    expect(model.diagnostics).toEqual([]);
  });

  it("models routers with mount points and route trees", () => {
    expect(entity("router:AppRouter")).toMatchObject({ module: "module:AppModule", mountedAt: ["/"] });
    expect(entity("router:AdminRouter")).toMatchObject({ module: "module:AdminModule", mountedAt: ["/admin"] });
    expect(entity("router:ReportsRouter")).toMatchObject({
      mountedAt: ["/admin/reports"],
      routes: [{ path: ":year", fullPath: "/admin/reports/:year", params: ["year"], component: "component:ReportComponent" }],
    });
    expect(entity("module:AdminModule")).toMatchObject({ router: "router:AdminRouter", loadedBy: ["/admin"] });
  });

  it("links components and guards to the full paths that use them", () => {
    expect(entity("component:AdminUserComponent")).toMatchObject({ routes: ["/admin/users/:id"] });
    expect(entity("guard:SignedInGuard")).toMatchObject({
      usedBy: ["/settings/security", "/admin"],
      dependencies: [{ target: "service:SessionService" }],
    });
  });

  it("flattens the route table across nested lazy boundaries", () => {
    const rows = flattenRoutes(model).map((row) => [row.path, row.component, row.depth, row.lazyModules]);
    expect(rows).toContainEqual(["/settings/security", "component:SecurityComponent", 1, []]);
    expect(rows).toContainEqual(["/admin/reports/:year", "component:ReportComponent", 0, ["module:AdminModule", "module:ReportsModule"]]);
  });

  it("resolves URLs with the runtime's matcher", () => {
    expect(resolveRoute(model, "/admin/reports/2026")).toMatchObject({
      matched: true,
      params: { year: "2026" },
      outlets: ["component:ReportComponent"],
      guards: ["guard:SignedInGuard"],
      lazyModules: ["module:AdminModule", "module:ReportsModule"],
    });
    expect(resolveRoute(model, "/settings/security").outlets).toEqual(["component:SettingsComponent", "component:SecurityComponent"]);
    expect(resolveRoute(model, "/what/ever").outlets).toEqual(["component:NotFoundComponent"]);
  });
});

describe("analyzeProject: routing rules", () => {
  let model: SemanticModel;
  beforeAll(() => {
    model = analyzeProject({ root: path.join(fixtures, "routing-broken") });
  }, 60_000);

  const codes = (code: string) => model.diagnostics.filter((d) => d.code === code).map((d) => `${d.location?.line}:${d.location?.column}`);

  it("checks route references, scope, and parameters", () => {
    expect(codes("ROUTE_PARAM_NOT_INPUT")).toEqual(["35:13"]);
    expect(codes("ROUTE_COMPONENT_NOT_IN_SCOPE")).toEqual(["37:33"]);
    expect(model.diagnostics.find((d) => d.code === "INVALID_REFERENCE")?.message).toContain("'SessionService' in route 'orders/:id' is not a guard");
    expect(model.diagnostics.filter((d) => d.code === "TEMPLATE_TYPE" && d.location?.file === "src/app.ts").map((d) => d.message)).toEqual([
      "Type 'string' is not assignable to type 'number'.",
      "Type 'string' is not assignable to type 'number'.",
    ]);
  });

  it("checks lazy loading targets", () => {
    expect(codes("LAZY_MODULE_NOT_FOUND")).toEqual(["38:30"]);
    expect(codes("LAZY_MODULE_HAS_NO_ROUTER")).toEqual(["39:5"]);
    expect(codes("LAZY_MODULE_ALSO_EAGER")).toEqual(["40:5"]);
  });

  it("checks route table shape and reachability", () => {
    expect(codes("INVALID_ROUTE")).toEqual(["41:46"]);
    expect(codes("WILDCARD_NOT_LAST")).toEqual(["43:5"]);
    expect(codes("DUPLICATE_ROUTE")).toEqual(["43:5"]);
    expect(codes("ROUTER_UNREACHABLE")).toEqual(["24:1"]);
    expect(codes("GUARD_MISSING_CAN_ACTIVATE")).toEqual(["7:1"]);
  });

  it("type-checks link targets", () => {
    expect(model.diagnostics.find((d) => d.code === "TEMPLATE_TYPE" && d.location?.file === "src/page.html")?.message).toBe(
      "Type 'number' does not satisfy the expected type 'string'.",
    );
  });
});
