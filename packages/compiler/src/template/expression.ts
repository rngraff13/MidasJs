import ts from "typescript";

/**
 * - `binding`: a side-effect-free value expression (`{{ }}`, `[prop]`, `*if`, `*for`).
 * - `event`: one or more statements, assignments allowed (`(event)`).
 * - `target`: an assignable expression (`[(prop)]`).
 */
export type ExpressionMode = "binding" | "event" | "target";

export interface ExpressionError {
  readonly message: string;
  /** Offset into the original expression source. */
  readonly offset: number;
}

/**
 * How identifiers are resolved when rewriting:
 * - names in `locals` map to the given JavaScript expression;
 * - every other free identifier is a member of `receiver` (`ctx` or `this`).
 */
export interface ExpressionScope {
  readonly receiver: string;
  readonly locals: ReadonlyMap<string, string>;
  /**
   * Emits a pipe application `value | name(args)` from the already rewritten
   * value and arguments. Defaults to a plain call marker.
   */
  readonly pipe?: (name: string, value: string, args: readonly string[]) => string;
}

/** `value | name` or `value | name(args)`: the `|` operator is a pipe in templates (there is no bitwise OR). */
function isPipe(node: ts.Node): node is ts.BinaryExpression {
  return ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.BarToken;
}

/** The pipe's name and argument nodes, or `null` when the right-hand side is not `name` or `name(args)`. */
function pipeParts(node: ts.BinaryExpression): { readonly name: ts.Identifier; readonly args: readonly ts.Expression[] } | null {
  const right = node.right;
  if (ts.isIdentifier(right)) {
    return { name: right, args: [] };
  }
  if (ts.isCallExpression(right) && ts.isIdentifier(right.expression) && !right.questionDotToken) {
    return { name: right.expression, args: right.arguments };
  }
  return null;
}

const ALLOWED_KINDS = new Set<ts.SyntaxKind>([
  ts.SyntaxKind.Identifier,
  ts.SyntaxKind.ThisKeyword,
  ts.SyntaxKind.PropertyAccessExpression,
  ts.SyntaxKind.ElementAccessExpression,
  ts.SyntaxKind.CallExpression,
  ts.SyntaxKind.ParenthesizedExpression,
  ts.SyntaxKind.BinaryExpression,
  ts.SyntaxKind.PrefixUnaryExpression,
  ts.SyntaxKind.ConditionalExpression,
  ts.SyntaxKind.NonNullExpression,
  ts.SyntaxKind.ArrayLiteralExpression,
  ts.SyntaxKind.ObjectLiteralExpression,
  ts.SyntaxKind.PropertyAssignment,
  ts.SyntaxKind.ShorthandPropertyAssignment,
  ts.SyntaxKind.ComputedPropertyName,
  ts.SyntaxKind.StringLiteral,
  ts.SyntaxKind.NumericLiteral,
  ts.SyntaxKind.BigIntLiteral,
  ts.SyntaxKind.NoSubstitutionTemplateLiteral,
  ts.SyntaxKind.TemplateExpression,
  ts.SyntaxKind.TemplateHead,
  ts.SyntaxKind.TemplateSpan,
  ts.SyntaxKind.TemplateMiddle,
  ts.SyntaxKind.TemplateTail,
  ts.SyntaxKind.TrueKeyword,
  ts.SyntaxKind.FalseKeyword,
  ts.SyntaxKind.NullKeyword,
  ts.SyntaxKind.ExpressionStatement,
  ts.SyntaxKind.QuestionDotToken,
  ts.SyntaxKind.SpreadElement,
]);

const DESCRIPTIONS: Partial<Record<ts.SyntaxKind, string>> = {
  [ts.SyntaxKind.ArrowFunction]: "Arrow functions",
  [ts.SyntaxKind.FunctionExpression]: "Function expressions",
  [ts.SyntaxKind.NewExpression]: "'new' expressions",
  [ts.SyntaxKind.TypeOfExpression]: "'typeof'",
  [ts.SyntaxKind.DeleteExpression]: "'delete'",
  [ts.SyntaxKind.AwaitExpression]: "'await'",
  [ts.SyntaxKind.PostfixUnaryExpression]: "'++' and '--'",
  [ts.SyntaxKind.AsExpression]: "Type assertions",
  [ts.SyntaxKind.VoidExpression]: "'void'",
};

interface Parsed {
  readonly file: ts.SourceFile;
  /** Characters added before the original source. */
  readonly prefix: number;
  readonly errors: ExpressionError[];
}

function parse(source: string, mode: ExpressionMode): Parsed {
  // Wrap value expressions in parentheses so `{ a: 1 }` parses as an object, not a block.
  const wrapped = mode === "event" ? source : `(${source}\n)`;
  const prefix = mode === "event" ? 0 : 1;
  const file = ts.createSourceFile("template-expression.ts", wrapped, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const parseDiagnostics = (file as unknown as { parseDiagnostics?: readonly ts.Diagnostic[] }).parseDiagnostics ?? [];
  const errors: ExpressionError[] = parseDiagnostics.map((diagnostic) => ({
    message: ts.flattenDiagnosticMessageText(diagnostic.messageText, " "),
    offset: Math.max(0, (diagnostic.start ?? 0) - prefix),
  }));
  return { file, prefix, errors };
}

function isAssignmentOperator(kind: ts.SyntaxKind): boolean {
  return kind >= ts.SyntaxKind.FirstAssignment && kind <= ts.SyntaxKind.LastAssignment;
}

function isAssignable(node: ts.Expression): boolean {
  const inner = ts.isParenthesizedExpression(node) ? node.expression : node;
  return ts.isIdentifier(inner) || ts.isPropertyAccessExpression(inner) || ts.isElementAccessExpression(inner);
}

/** The top-level expressions (for `binding`/`target`) or statement expressions (for `event`). */
function topLevelExpressions(parsed: Parsed, mode: ExpressionMode, errors: ExpressionError[]): ts.Expression[] {
  const expressions: ts.Expression[] = [];
  for (const statement of parsed.file.statements) {
    if (ts.isExpressionStatement(statement)) {
      const expression = statement.expression;
      // Remove the parentheses `parse` added around value expressions.
      expressions.push(mode !== "event" && ts.isParenthesizedExpression(expression) ? expression.expression : expression);
    } else {
      errors.push({ message: "Only expressions are allowed in templates.", offset: statement.getStart() - parsed.prefix });
    }
  }
  if (mode !== "event" && expressions.length !== 1 && errors.length === 0) {
    errors.push({ message: "Expected a single expression.", offset: 0 });
  }
  if (mode === "event" && expressions.length === 0 && errors.length === 0) {
    errors.push({ message: "Event handler is empty.", offset: 0 });
  }
  return expressions;
}

/** Validates an expression against the template expression rules. */
export function checkExpression(source: string, mode: ExpressionMode): ExpressionError[] {
  const parsed = parse(source, mode);
  const errors = [...parsed.errors];
  if (errors.length > 0) {
    return errors;
  }
  const expressions = topLevelExpressions(parsed, mode, errors);

  const visit = (node: ts.Node): void => {
    const offset = node.getStart() - parsed.prefix;
    if (!ALLOWED_KINDS.has(node.kind) && !ts.isToken(node)) {
      const description = DESCRIPTIONS[node.kind] ?? `'${ts.SyntaxKind[node.kind]}'`;
      errors.push({ message: `${description} are not allowed in templates.`, offset });
      return;
    }
    if (ts.isBinaryExpression(node) && isAssignmentOperator(node.operatorToken.kind)) {
      if (mode !== "event") {
        errors.push({ message: "Assignments are only allowed in event handlers.", offset });
      } else if (!isAssignable(node.left)) {
        errors.push({ message: "Invalid assignment target.", offset });
      }
    }
    if (isPipe(node)) {
      if (mode !== "binding") {
        errors.push({ message: "Pipes are only allowed in value bindings, not in event handlers or two-way targets.", offset });
      } else if (!pipeParts(node)) {
        errors.push({ message: "A pipe must be a name, optionally with arguments: value | name or value | name(arg).", offset: node.right.getStart() - parsed.prefix });
      }
    }
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.CommaToken) {
      errors.push({ message: "The comma operator is not allowed in templates; separate event statements with ';'.", offset });
    }
    if (ts.isPrefixUnaryExpression(node) && (node.operator === ts.SyntaxKind.PlusPlusToken || node.operator === ts.SyntaxKind.MinusMinusToken)) {
      errors.push({ message: "'++' and '--' are not allowed in templates.", offset });
    }
    ts.forEachChild(node, visit);
  };
  for (const statement of parsed.file.statements) {
    visit(statement);
  }
  if (mode === "target" && expressions[0] && !isAssignable(expressions[0])) {
    errors.push({ message: "Two-way binding target must be a property path.", offset: 0 });
  }
  return errors;
}

interface Edit {
  readonly start: number;
  readonly end: number;
  readonly text: string;
}

function collectEdits(root: ts.Node, scope: ExpressionScope, onMember?: (name: string, offset: number) => void): Edit[] {
  const edits: Edit[] = [];
  const text = root.getSourceFile().text;
  const rewrite = (node: ts.Node) => emitNode(node, text, collectEdits(node, scope, onMember));
  const resolve = (name: string, node: ts.Node): string => {
    const local = scope.locals.get(name);
    if (local !== undefined) {
      return local;
    }
    if (name === "undefined") {
      return name;
    }
    onMember?.(name, node.getStart());
    return `${scope.receiver}.${name}`;
  };
  const visit = (node: ts.Node): void => {
    if (isPipe(node)) {
      const parts = pipeParts(node);
      if (parts) {
        const value = rewrite(node.left);
        const args = parts.args.map(rewrite);
        const emit = scope.pipe ?? ((name: string, piped: string, rest: readonly string[]) => `__pipe(${JSON.stringify(name)}, ${[piped, ...rest].join(", ")})`);
        edits.push({ start: node.getStart(), end: node.end, text: `(${emit(parts.name.text, value, args)})` });
        return;
      }
    }
    if (node.kind === ts.SyntaxKind.ThisKeyword) {
      const parent = node.parent;
      if (ts.isPropertyAccessExpression(parent) && parent.expression === node) {
        onMember?.(parent.name.text, parent.name.getStart());
      }
      edits.push({ start: node.getStart(), end: node.end, text: scope.receiver });
      return;
    }
    if (ts.isShorthandPropertyAssignment(node)) {
      edits.push({ start: node.getStart(), end: node.end, text: `${node.name.text}: ${resolve(node.name.text, node.name)}` });
      return;
    }
    if (ts.isIdentifier(node)) {
      const parent = node.parent;
      const isMemberName = ts.isPropertyAccessExpression(parent) && parent.name === node;
      const isPropertyKey = ts.isPropertyAssignment(parent) && parent.name === node;
      if (!isMemberName && !isPropertyKey) {
        edits.push({ start: node.getStart(), end: node.end, text: resolve(node.text, node) });
      }
      return;
    }
    ts.forEachChild(node, visit);
  };
  visit(root);
  return edits.sort((a, b) => a.start - b.start);
}

function emitNode(node: ts.Node, text: string, edits: readonly Edit[]): string {
  const start = node.getStart();
  let result = "";
  let cursor = start;
  for (const edit of edits) {
    if (edit.start < start || edit.end > node.end) {
      continue;
    }
    result += text.slice(cursor, edit.start) + edit.text;
    cursor = edit.end;
  }
  return result + text.slice(cursor, node.end);
}

/**
 * Rewrites a validated expression so that free identifiers resolve through
 * `scope`. For `event` mode, returns the rewritten statement expressions.
 */
export function rewriteExpressions(source: string, mode: ExpressionMode, scope: ExpressionScope): string[] {
  const parsed = parse(source, mode);
  const text = parsed.file.text;
  const expressions = topLevelExpressions(parsed, mode, []);
  return expressions.map((expression) => emitNode(expression, text, collectEdits(expression, scope)));
}

/** Rewrites a single value expression. */
export function rewriteExpression(source: string, mode: "binding" | "target", scope: ExpressionScope): string {
  return rewriteExpressions(source, mode, scope)[0] ?? "undefined";
}

export interface PipeReference {
  readonly name: string;
  /** Offset of the pipe name into the original expression source. */
  readonly offset: number;
}

/** Pipes applied in a validated value expression, in source order. */
export function referencedPipes(source: string): PipeReference[] {
  const parsed = parse(source, "binding");
  const pipes: PipeReference[] = [];
  const visit = (node: ts.Node): void => {
    if (isPipe(node)) {
      const parts = pipeParts(node);
      if (parts) {
        pipes.push({ name: parts.name.text, offset: parts.name.getStart() - parsed.prefix });
      }
    }
    ts.forEachChild(node, visit);
  };
  parsed.file.statements.forEach(visit);
  return pipes.sort((a, b) => a.offset - b.offset);
}

export interface MemberReference {
  readonly name: string;
  /** Offset into the original expression source. */
  readonly offset: number;
}

/** Free identifiers in a validated expression that resolve to the receiver (not locals). */
export function referencedMembers(source: string, mode: ExpressionMode, locals: ReadonlySet<string>): MemberReference[] {
  const parsed = parse(source, mode);
  const scope: ExpressionScope = { receiver: "this", locals: new Map([...locals].map((name) => [name, name])) };
  const references: MemberReference[] = [];
  for (const expression of topLevelExpressions(parsed, mode, [])) {
    collectEdits(expression, scope, (name, offset) => references.push({ name, offset: offset - parsed.prefix }));
  }
  return references;
}
