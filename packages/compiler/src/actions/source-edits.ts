import ts from "typescript";
import { ActionError } from "./workspace.js";

// Minimal, formatting-preserving text edits located with the TypeScript AST.
// Each function takes source text and returns new text; callers re-parse
// between edits, so edits compose without tracking offsets.

function parse(text: string, fileName: string): ts.SourceFile {
  return ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
}

function insertAt(text: string, position: number, insertion: string): string {
  return text.slice(0, position) + insertion + text.slice(position);
}

/** Leading whitespace of the line containing `position`. */
function indentAt(text: string, position: number): string {
  const lineStart = text.lastIndexOf("\n", position - 1) + 1;
  return /^[ \t]*/.exec(text.slice(lineStart))![0];
}

function lineOf(file: ts.SourceFile, position: number): number {
  return file.getLineAndCharacterOfPosition(position).line;
}

/** A top-level class declaration by name. */
export function findClass(file: ts.SourceFile, name: string): ts.ClassDeclaration | undefined {
  return file.statements.find((statement): statement is ts.ClassDeclaration => ts.isClassDeclaration(statement) && statement.name?.text === name);
}

/** Whether a name is already declared or imported at the top level of a file. */
function hasBinding(file: ts.SourceFile, name: string): boolean {
  for (const statement of file.statements) {
    if ((ts.isClassDeclaration(statement) || ts.isInterfaceDeclaration(statement) || ts.isTypeAliasDeclaration(statement)) && statement.name?.text === name) {
      return true;
    }
    if (ts.isImportDeclaration(statement)) {
      const clause = statement.importClause;
      if (clause?.name?.text === name) {
        return true;
      }
      const bindings = clause?.namedBindings;
      if (bindings && ts.isNamedImports(bindings) && bindings.elements.some((element) => element.name.text === name && !element.isTypeOnly && !clause.isTypeOnly)) {
        return true;
      }
    }
  }
  return false;
}

/** Adds `import { name } from "specifier"` (merging into an existing import of that module). */
export function addNamedImport(text: string, fileName: string, name: string, specifier: string): string {
  const file = parse(text, fileName);
  if (hasBinding(file, name)) {
    return text;
  }
  const imports = file.statements.filter(ts.isImportDeclaration);
  const existing = imports.find(
    (statement) =>
      ts.isStringLiteral(statement.moduleSpecifier) &&
      statement.moduleSpecifier.text === specifier &&
      !statement.importClause?.isTypeOnly &&
      statement.importClause?.namedBindings &&
      ts.isNamedImports(statement.importClause.namedBindings),
  );
  if (existing) {
    const elements = (existing.importClause!.namedBindings as ts.NamedImports).elements;
    const last = elements[elements.length - 1];
    return last ? insertAt(text, last.end, `, ${name}`) : insertAt(text, existing.importClause!.namedBindings!.getStart() + 1, ` ${name} `);
  }
  const statement = `import { ${name} } from ${JSON.stringify(specifier)};\n`;
  const lastImport = imports[imports.length - 1];
  if (!lastImport) {
    return statement + text;
  }
  // Keep an alphabetically sorted block of relative imports sorted.
  const specifierOf = (declaration: ts.ImportDeclaration) => (declaration.moduleSpecifier as ts.StringLiteral).text.toLowerCase();
  const relative = imports.filter((declaration) => specifierOf(declaration).startsWith("."));
  const sorted = relative.every((declaration, index) => index === 0 || specifierOf(relative[index - 1]!) <= specifierOf(declaration));
  if (specifier.startsWith(".") && relative.length > 0 && sorted) {
    const following = relative.find((declaration) => specifierOf(declaration) > specifier.toLowerCase());
    if (following) {
      return insertAt(text, following.getStart(), statement);
    }
  }
  const lineEnd = text.indexOf("\n", lastImport.end);
  return lineEnd === -1 ? `${text}\n${statement}` : insertAt(text, lineEnd + 1, statement);
}

/** The decorator call (`@Module({...})`) on a class, by decorator name. */
function decoratorCall(node: ts.ClassDeclaration, decorator: string): ts.CallExpression | undefined {
  for (const entry of ts.getDecorators(node) ?? []) {
    const expression = entry.expression;
    if (ts.isCallExpression(expression)) {
      const callee = expression.expression;
      const name = ts.isIdentifier(callee) ? callee.text : ts.isPropertyAccessExpression(callee) ? callee.name.text : "";
      if (name === decorator) {
        return expression;
      }
    }
  }
  return undefined;
}

function property(object: ts.ObjectLiteralExpression, key: string): ts.PropertyAssignment | undefined {
  return object.properties.find(
    (candidate): candidate is ts.PropertyAssignment =>
      ts.isPropertyAssignment(candidate) && (ts.isIdentifier(candidate.name) || ts.isStringLiteral(candidate.name)) && candidate.name.text === key,
  );
}

/**
 * Inserts an element into an array literal, matching its layout: one element
 * per line when the array is multi-line, inline otherwise. `before` inserts
 * ahead of that element instead of at the end.
 */
function insertIntoArray(text: string, file: ts.SourceFile, array: ts.ArrayLiteralExpression, element: string, before?: ts.Expression): string {
  const elements = array.elements;
  const multiline = elements.length > 0 && lineOf(file, array.getStart()) !== lineOf(file, elements[0]!.getStart());
  if (before) {
    const at = before.getStart();
    return insertAt(text, at, multiline ? `${element},\n${indentAt(text, at)}` : `${element}, `);
  }
  const last = elements[elements.length - 1];
  if (!last) {
    return insertAt(text, array.getStart() + 1, element);
  }
  if (multiline) {
    const indent = indentAt(text, last.getStart());
    return elements.hasTrailingComma
      ? insertAt(text, text.indexOf(",", last.end) + 1, `\n${indent}${element},`)
      : insertAt(text, last.end, `,\n${indent}${element}`);
  }
  return insertAt(text, last.end, `, ${element}`);
}

/** Inserts `key: value` into an object literal, matching its layout. */
function insertProperty(text: string, file: ts.SourceFile, object: ts.ObjectLiteralExpression, key: string, value: string): string {
  const properties = object.properties;
  const last = properties[properties.length - 1];
  if (!last) {
    return text.slice(0, object.getStart()) + `{ ${key}: ${value} }` + text.slice(object.end);
  }
  const multiline = lineOf(file, object.getStart()) !== lineOf(file, properties[0]!.getStart());
  if (multiline) {
    const indent = indentAt(text, last.getStart());
    return properties.hasTrailingComma
      ? insertAt(text, text.indexOf(",", last.end) + 1, `\n${indent}${key}: ${value},`)
      : insertAt(text, last.end, `,\n${indent}${key}: ${value}`);
  }
  return insertAt(text, last.end, `, ${key}: ${value}`);
}

/** The options object of `@Decorator({...})` on a class; `null` when the decorator has no argument. */
function decoratorOptions(file: ts.SourceFile, className: string, decorator: string): { call: ts.CallExpression; options: ts.ObjectLiteralExpression | null } {
  const node = findClass(file, className);
  const call = node && decoratorCall(node, decorator);
  if (!node || !call) {
    throw new ActionError("ENTITY_SOURCE_NOT_FOUND", `Cannot find @${decorator} class '${className}' in '${file.fileName}'.`, {
      file: file.fileName,
      className,
    });
  }
  const argument = call.arguments[0];
  if (argument && !ts.isObjectLiteralExpression(argument)) {
    throw new ActionError("OPTIONS_NOT_EDITABLE", `@${decorator} options of '${className}' are not an object literal, so they cannot be edited safely.`, {
      file: file.fileName,
      className,
    });
  }
  return { call, options: argument ?? null };
}

/**
 * Adds `element` to the array option `key` of `@Decorator({...})` on a class,
 * creating the option (or the options object) when missing. Returns the
 * text unchanged when the element is already present.
 */
export function addToArrayOption(text: string, fileName: string, className: string, decorator: string, key: string, element: string): string {
  const file = parse(text, fileName);
  const { call, options } = decoratorOptions(file, className, decorator);
  if (!options) {
    return insertAt(text, call.arguments.pos, `{ ${key}: [${element}] }`);
  }
  const existing = property(options, key);
  if (!existing) {
    return insertProperty(text, file, options, key, `[${element}]`);
  }
  if (!ts.isArrayLiteralExpression(existing.initializer)) {
    throw new ActionError("OPTIONS_NOT_EDITABLE", `'${key}' of '${className}' is not an array literal, so it cannot be edited safely.`, {
      file: fileName,
      className,
      option: key,
    });
  }
  if (existing.initializer.elements.some((item) => item.getText() === element)) {
    return text;
  }
  return insertIntoArray(text, file, existing.initializer, element);
}

/** Paths of a router's top-level routes, and whether each is terminal. */
export function topLevelRoutes(text: string, fileName: string, routerName: string): Array<{ path: string; terminal: boolean }> {
  const file = parse(text, fileName);
  const { options } = decoratorOptions(file, routerName, "Router");
  const routes = options && property(options, "routes")?.initializer;
  if (!routes || !ts.isArrayLiteralExpression(routes)) {
    return [];
  }
  return routes.elements.filter(ts.isObjectLiteralExpression).map((route) => {
    const pathNode = property(route, "path")?.initializer;
    return {
      path: pathNode && ts.isStringLiteralLike(pathNode) ? pathNode.text : "",
      terminal: !property(route, "children") && !property(route, "load"),
    };
  });
}

/** Adds a route object to a `@Router`'s top-level `routes`, ahead of a `**` route when there is one. */
export function addRoute(text: string, fileName: string, routerName: string, route: string): string {
  const file = parse(text, fileName);
  const { options } = decoratorOptions(file, routerName, "Router");
  const routes = options && property(options, "routes")?.initializer;
  if (!routes || !ts.isArrayLiteralExpression(routes)) {
    throw new ActionError("OPTIONS_NOT_EDITABLE", `@Router '${routerName}' has no 'routes' array literal to edit.`, { file: fileName, router: routerName });
  }
  const wildcard = routes.elements.find((element) => {
    if (!ts.isObjectLiteralExpression(element)) {
      return false;
    }
    const pathNode = property(element, "path")?.initializer;
    return pathNode !== undefined && ts.isStringLiteralLike(pathNode) && pathNode.text === "**";
  });
  return insertIntoArray(text, file, routes, route, wildcard);
}

// ---- route objects, class members, and single options ------------------------

/** The object literal that starts at a 1-based line and column (a route's source location). */
export function objectAt(file: ts.SourceFile, line: number, column: number): ts.ObjectLiteralExpression {
  const position = file.getPositionOfLineAndCharacter(line - 1, column - 1);
  let found: ts.ObjectLiteralExpression | undefined;
  const visit = (node: ts.Node): void => {
    if (found || node.getStart() > position || node.end <= position) {
      return;
    }
    if (ts.isObjectLiteralExpression(node) && node.getStart() === position) {
      found = node;
      return;
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  if (!found) {
    throw new ActionError("ROUTE_SOURCE_NOT_FOUND", `No route object at ${file.fileName}:${line}:${column}; refresh the index and retry.`, {
      file: file.fileName,
      line,
      column,
    });
  }
  return found;
}

/** Adds `element` to the array property `key` of the route object at a location, creating the property when missing. */
export function addToRouteArray(text: string, fileName: string, line: number, column: number, key: string, element: string): string {
  const file = parse(text, fileName);
  const route = objectAt(file, line, column);
  const existing = property(route, key);
  if (!existing) {
    return insertProperty(text, file, route, key, `[${element}]`);
  }
  if (!ts.isArrayLiteralExpression(existing.initializer)) {
    throw new ActionError("OPTIONS_NOT_EDITABLE", `'${key}' of the route at line ${line} is not an array literal.`, { file: fileName, line, option: key });
  }
  if (existing.initializer.elements.some((item) => item.getText() === element)) {
    return text;
  }
  const wildcard =
    key === "children"
      ? existing.initializer.elements.find((child) => {
          const pathNode = ts.isObjectLiteralExpression(child) ? property(child, "path")?.initializer : undefined;
          return pathNode !== undefined && ts.isStringLiteralLike(pathNode) && pathNode.text === "**";
        })
      : undefined;
  return insertIntoArray(text, file, existing.initializer, element, wildcard);
}

/**
 * Inserts a member at the top of a class body, indented like the class's
 * other members. `member` may span lines; continuation lines are indented to match.
 */
export function addClassMember(text: string, fileName: string, className: string, member: string): string {
  const file = parse(text, fileName);
  const node = findClass(file, className);
  if (!node) {
    throw new ActionError("ENTITY_SOURCE_NOT_FOUND", `Cannot find class '${className}' in '${fileName}'.`, { file: fileName, className });
  }
  const first = node.members[0];
  const indent = first ? indentAt(text, first.getStart()) : `${indentAt(text, node.getStart())}  `;
  const body = member
    .split("\n")
    .map((line, index) => (index === 0 ? line : line === "" ? "" : `${indent}${line}`))
    .join("\n");
  if (first) {
    const lineStart = text.lastIndexOf("\n", first.getStart() - 1) + 1;
    return insertAt(text, lineStart, `${indent}${body}\n\n`);
  }
  const open = text.indexOf("{", node.name ? node.name.end : node.getStart());
  const close = node.end - 1;
  return `${text.slice(0, open + 1)}\n${indent}${body}\n${indentAt(text, node.getStart())}${text.slice(close)}`;
}

/** Whether a class (or one of the given ancestors' sources) declares a member by name. */
export function hasClassMember(text: string, fileName: string, className: string, name: string): boolean {
  const node = findClass(parse(text, fileName), className);
  return node?.members.some((member) => member.name?.getText() === name) ?? false;
}

/** Sets a single-valued decorator option (e.g. `router: AppRouter`). Refuses to replace an existing value. */
export function setOption(text: string, fileName: string, className: string, decorator: string, key: string, value: string): string {
  const file = parse(text, fileName);
  const { call, options } = decoratorOptions(file, className, decorator);
  if (!options) {
    return insertAt(text, call.arguments.pos, `{ ${key}: ${value} }`);
  }
  const existing = property(options, key);
  if (existing) {
    if (existing.initializer.getText() === value) {
      return text;
    }
    throw new ActionError("OPTION_ALREADY_SET", `'${className}' already sets '${key}: ${existing.initializer.getText()}'.`, { file: fileName, className, option: key });
  }
  return insertProperty(text, file, options, key, value);
}

/** Adds `implements Name` to a class (or appends to an existing implements clause). */
export function addImplements(text: string, fileName: string, className: string, name: string): string {
  const file = parse(text, fileName);
  const node = findClass(file, className);
  if (!node || !node.name) {
    return text;
  }
  const clause = node.heritageClauses?.find((heritage) => heritage.token === ts.SyntaxKind.ImplementsKeyword);
  if (clause) {
    return clause.types.some((type) => type.expression.getText() === name) ? text : insertAt(text, clause.types[clause.types.length - 1]!.end, `, ${name}`);
  }
  const after = node.heritageClauses?.at(-1)?.end ?? node.typeParameters?.end ?? node.name.end;
  const position = node.typeParameters && !node.heritageClauses ? text.indexOf(">", after - 1) + 1 : after;
  return insertAt(text, position, ` implements ${name}`);
}

/** Adds `import type { name }` from a module (or merges into an existing type import). */
export function addTypeImport(text: string, fileName: string, name: string, specifier: string): string {
  const file = parse(text, fileName);
  for (const statement of file.statements) {
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier) || statement.moduleSpecifier.text !== specifier) {
      continue;
    }
    const bindings = statement.importClause?.namedBindings;
    if (bindings && ts.isNamedImports(bindings)) {
      if (bindings.elements.some((element) => element.name.text === name)) {
        return text;
      }
      const last = bindings.elements[bindings.elements.length - 1]!;
      return insertAt(text, last.end, statement.importClause!.isTypeOnly ? `, ${name}` : `, type ${name}`);
    }
  }
  return addNamedImport(text, fileName, name, specifier).replace(`import { ${name} } from`, `import type { ${name} } from`);
}
