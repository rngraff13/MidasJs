import path from "node:path";
import ts from "typescript";
import { CompileError, type Diagnostic } from "../diagnostics.js";
import { CORE_MODULE, extractFile, stringListOption, stringOption, type ExtractedClass } from "../source/extract.js";
import { behaviorViewViolations, bindTemplate } from "../template/binder.js";
import { generateTemplateFunction } from "../template/codegen.js";
import { parsePartial, partialNameOf } from "../template/partial.js";
import { scopeIdOf } from "../styles/scope.js";

export interface TransformResult {
  readonly code: string;
  readonly map: string | undefined;
  /** View files read while compiling; the bundler should watch them. */
  readonly viewFiles: readonly string[];
}

/** The query that marks a styles import for scoping: `x.css?midas-scope=<id>`. */
export const SCOPE_QUERY = "midas-scope";

export interface TransformHost {
  readFile(fileName: string): string | undefined;
}

export interface TransformOptions {
  /**
   * Record each entity's source file in its compiled definition. Used for
   * server-side module graphs during static rendering (island bundling);
   * never enabled for browser output.
   */
  readonly recordSource?: boolean;
}

const DEFINE = "__midasDefineCompiled";

/**
 * The per-file build step. For every `@Component` and `@Service` it appends a
 * `defineCompiled(...)` call carrying constructor dependencies and the AOT
 * compiled view, then transpiles the module with TypeScript so standard
 * decorators get exact TypeScript semantics.
 *
 * Every module importing `@midasjs/core` is transpiled, even without entities,
 * because bundler transformers may not support standard decorators.
 * Returns `null` for other files.
 */
export function transformModule(code: string, fileName: string, host: TransformHost, options: TransformOptions = {}): TransformResult | null {
  if (!code.includes(CORE_MODULE)) {
    return null;
  }
  const sourceFile = ts.createSourceFile(fileName, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const extracted = extractFile(sourceFile, fileName);
  if (!extracted.importsCore) {
    return null;
  }

  const diagnostics: Diagnostic[] = extracted.diagnostics.filter((diagnostic) => diagnostic.severity === "error");
  const viewFiles: string[] = [];
  const definitions: string[] = [];
  const styleImports: string[] = [];

  const source = options.recordSource ? [`source: ${JSON.stringify(fileName)}`] : [];
  for (const entity of extracted.classes) {
    const id = `${entity.kind}:${entity.name}`;
    if (entity.kind === "module") {
      const partials = stringListOption(entity.options, "partials");
      const parts = [...source];
      if (partials.length > 0) {
        const compiled = partials.map((partial) => compilePartial(partial, fileName, host, diagnostics, viewFiles, id));
        parts.push(`partials: { ${compiled.filter(Boolean).join(", ")} }`);
      }
      if (parts.length > 0) {
        definitions.push(`${DEFINE}(${entity.name}, { ${parts.join(", ")} });`);
      }
      continue;
    }
    if (entity.kind === "router" || entity.kind === "model") {
      continue; // route tables are plain decorator metadata; Models have no runtime role
    }
    const parts: string[] = [...source];
    if (entity.isPage) {
      parts.push(`selector: ${JSON.stringify(stringOption(entity.options, "selector"))}`);
    }
    if (entity.kind === "pipe") {
      parts.push(`pipeName: ${JSON.stringify(stringOption(entity.options, "name"))}`);
    }
    const deps = dependencyList(entity);
    if (deps !== null) {
      parts.push(`deps: () => [${deps.join(", ")}]`);
    }
    const view = entity.kind === "service" || entity.kind === "guard" || entity.kind === "pipe" ? null : stringOption(entity.options, "view");
    if (view) {
      const viewFile = path.resolve(path.dirname(fileName), view);
      viewFiles.push(viewFile);
      const template = compileView(viewFile, host, diagnostics, id, entity.kind === "behavior");
      if (template) {
        parts.push(`template: ${template}`);
      }
    }
    const styles = entity.kind === "component" || entity.kind === "abstract-component" || entity.kind === "behavior" ? stringOption(entity.options, "styles") : null;
    if (styles) {
      const stylesFile = path.resolve(path.dirname(fileName), styles);
      if (host.readFile(stylesFile) === undefined) {
        diagnostics.push({ code: "STYLES_NOT_FOUND", severity: "error", message: `Styles file '${stylesFile}' does not exist.`, entity: id });
      } else if (!view) {
        diagnostics.push({ code: "STYLES_WITHOUT_VIEW", severity: "error", message: `'${entity.name}' has styles but no view of its own; styles belong with the view they style.`, entity: id });
      } else {
        const scope = scopeIdOf(entity.name, stylesFile);
        parts.push(`styleScope: ${JSON.stringify(scope)}`);
        const relative = styles.startsWith(".") ? styles : `./${styles}`;
        styleImports.push(`import ${JSON.stringify(`${relative}?${SCOPE_QUERY}=${scope}`)};`);
      }
    }
    definitions.push(`${DEFINE}(${entity.name}, { ${parts.join(", ")} });`);
  }

  if (diagnostics.length > 0) {
    throw new CompileError(diagnostics);
  }

  const appended =
    (definitions.length ? `\nimport { defineCompiled as ${DEFINE} } from "${CORE_MODULE}/internal";\n${definitions.join("\n")}\n` : "") +
    (styleImports.length ? `${styleImports.join("\n")}\n` : "");
  const output = ts.transpileModule(code + appended, {
    fileName,
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ESNext,
      experimentalDecorators: false,
      useDefineForClassFields: true,
      sourceMap: true,
      inlineSources: true,
    },
  });
  return { code: output.outputText.replace(/\/\/# sourceMappingURL=.*$/m, ""), map: output.sourceMapText, viewFiles };
}

/** Dependency tokens as source expressions, or `null` when inherited from a parent constructor. */
function dependencyList(entity: ExtractedClass): string[] | null {
  if (entity.parameters === null) {
    return entity.extendsClause ? null : [];
  }
  return entity.parameters.map((parameter) => parameter.typeName ?? "undefined");
}

/** Compiles one of a module's partial files to a `"name": { inputs, defaults, template }` entry. */
function compilePartial(
  partial: string,
  moduleFile: string,
  host: TransformHost,
  diagnostics: Diagnostic[],
  viewFiles: string[],
  entity: string,
): string | null {
  const name = partialNameOf(partial);
  if (!name) {
    diagnostics.push({
      code: "INVALID_PARTIAL_NAME",
      severity: "error",
      message: `'${partial}' must be a kebab-case file named '<name>.partial.html'.`,
      entity,
    });
    return null;
  }
  const file = path.resolve(path.dirname(moduleFile), partial);
  viewFiles.push(file);
  const source = host.readFile(file);
  if (source === undefined) {
    diagnostics.push({ code: "PARTIAL_NOT_FOUND", severity: "error", message: `Partial file '${file}' does not exist.`, entity });
    return null;
  }
  const parsed = parsePartial(source);
  for (const diagnostic of parsed.template.diagnostics) {
    diagnostics.push({
      code: diagnostic.code,
      severity: "error",
      message: diagnostic.message,
      location: { file, ...diagnostic.position },
      entity: `partial:${name}`,
    });
  }
  if (parsed.template.diagnostics.length > 0) {
    return null;
  }
  const defaults = parsed.inputs
    .filter((input) => input.defaultValue !== null)
    .map((input) => `${JSON.stringify(input.name)}: ${input.defaultValue}`);
  return [
    `${JSON.stringify(name)}: {`,
    ` inputs: ${JSON.stringify(parsed.inputs.map((input) => input.name))},`,
    defaults.length ? ` defaults: () => ({ ${defaults.join(", ")} }),` : "",
    ` template: ${generateTemplateFunction(parsed.template.nodes)} }`,
  ].join("");
}

function compileView(viewFile: string, host: TransformHost, diagnostics: Diagnostic[], entity: string, behavior = false): string | null {
  const source = host.readFile(viewFile);
  if (source === undefined) {
    diagnostics.push({
      code: "VIEW_NOT_FOUND",
      severity: "error",
      message: `View file '${viewFile}' does not exist.`,
      entity,
    });
    return null;
  }
  const bound = bindTemplate(source);
  for (const diagnostic of bound.diagnostics) {
    diagnostics.push({
      code: diagnostic.code,
      severity: "error",
      message: diagnostic.message,
      location: { file: viewFile, ...diagnostic.position },
      entity,
    });
  }
  const violations = behavior ? behaviorViewViolations(bound.nodes) : [];
  for (const violation of violations) {
    diagnostics.push({
      code: "BEHAVIOR_VIEW_NOT_ALLOWED",
      severity: "error",
      message: violation.message,
      location: { file: viewFile, ...violation.element.position },
      entity,
    });
  }
  return bound.diagnostics.length === 0 && violations.length === 0 ? generateTemplateFunction(bound.nodes) : null;
}
