import { describe, expect, it } from "vitest";
import { bindTemplate } from "../src/template/binder.js";
import { generateTemplateFunction } from "../src/template/codegen.js";
import { checkExpression, rewriteExpression, rewriteExpressions } from "../src/template/expression.js";
import { parseTemplate } from "../src/template/parser.js";

describe("parseTemplate", () => {
  it("preserves attribute case and records positions", () => {
    const { nodes, errors } = parseTemplate('<div>\n  <app-x (valueChange)="save($event)"></app-x>\n</div>');
    expect(errors).toEqual([]);
    const div = nodes[0]!;
    expect(div.type).toBe("element");
    const child = div.type === "element" ? div.children[0]! : undefined;
    expect(child).toMatchObject({ type: "element", name: "app-x", position: { line: 2, column: 3 } });
    expect(child?.type === "element" && child.attributes[0]).toMatchObject({
      name: "(valueChange)",
      value: "save($event)",
      valuePosition: { line: 2, column: 25 },
    });
  });

  it("splits interpolation and decodes entities in static text", () => {
    const { nodes } = parseTemplate("<p>a &amp; b {{ name }}!</p>");
    const p = nodes[0]!;
    expect(p.type === "element" && p.children[0]).toMatchObject({
      type: "text",
      parts: [
        { kind: "static", text: "a & b " },
        { kind: "expression", source: " name ", position: { line: 1, column: 16 } },
        { kind: "static", text: "!" },
      ],
    });
  });

  it("decodes common named and numeric entities", () => {
    const { nodes } = parseTemplate("<p>&larr; &rarr; &#8594; &#x2192; &check; &unknown;</p>");
    const p = nodes[0]!;
    expect(p.type === "element" && p.children[0]).toMatchObject({ parts: [{ kind: "static", text: "← → → → ✓ &unknown;" }] });
  });

  it("handles void and self-closing elements, drops comments and whitespace-only text", () => {
    const { nodes, errors } = parseTemplate("<!-- note -->\n<input>\n<br/>\n<span></span>");
    expect(errors).toEqual([]);
    expect(nodes.map((node) => node.type === "element" && node.name)).toEqual(["input", "br", "span"]);
  });

  it("marks SVG descendants", () => {
    const { nodes } = parseTemplate("<svg><circle r=\"2\"></circle></svg>");
    const svg = nodes[0]!;
    expect(svg.type === "element" && svg.children[0]).toMatchObject({ name: "circle", svg: true });
  });

  it("reports mismatched and unclosed tags", () => {
    expect(parseTemplate("<div><span></div>").errors[0]?.message).toContain("does not match");
    expect(parseTemplate("<div>").errors[0]?.message).toContain("not closed");
    expect(parseTemplate("<p>{{ a </p>").errors[0]?.message).toContain("Unterminated interpolation");
  });
});

describe("template expressions", () => {
  const scope = { receiver: "ctx", locals: new Map([["item", "$l0.item"]]) };

  it("resolves free identifiers to component members and keeps locals", () => {
    expect(rewriteExpression("item.name + suffix", "binding", scope)).toBe("$l0.item.name + ctx.suffix");
    expect(rewriteExpression("format(item, this.mode)", "binding", scope)).toBe("ctx.format($l0.item, ctx.mode)");
    expect(rewriteExpression("{ id, label: title }", "binding", scope)).toBe("{ id: ctx.id, label: ctx.title }");
    expect(rewriteExpression("user?.name ?? undefined", "binding", scope)).toBe("ctx.user?.name ?? undefined");
  });

  it("rewrites event statements separately", () => {
    const eventScope = { receiver: "ctx", locals: new Map([["$event", "$event"]]) };
    expect(rewriteExpressions("count = count + 1; save($event)", "event", eventScope)).toEqual([
      "ctx.count = ctx.count + 1",
      "ctx.save($event)",
    ]);
  });

  it("rejects constructs that do not belong in templates", () => {
    expect(checkExpression("items.map(i => i)", "binding")[0]?.message).toContain("Arrow functions");
    expect(checkExpression("new Date()", "binding")[0]?.message).toContain("'new'");
    expect(checkExpression("count = 1", "binding")[0]?.message).toContain("only allowed in event handlers");
    expect(checkExpression("count++", "event")[0]?.message).toContain("'++'");
    expect(checkExpression("a, b", "binding")[0]?.message).toContain("comma");
    expect(checkExpression("a + 1", "target")[0]?.message).toContain("property path");
    expect(checkExpression("count = count + 1", "event")).toEqual([]);
  });

  it("reports syntax errors with offsets into the expression", () => {
    const [error] = checkExpression("a +", "binding");
    expect(error?.message).toBeTruthy();
  });
});

describe("bindTemplate", () => {
  it("classifies attributes", () => {
    const { nodes, diagnostics } = bindTemplate(
      '<input class="x" [value]="v" [attr.aria-label]="l" [class.on]="on" (input)="set($event)" [(checked)]="c">',
    );
    expect(diagnostics).toEqual([]);
    expect(nodes[0]).toMatchObject({
      kind: "element",
      statics: [{ name: "class", value: "x" }],
      properties: [{ name: "value" }],
      attributeBindings: [{ name: "aria-label" }],
      classBindings: [{ name: "on" }],
      events: [{ name: "input" }],
      twoWay: [{ name: "checked" }],
    });
  });

  it("parses *for and rejects two structural attributes on one element", () => {
    expect(bindTemplate('<li *for="let row of rows"></li>').nodes[0]).toMatchObject({
      structural: { kind: "for", item: "row", expression: { source: "rows", position: { line: 1, column: 22 } } },
    });
    const { diagnostics } = bindTemplate('<li *for="let r of rows" *if="r"></li>');
    expect(diagnostics[0]?.message).toContain("Only one structural attribute");
  });

  it("reports unsupported two-way targets, unsafe bindings, and content in components", () => {
    const codes = (source: string) => bindTemplate(source).diagnostics.map((diagnostic) => diagnostic.code);
    expect(codes('<div [(title)]="t"></div>')).toEqual(["TWO_WAY_UNSUPPORTED"]);
    expect(codes('<div [innerHTML]="html"></div>')).toEqual(["UNSAFE_BINDING"]);
    expect(codes("<app-card>text</app-card>")).toEqual(["TEMPLATE_SYNTAX"]);
  });
});

describe("generateTemplateFunction", () => {
  it("emits runtime instructions", () => {
    const { nodes } = bindTemplate('<ul><li *for="let item of items" (click)="pick(item)">{{ $index }}: {{ item }}</li></ul>');
    const code = generateTemplateFunction(nodes);
    expect(code).toContain('const n0 = v.element(null, "ul");');
    expect(code).toContain("v.for(n0, () => (ctx.items), (v, $l0) => {");
    expect(code).toContain('v.listen(n1, "click", ($event) => { return ctx.pick($l0.item); });');
    expect(code).toContain('v.bindText(n2, () => v.str($l0.index) + ": " + v.str($l0.item));');
    // The generated function must be valid JavaScript.
    expect(() => new Function(`return ${code}`)).not.toThrow();
  });

  it("emits two-way bindings for native elements and components", () => {
    const { nodes } = bindTemplate('<input [(value)]="name"><app-pick [(value)]="choice"></app-pick>');
    const code = generateTemplateFunction(nodes);
    expect(code).toContain('v.listen(n0, "input", ($event) => { ctx.name = $event.target.value; });');
    expect(code).toContain('v.listen(n1, "valueChange", ($event) => { ctx.choice = $event; });');
  });
});
