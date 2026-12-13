import type { DiagnosticCode } from "@midasjs/core/internal";
import ts from "typescript";
import type { Position } from "./ast.js";
import { bindTemplate, type BoundNode, type BoundTemplate, type TemplateDiagnostic } from "./binder.js";
import { referencedMembers } from "./expression.js";
import { offsetPosition } from "./parser.js";

export interface PartialInput {
  readonly name: string;
  /** TypeScript type, as written. */
  readonly type: string;
  /** Default value source (a literal), or `null` when the input is required. */
  readonly defaultValue: string | null;
  readonly position: Position;
}

export interface PartialImport {
  /** A full TypeScript import statement, e.g. `import { User } from "../models/user.js";`. */
  readonly statement: string;
  readonly position: Position;
}

export interface ParsedPartial {
  readonly inputs: readonly PartialInput[];
  readonly imports: readonly PartialImport[];
  /** The body, bound, with diagnostics for the header and body combined. */
  readonly template: BoundTemplate;
}

/** `./shared/user-card.partial.html` -> `user-card`; `null` when the file name is not a valid partial name. */
export function partialNameOf(path: string): string | null {
  const match = /(?:^|[\\/])([a-z][a-z0-9]*(?:-[a-z0-9]+)*)\.partial\.html$/.exec(path);
  return match ? match[1]! : null;
}

const LITERAL_KINDS = new Set([
  ts.SyntaxKind.StringLiteral,
  ts.SyntaxKind.NumericLiteral,
  ts.SyntaxKind.NoSubstitutionTemplateLiteral,
  ts.SyntaxKind.TrueKeyword,
  ts.SyntaxKind.FalseKeyword,
  ts.SyntaxKind.NullKeyword,
]);

function isLiteral(node: ts.Expression): boolean {
  if (LITERAL_KINDS.has(node.kind)) {
    return true;
  }
  if (ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.MinusToken) {
    return ts.isNumericLiteral(node.operand);
  }
  if (ts.isArrayLiteralExpression(node)) {
    return node.elements.every(isLiteral);
  }
  if (ts.isObjectLiteralExpression(node)) {
    return node.properties.every((property) => ts.isPropertyAssignment(property) && isLiteral(property.initializer));
  }
  return false;
}

/**
 * Parses a Partial View file: a header of `@` directives followed by markup.
 *
 * ```html
 * @PartialView
 * @import { User } from "../models/user.js"
 * @input user: User
 * @input compact: boolean = false
 *
 * <div>...</div>
 * ```
 *
 * Header lines are blanked in place before the body is bound, so body
 * positions stay true to the file.
 */
export function parsePartial(source: string): ParsedPartial {
  const lines = source.split("\n");
  const diagnostics: TemplateDiagnostic[] = [];
  const inputs: PartialInput[] = [];
  const imports: PartialImport[] = [];
  const error = (code: DiagnosticCode, message: string, position: Position) => diagnostics.push({ code, message, position });
  let sawPartialView = false;
  let headerEnd = 0;

  for (let index = 0; index < lines.length; index++) {
    const raw = lines[index]!;
    const trimmed = raw.trim();
    const position: Position = { line: index + 1, column: raw.length - raw.trimStart().length + 1 };
    if (trimmed === "" || /^<!--.*-->$/.test(trimmed)) {
      headerEnd = index + 1;
      continue;
    }
    if (!trimmed.startsWith("@")) {
      break;
    }
    headerEnd = index + 1;
    const directive = trimmed.split(/\s+/)[0] ?? "";
    const rest = trimmed.slice(directive.length).trim();

    if (directive === "@PartialView") {
      if (sawPartialView || inputs.length || imports.length) {
        error("PARTIAL_HEADER", "@PartialView must appear once, as the first directive.", position);
      }
      sawPartialView = true;
    } else if (directive === "@import") {
      const statement = `import ${rest}${rest.endsWith(";") ? "" : ";"}`;
      const file = ts.createSourceFile("partial-import.ts", statement, ts.ScriptTarget.Latest, true);
      const parseErrors = (file as unknown as { parseDiagnostics?: readonly ts.Diagnostic[] }).parseDiagnostics ?? [];
      if (parseErrors.length || file.statements.length !== 1 || !ts.isImportDeclaration(file.statements[0]!)) {
        error("PARTIAL_HEADER", `Invalid @import: expected a TypeScript import, e.g. @import { User } from "../user.js".`, position);
      } else {
        imports.push({ statement, position });
      }
    } else if (directive === "@input") {
      const input = parseInput(rest, position, error);
      if (input && inputs.some((existing) => existing.name === input.name)) {
        error("PARTIAL_HEADER", `Input '${input.name}' is declared twice.`, position);
      } else if (input) {
        inputs.push(input);
      }
    } else {
      error("PARTIAL_HEADER", `Unknown directive '${directive}'. Expected @PartialView, @import, or @input.`, position);
    }
    if (!sawPartialView && directive !== "@PartialView") {
      error("PARTIAL_HEADER", "A partial must begin with @PartialView.", position);
      sawPartialView = true; // report once
    }
  }
  if (!sawPartialView) {
    error("PARTIAL_HEADER", "A partial must begin with @PartialView.", { line: 1, column: 1 });
  }

  const body = lines.map((line, index) => (index < headerEnd ? "" : line)).join("\n");
  const bound = bindTemplate(body);
  diagnostics.push(...bound.diagnostics);
  checkPartialRules(bound.nodes, new Set(inputs.map((input) => input.name)), new Set(), diagnostics);
  return { inputs, imports, template: { nodes: bound.nodes, diagnostics } };
}

function parseInput(
  rest: string,
  position: Position,
  error: (code: DiagnosticCode, message: string, position: Position) => void,
): PartialInput | null {
  const file = ts.createSourceFile("partial-input.ts", `let ${rest};`, ts.ScriptTarget.Latest, true);
  const parseErrors = (file as unknown as { parseDiagnostics?: readonly ts.Diagnostic[] }).parseDiagnostics ?? [];
  const statement = file.statements[0];
  const declaration =
    statement && ts.isVariableStatement(statement) && statement.declarationList.declarations.length === 1
      ? statement.declarationList.declarations[0]
      : undefined;
  if (parseErrors.length || !declaration || !ts.isIdentifier(declaration.name) || file.statements.length !== 1) {
    error("PARTIAL_HEADER", "Invalid @input: expected '@input name: Type' or '@input name: Type = literal'.", position);
    return null;
  }
  if (!declaration.type) {
    error("PARTIAL_HEADER", `Input '${declaration.name.text}' needs a type: '@input ${declaration.name.text}: Type'.`, position);
    return null;
  }
  if (declaration.initializer && !isLiteral(declaration.initializer)) {
    error("PARTIAL_HEADER", `Default for input '${declaration.name.text}' must be a literal.`, position);
    return null;
  }
  return {
    name: declaration.name.text,
    type: declaration.type.getText(),
    defaultValue: declaration.initializer?.getText() ?? null,
    position,
  };
}

/** Partials are presentation only: no events, no two-way binding, no Behaviors; identifiers must be inputs. */
function checkPartialRules(
  nodes: readonly BoundNode[],
  inputs: ReadonlySet<string>,
  locals: ReadonlySet<string>,
  diagnostics: TemplateDiagnostic[],
): void {
  const checkExpression = (source: string, position: Position, scope: ReadonlySet<string>) => {
    for (const reference of referencedMembers(source, "binding", scope)) {
      if (!inputs.has(reference.name)) {
        diagnostics.push({
          code: "PARTIAL_UNKNOWN_IDENTIFIER",
          message: `'${reference.name}' is not an input of this partial. Declare it with '@input ${reference.name}: Type'.`,
          position: offsetPosition(position, source, reference.offset),
        });
      }
    }
  };
  for (const node of nodes) {
    if (node.kind === "text") {
      for (const part of node.parts) {
        if (part.kind === "expression") {
          checkExpression(part.source, part.position, locals);
        }
      }
      continue;
    }
    if (node.events.length || node.twoWay.length || node.field || node.role === "behavior" || node.role === "outlet") {
      diagnostics.push({
        code: "PARTIAL_BINDING_NOT_ALLOWED",
        message: "Partial Views are presentation only: event bindings, two-way and [field] bindings, <behavior>, and <router-outlet> are not allowed.",
        position: node.position,
      });
    }
    let scope = locals;
    if (node.structural) {
      checkExpression(node.structural.expression.source, node.structural.expression.position, locals);
      if (node.structural.kind === "for") {
        scope = new Set([...locals, node.structural.item, "$index"]);
      }
    }
    for (const binding of [...node.properties, ...node.attributeBindings, ...node.classBindings, ...(node.link ? [node.link] : [])]) {
      checkExpression(binding.expression.source, binding.expression.position, scope);
    }
    checkPartialRules(node.children, inputs, scope, diagnostics);
  }
}
