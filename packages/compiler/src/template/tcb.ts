import type { Position } from "./ast.js";
import type { BoundElement, BoundNode, TemplateDiagnostic } from "./binder.js";
import { rewriteExpression, rewriteExpressions, type ExpressionScope } from "./expression.js";

/** A child component resolved from the owning module's scope. */
export interface TcbChild {
  /** Type expression usable in the type-check block, e.g. `__midasC0.CounterComponent`. */
  readonly reference: string;
  readonly inputs: ReadonlySet<string>;
  readonly outputs: ReadonlySet<string>;
}

/** A Partial View resolved from the owning module's scope. */
export interface TcbPartial {
  /** Type expression for the partial's inputs object. */
  readonly reference: string;
  /** Input name -> whether it is optional (has a default). */
  readonly inputs: ReadonlyMap<string, boolean>;
}

export interface TcbResolver {
  resolveChild(selector: string): TcbChild | null;
  resolvePartial(name: string): TcbPartial | null;
  /** Type expression for the Pipe class a template pipe name resolves to, or `null` when unknown. */
  resolvePipe(name: string): string | null;
}

export interface TcbOptions extends TcbResolver {
  /** The class (Component, Abstract Component, or Behavior) as visible in its own file. */
  readonly component: string;
  /** Number of type parameters the class declares; each is checked as `any`. */
  readonly typeParameterCount?: number;
}

export interface TcbMapping {
  /** 0-based line within `code`. */
  readonly line: number;
  readonly position: Position;
}

export interface TypeCheckBlock {
  readonly code: string;
  readonly mappings: readonly TcbMapping[];
  /** Binding problems found while resolving children (undeclared inputs/outputs). */
  readonly diagnostics: readonly TemplateDiagnostic[];
}

/** Declarations shared by every type-check block in a file. */
export const TCB_PRELUDE = [
  "declare function __midasElement<K extends keyof HTMLElementTagNameMap>(tag: K): HTMLElementTagNameMap[K];",
  "declare function __midasElement(tag: string): HTMLElement;",
  "declare function __midasValue<T>(): T;",
  "declare function __midasIterable<T>(items: Iterable<T> | null | undefined): Iterable<T>;",
  "type __MidasEvent<K extends string> = K extends keyof HTMLElementEventMap ? HTMLElementEventMap[K] : Event;",
  "type __MidasEmitted<E> = E extends { subscribe(listener: (value: infer V) => void): unknown } ? V : never;",
].join("\n");

/**
 * Generates a TypeScript "type-check block" for a view: an abstract subclass of
 * the component whose method contains one line per template expression. Type
 * checking it in the real program reports template errors with full type
 * information. Because it is a subclass, templates may use public and
 * protected members, but not private ones.
 */
export function generateTypeCheckBlock(nodes: readonly BoundNode[], options: TcbOptions): TypeCheckBlock {
  const writer = new TcbWriter(options);
  const typeArguments = options.typeParameterCount ? `<${Array(options.typeParameterCount).fill("any").join(", ")}>` : "";
  writer.raw(`abstract class __MidasTcb_${options.component} extends ${options.component}${typeArguments} {`);
  writer.raw("  __midasTcb(): void {");
  writer.nodes(nodes, writer.scope("this"), "    ");
  writer.raw("  }");
  writer.raw("}");
  return writer.result();
}

/**
 * Generates the type-check block for a Partial View body: a function whose
 * parameter `$p` is the partial's inputs object.
 */
export function generatePartialTypeCheckBlock(nodes: readonly BoundNode[], inputsType: string, resolver: TcbResolver): TypeCheckBlock {
  const writer = new TcbWriter(resolver);
  writer.raw(`export function __midasPartialBody($p: ${inputsType}): void {`);
  writer.nodes(nodes, writer.scope("$p"), "  ");
  writer.raw("}");
  return writer.result();
}

function oneLine(code: string): string {
  return code.replace(/\r?\n/g, " ");
}

class TcbWriter {
  private readonly lines: string[] = [];
  private readonly mappings: TcbMapping[] = [];
  private readonly diagnostics: TemplateDiagnostic[] = [];
  private nextVariable = 0;

  constructor(private readonly options: TcbResolver) {}

  /** The root scope: pipes become `transform()` calls on the resolved Pipe type. */
  scope(receiver: string): ExpressionScope {
    return {
      receiver,
      locals: new Map(),
      pipe: (name, value, args) => {
        const reference = this.options.resolvePipe(name);
        return reference ? `__midasValue<${reference}>().transform(${[value, ...args].join(", ")})` : `(${value})`;
      },
    };
  }

  raw(line: string): void {
    this.lines.push(line);
  }

  result(): TypeCheckBlock {
    return { code: this.lines.join("\n"), mappings: this.mappings, diagnostics: this.diagnostics };
  }

  nodes(nodes: readonly BoundNode[], scope: ExpressionScope, indent: string): void {
    for (const node of nodes) {
      if (node.kind === "text") {
        for (const part of node.parts) {
          if (part.kind === "expression") {
            this.line(indent, `void (${this.value(part.source, scope)});`, part.position);
          }
        }
      } else {
        this.element(node, scope, indent);
      }
    }
  }

  private element(node: BoundElement, scope: ExpressionScope, indent: string): void {
    const structural = node.structural;
    if (structural?.kind === "if") {
      this.line(indent, `if (${this.value(structural.expression.source, scope)}) {`, structural.expression.position);
      this.plainElement(node, scope, `${indent}  `);
      this.raw(`${indent}}`);
      return;
    }
    if (structural?.kind === "for") {
      const items = this.value(structural.expression.source, scope);
      this.line(indent, `for (const ${structural.item} of __midasIterable(${items})) {`, structural.expression.position);
      this.raw(`${indent}  const $index: number = 0;`);
      const inner: ExpressionScope = {
        ...scope,
        locals: new Map([...scope.locals, [structural.item, structural.item], ["$index", "$index"]]),
      };
      this.plainElement(node, inner, `${indent}  `);
      this.raw(`${indent}}`);
      return;
    }
    this.plainElement(node, scope, indent);
  }

  private plainElement(node: BoundElement, scope: ExpressionScope, indent: string): void {
    const variable = `__n${this.nextVariable++}`;
    if (node.role === "outlet") {
      return;
    }
    if (node.link) {
      this.line(indent, `void ((${this.value(node.link.expression.source, scope)}) satisfies string);`, node.link.expression.position);
    }
    if (node.role === "behavior") {
      for (const binding of node.properties) {
        this.line(indent, `void (${this.value(binding.expression.source, scope)});`, binding.expression.position);
      }
      return;
    }
    if (node.role === "partial") {
      this.partialElement(node, scope, indent);
      return;
    }
    const child = node.isComponent ? this.options.resolveChild(node.tag) : null;

    if (child) {
      this.raw(`${indent}const ${variable} = __midasValue<${child.reference}>();`);
      for (const attribute of node.statics) {
        if (child.inputs.has(attribute.name)) {
          this.line(indent, `${variable}.${attribute.name} = ${JSON.stringify(attribute.value)};`, attribute.position);
        }
      }
      for (const binding of node.properties) {
        if (!child.inputs.has(binding.name)) {
          this.error("INPUT_NOT_DECLARED", `'${binding.name}' is not an @Input() of <${node.tag}>.`, binding.position);
          continue;
        }
        const value = this.value(binding.expression.source, scope);
        this.line(indent, `${variable}.${binding.name} = (${value});`, binding.expression.position);
      }
      for (const binding of node.twoWay) {
        const output = `${binding.name}Change`;
        if (!child.inputs.has(binding.name)) {
          this.error("INPUT_NOT_DECLARED", `'${binding.name}' is not an @Input() of <${node.tag}>.`, binding.position);
          continue;
        }
        if (!child.outputs.has(output)) {
          this.error("OUTPUT_NOT_DECLARED", `[(${binding.name})] requires an @Output() '${output}' on <${node.tag}>.`, binding.position);
          continue;
        }
        const target = this.target(binding.expression.source, scope);
        this.line(
          indent,
          `${variable}.${binding.name} = (${target}); ${target} = __midasValue<__MidasEmitted<typeof ${variable}.${output}>>();`,
          binding.expression.position,
        );
      }
    } else if (!node.isComponent) {
      this.raw(`${indent}const ${variable} = __midasElement(${JSON.stringify(node.tag)});`);
      for (const binding of node.properties) {
        const check = node.svg ? "" : `void ${variable}.${binding.name}; `;
        this.line(indent, `${check}void (${this.value(binding.expression.source, scope)});`, binding.expression.position);
      }
      for (const binding of node.twoWay) {
        const type = binding.name === "checked" ? "boolean" : "string";
        const target = this.target(binding.expression.source, scope);
        this.line(indent, `${target} = __midasValue<${type}>();`, binding.expression.position);
      }
    } else {
      // Unknown component element: the analyzer reports UNKNOWN_ELEMENT. Still check expressions.
      for (const binding of [...node.properties, ...node.twoWay]) {
        this.line(indent, `void (${this.value(binding.expression.source, scope)});`, binding.expression.position);
      }
    }

    for (const binding of [...node.attributeBindings, ...node.classBindings]) {
      this.line(indent, `void (${this.value(binding.expression.source, scope)});`, binding.expression.position);
    }
    for (const binding of node.events) {
      const eventType = child?.outputs.has(binding.name)
        ? `__MidasEmitted<typeof ${variable}.${binding.name}>`
        : `__MidasEvent<${JSON.stringify(binding.name)}>`;
      const eventScope: ExpressionScope = { ...scope, locals: new Map([...scope.locals, ["$event", "$event"]]) };
      const statements = rewriteExpressions(binding.expression.source, "event", eventScope).map(oneLine);
      this.line(indent, `(($event: ${eventType}) => { ${statements.join("; ")}; });`, binding.expression.position);
    }

    this.nodes(node.children, scope, indent);
  }

  private partialElement(node: BoundElement, scope: ExpressionScope, indent: string): void {
    const partial = this.options.resolvePartial(node.partialName!);
    if (!partial) {
      // Unknown partial: the analyzer reports UNKNOWN_PARTIAL. Still check expressions.
      for (const binding of node.properties) {
        this.line(indent, `void (${this.value(binding.expression.source, scope)});`, binding.expression.position);
      }
      return;
    }
    const provided = new Set<string>();
    const entries = [
      ...node.statics.map((attribute) => ({ name: attribute.name, value: JSON.stringify(attribute.value), position: attribute.position, at: attribute.position })),
      ...node.properties.map((binding) => ({
        name: binding.name,
        value: `(${this.value(binding.expression.source, scope)})`,
        position: binding.expression.position,
        at: binding.position,
      })),
    ];
    for (const entry of entries) {
      if (!partial.inputs.has(entry.name)) {
        this.error("INPUT_NOT_DECLARED", `'${entry.name}' is not an input of <${node.tag}>.`, entry.at);
        continue;
      }
      provided.add(entry.name);
      const key = JSON.stringify(entry.name);
      this.line(indent, `void ({ ${key}: ${entry.value} } satisfies Pick<${partial.reference}, ${key}>);`, entry.position);
    }
    for (const [name, optional] of partial.inputs) {
      if (!optional && !provided.has(name)) {
        this.error("PARTIAL_INPUT_MISSING", `<${node.tag}> requires input '${name}'.`, node.position);
      }
    }
  }

  private value(source: string, scope: ExpressionScope): string {
    return oneLine(rewriteExpression(source, "binding", scope));
  }

  private target(source: string, scope: ExpressionScope): string {
    return oneLine(rewriteExpression(source, "target", scope));
  }

  private line(indent: string, code: string, position: Position): void {
    this.mappings.push({ line: this.lines.length, position });
    this.lines.push(`${indent}${code}`);
  }

  private error(code: string, message: string, position: Position): void {
    this.diagnostics.push({ code, message, position });
  }
}
