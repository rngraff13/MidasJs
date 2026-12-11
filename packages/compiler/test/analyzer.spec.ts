import { cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { analyzeProject } from "../src/model/analyzer.js";
import { indexStatus, loadModel, readIndex } from "../src/model/index-store.js";
import type { ComponentEntity, ModuleEntity, SemanticModel, ServiceEntity } from "../src/model/schema.js";

const fixtures = fileURLToPath(new URL("./fixtures/", import.meta.url));

function entity<T>(model: SemanticModel, id: string): T {
  const found = model.entities.find((candidate) => candidate.id === id);
  if (!found) {
    throw new Error(`Entity ${id} not found.`);
  }
  return found as T;
}

describe("analyzeProject: valid project", () => {
  let model: SemanticModel;
  beforeAll(() => {
    model = analyzeProject({ root: path.join(fixtures, "valid") });
  }, 60_000);

  it("finds every entity with source locations", () => {
    expect(model.entities.map((e) => e.id)).toEqual([
      "component:AppComponent",
      "component:BadgeComponent",
      "component:TodoListComponent",
      "module:AppModule",
      "module:SharedModule",
      "module:TodosModule",
      "service:TodoService",
    ]);
    expect(entity<ComponentEntity>(model, "component:AppComponent").source).toEqual({
      file: "src/app.component.ts",
      line: 3,
      column: 1,
    });
  });

  it("reports no diagnostics", () => {
    expect(model.diagnostics).toEqual([]);
  });

  it("describes modules by entity id", () => {
    expect(entity<ModuleEntity>(model, "module:AppModule")).toMatchObject({
      components: ["component:AppComponent"],
      imports: ["module:SharedModule", "module:TodosModule"],
    });
    expect(entity<ModuleEntity>(model, "module:TodosModule")).toMatchObject({
      services: ["service:TodoService"],
      exports: ["component:TodoListComponent"],
    });
  });

  it("describes components: module, view, members, dependencies, and composition", () => {
    const list = entity<ComponentEntity>(model, "component:TodoListComponent");
    expect(list).toMatchObject({
      selector: "todo-list",
      module: "module:TodosModule",
      view: { file: "src/todos/todo-list.component.html" },
      inputs: [{ name: "filter", type: "string" }],
      outputs: [{ name: "completed", type: "EventEmitter<Todo>" }],
      lifecycle: ["onInit"],
      dependencies: [
        { parameter: "service", type: "TodoService", target: "service:TodoService" },
        { parameter: "changes", type: "ChangeDetector", target: "framework:ChangeDetector" },
      ],
    });
    expect(entity<ComponentEntity>(model, "component:AppComponent").uses).toEqual([
      "component:BadgeComponent",
      "component:TodoListComponent",
    ]);
  });

  it("records where services are provided", () => {
    expect(entity<ServiceEntity>(model, "service:TodoService").providedBy).toEqual(["module:TodosModule"]);
  });

  it("hashes sources, views, and tsconfig", () => {
    expect(Object.keys(model.sources)).toEqual(
      expect.arrayContaining(["tsconfig.json", "src/app.module.ts", "src/app.component.html"]),
    );
  });
});

describe("analyzeProject: architectural and template diagnostics", () => {
  let model: SemanticModel;
  beforeAll(() => {
    model = analyzeProject({ root: path.join(fixtures, "broken") });
  }, 60_000);

  const find = (code: string, line?: number) =>
    model.diagnostics.find((d) => d.code === code && (line === undefined || d.location?.line === line));

  it("reports module registration problems", () => {
    expect(find("COMPONENT_NOT_IN_MODULE")).toMatchObject({ entity: "component:LonelyComponent" });
    expect(find("SERVICE_NOT_REGISTERED")?.message).toContain("OrphanService");
    expect(find("DEPENDENCY_NOT_INJECTABLE")?.message).toContain("Clock");
  });

  it("reports template scope problems at view locations", () => {
    expect(find("UNKNOWN_ELEMENT")).toMatchObject({ location: { file: "src/page.html", line: 4, column: 1 } });
    expect(find("INPUT_NOT_DECLARED")?.message).toContain("'missing'");
    expect(find("TEMPLATE_EXPRESSION")?.location).toMatchObject({ line: 6, column: 23 });
  });

  it("type-checks template expressions against the component class", () => {
    expect(find("TEMPLATE_TYPE", 1)?.message).toContain("'toFixed' does not exist on type 'string'");
    expect(find("TEMPLATE_TYPE", 2)?.message).toContain("'secret' is private");
    expect(find("TEMPLATE_TYPE", 5)?.message).toBe("Property 'nope' does not exist on type 'PageComponent'.");
  });

  it("type-checks input bindings and output $event types", () => {
    const line3 = model.diagnostics.filter((d) => d.code === "TEMPLATE_TYPE" && d.location?.line === 3);
    expect(line3.map((d) => d.location?.column)).toEqual([22, 53]);
    expect(line3[0]?.message).toBe("Type 'string' is not assignable to type 'number'.");
  });
});

describe("semantic index", () => {
  const work = fileURLToPath(new URL("./.tmp/index-project/", import.meta.url));

  beforeAll(() => {
    rmSync(work, { recursive: true, force: true });
    mkdirSync(path.dirname(work), { recursive: true });
    cpSync(path.join(fixtures, "valid"), work, { recursive: true });
  });
  afterAll(() => rmSync(work, { recursive: true, force: true }));

  it("is missing, then fresh after loading, then stale after a source edit", () => {
    expect(indexStatus(work, readIndex(work)).state).toBe("missing");

    const first = loadModel(work);
    expect(first.refreshed).toBe(true);
    expect(indexStatus(work, readIndex(work)).state).toBe("fresh");

    const second = loadModel(work);
    expect(second.refreshed).toBe(false);

    writeFileSync(path.join(work, "src/app.component.html"), "<h1>{{ title }}</h1>\n");
    writeFileSync(path.join(work, "src/extra.ts"), "export const extra = 1;\n");
    const status = indexStatus(work, readIndex(work));
    expect(status).toMatchObject({ state: "stale", changed: ["src/app.component.html"], added: ["src/extra.ts"] });

    const third = loadModel(work);
    expect(third.refreshed).toBe(true);
    expect(entity<ComponentEntity>(third.model, "component:AppComponent").uses).toEqual([]);
  }, 60_000);
});
