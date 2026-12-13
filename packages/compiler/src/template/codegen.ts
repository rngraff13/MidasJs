import { NATIVE_TWO_WAY, type BoundElement, type BoundNode, type BoundText } from "./binder.js";
import { rewriteExpression, rewriteExpressions, type ExpressionScope } from "./expression.js";

/**
 * Generates the JavaScript template function for a bound view:
 * `function (v, ctx) { ... }`, where `v` is the runtime `View` and `ctx` is
 * the component instance.
 */
export function generateTemplateFunction(nodes: readonly BoundNode[]): string {
  const generator = new Generator();
  const body = generator.nodes(nodes, "null", { receiver: "ctx", locals: new Map(), pipe: generator.pipe }, "  ");
  return `function (v, ctx) {\n${body}}`;
}

class Generator {
  private nextNode = 0;
  private nextLocals = 0;
  private nextPipe = 0;

  /** `value | name(args)` -> `v.pipe(slot, "name", value, ...args)`; each use site gets its own slot. */
  readonly pipe = (name: string, value: string, args: readonly string[]): string =>
    `v.pipe(${this.nextPipe++}, ${JSON.stringify(name)}, ${[value, ...args].join(", ")})`;

  nodes(nodes: readonly BoundNode[], parent: string, scope: ExpressionScope, indent: string): string {
    return nodes.map((node) => (node.kind === "text" ? this.text(node, parent, scope, indent) : this.element(node, parent, scope, indent))).join("");
  }

  private text(node: BoundText, parent: string, scope: ExpressionScope, indent: string): string {
    if (node.parts.every((part) => part.kind === "static")) {
      const value = node.parts.map((part) => (part.kind === "static" ? part.text : "")).join("");
      return `${indent}v.text(${parent}, ${JSON.stringify(value)});\n`;
    }
    const name = `n${this.nextNode++}`;
    const pieces = node.parts.map((part) =>
      part.kind === "static" ? JSON.stringify(part.text) : `v.str(${rewriteExpression(part.source, "binding", scope)})`,
    );
    return `${indent}const ${name} = v.text(${parent}, "");\n${indent}v.bindText(${name}, () => ${pieces.join(" + ")});\n`;
  }

  private element(node: BoundElement, parent: string, scope: ExpressionScope, indent: string): string {
    const structural = node.structural;
    if (structural?.kind === "if") {
      const condition = rewriteExpression(structural.expression.source, "binding", scope);
      const inner = this.plainElement(node, "null", scope, `${indent}  `);
      return `${indent}v.if(${parent}, () => (${condition}), (v) => {\n${inner}${indent}});\n`;
    }
    if (structural?.kind === "for") {
      const items = rewriteExpression(structural.expression.source, "binding", scope);
      const locals = `$l${this.nextLocals++}`;
      const innerScope: ExpressionScope = {
        ...scope,
        locals: new Map([...scope.locals, [structural.item, `${locals}.item`], ["$index", `${locals}.index`]]),
      };
      const inner = this.plainElement(node, "null", innerScope, `${indent}  `);
      return `${indent}v.for(${parent}, () => (${items}), (v, ${locals}) => {\n${inner}${indent}});\n`;
    }
    return this.plainElement(node, parent, scope, indent);
  }

  private plainElement(node: BoundElement, parent: string, scope: ExpressionScope, indent: string): string {
    const el = `n${this.nextNode++}`;
    const value = (source: string) => rewriteExpression(source, "binding", scope);
    const lines: string[] = [];

    if (node.role === "outlet") {
      return `${indent}v.outlet(${parent});
`;
    }
    if (node.role === "behavior") {
      const use = node.properties.find((binding) => binding.name === "use");
      return `${indent}v.behavior(${parent}, () => (${use ? value(use.expression.source) : "null"}));\n`;
    }
    if (node.role === "partial") {
      const entries = [
        ...node.statics.map((attribute) => `${JSON.stringify(attribute.name)}: ${JSON.stringify(attribute.value)}`),
        ...node.properties.map((binding) => `${JSON.stringify(binding.name)}: (${value(binding.expression.source)})`),
      ];
      return `${indent}v.partial(${parent}, ${JSON.stringify(node.partialName)}, () => ({ ${entries.join(", ")} }));\n`;
    }

    if (node.isComponent) {
      lines.push(`const ${el} = v.component(${parent}, ${JSON.stringify(node.tag)});`);
      if (node.island) {
        lines.push(`v.island(${el});`);
      }
      for (const attribute of node.statics) {
        lines.push(`v.staticInput(${el}, ${JSON.stringify(attribute.name)}, ${JSON.stringify(attribute.value)});`);
      }
      for (const binding of node.properties) {
        lines.push(`v.bindInput(${el}, ${JSON.stringify(binding.name)}, () => (${value(binding.expression.source)}));`);
      }
    } else {
      lines.push(`const ${el} = v.element(${parent}, ${JSON.stringify(node.tag)}${node.svg ? ", 1" : ""});`);
      for (const attribute of node.statics) {
        lines.push(`v.attr(${el}, ${JSON.stringify(attribute.name)}, ${JSON.stringify(attribute.value)});`);
      }
      for (const binding of node.properties) {
        lines.push(`v.bindProp(${el}, ${JSON.stringify(binding.name)}, () => (${value(binding.expression.source)}));`);
      }
    }
    if (node.link) {
      lines.push(`v.bindLink(${el}, () => (${value(node.link.expression.source)}));`);
    }
    for (const binding of node.attributeBindings) {
      lines.push(`v.bindAttr(${el}, ${JSON.stringify(binding.name)}, () => (${value(binding.expression.source)}));`);
    }
    for (const binding of node.classBindings) {
      lines.push(`v.bindClass(${el}, ${JSON.stringify(binding.name)}, () => (${value(binding.expression.source)}));`);
    }
    for (const binding of node.twoWay) {
      const target = rewriteExpression(binding.expression.source, "target", scope);
      if (node.isComponent) {
        lines.push(`v.bindInput(${el}, ${JSON.stringify(binding.name)}, () => (${target}));`);
        lines.push(`v.listen(${el}, ${JSON.stringify(`${binding.name}Change`)}, ($event) => { ${target} = $event; });`);
      } else {
        const event = NATIVE_TWO_WAY[node.tag.toLowerCase()]![binding.name]!;
        lines.push(`v.bindProp(${el}, ${JSON.stringify(binding.name)}, () => (${target}));`);
        lines.push(`v.listen(${el}, ${JSON.stringify(event)}, ($event) => { ${target} = $event.target.${binding.name}; });`);
      }
    }
    if (node.field) {
      lines.push(`v.bindField(${el}, () => (${value(node.field.expression.source)}));`);
    }
    for (const binding of node.events) {
      const eventScope: ExpressionScope = { ...scope, locals: new Map([...scope.locals, ["$event", "$event"]]) };
      const statements = rewriteExpressions(binding.expression.source, "event", eventScope);
      const body = statements.map((statement, i) => (i === statements.length - 1 ? `return ${statement};` : `${statement};`)).join(" ");
      lines.push(`v.listen(${el}, ${JSON.stringify(binding.name)}, ($event) => { ${body} });`);
    }

    const own = lines.map((line) => `${indent}${line}\n`).join("");
    return own + this.nodes(node.children, el, scope, indent);
  }
}
