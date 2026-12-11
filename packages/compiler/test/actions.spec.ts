import path from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { planCreate, planExport, planInclude, planIncludePartial, planModuleImport, planRouteAdd, planRouteGuard } from "../src/actions/generators.js";
import { findRepairs, planRepairs } from "../src/actions/repairs.js";
import { addClassMember, addImplements, addNamedImport, addRoute, addToArrayOption, addToRouteArray, addTypeImport, setOption } from "../src/actions/source-edits.js";
import { unifiedDiff, type ActionPlan } from "../src/actions/workspace.js";
import { analyzeProject } from "../src/model/analyzer.js";
import type { SemanticModel } from "../src/model/schema.js";
import { relevantTests } from "../src/model/tests.js";

const root = fileURLToPath(new URL("./fixtures/actions/", import.meta.url));
const after = (plan: ActionPlan, file: string) => plan.changes.find((change) => change.file === file)?.after ?? "";

describe("source edits", () => {
  const moduleSource = [
    'import { Module } from "@midasjs/core";',
    'import { A } from "./a.js";',
    'import { C } from "./c.js";',
    "",
    "@Module({",
    "  components: [",
    "    A,",
    "    C,",
    "  ],",
    "  imports: [],",
    "})",
    "export class M {}",
    "",
  ].join("\n");

  it("adds imports, merging into existing ones and keeping sorted blocks sorted", () => {
    expect(addNamedImport(moduleSource, "m.ts", "B", "./b.js")).toContain('import { A } from "./a.js";\nimport { B } from "./b.js";\nimport { C } from "./c.js";');
    expect(addNamedImport(moduleSource, "m.ts", "Page", "@midasjs/core")).toContain('import { Module, Page } from "@midasjs/core";');
    expect(addNamedImport(moduleSource, "m.ts", "A", "./a.js")).toBe(moduleSource);
  });

  it("adds array entries matching the existing layout, and is idempotent", () => {
    const multiline = addToArrayOption(moduleSource, "m.ts", "M", "Module", "components", "B");
    expect(multiline).toContain("    A,\n    C,\n    B,\n  ],");
    expect(addToArrayOption(multiline, "m.ts", "M", "Module", "components", "B")).toBe(multiline);
    expect(addToArrayOption(moduleSource, "m.ts", "M", "Module", "imports", "X")).toContain("  imports: [X],");
    expect(addToArrayOption(moduleSource, "m.ts", "M", "Module", "services", "S")).toContain("  imports: [],\n  services: [S],\n})");
    expect(addToArrayOption("@Module()\nexport class M {}\n", "m.ts", "M", "Module", "pipes", "P")).toBe("@Module({ pipes: [P] })\nexport class M {}\n");
    expect(addToArrayOption("@Module({ components: [A] })\nexport class M {}\n", "m.ts", "M", "Module", "components", "B")).toContain("components: [A, B]");
  });

  it("adds routes ahead of a wildcard route", () => {
    const router = '@Router({ routes: [{ path: "", component: H }, { path: "**", component: N }] })\nexport class R {}\n';
    expect(addRoute(router, "r.ts", "R", '{ path: "x", component: X }')).toContain('{ path: "", component: H }, { path: "x", component: X }, { path: "**"');
  });

  it("edits route objects, class members, single options, implements clauses, and type imports", () => {
    const router = [
      "@Router({",
      "  routes: [",
      "    {",
      '      path: "",',
      "      component: Layout,",
      '      children: [{ path: "", component: A }, { path: "**", component: B }],',
      "    },",
      "  ],",
      "})",
      "export class R {}",
      "",
    ].join("\n");
    const withChild = addToRouteArray(router, "r.ts", 3, 5, "children", '{ path: "c", component: C }');
    expect(withChild).toContain('children: [{ path: "", component: A }, { path: "c", component: C }, { path: "**", component: B }]');
    expect(addToRouteArray(router, "r.ts", 3, 5, "guards", "G")).toContain("      guards: [G],\n    },");

    const page = 'import { Page } from "@midasjs/core";\n\n@Page({ view: "./a.html" })\nexport class APage {\n  title = "a";\n}\n';
    expect(addClassMember(page, "a.ts", "APage", 'static paths(): string[] {\n  return [];\n}')).toContain(
      'export class APage {\n  static paths(): string[] {\n    return [];\n  }\n\n  title = "a";',
    );
    expect(addClassMember("@Page()\nexport class B {}\n", "b.ts", "B", "x = 1;")).toBe("@Page()\nexport class B {\n  x = 1;\n}\n");
    expect(setOption("@Module({ components: [A] })\nexport class M {}\n", "m.ts", "M", "Module", "router", "R")).toContain("components: [A], router: R");
    expect(() => setOption("@Module({ router: X })\nexport class M {}\n", "m.ts", "M", "Module", "router", "R")).toThrow(/already sets/);
    expect(addImplements(page, "a.ts", "APage", "HasHead")).toContain("export class APage implements HasHead {");
    expect(addImplements("@C()\nexport class X<T> extends Y<T> implements Z {}\n", "x.ts", "X", "W")).toContain("implements Z, W {");
    expect(addTypeImport(page, "a.ts", "HeadDefinition", "@midasjs/core")).toContain('import { Page, type HeadDefinition } from "@midasjs/core";');
  });

  it("renders unified diffs", () => {
    const diff = unifiedDiff({ file: "a.ts", kind: "modify", before: "one\ntwo\nthree\n", after: "one\n2\nthree\n", descriptions: [] });
    expect(diff).toBe("--- a/a.ts\n+++ b/a.ts\n@@ -1,4 +1,4 @@\n one\n-two\n+2\n three\n ");
  });
});

describe("actions", () => {
  let model: SemanticModel;
  beforeAll(() => {
    model = analyzeProject({ root });
  }, 60_000);

  it("plans a component: class, view, and module registration, without writing", () => {
    const plan = planCreate(root, model, "component", "UserCard", { module: "Users", export: true });
    expect(plan.changes.map((change) => [change.kind, change.file])).toEqual([
      ["create", "src/users/user-card.component.ts"],
      ["create", "src/users/user-card.component.html"],
      ["modify", "src/users/users.module.ts"],
    ]);
    expect(after(plan, "src/users/user-card.component.ts")).toContain('@Component({ selector: "user-card", view: "./user-card.component.html" })');
    const module = after(plan, "src/users/users.module.ts");
    expect(module).toContain('import { UserCardComponent } from "./user-card.component.js";');
    expect(module).toContain("components: [UserListComponent, UserBadgeComponent, UserCardComponent]");
    expect(module).toContain("exports: [UserListComponent, UserCardComponent]");
  });

  it("plans a page with a route ahead of the wildcard", () => {
    const plan = planCreate(root, model, "page", "About", { module: "App", route: "/about", static: true });
    expect(after(plan, "src/about.page.ts")).toContain('return { title: "About" };');
    expect(after(plan, "src/app.router.ts")).toContain('{ path: "about", component: AboutPage, render: "static" },\n    { path: "**"');
    expect(plan.entities).toEqual(expect.arrayContaining(["component:AboutPage", "module:AppModule", "router:AppRouter"]));
  });

  it("plans every kind of entity with conventional files and registration", () => {
    const files = (plan: ActionPlan) => plan.changes.map((change) => `${change.kind} ${change.file}`);
    expect(files(planCreate(root, model, "behavior", "Highlight", { module: "Users" }))).toEqual([
      "create src/users/highlight.behavior.ts",
      "create src/users/highlight.behavior.html",
      "modify src/users/users.module.ts",
    ]);
    const partial = planCreate(root, model, "partial", "user-chip", { module: "Users", export: true });
    expect(after(partial, "src/users/user-chip.partial.html")).toBe('@PartialView\n\n<div class="user-chip"></div>\n');
    expect(after(partial, "src/users/users.module.ts")).toContain('partials: ["./user-chip.partial.html"]');
    expect(after(partial, "src/users/users.module.ts")).toContain('exports: [UserListComponent, "./user-chip.partial.html"]');
    const router = planCreate(root, model, "router", "Users", { module: "Users" });
    expect(after(router, "src/users/users.router.ts")).toContain("@Router({ routes: [] })\nexport class UsersRouter {}");
    expect(after(router, "src/users/users.module.ts")).toContain("router: UsersRouter");
    expect(files(planCreate(root, model, "guard", "Admin", {}))).toEqual(["create src/admin.guard.ts"]);
    expect(after(planCreate(root, model, "model", "Invoice", { module: "Users", interface: true }), "src/users/invoice.ts")).toBe(
      "/** @model */\nexport interface Invoice {\n  id: string;\n}\n",
    );
    expect(after(planCreate(root, model, "abstract-component", "CardBase", { module: "Users", view: false }), "src/users/card-base.component.ts")).toContain(
      "@AbstractComponent()\nexport abstract class CardBase {}",
    );
  });

  it("creates components that extend an Abstract Component, stubbing its abstract members", () => {
    const plan = planCreate(root, model, "component", "UserEditor", { module: "Users", extends: "EditorBase" });
    expect(plan.changes.map((change) => change.file)).toEqual(["src/users/user-editor.component.ts", "src/users/users.module.ts"]);
    expect(after(plan, "src/users/user-editor.component.ts")).toBe(
      [
        'import { Component } from "@midasjs/core";',
        'import { EditorBase } from "./editor-base.component.js";',
        'import type { User } from "./user.js";',
        "",
        '@Component({ selector: "user-editor" })',
        "export class UserEditorComponent extends EditorBase<unknown> {",
        "  readonly title!: string;",
        "",
        "  load(id: string): unknown {",
        '    throw new Error("Not implemented: load");',
        "  }",
        "",
        "  owner(): User {",
        '    throw new Error("Not implemented: owner");',
        "  }",
        "}",
        "",
      ].join("\n"),
    );
  });

  it("creates modules that are imported or lazily loaded with their own router", () => {
    const lazy = planCreate(root, model, "module", "Reports", { route: "reports" });
    expect(lazy.changes.map((change) => `${change.kind} ${change.file}`)).toEqual([
      "create src/reports/reports.module.ts",
      "create src/reports/reports.router.ts",
      "modify src/app.router.ts",
    ]);
    expect(after(lazy, "src/reports/reports.module.ts")).toContain("@Module({ router: ReportsRouter })");
    expect(after(lazy, "src/app.router.ts")).toContain('{ path: "reports", load: () => import("./reports/reports.module.js") },\n    { path: "**"');
    const eager = planCreate(root, model, "module", "Billing", { importedBy: "App" });
    expect(after(eager, "src/app.module.ts")).toContain("imports: [UsersModule, BillingModule]");
  });

  it("wires modules: import, export, and partial registration", () => {
    expect(after(planModuleImport(root, model, "Users", "App"), "src/users/users.module.ts")).toContain("imports: [AppModule]");
    expect(after(planExport(root, model, "Users", "UserBadge"), "src/users/users.module.ts")).toContain("exports: [UserListComponent, UserBadgeComponent]");
    expect(planExport(root, model, "Users", "UserList").changes).toEqual([]);
    expect(() => planExport(root, model, "App", "UserList")).toThrow(/can only export/);
    expect(() => planIncludePartial(root, model, "Users", "src/users/missing.partial.html")).toThrow(/does not exist/);
  });

  it("adds routes inside groups and guards existing routes", () => {
    const child = planRouteAdd(root, model, "settings", "Home", { parent: "Shell" });
    expect(after(child, "src/app.router.ts")).toContain('{ path: "", component: HomePage },\n        { path: "settings", component: HomePage },');
    const guarded = planRouteGuard(root, model, "account", "SignedIn");
    expect(after(guarded, "src/app.router.ts")).toContain('      component: ShellComponent,\n      children: [');
    expect(after(guarded, "src/app.router.ts")).toMatch(/\],\n      guards: \[SignedInGuard\],\n    \},/);
    expect(after(guarded, "src/app.router.ts")).toContain('import { SignedInGuard } from "./users/signed-in.guard.js";');
  });

  it("refuses unsafe or invalid requests with stable codes", () => {
    const code = (run: () => unknown) => {
      try {
        run();
        return "ok";
      } catch (error) {
        return (error as { code: string }).code;
      }
    };
    expect(code(() => planCreate(root, model, "component", "Shell", { module: "App" }))).toBe("ENTITY_EXISTS");
    expect(code(() => planCreate(root, model, "component", "Widget", { module: "App" }))).toBe("SELECTOR_REQUIRED");
    expect(code(() => planCreate(root, model, "component", "user-card", { module: "App" }))).toBe("INVALID_NAME");
    expect(code(() => planCreate(root, model, "service", "Billing", { module: "Nope" }))).toBe("ENTITY_NOT_FOUND");
    expect(code(() => planInclude(root, model, "App", "UserList", "components"))).toBe("ALREADY_DECLARED");
    expect(code(() => planRouteAdd(root, model, "", "Shell"))).toBe("ROUTE_EXISTS");
    expect(code(() => planRouteAdd(root, model, "orphan", "Orphan"))).toBe("COMPONENT_NOT_VISIBLE");
    expect(code(() => planCreate(root, model, "router", "Main", { module: "App" }))).toBe("MODULE_HAS_ROUTER");
    expect(code(() => planCreate(root, model, "behavior", "Loose", {}))).toBe("MODULE_REQUIRED");
    expect(code(() => planRouteAdd(root, model, "users", "Users"))).toBe("MODULE_HAS_NO_ROUTER");
    expect(code(() => planRouteGuard(root, model, "Home", "SignedIn"))).toBe("AMBIGUOUS_ROUTE");
    expect(code(() => planRouteAdd(root, model, "x", "Home", { parent: "Home" }))).toBe("ROUTE_NOT_FOUND");
    expect(code(() => planModuleImport(root, model, "App", "App"))).toBe("INVALID_IMPORT");
  });

  it("reports an include that is already done as a plan with no changes", () => {
    expect(planInclude(root, model, "Users", "UserService", "services").changes).toEqual([]);
  });

  it("repairs registration problems deterministically, sharing services through the root module", () => {
    expect(findRepairs(model).map((repair) => [repair.code, repair.entity, repair.command])).toEqual([
      ["COMPONENT_NOT_IN_MODULE", "component:OrphanComponent", "mds module include-component UsersModule OrphanComponent"],
      ["ROUTE_PARAM_NOT_INPUT", "component:HomePage", null],
      ["UNKNOWN_ELEMENT", "component:HomePage", "mds module export UsersModule UserBadgeComponent"],
      ["SERVICE_NOT_REGISTERED", "service:AuditService", "mds module include-service AppModule AuditService"],
    ]);
    const stub = planRepairs(root, model, { code: "ROUTE_PARAM_NOT_INPUT" }).plan;
    expect(after(stub, "src/home.page.ts")).toContain('import { Page, Input } from "@midasjs/core";');
    expect(after(stub, "src/home.page.ts")).toContain('export class HomePage {\n  @Input() id = "";\n\n  constructor');
    const { plan } = planRepairs(root, model, { code: "SERVICE_NOT_REGISTERED" });
    expect(plan.changes.map((change) => change.file)).toEqual(["src/app.module.ts"]);
    expect(after(plan, "src/app.module.ts")).toContain("services: [AuditService]");
  });

  it("indexes tests and finds the ones relevant to a change", () => {
    expect(model.tests).toEqual([
      { file: "src/app.spec.ts", imports: ["module:AppModule"] },
      { file: "src/users/user.service.spec.ts", imports: ["service:UserService"] },
    ]);
    expect(relevantTests(model, "service:UserService")).toEqual([
      { file: "src/users/user.service.spec.ts", distance: 0, via: [] },
      { file: "src/app.spec.ts", distance: 2, via: ["module:UsersModule", "module:AppModule"] },
    ]);
    expect(relevantTests(model, "service:UserService", { direct: true }).map((test) => test.file)).toEqual(["src/users/user.service.spec.ts"]);
  });
});
