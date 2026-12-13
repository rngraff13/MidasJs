import ts from "typescript";
import type { ComponentEntity, Entity, ModuleEntity, SemanticModel } from "../model/schema.js";
import { findEntity, importSpecifier } from "./generators.js";
import { findClass } from "./source-edits.js";
import { ActionError, Workspace, type ActionPlan } from "./workspace.js";

/** Test runners `test create` writes for. */
export type TestRunner = "vitest" | "jest";

const TESTABLE: readonly Entity["kind"][] = ["component", "service", "pipe", "guard"];

/** Public methods declared by a class (not inherited, not lifecycle hooks or `transform`/`canActivate`). */
function publicMethods(workspace: Workspace, entity: Entity): string[] {
  const text = workspace.read(entity.source.file);
  const source = ts.createSourceFile(entity.source.file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const declaration = findClass(source, entity.name);
  const skip = new Set(["onInit", "onChanges", "onDestroy", "head", "transform", "canActivate", "paths"]);
  const members: readonly ts.ClassElement[] = declaration?.members ?? [];
  const methods: ts.MethodDeclaration[] = members.filter((member): member is ts.MethodDeclaration => ts.isMethodDeclaration(member) && ts.isIdentifier(member.name));
  return methods
    .filter((member) => !(ts.getModifiers(member) ?? []).some((modifier) => modifier.kind === ts.SyntaxKind.PrivateKeyword || modifier.kind === ts.SyntaxKind.ProtectedKeyword || modifier.kind === ts.SyntaxKind.StaticKeyword))
    .map((member) => (member.name as ts.Identifier).text)
    .filter((name) => !skip.has(name));
}

function header(runner: TestRunner, dom: boolean, imports: readonly string[]): string[] {
  const lines: string[] = [];
  if (dom) {
    lines.push(`// @${runner === "vitest" ? "vitest" : "jest"}-environment jsdom`);
  }
  lines.push(...imports);
  return lines;
}

function testGlobals(runner: TestRunner, names: readonly string[]): string {
  return `import { ${[...names].sort().join(", ")} } from "${runner === "vitest" ? "vitest" : "@jest/globals"}";`;
}

/**
 * Writes a starting test for a Component, Page, Service, Pipe, or Guard next
 * to its source: a passing smoke test plus `it.todo` entries for its inputs,
 * outputs, and public methods. Components use `ComponentTester` from
 * `@midasjs/core/testing`.
 */
export function planTestCreate(root: string, model: SemanticModel, name: string, runner: TestRunner): ActionPlan {
  const workspace = new Workspace(root);
  const entity = findEntity(model, TESTABLE, name);
  if (!entity) {
    throw new ActionError(
      "ENTITY_NOT_FOUND",
      `No Component, Page, Service, Pipe, or Guard named '${name}'. Behaviors and Partial Views are tested through the Components that use them.`,
      { name },
      ["mds test list"],
    );
  }
  const file = entity.source.file.replace(/\.ts$/, ".spec.ts");
  const own = `import { ${entity.name} } from ${JSON.stringify(importSpecifier(workspace, entity.source.file, entity.source.file))};`;
  const methods = publicMethods(workspace, entity);
  const todos = (items: readonly string[]) => items.map((item) => `  it.todo(${JSON.stringify(item)});`);
  let lines: string[];

  if (entity.kind === "component") {
    const component = entity as ComponentEntity;
    const module = component.module ? model.entities.find((candidate) => candidate.id === component.module) : undefined;
    if (!module) {
      throw new ActionError("COMPONENT_NOT_IN_MODULE", `'${entity.name}' is not declared by a module, so it cannot be mounted for a test.`, { entity: entity.id }, [
        `mds module include-component <Module> ${entity.name}`,
      ]);
    }
    const moduleImport = `import { ${module.name} } from ${JSON.stringify(importSpecifier(workspace, entity.source.file, module.source.file))};`;
    const inputs = component.inputs.map((input) => `${input.name}: ${input.type}`);
    const services = component.dependencies.filter((dependency) => dependency.target?.startsWith("service:")).map((dependency) => dependency.type);
    // The tester's application is built from the module alone: services the component gets
    // from elsewhere (such as the root module, for a lazily loaded module) are listed in `services`.
    const provided = new Set([...component.services, ...providedBy(model, module as ModuleEntity)]);
    const missing = component.dependencies
      .map((dependency) => dependency.target)
      .filter((target): target is string => !!target?.startsWith("service:") && !provided.has(target))
      .map((target) => model.entities.find((candidate) => candidate.id === target))
      .filter((target): target is Entity => target !== undefined);
    const serviceImports = missing.map((target) => `import { ${target.name} } from ${JSON.stringify(importSpecifier(workspace, entity.source.file, target.source.file))};`);
    lines = [
      ...header(runner, true, [`import { ComponentTester } from "@midasjs/core/testing";`, testGlobals(runner, ["afterEach", "describe", "expect", "it"]), own, moduleImport, ...serviceImports].sort(byPath)),
      "",
      `let tester: ComponentTester<${entity.name}> | undefined;`,
      "afterEach(() => tester?.destroy());",
      "",
      `describe(${JSON.stringify(entity.name)}, () => {`,
      "  it(\"renders\", () => {",
      `    tester = new ComponentTester(${entity.name}, {`,
      `      module: ${module.name},`,
      ...(missing.length ? [`      services: [${missing.map((target) => target.name).join(", ")}],`] : []),
      ...(inputs.length ? [`      // inputs: { ${inputs.join(", ")} },`] : []),
      ...(services.length ? [`      // replace: [[${services[0]}, { /* a stand-in */ }]],`] : []),
      "    });",
      "    expect(tester.element.isConnected).toBe(true);",
      "  });",
      "",
      ...todos([
        ...component.inputs.map((input) => `shows ${input.name}`),
        ...component.outputs.map((output) => `emits ${output.name}`),
        ...methods.map((method) => `${method}()`),
      ]),
      "});",
    ];
  } else {
    const dependencies = "dependencies" in entity ? entity.dependencies : [];
    const created = dependencies.length
      ? [
          `    // Constructor dependencies: ${dependencies.map((dependency) => `${dependency.parameter}: ${dependency.type}`).join(", ")}.`,
          `    const ${instanceName(entity)} = new ${entity.name}(${dependencies.map((dependency) => `{} as ${dependency.type}`).join(", ")});`,
        ]
      : [`    const ${instanceName(entity)} = new ${entity.name}();`];
    const typeImports = dependencies
      .filter((dependency) => dependency.target && !dependency.target.startsWith("framework:"))
      .map((dependency) => model.entities.find((candidate) => candidate.id === dependency.target))
      .filter((target): target is Entity => target !== undefined)
      .map((target) => `import type { ${target.name} } from ${JSON.stringify(importSpecifier(workspace, entity.source.file, target.source.file))};`);
    const frameworkTypes = dependencies.filter((dependency) => dependency.target?.startsWith("framework:")).map((dependency) => dependency.type);
    const behaviors =
      entity.kind === "pipe" ? ["transforms values"] : entity.kind === "guard" ? ["allows navigation when ...", "redirects or blocks when ..."] : [];
    lines = [
      ...header(
        runner,
        false,
        [
          ...(frameworkTypes.length ? [`import type { ${[...new Set(frameworkTypes)].sort().join(", ")} } from "@midasjs/core";`] : []),
          testGlobals(runner, ["describe", "expect", "it"]),
          own,
          ...typeImports,
        ].sort(byPath),
      ),
      "",
      `describe(${JSON.stringify(entity.name)}, () => {`,
      "  it(\"can be created\", () => {",
      ...created,
      `    expect(${instanceName(entity)}).toBeInstanceOf(${entity.name});`,
      "  });",
      "",
      ...todos([...behaviors, ...methods.map((method) => `${method}()`)]),
      "});",
    ];
  }
  workspace.create(file, `${lines.join("\n")}\n`, `test ${entity.name}`);
  workspace.entities.add(entity.id);
  return workspace.plan(`Create a test for ${entity.name}`);
}

/** Services registered by a module and, transitively, the modules it imports. */
function providedBy(model: SemanticModel, module: ModuleEntity): Set<string> {
  const services = new Set<string>();
  const seen = new Set<string>();
  const visit = (current: ModuleEntity) => {
    if (seen.has(current.id)) {
      return;
    }
    seen.add(current.id);
    current.services.forEach((service) => services.add(service));
    for (const id of current.imports) {
      const imported = model.entities.find((candidate) => candidate.id === id);
      if (imported?.kind === "module") {
        visit(imported);
      }
    }
  };
  visit(module);
  return services;
}

function instanceName(entity: Entity): string {
  const kind = entity.kind === "service" ? "service" : entity.kind === "pipe" ? "pipe" : "guard";
  return kind;
}

/** Package imports first, then relative imports, each alphabetically. */
function byPath(a: string, b: string): number {
  const specifier = (line: string) => /from "([^"]+)"/.exec(line)?.[1] ?? "";
  const rank = (line: string) => (line.startsWith("//") ? 0 : specifier(line).startsWith(".") ? 2 : 1);
  return rank(a) - rank(b) || specifier(a).localeCompare(specifier(b));
}
