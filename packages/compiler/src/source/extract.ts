import { pageSelector, PIPE_NAME_PATTERN, pipeName } from "@midasjs/core/routing";
import ts from "typescript";
import type { Diagnostic, SourceLocation } from "../diagnostics.js";

export type EntityKind = "module" | "component" | "abstract-component" | "behavior" | "service" | "router" | "guard" | "pipe" | "model";

const ENTITY_DECORATORS: Readonly<Record<string, EntityKind>> = {
  Module: "module",
  Component: "component",
  Page: "component",
  AbstractComponent: "abstract-component",
  Behavior: "behavior",
  Service: "service",
  Router: "router",
  Guard: "guard",
  Pipe: "pipe",
  Model: "model",
};

/** Framework-provided injectable tokens exported by `@midasjs/core`. */
export const FRAMEWORK_TOKENS = new Set(["ChangeDetector", "Application", "Injector", "Navigation"]);

export const CORE_MODULE = "@midasjs/core";

/** A reference to a named value in decorator metadata, e.g. `components: [CounterComponent]`. */
export class StaticReference {
  constructor(
    readonly name: string,
    readonly node: ts.Identifier,
  ) {}
}

/** A lazy module loader in route metadata: `load: () => import("./admin.module.js")`. */
export class StaticImport {
  constructor(
    readonly specifier: string,
    readonly node: ts.Node,
  ) {}
}

export type StaticValue =
  | string
  | number
  | boolean
  | null
  | StaticReference
  | StaticImport
  | readonly StaticValue[]
  | { readonly [key: string]: StaticValue };

export interface ExtractedParameter {
  readonly name: string;
  /** Identifier naming the parameter's type, or `null` when missing or not a type reference. */
  readonly typeName: string | null;
  readonly typeNode: ts.TypeNode | undefined;
  /** Imported with `import type`, so it has no runtime value. */
  readonly typeOnly: boolean;
  /** Framework token name when the type is a token imported from `@midasjs/core`. */
  readonly frameworkToken: string | null;
  readonly location: SourceLocation;
}

export interface ExtractedMember {
  readonly name: string;
  readonly node: ts.PropertyDeclaration;
  readonly location: SourceLocation;
}

export interface ExtractedClass {
  readonly name: string;
  readonly kind: EntityKind;
  readonly node: ts.ClassDeclaration;
  readonly location: SourceLocation;
  /** Decorator argument, or `null` when absent or not statically analyzable. */
  readonly options: { readonly [key: string]: StaticValue } | null;
  /** The decorator argument's syntax, for consumers needing source locations (e.g. routes). */
  readonly optionsNode: ts.Expression | null;
  /** Own constructor parameters, or `null` when the class declares no constructor. */
  readonly parameters: readonly ExtractedParameter[] | null;
  readonly extendsClause: boolean;
  /** Declared with the `abstract` modifier. */
  readonly isAbstract: boolean;
  /** Names of `abstract` members subclasses must implement. */
  readonly abstractMembers: readonly string[];
  readonly inputs: readonly ExtractedMember[];
  readonly outputs: readonly ExtractedMember[];
  readonly lifecycle: readonly string[];
  /** Declared with `@Page` (kind `component`). */
  readonly isPage: boolean;
  /** Names of own static methods, e.g. `paths`. */
  readonly staticMethods: readonly string[];
  /** Names of own instance methods. */
  readonly methods: readonly string[];
}

/** An interface or type alias marked `/** @model *\/`. */
export interface ExtractedModelType {
  readonly name: string;
  readonly form: "interface" | "type";
  readonly node: ts.InterfaceDeclaration | ts.TypeAliasDeclaration;
  readonly location: SourceLocation;
}

export interface ExtractedFile {
  readonly classes: readonly ExtractedClass[];
  /** Interfaces and type aliases marked as Models with JSDoc. */
  readonly modelTypes: readonly ExtractedModelType[];
  readonly diagnostics: readonly Diagnostic[];
  /** Local name -> exported name, for named imports from `@midasjs/core`. */
  readonly coreImports: ReadonlyMap<string, string>;
  /** Whether the file has any import declaration for `@midasjs/core`. */
  readonly importsCore: boolean;
}

const LIFECYCLE_METHODS = ["onInit", "onChanges", "onDestroy"];

export function locationOf(node: ts.Node, file: string): SourceLocation {
  const sourceFile = node.getSourceFile();
  const { line, character } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile));
  return { file, line: line + 1, column: character + 1 };
}

/**
 * Finds Midas entities in one source file using syntax only. Both the build
 * transform (per file) and the analyzer (whole program) use this.
 */
export function extractFile(sourceFile: ts.SourceFile, file: string): ExtractedFile {
  const diagnostics: Diagnostic[] = [];
  const coreImports = new Map<string, string>();
  const coreNamespaces = new Set<string>();
  const typeOnlyImports = new Set<string>();
  let importsCore = false;

  for (const statement of sourceFile.statements) {
    if (!ts.isImportDeclaration(statement)) {
      continue;
    }
    const specifier = (statement.moduleSpecifier as ts.StringLiteral).text;
    importsCore ||= specifier === CORE_MODULE;
    const clause = statement.importClause;
    if (!clause) {
      continue;
    }
    const bindings = clause.namedBindings;
    if (bindings && ts.isNamedImports(bindings)) {
      for (const element of bindings.elements) {
        if (clause.isTypeOnly || element.isTypeOnly) {
          typeOnlyImports.add(element.name.text);
        }
        if (specifier === CORE_MODULE) {
          coreImports.set(element.name.text, (element.propertyName ?? element.name).text);
        }
      }
    } else if (bindings && ts.isNamespaceImport(bindings) && specifier === CORE_MODULE) {
      coreNamespaces.add(bindings.name.text);
    }
    if (clause.name && clause.isTypeOnly) {
      typeOnlyImports.add(clause.name.text);
    }
  }

  /** The `@midasjs/core` export a decorator expression refers to, if any. */
  const coreNameOf = (expression: ts.Expression): string | undefined => {
    const callee = ts.isCallExpression(expression) ? expression.expression : expression;
    if (ts.isIdentifier(callee)) {
      return coreImports.get(callee.text);
    }
    if (ts.isPropertyAccessExpression(callee) && ts.isIdentifier(callee.expression) && coreNamespaces.has(callee.expression.text)) {
      return callee.name.text;
    }
    return undefined;
  };

  const localTypes = new Set<string>();
  for (const statement of sourceFile.statements) {
    if (ts.isInterfaceDeclaration(statement) || ts.isTypeAliasDeclaration(statement)) {
      localTypes.add(statement.name.text);
    }
  }

  // Entities are top-level class declarations. Decorated classes nested in
  // functions are not part of the application architecture and are ignored.
  const classes: ExtractedClass[] = [];
  const visit = (sourceFile: ts.SourceFile): void => {
    for (const statement of sourceFile.statements) {
      if (ts.isClassDeclaration(statement)) {
        const extracted = extractClass(statement);
        if (extracted) {
          classes.push(extracted);
        }
      }
    }
  };

  const extractClass = (node: ts.ClassDeclaration): ExtractedClass | null => {
    const decorators = ts.getDecorators(node) ?? [];
    const entity = decorators
      .map((decorator) => {
        const decoratorName = coreNameOf(decorator.expression) ?? "";
        return { decorator, decoratorName, kind: ENTITY_DECORATORS[decoratorName] };
      })
      .filter((entry): entry is { decorator: ts.Decorator; decoratorName: string; kind: EntityKind } => entry.kind !== undefined);
    if (entity.length === 0) {
      return null;
    }
    const location = locationOf(node, file);
    if (!node.name) {
      diagnostics.push({ code: "ANONYMOUS_ENTITY", severity: "error", message: "Midas entity classes must be named.", location });
      return null;
    }
    const name = node.name.text;
    const id = `${entity[0]!.kind}:${name}`;
    if (entity.length > 1) {
      diagnostics.push({ code: "MULTIPLE_ENTITY_DECORATORS", severity: "error", message: `'${name}' has more than one Midas entity decorator.`, location, entity: id });
    }
    const { decorator, kind, decoratorName } = entity[0]!;
    const isPage = decoratorName === "Page";

    let options: { readonly [key: string]: StaticValue } | null = null;
    const argument = ts.isCallExpression(decorator.expression) ? decorator.expression.arguments[0] : undefined;
    if (argument) {
      const value = evaluate(argument, (offender) =>
        diagnostics.push({
          code: "METADATA_NOT_STATIC",
          severity: "error",
          message: `Metadata for '${name}' must be statically analyzable: literals, identifiers, and arrays only.`,
          location: locationOf(offender, file),
          entity: id,
        }),
      );
      if (value && typeof value === "object" && !Array.isArray(value) && !(value instanceof StaticReference) && !(value instanceof StaticImport)) {
        options = value as { readonly [key: string]: StaticValue };
      } else if (value !== undefined) {
        diagnostics.push({ code: "METADATA_NOT_STATIC", severity: "error", message: `Metadata for '${name}' must be an object literal.`, location, entity: id });
      }
    } else if (kind === "component" && !isPage) {
      diagnostics.push({ code: "METADATA_NOT_STATIC", severity: "error", message: `@Component on '${name}' requires options with a selector.`, location, entity: id });
    } else {
      options = {};
    }
    if (isPage && options && typeof options["selector"] !== "string") {
      options = { ...options, selector: pageSelector(name) };
    }
    if (kind === "pipe" && options) {
      const explicit = options["name"];
      if (explicit !== undefined && (typeof explicit !== "string" || !PIPE_NAME_PATTERN.test(explicit))) {
        diagnostics.push({ code: "INVALID_PIPE_NAME", severity: "error", message: `Pipe '${name}' name must be a string that is a valid identifier.`, location, entity: id });
      }
      if (typeof explicit !== "string") {
        options = { ...options, name: pipeName(name) };
      }
    }

    const constructor = node.members.find(ts.isConstructorDeclaration);
    // Models are constructed by application code, not injected: their parameters are plain data.
    const parameters = constructor && kind !== "model"
      ? constructor.parameters.map((parameter): ExtractedParameter => {
          const typeNode = parameter.type;
          const typeName =
            typeNode && ts.isTypeReferenceNode(typeNode) && ts.isIdentifier(typeNode.typeName) ? typeNode.typeName.text : null;
          const coreName = typeName ? coreImports.get(typeName) : undefined;
          const parameterLocation = locationOf(parameter, file);
          const parameterName = ts.isIdentifier(parameter.name) ? parameter.name.text : parameter.name.getText();
          if (!typeName) {
            diagnostics.push({
              code: "DEPENDENCY_NOT_INJECTABLE",
              severity: "error",
              message: `Constructor parameter '${parameterName}' of '${name}' must be typed with a class, e.g. 'private users: UserService'.`,
              location: parameterLocation,
              entity: id,
            });
          } else if (typeOnlyImports.has(typeName)) {
            diagnostics.push({
              code: "DEPENDENCY_TYPE_ONLY",
              severity: "error",
              message: `'${typeName}' is imported with 'import type', but constructor dependencies need a runtime value. Use a regular import.`,
              location: parameterLocation,
              entity: id,
            });
          } else if (localTypes.has(typeName)) {
            diagnostics.push({
              code: "DEPENDENCY_NOT_INJECTABLE",
              severity: "error",
              message: `'${typeName}' is an interface or type alias and cannot be injected. Inject a @Service() class.`,
              location: parameterLocation,
              entity: id,
            });
          }
          return {
            name: parameterName,
            typeName,
            typeNode,
            typeOnly: typeName !== null && typeOnlyImports.has(typeName),
            frameworkToken: coreName && FRAMEWORK_TOKENS.has(coreName) ? coreName : null,
            location: parameterLocation,
          };
        })
      : null;

    const inputs: ExtractedMember[] = [];
    const outputs: ExtractedMember[] = [];
    const lifecycle: string[] = [];
    const staticMethods: string[] = [];
    const methods: string[] = [];
    for (const member of node.members) {
      if (ts.isMethodDeclaration(member) && ts.isIdentifier(member.name)) {
        (hasModifier(member, ts.SyntaxKind.StaticKeyword) ? staticMethods : methods).push(member.name.text);
      }
      if (ts.isPropertyDeclaration(member) && ts.isIdentifier(member.name)) {
        for (const memberDecorator of ts.getDecorators(member) ?? []) {
          const coreName = coreNameOf(memberDecorator.expression);
          const extracted = { name: member.name.text, node: member, location: locationOf(member, file) };
          if (coreName === "Input") {
            inputs.push(extracted);
          } else if (coreName === "Output") {
            outputs.push(extracted);
          }
        }
      }
      if (ts.isMethodDeclaration(member) && ts.isIdentifier(member.name) && LIFECYCLE_METHODS.includes(member.name.text)) {
        lifecycle.push(member.name.text);
      }
    }

    const extendsClause = (node.heritageClauses ?? []).some((clause) => clause.token === ts.SyntaxKind.ExtendsKeyword);
    const isAbstract = hasModifier(node, ts.SyntaxKind.AbstractKeyword);
    const abstractMembers = node.members
      .filter((member) => hasModifier(member, ts.SyntaxKind.AbstractKeyword) && member.name !== undefined)
      .map((member) => member.name!.getText());

    // Framework rules that only need syntax, so the build step enforces them too.
    if (kind === "abstract-component" && !isAbstract) {
      diagnostics.push({
        code: "ABSTRACT_COMPONENT_NOT_ABSTRACT",
        severity: "error",
        message: `@AbstractComponent '${name}' must be declared 'abstract class'.`,
        location,
        entity: id,
      });
    }
    if (kind === "component" && isAbstract) {
      diagnostics.push({
        code: "COMPONENT_IS_ABSTRACT",
        severity: "error",
        message: `@Component '${name}' is abstract. Use @AbstractComponent for abstract base classes.`,
        location,
        entity: id,
      });
    }
    if (kind === "guard" && !extendsClause && !node.members.some((member) => ts.isMethodDeclaration(member) && member.name.getText() === "canActivate")) {
      diagnostics.push({
        code: "GUARD_MISSING_CAN_ACTIVATE",
        severity: "error",
        message: `Guard '${name}' must implement canActivate(context).`,
        location,
        entity: id,
      });
    }
    if (kind === "pipe" && !extendsClause && !methods.includes("transform")) {
      diagnostics.push({
        code: "PIPE_MISSING_TRANSFORM",
        severity: "error",
        message: `Pipe '${name}' must implement transform(value, ...args).`,
        location,
        entity: id,
      });
    }
    if (kind === "model") {
      for (const member of node.members) {
        const isMethod = ts.isMethodDeclaration(member);
        if ((isMethod || ts.isSetAccessorDeclaration(member)) && member.name) {
          diagnostics.push({
            code: "MODEL_HAS_BEHAVIOR",
            severity: "error",
            message: `Model '${name}' declares ${isMethod ? "method" : "setter"} '${member.name.getText()}'. Models are data only: fields, a constructor, and getters. Move behavior into a Service or Helper.`,
            location: locationOf(member, file),
            entity: id,
          });
        }
      }
    }
    if (kind === "behavior") {
      for (const parameter of parameters ?? []) {
        if (parameter.frameworkToken !== "ChangeDetector" && parameter.typeName) {
          diagnostics.push({
            code: "BEHAVIOR_DEPENDENCY_NOT_ALLOWED",
            severity: "error",
            message: `Behavior '${name}' injects '${parameter.typeName}'. Behaviors are driven by their owning Component and may inject only ChangeDetector: have the Component set the values the Behavior needs and handle its events.`,
            location: parameter.location,
            entity: id,
          });
        }
      }
      for (const hook of lifecycle) {
        diagnostics.push({
          code: "BEHAVIOR_LIFECYCLE_HOOK",
          severity: "error",
          message: `Behavior '${name}' defines '${hook}()'. Behaviors have no lifecycle of their own; use dispose() for cleanup.`,
          location,
          entity: id,
        });
      }
    }
    const optionsNode = argument ?? null;
    return {
      name,
      kind,
      node,
      location,
      options,
      optionsNode,
      parameters,
      extendsClause,
      isAbstract,
      abstractMembers,
      inputs,
      outputs,
      lifecycle,
      isPage,
      staticMethods,
      methods,
    };
  };

  visit(sourceFile);

  const modelTypes: ExtractedModelType[] = [];
  for (const statement of sourceFile.statements) {
    if (!ts.isInterfaceDeclaration(statement) && !ts.isTypeAliasDeclaration(statement)) {
      continue;
    }
    if (ts.getJSDocTags(statement).some((tag) => tag.tagName.text === "model")) {
      modelTypes.push({
        name: statement.name.text,
        form: ts.isInterfaceDeclaration(statement) ? "interface" : "type",
        node: statement,
        location: locationOf(statement, file),
      });
    }
  }
  return { classes, modelTypes, diagnostics, coreImports, importsCore };
}

function hasModifier(node: ts.Node, kind: ts.SyntaxKind): boolean {
  return ts.canHaveModifiers(node) && (ts.getModifiers(node) ?? []).some((modifier) => modifier.kind === kind);
}

/** Evaluates decorator metadata statically. Returns `undefined` (and reports) for anything else. */
function evaluate(node: ts.Expression, report: (offender: ts.Node) => void): StaticValue | undefined {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
    return node.text;
  }
  if (ts.isNumericLiteral(node)) {
    return Number(node.text);
  }
  if (node.kind === ts.SyntaxKind.TrueKeyword) {
    return true;
  }
  if (node.kind === ts.SyntaxKind.FalseKeyword) {
    return false;
  }
  if (node.kind === ts.SyntaxKind.NullKeyword) {
    return null;
  }
  if (ts.isIdentifier(node)) {
    return new StaticReference(node.text, node);
  }
  if (ts.isArrowFunction(node) && node.parameters.length === 0 && !ts.isBlock(node.body)) {
    const body = ts.isParenthesizedExpression(node.body) ? node.body.expression : node.body;
    if (
      ts.isCallExpression(body) &&
      body.expression.kind === ts.SyntaxKind.ImportKeyword &&
      body.arguments.length === 1 &&
      ts.isStringLiteralLike(body.arguments[0]!)
    ) {
      return new StaticImport(body.arguments[0].text, node);
    }
  }
  if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isSatisfiesExpression(node)) {
    return evaluate(node.expression, report);
  }
  if (ts.isArrayLiteralExpression(node)) {
    const items: StaticValue[] = [];
    for (const element of node.elements) {
      const value = evaluate(element, report);
      if (value === undefined) {
        return undefined;
      }
      items.push(value);
    }
    return items;
  }
  if (ts.isObjectLiteralExpression(node)) {
    const result: Record<string, StaticValue> = {};
    for (const property of node.properties) {
      if (ts.isPropertyAssignment(property) && (ts.isIdentifier(property.name) || ts.isStringLiteral(property.name))) {
        const value = evaluate(property.initializer, report);
        if (value === undefined) {
          return undefined;
        }
        result[property.name.text] = value;
      } else if (ts.isShorthandPropertyAssignment(property)) {
        result[property.name.text] = new StaticReference(property.name.text, property.name);
      } else {
        report(property);
        return undefined;
      }
    }
    return result;
  }
  report(node);
  return undefined;
}

/** Reads a string option, e.g. `selector`. */
export function stringOption(options: ExtractedClass["options"], key: string): string | null {
  const value = options?.[key];
  return typeof value === "string" ? value : null;
}

/** Reads a reference-list option, e.g. `components: [A, B]`. */
export function referenceListOption(options: ExtractedClass["options"], key: string): StaticReference[] {
  const value = options?.[key];
  return Array.isArray(value) ? value.filter((item): item is StaticReference => item instanceof StaticReference) : [];
}

/** Reads a string-list option, e.g. `partials: ["./x.partial.html"]`. */
export function stringListOption(options: ExtractedClass["options"], key: string): string[] {
  const value = options?.[key];
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}
