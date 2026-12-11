import path from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { planRepairs } from "../src/actions/repairs.js";
import { analyzeProject } from "../src/model/analyzer.js";
import type { SemanticModel } from "../src/model/schema.js";

const root = fileURLToPath(new URL("./fixtures/static-broken/", import.meta.url));

describe("repairs: static pages", () => {
  let model: SemanticModel;
  beforeAll(() => {
    model = analyzeProject({ root });
  }, 60_000);

  it("stubs static paths() and head() on the routed page", () => {
    const { plan, repairs } = planRepairs(root, model, { entity: "ItemPage" });
    expect(repairs.map((repair) => repair.code).sort()).toEqual(["STATIC_PAGE_WITHOUT_HEAD", "STATIC_PATHS_MISSING"]);
    const source = plan.changes.find((change) => change.file === "src/broken.ts")!.after;
    expect(source).toContain("import { Component, Guard, Input, Module, Page, Router, type CanActivate, type RouteParams, type HasHead, type HeadDefinition }");
    expect(source).toContain("export class ItemPage implements HasHead {");
    expect(source).toContain("  head(): HeadDefinition {\n    return { title: \"Item\" };\n  }");
    expect(source).toContain("  static paths(): RouteParams[] {\n    return [];\n  }");
  });
});
