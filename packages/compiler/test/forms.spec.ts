import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { analyzeProject } from "../src/model/analyzer.js";
import type { SemanticModel } from "../src/model/schema.js";
import { bindTemplate } from "../src/template/binder.js";
import { generateTemplateFunction } from "../src/template/codegen.js";
import { transformModule } from "../src/transform/transform.js";

const root = fileURLToPath(new URL("./fixtures/forms/", import.meta.url));

describe("[field] and styles in the semantic model", () => {
  let model: SemanticModel;
  beforeAll(() => {
    model = analyzeProject({ root });
  }, 60_000);

  const found = (entity: string) =>
    model.diagnostics
      .filter((diagnostic) => diagnostic.entity === entity)
      .map((diagnostic) => `${diagnostic.code}@${diagnostic.location?.line}`)
      .sort();

  it("accepts fields whose types fit their controls", () => {
    expect(found("component:GoodFormComponent")).toEqual([]);
  });

  it("type-checks each control's value against its field", () => {
    expect(found("component:BadFormComponent")).toEqual(
      expect.arrayContaining(["TEMPLATE_TYPE@1", "TEMPLATE_TYPE@2", "TEMPLATE_TYPE@3", "TEMPLATE_TYPE@4", "FIELD_UNSUPPORTED@5", "TEMPLATE_SYNTAX@6"]),
    );
  });

  it("records styles and reports missing or view-less styles", () => {
    const good = model.entities.find((entity) => entity.id === "component:GoodFormComponent") as { styles?: { file: string } };
    expect(good.styles).toEqual({ file: "src/good.css" });
    expect(found("component:MissingStylesComponent").map((item) => item.split("@")[0])).toContain("STYLES_NOT_FOUND");
    expect(found("component:StylesNoViewComponent").map((item) => item.split("@")[0])).toContain("STYLES_WITHOUT_VIEW");
  });
});

describe("[field] code generation", () => {
  it("emits bindField for native controls and an input binding for components", () => {
    const { nodes, diagnostics } = bindTemplate('<input [field]="form.fields.name"><my-control [field]="form.fields.name"></my-control>');
    expect(diagnostics).toEqual([]);
    const code = generateTemplateFunction(nodes);
    expect(code).toContain("v.bindField(n0, () => (ctx.form.fields.name));");
    expect(code).toContain('v.bindInput(n1, "field", () => (ctx.form.fields.name));');
  });

  it("is not allowed on other elements", () => {
    expect(bindTemplate('<p [field]="x"></p>').diagnostics[0]?.code).toBe("FIELD_UNSUPPORTED");
  });
});

describe("styles in the transform", () => {
  it("adds the style scope and imports the scoped CSS", () => {
    const fileName = path.join(root, "src", "forms.ts");
    const source = [
      'import { Component } from "@midasjs/core";',
      '@Component({ selector: "good-form", view: "./good.html", styles: "./good.css" })',
      "export class GoodFormComponent { readonly plans = []; readonly form = null as any; }",
    ].join("\n");
    const result = transformModule(source, fileName, { readFile: (file) => { try { return readFileSync(file, "utf8"); } catch { return undefined; } } });
    expect(result?.code).toMatch(/styleScope: "[0-9a-z]{6}"/);
    expect(result?.code).toMatch(/import "\.\/good\.css\?midas-scope=[0-9a-z]{6}";/);
  });
});
