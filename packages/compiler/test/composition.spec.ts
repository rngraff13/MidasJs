import path from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { analyzeProject } from "../src/model/analyzer.js";
import type { SemanticModel } from "../src/model/schema.js";
import { bindTemplate } from "../src/template/binder.js";
import { generateTemplateFunction } from "../src/template/codegen.js";
import { parsePartial } from "../src/template/partial.js";
import { transformModule } from "../src/transform/transform.js";

const fixtures = fileURLToPath(new URL("./fixtures/", import.meta.url));

function entity(model: SemanticModel, id: string): Record<string, unknown> {
  const found = model.entities.find((candidate) => candidate.id === id);
  if (!found) {
    throw new Error(`Entity ${id} not found.`);
  }
  return found as unknown as Record<string, unknown>;
}

describe("parsePartial", () => {
  it("parses the header and keeps body positions true to the file", () => {
    const parsed = parsePartial(
      [
        "@PartialView",
        '@import { User } from "../user.js"',
        "@input user: User",
        "@input compact: boolean = false",
        "",
        "<p>{{ user.name }}</p>",
      ].join("\n"),
    );
    expect(parsed.template.diagnostics).toEqual([]);
    expect(parsed.imports.map((statement) => statement.statement)).toEqual(['import { User } from "../user.js";']);
    expect(parsed.inputs).toEqual([
      { name: "user", type: "User", defaultValue: null, position: { line: 3, column: 1 } },
      { name: "compact", type: "boolean", defaultValue: "false", position: { line: 4, column: 1 } },
    ]);
    expect(parsed.template.nodes[0]).toMatchObject({ tag: "p", position: { line: 6, column: 1 } });
  });

  it("reports header problems", () => {
    const codes = (source: string) => parsePartial(source).template.diagnostics.map((diagnostic) => diagnostic.message);
    expect(codes("<p></p>")[0]).toContain("must begin with @PartialView");
    expect(codes("@PartialView\n@input x")[0]).toContain("needs a type");
    expect(codes("@PartialView\n@input x: number = y")[0]).toContain("must be a literal");
    expect(codes("@PartialView\n@widget x")[0]).toContain("Unknown directive");
  });

  it("enforces presentation-only rules", () => {
    const { template } = parsePartial('@PartialView\n@input a: string\n<b (click)="a">{{ a }} {{ b }}</b>');
    expect(template.diagnostics.map((diagnostic) => diagnostic.code)).toEqual(["PARTIAL_BINDING_NOT_ALLOWED", "PARTIAL_UNKNOWN_IDENTIFIER"]);
  });
});

describe("binding and codegen for <behavior> and partials", () => {
  it("classifies element roles", () => {
    const { nodes, diagnostics } = bindTemplate('<behavior [use]="toolbar"></behavior><partial-user-card [user]="u"></partial-user-card><x-y></x-y>');
    expect(diagnostics).toEqual([]);
    expect(nodes.map((node) => node.kind === "element" && [node.role, node.partialName])).toEqual([
      ["behavior", null],
      ["partial", "user-card"],
      ["component", null],
    ]);
  });

  it("rejects malformed <behavior> elements", () => {
    const messages = (source: string) => bindTemplate(source).diagnostics.map((diagnostic) => diagnostic.message);
    expect(messages("<behavior></behavior>")[0]).toContain("requires a [use] binding");
    expect(messages('<behavior [use]="t" class="x"></behavior>')[0]).toContain("only accepts [use]");
    expect(messages('<behavior [use]="t">text</behavior>')[0]).toContain("not supported");
  });

  it("emits behavior and partial instructions", () => {
    const { nodes } = bindTemplate('<behavior [use]="toolbar"></behavior><partial-card title="Hi" [count]="n"></partial-card>');
    const code = generateTemplateFunction(nodes);
    expect(code).toContain("v.behavior(null, () => (ctx.toolbar));");
    expect(code).toContain('v.partial(null, "card", () => ({ "title": "Hi", "count": (ctx.n) }));');
  });

  it("compiles a module's partials into its definition", () => {
    const files: Record<string, string> = { "/app/card.partial.html": "@PartialView\n@input title: string\n@input count: number = 1\n<p>{{ title }}</p>" };
    const result = transformModule(
      `import { Module } from "@midasjs/core";\n@Module({ partials: ["./card.partial.html"] }) export class CardsModule {}`,
      "/app/cards.module.ts",
      { readFile: (fileName) => files[fileName.replace(/\\/g, "/").replace(/^[A-Za-z]:/, "")] },
    )!;
    expect(result.code).toContain('__midasDefineCompiled(CardsModule, { partials: { "card": {');
    expect(result.code).toContain('inputs: ["title", "count"]');
    expect(result.code).toContain('defaults: () => ({ "count": 1 })');
  });
});

describe("analyzeProject: composition", () => {
  let model: SemanticModel;
  beforeAll(() => {
    model = analyzeProject({ root: path.join(fixtures, "composition") });
  }, 60_000);

  it("reports no diagnostics for a valid project", () => {
    expect(model.diagnostics).toEqual([]);
  });

  it("models inheritance: base, inherited view, inputs, and dependencies", () => {
    expect(entity(model, "abstract-component:EntityEditorComponent")).toMatchObject({
      kind: "abstract-component",
      abstractMembers: ["load"],
      view: { file: "src/editor/entity-editor.component.html" },
    });
    expect(entity(model, "component:UserEditorComponent")).toMatchObject({
      base: "abstract-component:EntityEditorComponent",
      extends: "EntityEditorComponent<User>",
      view: null,
      renderedView: { file: "src/editor/entity-editor.component.html" },
      viewInheritedFrom: "abstract-component:EntityEditorComponent",
      inputs: [{ name: "entityId", inheritedFrom: "abstract-component:EntityEditorComponent" }],
      dependencies: [{ type: "UserService", target: "service:UserService", inheritedFrom: "abstract-component:EntityEditorComponent" }],
      partials: ["partial:user-card"],
    });
  });

  it("models Behavior ownership in both directions", () => {
    expect(entity(model, "component:ProfileComponent")).toMatchObject({ behaviors: ["behavior:ToolbarBehavior"] });
    expect(entity(model, "behavior:ToolbarBehavior")).toMatchObject({
      module: "module:AppModule",
      ownedBy: ["component:ProfileComponent"],
      uses: [],
      dependencies: [{ target: "framework:ChangeDetector" }],
    });
  });

  it("models partials, their registration, and exports", () => {
    expect(entity(model, "partial:user-card")).toMatchObject({
      module: "module:AppModule",
      element: "partial-user-card",
      inputs: [
        { name: "user", type: "User", default: null },
        { name: "compact", type: "boolean", default: "false" },
      ],
    });
    expect(entity(model, "partial:tag")).toMatchObject({ module: "module:SharedModule", uses: ["component:BadgeComponent"] });
    expect(entity(model, "module:SharedModule")).toMatchObject({ partials: ["partial:tag"], exports: ["component:BadgeComponent", "partial:tag"] });
    expect(Object.keys(model.sources)).toContain("src/shared/user-card.partial.html");
  });
});

describe("analyzeProject: composition rules", () => {
  let model: SemanticModel;
  beforeAll(() => {
    model = analyzeProject({ root: path.join(fixtures, "composition-broken") });
  }, 60_000);

  const at = (code: string) =>
    model.diagnostics.filter((d) => d.code === code).map((d) => `${d.location?.file}:${d.location?.line}:${d.location?.column}`);

  it("enforces inheritance rules", () => {
    expect(at("ABSTRACT_COMPONENT_NOT_ABSTRACT")).toEqual(["src/broken.ts:16:1"]);
    expect(at("COMPONENT_EXTENDS_COMPONENT")).toEqual(["src/broken.ts:22:1"]);
  });

  it("enforces Behavior rules", () => {
    expect(at("BEHAVIOR_LIFECYCLE_HOOK")).toEqual(["src/broken.ts:3:1"]);
    expect(at("BEHAVIOR_NOT_IN_MODULE")).toEqual(["src/broken.ts:8:1"]);
    expect(at("BEHAVIOR_NOT_INJECTABLE")).toEqual(["src/broken.ts:13:15"]);
    expect(at("BEHAVIOR_DEPENDENCY_NOT_ALLOWED")).toEqual(["src/broken.ts:52:15"]);
    expect(at("BEHAVIOR_VIEW_NOT_ALLOWED")).toEqual(["src/widget.behavior.html:1:1", "src/widget.behavior.html:2:6"]);
  });

  it("type-checks inherited views against each concrete inheritor", () => {
    const [error] = model.diagnostics.filter((d) => d.location?.file === "src/labelled.html");
    expect(error).toMatchObject({
      code: "TEMPLATE_TYPE",
      entity: "component:NumberedLabel",
      message: "Property 'toUpperCase' does not exist on type 'number'.",
    });
  });

  it("checks partial use sites: required, undeclared, typed, and unknown", () => {
    expect(at("PARTIAL_INPUT_MISSING")).toEqual(["src/card-page.html:1:1", "src/card-page.html:1:1", "src/card-page.html:2:1"]);
    expect(at("INPUT_NOT_DECLARED")).toEqual(["src/card-page.html:2:31"]);
    expect(at("UNKNOWN_PARTIAL")).toEqual(["src/card-page.html:3:1"]);
    expect(model.diagnostics.find((d) => d.code === "TEMPLATE_TYPE" && d.location?.file === "src/card-page.html")).toMatchObject({
      location: { line: 1, column: 24 },
      message: "Type 'string' is not assignable to type 'number'.",
    });
  });

  it("checks partial headers and bodies", () => {
    expect(model.diagnostics.find((d) => d.code === "TEMPLATE_TYPE" && d.location?.file === "src/card.partial.html")).toMatchObject({
      location: { line: 4, column: 1 },
      message: "Cannot find name 'Ownr'.",
    });
    expect(at("PARTIAL_UNKNOWN_IDENTIFIER")).toEqual(["src/card.partial.html:6:41"]);
    expect(at("PARTIAL_BINDING_NOT_ALLOWED")).toEqual(["src/card.partial.html:6:1"]);
  });
});
