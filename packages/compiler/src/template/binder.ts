import type { DiagnosticCode } from "@midasjs/core/internal";
import type { Position, TemplateAttribute, TemplateElement, TemplateNode, TextPart } from "./ast.js";
import { checkExpression, type ExpressionMode } from "./expression.js";
import { offsetPosition, parseTemplate } from "./parser.js";

/** An expression that passed template validation. */
export interface BoundExpression {
  readonly source: string;
  readonly position: Position;
}

export interface NamedBinding {
  readonly name: string;
  readonly expression: BoundExpression;
  readonly position: Position;
}

export interface StaticAttribute {
  readonly name: string;
  readonly value: string;
  readonly position: Position;
}

export type Structural =
  | { readonly kind: "if"; readonly expression: BoundExpression }
  | { readonly kind: "for"; readonly item: string; readonly expression: BoundExpression };

/**
 * - `element`: a native element.
 * - `component`: a hyphenated element naming a Component selector.
 * - `behavior`: `<behavior [use]="...">`, placing a Behavior's view.
 * - `partial`: `<partial-name ...>`, placing a Partial View.
 * - `outlet`: `<router-outlet>`, where routed Components render.
 */
export type ElementRole = "element" | "component" | "behavior" | "partial" | "outlet";

export interface BoundElement {
  readonly kind: "element";
  readonly tag: string;
  readonly svg: boolean;
  readonly role: ElementRole;
  /** `role === "component"`. */
  readonly isComponent: boolean;
  /** For `role === "partial"`: the partial name (`partial-user-card` -> `user-card`). */
  readonly partialName: string | null;
  readonly position: Position;
  readonly statics: readonly StaticAttribute[];
  readonly properties: readonly NamedBinding[];
  readonly attributeBindings: readonly NamedBinding[];
  readonly classBindings: readonly NamedBinding[];
  readonly events: readonly NamedBinding[];
  readonly twoWay: readonly NamedBinding[];
  readonly structural: Structural | null;
  /** `link="/path"` or `[link]="expr"` on a native element (static values become string literals). */
  readonly link: NamedBinding | null;
  /** `island` on a component element: mounted in the browser on statically rendered pages. */
  readonly island: boolean;
  /** `[field]="expr"` on `<input>`, `<textarea>`, or `<select>`: connects the control to a Field. */
  readonly field: NamedBinding | null;
  readonly children: readonly BoundNode[];
}

export interface BoundText {
  readonly kind: "text";
  readonly parts: readonly TextPart[];
  readonly position: Position;
}

export type BoundNode = BoundElement | BoundText;

export interface TemplateDiagnostic {
  readonly code: DiagnosticCode;
  readonly message: string;
  readonly position: Position;
}

export interface BoundTemplate {
  readonly nodes: readonly BoundNode[];
  readonly diagnostics: readonly TemplateDiagnostic[];
}

/** Native elements and properties that support `[(prop)]`, with the event that carries changes. */
export const NATIVE_TWO_WAY: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  input: { value: "input", checked: "change" },
  textarea: { value: "input" },
  select: { value: "change" },
};

/** Native elements that accept `[field]`. */
export const FIELD_ELEMENTS = new Set(["input", "textarea", "select"]);

const UNSAFE_PROPERTIES = new Set(["innerHTML", "outerHTML", "srcdoc"]);
const FOR_PATTERN = /^\s*let\s+([A-Za-z_$][\w$]*)\s+of\s+([\s\S]+)$/;
const RESERVED_LOCALS = new Set(["$event", "$index", "this", "undefined"]);

/** An element a Behavior view may not contain, and why. */
export interface BehaviorViewViolation {
  readonly element: BoundElement;
  readonly message: string;
}

/**
 * Behavior views are an interaction's own markup: native elements and Partial
 * Views only. Components (including islands), other Behaviors, and router
 * outlets belong to Components, so a Behavior cannot grow into a composite
 * "mini-component".
 */
export function behaviorViewViolations(nodes: readonly BoundNode[]): BehaviorViewViolation[] {
  const violations: BehaviorViewViolation[] = [];
  const visit = (node: BoundNode) => {
    if (node.kind !== "element") {
      return;
    }
    if (node.role === "component") {
      violations.push({
        element: node,
        message: `A Behavior view cannot place the component <${node.tag}>. Behavior views contain native elements and Partial Views; if this needs child Components, make it a Component.`,
      });
    } else if (node.role === "behavior" || node.role === "outlet") {
      violations.push({
        element: node,
        message: `A Behavior view cannot contain <${node.tag}>; ${node.role === "outlet" ? "routing belongs to Components" : "Behaviors are owned by Components, not by other Behaviors"}.`,
      });
    }
    node.children.forEach(visit);
  };
  nodes.forEach(visit);
  return violations;
}

/** Parses and validates a view, classifying every attribute into a binding kind. */
export function bindTemplate(source: string): BoundTemplate {
  const parsed = parseTemplate(source);
  const diagnostics: TemplateDiagnostic[] = parsed.errors.map((error) => ({
    code: "TEMPLATE_SYNTAX",
    message: error.message,
    position: error.position,
  }));
  const binder = new Binder(diagnostics);
  const nodes = binder.bindNodes(parsed.nodes);
  return { nodes, diagnostics };
}

class Binder {
  constructor(private readonly diagnostics: TemplateDiagnostic[]) {}

  bindNodes(nodes: readonly TemplateNode[]): BoundNode[] {
    return nodes.map((node) => (node.type === "text" ? this.bindText(node.parts, node.position) : this.bindElement(node)));
  }

  private bindText(parts: readonly TextPart[], position: Position): BoundText {
    // Invalid interpolations are reported and dropped so later stages only see valid expressions.
    const valid = parts.filter((part) => part.kind === "static" || this.expression(part.source, part.position, "binding"));
    return { kind: "text", parts: valid, position };
  }

  private bindElement(element: TemplateElement): BoundElement {
    const tag = element.name;
    const role: ElementRole = element.svg
      ? "element"
      : tag === "behavior"
        ? "behavior"
        : tag === "router-outlet"
          ? "outlet"
        : tag.startsWith("partial-")
          ? "partial"
          : tag.includes("-")
            ? "component"
            : "element";
    const isComponent = role === "component";
    const statics: StaticAttribute[] = [];
    const properties: NamedBinding[] = [];
    const attributeBindings: NamedBinding[] = [];
    const classBindings: NamedBinding[] = [];
    const events: NamedBinding[] = [];
    const twoWay: NamedBinding[] = [];
    let structural: Structural | null = null;

    let link: NamedBinding | null = null;
    let field: NamedBinding | null = null;
    let island = false;
    for (const attribute of element.attributes) {
      const { name } = attribute;
      if (name === "island" && !element.svg) {
        if (role !== "component") {
          this.error("ISLAND_NOT_COMPONENT", `'island' applies only to component elements, not <${tag}>.`, attribute.position);
        } else if (attribute.value !== null && attribute.value !== "") {
          this.error("TEMPLATE_SYNTAX", `'island' takes no value.`, attribute.position);
        }
        island = role === "component";
      } else if (role === "element" && (name === "link" || name === "[link]")) {
        link = name === "link"
          ? { name: "link", expression: { source: JSON.stringify(attribute.value ?? "/"), position: attribute.valuePosition ?? attribute.position }, position: attribute.position }
          : this.binding(attribute, "link", "binding");
      } else if (role === "element" && !element.svg && name === "[field]") {
        if (!FIELD_ELEMENTS.has(tag.toLowerCase())) {
          this.error("FIELD_UNSUPPORTED", `[field] applies to <input>, <textarea>, and <select>, not <${tag}>.`, attribute.position);
        } else {
          field = this.binding(attribute, "field", "binding");
        }
      } else if (name.startsWith("*")) {
        const next = this.structural(attribute);
        if (next && structural) {
          this.error("TEMPLATE_SYNTAX", `Only one structural attribute (*if, *for) is allowed per element.`, attribute.position);
        } else if (next) {
          structural = next;
        }
      } else if (name.startsWith("[(") && name.endsWith(")]")) {
        const binding = this.binding(attribute, name.slice(2, -2), "target");
        if (binding && this.checkTwoWay(tag, isComponent, binding)) {
          twoWay.push(binding);
        }
      } else if (name.startsWith("[attr.") && name.endsWith("]")) {
        this.push(attributeBindings, this.binding(attribute, name.slice(6, -1), "binding"));
      } else if (name.startsWith("[class.") && name.endsWith("]")) {
        this.push(classBindings, this.binding(attribute, name.slice(7, -1), "binding"));
      } else if (name.startsWith("[") && name.endsWith("]")) {
        const binding = this.binding(attribute, name.slice(1, -1), "binding");
        if (binding && role === "element" && (UNSAFE_PROPERTIES.has(binding.name) || /^on/i.test(binding.name))) {
          this.error("UNSAFE_BINDING", `Binding to '${binding.name}' is not allowed.`, attribute.position);
        } else {
          this.push(properties, binding);
        }
      } else if (name.startsWith("(") && name.endsWith(")")) {
        this.push(events, this.binding(attribute, name.slice(1, -1), "event"));
      } else if (/^[[(#@]/.test(name)) {
        this.error("TEMPLATE_SYNTAX", `Unsupported attribute syntax '${name}'.`, attribute.position);
      } else {
        statics.push({ name, value: attribute.value ?? "", position: attribute.position });
      }
    }

    if (field && twoWay.length) {
      this.error("TEMPLATE_SYNTAX", `<${tag}> cannot have both [field] and [(${twoWay[0]!.name})]; [field] already keeps the value in sync.`, twoWay[0]!.position);
    }
    if (island && (events.length || twoWay.length)) {
      this.error(
        "ISLAND_BINDING",
        `Island <${tag}> cannot have output or two-way bindings: on a static page nothing can receive them. Pass data with inputs only.`,
        (events[0] ?? twoWay[0])!.position,
      );
    }
    if (role === "outlet" && (statics.length || properties.length || attributeBindings.length || classBindings.length || events.length || twoWay.length)) {
      this.error("TEMPLATE_SYNTAX", "<router-outlet> takes no attributes (only *if).", element.position);
    }
    if (role !== "element" && element.children.length > 0) {
      const what = role === "component" ? "component element" : role === "behavior" ? "<behavior>" : role === "outlet" ? "<router-outlet>" : "partial element";
      this.error("TEMPLATE_SYNTAX", `Content inside ${what} <${tag}> is not supported.`, element.position);
    }
    if (role === "behavior") {
      const use = properties.find((binding) => binding.name === "use");
      const extra = statics.length + properties.length - (use ? 1 : 0) + attributeBindings.length + classBindings.length + events.length + twoWay.length;
      if (!use) {
        this.error("TEMPLATE_SYNTAX", `<behavior> requires a [use] binding, e.g. <behavior [use]="toolbar">.`, element.position);
      } else if (extra > 0) {
        this.error("TEMPLATE_SYNTAX", `<behavior> only accepts [use] (and *if/*for).`, element.position);
      }
    }
    if (role === "partial" && (attributeBindings.length || classBindings.length || events.length || twoWay.length)) {
      this.error("TEMPLATE_SYNTAX", `Partial elements accept only [input] bindings, static attributes, and *if/*for.`, element.position);
    }

    return {
      kind: "element",
      tag,
      svg: element.svg,
      role,
      isComponent,
      partialName: role === "partial" ? tag.slice("partial-".length) : null,
      position: element.position,
      statics,
      properties,
      attributeBindings,
      classBindings,
      events,
      twoWay,
      structural,
      link,
      island,
      field,
      children: this.bindNodes(element.children),
    };
  }

  private structural(attribute: TemplateAttribute): Structural | null {
    const value = this.requireValue(attribute);
    if (value === null) {
      return null;
    }
    const position = attribute.valuePosition!;
    if (attribute.name === "*if") {
      return this.expression(value, position, "binding") ? { kind: "if", expression: { source: value, position } } : null;
    }
    if (attribute.name === "*for") {
      const match = FOR_PATTERN.exec(value);
      if (!match) {
        this.error("TEMPLATE_SYNTAX", `*for must have the form "let item of items".`, position);
        return null;
      }
      const item = match[1]!;
      const source = match[2]!;
      if (RESERVED_LOCALS.has(item)) {
        this.error("TEMPLATE_SYNTAX", `'${item}' cannot be used as a loop variable name.`, position);
        return null;
      }
      const expressionPosition = offsetPosition(position, value, value.length - source.length);
      return this.expression(source, expressionPosition, "binding")
        ? { kind: "for", item, expression: { source, position: expressionPosition } }
        : null;
    }
    this.error("TEMPLATE_SYNTAX", `Unknown structural attribute '${attribute.name}'. Use *if or *for.`, attribute.position);
    return null;
  }

  private binding(attribute: TemplateAttribute, name: string, mode: ExpressionMode): NamedBinding | null {
    if (name === "") {
      this.error("TEMPLATE_SYNTAX", `Binding '${attribute.name}' has no target name.`, attribute.position);
      return null;
    }
    const value = this.requireValue(attribute);
    if (value === null || !this.expression(value, attribute.valuePosition!, mode)) {
      return null;
    }
    return { name, expression: { source: value, position: attribute.valuePosition! }, position: attribute.position };
  }

  private checkTwoWay(tag: string, isComponent: boolean, binding: NamedBinding): boolean {
    if (isComponent || NATIVE_TWO_WAY[tag.toLowerCase()]?.[binding.name]) {
      return true;
    }
    this.error(
      "TWO_WAY_UNSUPPORTED",
      `[(${binding.name})] is not supported on <${tag}>. Supported: input value/checked, textarea value, select value, and component inputs.`,
      binding.position,
    );
    return false;
  }

  private requireValue(attribute: TemplateAttribute): string | null {
    if (attribute.value === null || attribute.value.trim() === "") {
      this.error("TEMPLATE_SYNTAX", `'${attribute.name}' requires a value.`, attribute.position);
      return null;
    }
    return attribute.value;
  }

  private expression(source: string, position: Position, mode: ExpressionMode): boolean {
    const errors = checkExpression(source, mode);
    for (const error of errors) {
      this.error("TEMPLATE_EXPRESSION", error.message, offsetPosition(position, source, error.offset));
    }
    return errors.length === 0;
  }

  private push(list: NamedBinding[], binding: NamedBinding | null): void {
    if (binding) {
      list.push(binding);
    }
  }

  private error(code: DiagnosticCode, message: string, position: Position): void {
    this.diagnostics.push({ code, message, position });
  }
}
