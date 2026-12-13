import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runCli, type Envelope } from "../src/cli.js";

const fixtures = fileURLToPath(new URL("../../compiler/test/fixtures/", import.meta.url));
const work = fileURLToPath(new URL("./.tmp/", import.meta.url));

function mds(project: string, ...argv: string[]): { code: number; output: string } {
  let output = "";
  const code = runCli(argv, { cwd: path.join(work, project), write: (text) => (output += text) });
  return { code, output };
}

function json(project: string, ...argv: string[]): { code: number; envelope: Envelope } {
  const { code, output } = mds(project, ...argv, "--json");
  return { code, envelope: JSON.parse(output) as Envelope };
}

beforeAll(() => {
  rmSync(work, { recursive: true, force: true });
  mkdirSync(work, { recursive: true });
  // Copies sit at the same depth as the fixtures, so their tsconfig `paths` still resolve.
  cpSync(path.join(fixtures, "valid"), path.join(work, "valid"), { recursive: true });
  cpSync(path.join(fixtures, "broken"), path.join(work, "broken"), { recursive: true });
  cpSync(path.join(fixtures, "composition"), path.join(work, "composition"), { recursive: true });
  cpSync(path.join(fixtures, "routing"), path.join(work, "routing"), { recursive: true });
  cpSync(path.join(fixtures, "static"), path.join(work, "static"), { recursive: true });
  cpSync(path.join(fixtures, "pipes-models"), path.join(work, "pipes-models"), { recursive: true });
  cpSync(path.join(fixtures, "actions"), path.join(work, "actions"), { recursive: true });
});
afterAll(() => rmSync(work, { recursive: true, force: true }));

describe("self-description", () => {
  it("capabilities lists entities and operations", () => {
    const { code, envelope } = json("valid", "capabilities");
    expect(code).toBe(0);
    expect(envelope.ok).toBe(true);
    const result = envelope.result as { entities: Record<string, string[]>; commands: Array<{ id: string }> };
    expect(result.entities["component"]).toEqual(["inspect", "list", "create", "references", "remove", "rename"]);
    expect(result.entities["route"]).toEqual(expect.arrayContaining(["add", "remove"]));
    expect(result.entities["module"]).toEqual(expect.arrayContaining(["include-component", "include-service"]));
    expect(result.commands.map((command) => command.id)).toContain("verify");
  });

  it("describe explains one operation", () => {
    const { envelope } = json("valid", "describe", "component.inspect");
    expect(envelope.result).toMatchObject({
      id: "component.inspect",
      usage: "mds component inspect <name> [--refresh]",
      sideEffects: expect.stringContaining(".midas/index.json"),
    });
  });

  it("unknown commands point to capabilities", () => {
    const { code, envelope } = json("valid", "widget", "explode");
    expect(code).toBe(2);
    expect(envelope).toMatchObject({ ok: false, error: { code: "UNKNOWN_COMMAND" }, next: ["mds capabilities"] });
  });
});

describe("index", () => {
  it("reports missing, then fresh after refresh", () => {
    expect((json("valid", "index", "status").envelope.result as { state: string }).state).toBe("missing");
    const refresh = json("valid", "index", "refresh");
    expect(refresh.envelope.result).toMatchObject({ entities: { module: 3, component: 3, service: 1 }, errors: 0 });
    expect((json("valid", "index", "status").envelope.result as { state: string }).state).toBe("fresh");
  }, 60_000);
});

describe("inspection", () => {
  it("component inspect resolves names without the suffix", () => {
    const { code, envelope } = json("valid", "component", "inspect", "TodoList");
    expect(code).toBe(0);
    expect(envelope.result).toMatchObject({
      component: { id: "component:TodoListComponent", module: "module:TodosModule" },
      usedBy: ["component:AppComponent"],
    });
    expect(envelope.next).toContain("mds module inspect TodosModule");
  }, 60_000);

  it("prints a compact human summary", () => {
    const { output } = mds("valid", "component", "inspect", "AppComponent");
    expect(output).toContain("AppComponent  (component)");
    expect(output).toMatch(/Module:\s+AppModule/);
    expect(output).toMatch(/Uses:\s+BadgeComponent, TodoListComponent/);
  }, 60_000);

  it("module inspect shows importers", () => {
    const { envelope } = json("valid", "module", "inspect", "Shared");
    expect(envelope.result).toMatchObject({
      module: { exports: ["component:BadgeComponent"] },
      importedBy: ["module:AppModule"],
    });
  }, 60_000);

  it("service inspect shows providers and injectors", () => {
    const { envelope } = json("valid", "service", "inspect", "Todo");
    expect(envelope.result).toMatchObject({
      service: { providedBy: ["module:TodosModule"] },
      injectedBy: ["component:TodoListComponent"],
    });
  }, 60_000);

  it("unknown entities return a structured error with suggestions", () => {
    const { code, envelope } = json("valid", "component", "inspect", "Todo");
    expect(code).toBe(2);
    expect(envelope.error).toMatchObject({ code: "ENTITY_NOT_FOUND", details: { similar: ["TodoListComponent"] } });
    expect(envelope.next[0]).toBe("mds component inspect TodoListComponent");
  }, 60_000);
});

describe("composition and inheritance", () => {
  it("component inspect shows the inherited view and the base", () => {
    const { envelope } = json("composition", "component", "inspect", "UserEditor");
    expect(envelope.result).toMatchObject({
      component: { viewInheritedFrom: "abstract-component:EntityEditorComponent", partials: ["partial:user-card"] },
    });
    expect(envelope.next).toContain("mds abstract-component inspect EntityEditorComponent");
    const { output } = mds("composition", "component", "inspect", "UserEditor");
    expect(output).toMatch(/View:\s+src\/editor\/entity-editor\.component\.html \(inherited from EntityEditorComponent\)/);
  }, 60_000);

  it("abstract-component inspect lists abstract members and subclasses", () => {
    const { envelope } = json("composition", "abstract-component", "inspect", "EntityEditor");
    expect(envelope.result).toMatchObject({
      abstractComponent: { abstractMembers: ["load"] },
      subclasses: ["component:UserEditorComponent"],
    });
  }, 60_000);

  it("behavior inspect shows owners", () => {
    const { envelope } = json("composition", "behavior", "inspect", "Toolbar");
    expect(envelope.result).toMatchObject({ behavior: { ownedBy: ["component:ProfileComponent"], module: "module:AppModule" } });
  }, 60_000);

  it("partial inspect accepts element and file names and shows usage", () => {
    for (const name of ["user-card", "partial-user-card", "user-card.partial.html"]) {
      const { envelope } = json("composition", "partial", "inspect", name);
      expect(envelope.result).toMatchObject({
        partial: { id: "partial:user-card" },
        usedBy: ["component:ProfileComponent", "component:UserEditorComponent"],
      });
    }
  }, 60_000);

  it("suggests the right kind when a name belongs to another kind", () => {
    const { envelope } = json("composition", "component", "inspect", "EntityEditor");
    expect(envelope.error).toMatchObject({ code: "ENTITY_NOT_FOUND", details: { otherKinds: ["abstract-component:EntityEditorComponent"] } });
    expect(envelope.next).toContain("mds abstract-component inspect EntityEditorComponent");
  }, 60_000);
});

describe("routing", () => {
  it("route list flattens the table across lazy modules", () => {
    const { envelope } = json("routing", "route", "list");
    const routes = (envelope.result as { routes: Array<{ path: string; lazyModules: string[] }> }).routes;
    expect(routes.find((route) => route.path === "/admin/reports/:year")?.lazyModules).toEqual(["module:AdminModule", "module:ReportsModule"]);
    const { output } = mds("routing", "route", "list");
    expect(output).toMatch(/\/settings\/security\s+spa\s+SecurityComponent @1\s+\[SignedInGuard\]/);
  }, 60_000);

  it("route resolve explains what a URL would do", () => {
    const { envelope } = json("routing", "route", "resolve", "/admin/users/7");
    expect(envelope.result).toMatchObject({
      params: { id: "7" },
      outlets: ["component:AdminUserComponent"],
      guards: ["guard:SignedInGuard"],
      lazyModules: ["module:AdminModule"],
    });
    expect(envelope.next).toEqual(["mds component inspect AdminUserComponent"]);
  }, 60_000);

  it("router, guard, and component inspection expose routing relationships", () => {
    expect(json("routing", "router", "inspect", "Admin").envelope.result).toMatchObject({ router: { mountedAt: ["/admin"] } });
    expect(json("routing", "guard", "inspect", "SignedIn").envelope.result).toMatchObject({ guard: { usedBy: ["/settings/security", "/admin"] } });
    const { output } = mds("routing", "component", "inspect", "User");
    expect(output).toMatch(/Routes:\s+\/users\/:id/);
    const { output: moduleOutput } = mds("routing", "module", "inspect", "Reports");
    expect(moduleOutput).toMatch(/Loaded by:\s+\/admin\/reports \(lazy\)/);
  }, 60_000);
});

describe("pages and static routes", () => {
  it("page list shows routes, render modes, and head()", () => {
    const { envelope } = json("static", "page", "list");
    const pages = (envelope.result as { pages: Array<{ name: string; routes: Array<{ path: string; render: string }>; head: boolean }> }).pages;
    expect(pages.find((page) => page.name === "PostPage")).toMatchObject({ routes: [{ path: "/posts/:slug", render: "static" }], head: true });
    expect(pages.find((page) => page.name === "AppPage")?.routes.map((route) => route.render)).toEqual(["spa", "spa"]);
    expect(mds("static", "page", "list").output).toMatch(/AppPage\s+\/app \(spa\), \/app\/:id \(spa\)\s+\[no head\(\)\]/);
  }, 60_000);

  it("page inspect resolves names without the Page suffix and reports islands", () => {
    const { output } = mds("static", "page", "inspect", "Home");
    expect(output).toMatch(/HomePage\s+\(page\)/);
    expect(output).toMatch(/Routes:\s+\/ \(static\)/);
    expect(output).toMatch(/Islands:\s+TallyCounter/);
    expect(json("static", "component", "inspect", "Post").envelope.result).toMatchObject({ component: { page: true, staticPaths: true } });
    expect(json("static", "page", "inspect", "TallyCounter").envelope.error?.code).toBe("ENTITY_NOT_FOUND");
  }, 60_000);

  it("route list and resolve report the render mode", () => {
    expect(mds("static", "route", "list").output).toMatch(/\/posts\/:slug\s+static\s+PostPage @0/);
    expect(json("static", "route", "resolve", "posts/a").envelope.result).toMatchObject({ render: "static", outlets: ["component:PostPage"] });
  }, 60_000);
});

describe("pipes and models", () => {
  it("pipe inspect accepts the template name and shows signature and users", () => {
    const { output } = mds("pipes-models", "pipe", "inspect", "initials");
    expect(output).toMatch(/InitialsPipe\s+\(pipe\)/);
    expect(output).toMatch(/Template:\s+value \| initials/);
    expect(output).toMatch(/Signature:\s+transform\(name: string, max = 2\): string/);
    expect(output).toMatch(/Used by:\s+CustomerCard/);
    const { envelope } = json("pipes-models", "pipe", "list");
    expect(envelope.result).toMatchObject({ builtIns: expect.arrayContaining(["date", "currency"]) });
    expect(mds("pipes-models", "component", "inspect", "CustomerCard").output).toMatch(/Pipes:\s+upper \(built-in\), InitialsPipe, RelativeTimePipe/);
  }, 60_000);

  it("model inspect shows form, fields, and users", () => {
    const { output } = mds("pipes-models", "model", "inspect", "Customer");
    expect(output).toMatch(/Form:\s+@Model class/);
    expect(output).toMatch(/address: Address/);
    expect(output).toMatch(/Used by:\s+CustomerCard, badge/);
    expect(json("pipes-models", "model", "inspect", "Tag").envelope.result).toMatchObject({ model: { form: "type", usedBy: ["model:Customer"] } });
  }, 60_000);
});

describe("actions", () => {
  const read = (file: string) => readFileSync(path.join(work, "actions", file), "utf8");

  it("--dry-run shows the plan as a diff and writes nothing", () => {
    const before = read("src/users/users.module.ts");
    const { code, envelope } = json("actions", "component", "create", "UserCard", "--module", "Users", "--dry-run");
    expect(code).toBe(0);
    const result = envelope.result as { dryRun: boolean; diff: string; changes: Array<{ file: string; kind: string }> };
    expect(result.dryRun).toBe(true);
    expect(result.changes.map((change) => change.file)).toEqual(["src/users/user-card.component.ts", "src/users/user-card.component.html", "src/users/users.module.ts"]);
    expect(result.diff).toMatch(/^\+.*components: \[UserListComponent, UserBadgeComponent, UserCardComponent\]/m);
    expect(existsSync(path.join(work, "actions", "src/users/user-card.component.ts"))).toBe(false);
    expect(read("src/users/users.module.ts")).toBe(before);
  }, 60_000);

  it("repairs, creates, includes, and routes, verifying the result each time", () => {
    const repaired = json("actions", "repair", "apply");
    expect(repaired.code).toBe(0);
    expect((repaired.envelope.result as { repairs: unknown[] }).repairs).toHaveLength(4);
    expect(json("actions", "verify").envelope.result).toMatchObject({ passed: true });

    const page = json("actions", "page", "create", "Team", "--module", "App", "--route", "team", "--static");
    expect(page.code).toBe(0);
    expect(page.envelope.result).toMatchObject({ verification: { errors: 0 } });
    expect(page.envelope.next[0]).toBe("mds page inspect TeamPage");
    expect(read("src/app.router.ts")).toContain('{ path: "team", component: TeamPage, render: "static" },');

    expect(json("actions", "service", "create", "Billing", "--module", "Users").code).toBe(0);
    expect(read("src/users/users.module.ts")).toContain("services: [UserService, BillingService]");

    expect(json("actions", "route", "add", "people", "UserList").code).toBe(0);
    expect(json("actions", "route", "resolve", "people").envelope.result).toMatchObject({ outlets: ["component:UserListComponent"] });

    const duplicate = json("actions", "route", "add", "/team", "Home");
    expect(duplicate.code).toBe(2);
    expect(duplicate.envelope.error?.code).toBe("ROUTE_EXISTS");
    expect(json("actions", "verify").envelope.result).toMatchObject({ passed: true, errors: 0 });
  }, 120_000);

  it("creates lazily loaded modules, routes into them, and verifies one area", () => {
    expect(json("actions", "module", "create", "Reports", "--route", "reports").code).toBe(0);
    expect(json("actions", "page", "create", "ReportsHome", "--module", "Reports", "--route", "").envelope.result).toMatchObject({
      summary: "Create page ReportsHomePage routed at '/reports' in ReportsModule",
    });
    expect(json("actions", "route", "resolve", "reports").envelope.result).toMatchObject({
      lazyModules: ["module:ReportsModule"],
      outlets: ["component:ReportsHomePage"],
    });
    const scoped = json("actions", "verify", "--module", "Reports");
    expect(scoped.envelope.result).toMatchObject({ passed: true, scope: "module Reports" });
    expect(json("actions", "--root", ".", "verify", "--for", "component:ReportsHomePage").envelope.result).toMatchObject({ passed: true });
  }, 120_000);

  it("test relevant lists direct tests first, then tests of dependents, with a run command", () => {
    const { envelope } = json("actions", "test", "relevant", "UserService");
    expect(envelope.result).toMatchObject({
      entity: "service:UserService",
      tests: [{ file: "src/users/user.service.spec.ts", distance: 0 }, { file: "src/app.spec.ts" }],
      run: "npx vitest run src/users/user.service.spec.ts src/app.spec.ts",
    });
  }, 60_000);
});

describe("new projects and guidance", () => {
  it("project create writes a template project that verifies, and refuses non-empty targets", () => {
    const created = json("valid", "project", "create", "fresh-site", "--template", "site", "--dir", "../fresh-site");
    expect(created.code).toBe(0);
    expect(created.envelope.result).toMatchObject({ template: "site", dryRun: false, next: ["cd ../fresh-site", "npm install", "npm run dev", "npx mds guide"] });
    const project = path.join(work, "fresh-site");
    for (const file of ["package.json", "vite.config.ts", "src/main.ts", "src/about.page.ts", "AGENTS.md", "CLAUDE.md"]) {
      expect(existsSync(path.join(project, file)), file).toBe(true);
    }
    expect(readFileSync(path.join(project, "AGENTS.md"), "utf8")).toContain("npx mds guide");
    expect(readFileSync(path.join(project, "CLAUDE.md"), "utf8")).toBe("@AGENTS.md\n");
    expect(json("fresh-site", "verify").envelope.result).toMatchObject({ passed: true, errors: 0, warnings: 0 });
    expect(json("fresh-site", "route", "list").envelope.result).toMatchObject({ routes: [{ path: "/", render: "static" }, { path: "/about" }, { path: "/**" }] });
    expect(json("valid", "project", "create", "fresh-site", "--dir", "../fresh-site").envelope.error?.code).toBe("TARGET_NOT_EMPTY");
    expect(json("valid", "project", "create", "Bad_Name").envelope.error?.code).toBe("INVALID_NAME");
    const dry = json("valid", "project", "create", "dry-app", "--dir", "../dry-app", "--dry-run");
    expect((dry.envelope.result as { files: string[] }).files).toContain("../dry-app/src/home.page.ts");
    expect(existsSync(path.join(work, "dry-app"))).toBe(false);
  }, 120_000);

  it("project create --minimal starts bare, for apps and sites", () => {
    for (const template of ["app", "site"]) {
      const name = `bare-${template}`;
      const created = json("valid", "project", "create", name, "--template", template, "--minimal", "--dir", `../${name}`);
      expect(created.code).toBe(0);
      const files = (created.envelope.result as { files: string[] }).files.map((file) => file.replace(`../${name}/`, ""));
      expect(files).toEqual(expect.arrayContaining(["src/home.page.ts", "src/not-found.page.ts", "src/app.component.ts", "AGENTS.md"]));
      expect(files.filter((file) => /greeting|about|\.spec\./.test(file))).toEqual([]);
      expect(JSON.parse(readFileSync(path.join(work, name, "package.json"), "utf8")).scripts.test).toBe("vitest run --passWithNoTests");
      expect(json(name, "verify").envelope.result, template).toMatchObject({ passed: true, errors: 0, warnings: 0 });
    }
    expect(json("bare-site", "route", "list").envelope.result).toMatchObject({ routes: [{ path: "/", render: "static" }, { path: "/**" }] });
  }, 120_000);

  it("guide summarizes the project and groups the commands by step", () => {
    const { envelope } = json("static", "guide");
    const result = envelope.result as { project: { rootModule: string; tests: number }; workflow: string[]; commands: Record<string, string[]> };
    expect(result.project).toMatchObject({ rootModule: "SiteModule", mounted: ["SiteRoot"], routes: { static: 4 } });
    expect(result.workflow[0]).toMatch(/^1\. Learn Midas first: mds docs show essentials/);
    expect(result.workflow[1]).toMatch(/^2\. Orient/);
    expect(result.commands["learn"]).toEqual(["mds docs list", "mds docs show <topic>", "mds docs search <query>"]);
    expect(result.commands["create"]![0]).toMatch(/^mds <kind> create <name> {4}kinds: component, page/);
    expect(result.commands["wire"]).toContain("mds route add <path> <target>");
    expect(result.commands["change"]).toEqual([
      expect.stringMatching(/^mds <kind> rename <name> <new-name> {4}kinds: component, page/),
      expect.stringMatching(/^mds <kind> remove <name> {4}kinds: component, page/),
      "mds route remove <route>",
    ]);
    expect(result.commands["test"]).toEqual(expect.arrayContaining(["mds test create <entity>", "mds test run", "mds test coverage"]));
    expect(result.commands["check"]).toEqual(["mds repair list", "mds repair apply", "mds rule list", "mds verify"]);
    expect(result.commands["understand"]).toContainEqual(expect.stringMatching(/^mds <kind> references <name> {4}kinds: component, page/));
    expect(mds("does-not-exist-dir", "guide").output).toContain("mds project create <name>");
  }, 60_000);
});

describe("remove and rename", () => {
  const project = "refactor-actions";
  const file = (relative: string) => path.join(work, project, relative);
  beforeAll(() => {
    cpSync(path.join(fixtures, "actions"), path.join(work, project), { recursive: true });
  });

  it("refuses to remove an entity that is still used, listing each use", () => {
    const { code, envelope } = json(project, "service", "remove", "User");
    expect(code).toBe(2);
    expect(envelope.error?.code).toBe("ENTITY_IN_USE");
    const usages = (envelope.error?.details as { usages: Array<{ file: string; line: number }> }).usages;
    expect(usages.map((usage) => usage.file)).toEqual(["src/users/user-list.component.ts"]);
  });

  it("removes a component: registrations, imports, and files", () => {
    const dry = json(project, "component", "remove", "UserList", "--dry-run");
    expect(dry.code).toBe(0);
    expect(existsSync(file("src/users/user-list.component.ts"))).toBe(true);
    const { code, envelope } = json(project, "component", "remove", "UserList");
    expect(code).toBe(0);
    expect((envelope.result as { verification: unknown }).verification).toEqual({ errors: 0, warnings: 0 });
    const changes = (envelope.result as { changes: Array<{ file: string; kind: string }> }).changes;
    expect(changes).toEqual(
      expect.arrayContaining([
        { file: "src/users/users.module.ts", kind: "modify", descriptions: ["unregister UserListComponent"] },
        expect.objectContaining({ file: "src/users/user-list.component.ts", kind: "delete" }),
        expect.objectContaining({ file: "src/users/user-list.component.html", kind: "delete" }),
      ]),
    );
    const module = readFileSync(file("src/users/users.module.ts"), "utf8");
    expect(module).not.toContain("UserList");
    expect(module).toContain("@Module({ components: [UserBadgeComponent], services: [UserService], exports: [] })");
  });

  it("renames a component: class, files, imports, selector, and views", () => {
    const { code, envelope } = json(project, "component", "rename", "UserBadge", "MemberBadgeComponent");
    // HomePage uses the badge without UsersModule exporting it: a fixture problem the rename keeps and reports.
    expect(code).toBe(1);
    expect(envelope.diagnostics?.map((diagnostic) => diagnostic.code)).toEqual(["UNKNOWN_ELEMENT"]);
    expect(existsSync(file("src/users/user-badge.component.ts"))).toBe(false);
    const source = readFileSync(file("src/users/member-badge.component.ts"), "utf8");
    expect(source).toContain('@Component({ selector: "member-badge", view: "./member-badge.component.html" })');
    expect(source).toContain("export class MemberBadgeComponent {}");
    expect(readFileSync(file("src/users/users.module.ts"), "utf8")).toContain('import { MemberBadgeComponent } from "./member-badge.component.js";');
    expect(readFileSync(file("src/home.page.html"), "utf8")).toContain("<member-badge></member-badge>");
  });

  it("refuses names that are taken or invalid", () => {
    expect(json(project, "service", "rename", "User", "AuditService").envelope.error?.code).toBe("NAME_TAKEN");
    expect(json(project, "service", "rename", "User", "user-service").envelope.error?.code).toBe("INVALID_NAME");
  });

  it("removes a route but keeps its component", () => {
    const { code, envelope } = json(project, "route", "remove", "profile/:id");
    expect(code).toBe(0);
    expect((envelope.result as { verification: unknown }).verification).toEqual({ errors: 0, warnings: 0 });
    const router = readFileSync(file("src/app.router.ts"), "utf8");
    expect(router).not.toContain("profile/:id");
    expect(router).toContain('{ path: "**", component: HomePage }');
  });
});

describe("verify --changed", () => {
  const project = "changed";
  const root = () => path.join(work, project);
  const git = (...args: string[]) => {
    const result = spawnSync("git", ["-c", "user.name=mds-test", "-c", "user.email=mds-test@example.invalid", ...args], { cwd: root(), encoding: "utf8" });
    expect(result.status, result.stderr).toBe(0);
  };
  beforeAll(() => {
    cpSync(path.join(fixtures, "valid"), root(), { recursive: true });
    git("init", "-q");
    git("add", ".");
    git("commit", "-q", "-m", "start");
  });

  it("checks only changed files, their entities, and direct dependents", () => {
    const clean = json(project, "verify", "--changed");
    expect(clean.code).toBe(0);
    expect((clean.envelope.result as { scope: string }).scope).toBe("0 changed file(s) since HEAD: 0 entities and 0 dependent(s)");

    const service = path.join(root(), "src", "todos", "todo.service.ts");
    const original = readFileSync(service, "utf8");
    writeFileSync(service, `${original}\n// edited\n`);
    const changed = json(project, "verify", "--changed");
    const scope = (changed.envelope.result as { scope: string }).scope;
    expect(scope).toMatch(/^1 changed file\(s\) since HEAD: 1 entity and [1-9]\d* dependent\(s\)$/);
    writeFileSync(service, original);
  });

  it("reports a bad ref", () => {
    expect(json(project, "verify", "--since", "no-such-ref").envelope.error?.code).toBe("GIT_FAILED");
  });
});

describe("test create", () => {
  const project = "test-actions";
  beforeAll(() => {
    cpSync(path.join(fixtures, "actions"), path.join(work, project), { recursive: true });
  });

  it("writes a ComponentTester test for a component", () => {
    const { envelope } = json(project, "test", "create", "UserList");
    // Exit code 1: the fixture's UserListComponent has a deliberate SERVICE_NOT_REGISTERED error.
    expect((envelope.result as { changes: Array<{ kind: string }> }).changes).toEqual([expect.objectContaining({ file: "src/users/user-list.component.spec.ts", kind: "create" })]);
    const spec = readFileSync(path.join(work, project, "src/users/user-list.component.spec.ts"), "utf8");
    expect(spec).toContain(`// @${"vitest"}-environment jsdom`); // split so Vitest does not read it as this file's pragma
    expect(spec).toContain('import { UsersModule } from "./users.module.js";');
    expect(spec).toContain("tester = new ComponentTester(UserListComponent, {\n      module: UsersModule,");
    expect(spec).toContain("// replace: [[UserService, { /* a stand-in */ }]],");
  });

  it("writes a plain test for a service, and never overwrites", () => {
    const audit = json(project, "test", "create", "Audit");
    expect(audit.code).toBe(0);
    expect(audit.envelope.next).toContain("npx vitest run src/users/audit.service.spec.ts");
    expect(readFileSync(path.join(work, project, "src/users/audit.service.spec.ts"), "utf8")).toContain("const service = new AuditService();");
    expect(json(project, "test", "create", "Audit").envelope.error?.code).toBe("FILE_EXISTS");
  });
});

describe("docs", () => {
  it("lists the guide and reference, starting with essentials", () => {
    const { code, envelope } = json("valid", "docs", "list");
    expect(code).toBe(0);
    const result = envelope.result as { start: string; pages: Array<{ kind: string; topic: string; title: string }> };
    expect(result.start).toBe("mds docs show essentials");
    expect(result.pages.find((page) => page.topic === "essentials")).toMatchObject({ kind: "reference", title: "Essentials" });
    expect(result.pages.map((page) => page.topic)).toContain("routing");
    expect(new Set(result.pages.map((page) => page.topic)).size).toBe(result.pages.length);
  });

  it("shows a page as Markdown with site links turned into commands", () => {
    const { envelope } = json("valid", "docs", "show", "essentials");
    const result = envelope.result as { markdown: string; sections: Array<{ anchor: string }> };
    expect(result.markdown).toMatch(/^# Essentials\n/);
    expect(result.markdown).toContain("(mds docs show routing)");
    expect(result.markdown).not.toMatch(/\]\(\/(guide|reference)\//);
    expect(result.sections.map((section) => section.anchor)).toEqual(expect.arrayContaining(["views", "routing", "tests"]));
  });

  it("shows one section by anchor or heading words", () => {
    const byAnchor = json("valid", "docs", "show", "routing", "--section", "parameters-are-inputs").envelope.result as { section: string; markdown: string };
    expect(byAnchor.section).toBe("Parameters are inputs");
    expect(byAnchor.markdown).toMatch(/^# Routing: Parameters are inputs/);
    expect(byAnchor.markdown).not.toContain("## Layouts");
    expect((json("valid", "docs", "show", "guide/routing", "--section", "Parameters").envelope.result as { section: string }).section).toBe("Parameters are inputs");
  });

  it("suggests similar topics and lists sections on misses", () => {
    const page = json("valid", "docs", "show", "templates");
    expect(page.code).toBe(2);
    expect(page.envelope.error?.code).toBe("DOC_NOT_FOUND");
    expect(page.envelope.next).toEqual(expect.arrayContaining(["mds docs show template-syntax", "mds docs show components-and-templates"]));
    const section = json("valid", "docs", "show", "routing", "--section", "nope");
    expect(section.envelope.error?.code).toBe("DOC_SECTION_NOT_FOUND");
  });

  it("search ranks the section about the words first", () => {
    const hits = (json("valid", "docs", "search", "route parameter").envelope.result as { hits: Array<{ title: string; heading: string; command: string }> }).hits;
    expect(hits[0]).toMatchObject({ title: "Routing", heading: "Parameters are inputs", command: "mds docs show routing --section parameters-are-inputs" });
    expect((json("valid", "docs", "search", "zzzz-nothing").envelope.result as { hits: unknown[] }).hits).toEqual([]);
  });

  it("create commands for entities with views point to the template syntax", () => {
    cpSync(path.join(fixtures, "actions"), path.join(work, "docs-actions"), { recursive: true });
    const component = json("docs-actions", "component", "create", "DocsHint", "--module", "AppModule");
    expect(component.envelope.ok).toBe(true);
    expect(component.envelope.next).toContain("mds docs show template-syntax");
    const service = json("docs-actions", "service", "create", "DocsHint", "--module", "AppModule");
    expect(service.envelope.ok).toBe(true);
    expect(service.envelope.next).not.toContain("mds docs show template-syntax");
  }, 60_000);
});

describe("verify", () => {
  it("passes a valid project", () => {
    const { code, envelope } = json("valid", "verify");
    expect(code).toBe(0);
    expect(envelope.result).toMatchObject({ passed: true, errors: 0 });
  }, 60_000);

  it("fails with located diagnostics and suggests inspections", () => {
    const { code, envelope } = json("broken", "verify");
    expect(code).toBe(1);
    expect((envelope.result as { passed: boolean }).passed).toBe(false);
    expect(envelope.diagnostics.map((diagnostic) => diagnostic.code)).toEqual(
      expect.arrayContaining(["SERVICE_NOT_REGISTERED", "UNKNOWN_ELEMENT", "TEMPLATE_TYPE"]),
    );
    expect(envelope.next[0]).toMatch(/^mds (component|service|module) inspect /);
  }, 60_000);

  it("reports a missing project clearly", () => {
    const { code, envelope } = json("valid", "verify", "--root", "does-not-exist");
    expect(code).toBe(2);
    expect(envelope.error?.code).toBe("PROJECT_NOT_FOUND");
  });
});
