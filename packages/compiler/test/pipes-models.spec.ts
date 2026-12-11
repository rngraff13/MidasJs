import path from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { analyzeProject } from "../src/model/analyzer.js";
import type { SemanticModel } from "../src/model/schema.js";
import { bindTemplate } from "../src/template/binder.js";
import { generateTemplateFunction } from "../src/template/codegen.js";
import { checkExpression, referencedPipes, rewriteExpression } from "../src/template/expression.js";
import { transformModule } from "../src/transform/transform.js";

const fixtures = fileURLToPath(new URL("./fixtures/", import.meta.url));

describe("pipe expressions", () => {
  const scope = { receiver: "ctx", locals: new Map([["item", "$l0.item"]]) };

  it("treat '|' as a pipe, with optional arguments and chaining", () => {
    const pipe = (name: string, value: string, args: readonly string[]) => `P(${name}, ${[value, ...args].join(", ")})`;
    expect(rewriteExpression("price | currency('EUR')", "binding", { ...scope, pipe })).toBe("(P(currency, ctx.price, 'EUR'))");
    expect(rewriteExpression("item.name | lower | excerpt(max)", "binding", { ...scope, pipe })).toBe("(P(excerpt, (P(lower, $l0.item.name)), ctx.max))");
    expect(referencedPipes("a | one | two(b | three)").map((reference) => reference.name)).toEqual(["one", "two", "three"]);
  });

  it("allows pipes only in value bindings, applied by name", () => {
    expect(checkExpression("count = count | twice", "event")[0]?.message).toContain("only allowed in value bindings");
    expect(checkExpression("a | b.c", "binding")[0]?.message).toContain("A pipe must be a name");
    expect(checkExpression("a | b(1) | c", "binding")).toEqual([]);
  });

  it("compiles each use site to its own pipe slot", () => {
    const { nodes } = bindTemplate('<p [title]="name | upper">{{ name | shout("!") }}</p>');
    const code = generateTemplateFunction(nodes);
    expect(code).toContain('v.bindProp(n0, "title", () => ((v.pipe(0, "upper", ctx.name))));');
    expect(code).toContain('v.bindText(n1, () => v.str((v.pipe(1, "shout", ctx.name, "!"))));');
  });

  it("records the derived pipe name at build time", () => {
    const source = `import { Pipe } from "@midasjs/core";\n@Pipe()\nexport class TimeAgoPipe { transform(v: Date) { return ""; } }\n`;
    expect(transformModule(source, "/src/time-ago.pipe.ts", { readFile: () => undefined })!.code).toContain('pipeName: "timeAgo"');
  });
});

describe("analyzeProject: pipes and models", () => {
  let model: SemanticModel;
  beforeAll(() => {
    model = analyzeProject({ root: path.join(fixtures, "pipes-models") });
  }, 60_000);
  const entity = (id: string) => model.entities.find((candidate) => candidate.id === id) as unknown as Record<string, unknown>;

  it("reports no diagnostics for valid pipes and models", () => {
    expect(model.diagnostics).toEqual([]);
  });

  it("models pipes, their use sites, and module scope", () => {
    expect(entity("pipe:InitialsPipe")).toMatchObject({
      pipeName: "initials",
      pure: true,
      module: "module:TextModule",
      dependencies: [{ target: "service:Formatter" }],
      signature: "transform(name: string, max = 2): string",
      usedBy: ["component:CustomerCard"],
    });
    expect(entity("pipe:RelativeTimePipe")).toMatchObject({ pipeName: "ago", pure: false });
    expect(entity("component:CustomerCard")).toMatchObject({
      pipes: ["framework:pipe:upper", "pipe:InitialsPipe", "pipe:RelativeTimePipe"],
    });
    expect(entity("partial:badge")).toMatchObject({ pipes: ["framework:pipe:lower"] });
    expect(entity("module:AppModule")).toMatchObject({ pipes: ["pipe:RelativeTimePipe"] });
  });

  it("models classes, interfaces, and type aliases as Models, with fields and users", () => {
    expect(entity("model:Customer")).toMatchObject({
      form: "class",
      fields: [
        { name: "name", type: "string" },
        { name: "address", type: "Address" },
        { name: "tags", type: "Tag[]" },
        { name: "display", type: "string" },
      ],
      usedBy: ["component:CustomerCard", "partial:badge"],
    });
    expect(entity("model:Address")).toMatchObject({ form: "interface", usedBy: ["model:Customer"] });
    expect(entity("model:Tag")).toMatchObject({ form: "type", fields: [{ name: "label" }, { name: "color" }], usedBy: ["model:Customer"] });
  });
});

describe("analyzeProject: pipe and model rules", () => {
  let model: SemanticModel;
  beforeAll(() => {
    model = analyzeProject({ root: path.join(fixtures, "pipes-models-broken") });
  }, 60_000);

  it("reports each violated rule at its source", () => {
    const found = model.diagnostics.map((diagnostic) => `${diagnostic.code}@${diagnostic.location?.line}`).sort();
    expect(found).toEqual(
      expect.arrayContaining([
        "PIPE_MISSING_TRANSFORM@3",
        "PIPE_NAME_RESERVED@6",
        "PIPE_NOT_IN_MODULE@13",
        "MODEL_HAS_BEHAVIOR@30",
        "MODEL_HAS_BEHAVIOR@33",
        "UNKNOWN_PIPE@1",
        "TEMPLATE_TYPE@2",
        "TEMPLATE_TYPE@3",
        "TEMPLATE_EXPRESSION@4",
      ]),
    );
    const message = (code: string) => model.diagnostics.find((diagnostic) => diagnostic.code === code)!.message;
    expect(message("UNKNOWN_PIPE")).toContain("'missing'");
    expect(message("MODEL_HAS_BEHAVIOR")).toContain("method 'deposit'");
  });
});
