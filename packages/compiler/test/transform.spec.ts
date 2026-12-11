import { describe, expect, it } from "vitest";
import { CompileError } from "../src/diagnostics.js";
import { transformModule } from "../src/transform/transform.js";

const views: Record<string, string> = {
  "/app/hello.html": "<p>{{ name }}</p>",
  "/app/broken.html": "<p>{{ items.map(i => i) }}</p>",
};
const host = { readFile: (fileName: string) => views[fileName.replace(/\\/g, "/").replace(/^[A-Za-z]:/, "")] };

function transform(code: string) {
  return transformModule(code, "/app/entity.ts", host);
}

function compileErrorOf(code: string): CompileError {
  try {
    transform(code);
  } catch (error) {
    if (error instanceof CompileError) {
      return error;
    }
    throw error;
  }
  throw new Error("Expected a CompileError.");
}

describe("transformModule", () => {
  it("leaves files that do not use Midas untouched", () => {
    expect(transform("export const x = 1;")).toBeNull();
  });

  it("records constructor dependencies and the compiled view", () => {
    const result = transform(`
      import { ChangeDetector, Component } from "@midasjs/core";
      import { UserService } from "./user.service.js";
      @Component({ selector: "app-hello", view: "./hello.html" })
      export class Hello {
        name = "x";
        constructor(private users: UserService, private changes: ChangeDetector) {}
      }
    `)!;
    expect(result.code).toContain('import { defineCompiled as __midasDefineCompiled } from "@midasjs/core/internal";');
    expect(result.code).toContain("deps: () => [UserService, ChangeDetector]");
    expect(result.code).toContain("v.bindText(n1, () => v.str(ctx.name))");
    expect(result.viewFiles.map((file) => file.replace(/\\/g, "/"))).toEqual([expect.stringMatching(/\/app\/hello\.html$/)]);
    // Standard decorators are compiled by TypeScript, not left for the bundler.
    expect(result.code).not.toMatch(/^\s*@Component/m);
    expect(result.code).toContain("__esDecorate");
  });

  it("inherits dependencies when a subclass declares no constructor", () => {
    const result = transform(`
      import { Service } from "@midasjs/core";
      import { Base } from "./base.js";
      @Service() export class Derived extends Base {}
      @Service() export class Plain {}
    `)!;
    expect(result.code).toContain("__midasDefineCompiled(Derived, {});");
    expect(result.code).toContain("__midasDefineCompiled(Plain, { deps: () => [] });");
  });

  it("rejects type-only dependency imports", () => {
    const error = compileErrorOf(`
      import { Service } from "@midasjs/core";
      import type { Clock } from "./clock.js";
      @Service() export class Timer { constructor(private clock: Clock) {} }
    `);
    expect(error.diagnostics[0]).toMatchObject({ code: "DEPENDENCY_TYPE_ONLY", location: { line: 4 } });
  });

  it("rejects non-static metadata", () => {
    const error = compileErrorOf(`
      import { Component } from "@midasjs/core";
      const selector = "app-" + "x";
      @Component({ selector: selector.trim() }) export class X {}
    `);
    expect(error.diagnostics[0]?.code).toBe("METADATA_NOT_STATIC");
  });

  it("reports template errors at their view location", () => {
    const error = compileErrorOf(`
      import { Component } from "@midasjs/core";
      @Component({ selector: "app-broken", view: "./broken.html" }) export class Broken {}
    `);
    expect(error.diagnostics[0]).toMatchObject({
      code: "TEMPLATE_EXPRESSION",
      location: { line: 1, column: 17 },
      entity: "component:Broken",
    });
  });

  it("recognizes aliased decorator imports", () => {
    const result = transform(`
      import { Service as Injectable } from "@midasjs/core";
      @Injectable() export class Aliased {}
    `)!;
    expect(result.code).toContain("__midasDefineCompiled(Aliased");
  });
});
