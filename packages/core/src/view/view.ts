import { resolveView } from "../compiled.js";
import { MidasError } from "../errors.js";
import { EventEmitter } from "../event-emitter.js";
import { Field } from "../forms.js";
import { componentMetadata, kindOf, pipeMetadata } from "../metadata.js";
import { BUILT_IN_PIPES, type PipeTransform } from "../pipes/built-in.js";
import type { ModuleRecord } from "../module-graph.js";
import type { Activation } from "../routing/navigation.js";
import type { Type } from "../types.js";
import { ComponentHost, componentHostOf } from "./component-host.js";

const UNSET: unique symbol = Symbol("unset");
const SVG_NAMESPACE = "http://www.w3.org/2000/svg";

/** Behavior instances currently placed in a view; each may be placed once at a time. */
const attachedBehaviors = new WeakSet<object>();

/** Loop-local values available inside a `*for` block. */
export interface ForLocals {
  item: unknown;
  index: number;
}

interface PipeSlot {
  readonly instance: PipeTransform;
  readonly pure: boolean;
  value: unknown;
  args: readonly unknown[];
  result: unknown;
}

interface Container {
  check(): void;
  destroy(): void;
}

/**
 * A rendered template: DOM nodes plus the bindings that keep them current.
 *
 * Compiled templates call the instruction methods below during creation. On
 * each check, bindings compare against their last value (dirty checking) and
 * write to the DOM only when the value changed.
 *
 * The instruction methods are the contract between `@midasjs/compiler` output and
 * the runtime. Application code does not call them directly.
 */
export class View {
  readonly rootNodes: Node[] = [];
  private readonly updates: Array<() => void> = [];
  /** `[field]` updates: after containers, so `<option>`s from `*for` exist before a `<select>` is written. */
  private readonly fieldUpdates: Array<() => void> = [];
  private readonly containers: Container[] = [];
  private readonly children: ComponentHost[] = [];
  private readonly cleanups: Array<() => void> = [];
  private readonly pipes = new Map<number, PipeSlot>();
  private destroyed = false;

  /**
   * @param owner The Component whose injector and lifecycle this view belongs to.
   * @param scope The module whose scope resolves child elements: the owner's module,
   *   or the declaring module of a Behavior or Partial View.
   * @param styleScope The scope id of the styles that apply to this view's elements, if any.
   */
  constructor(
    private readonly owner: ComponentHost,
    private readonly scope: ModuleRecord = owner.module,
    private readonly styleScope: string | null = null,
  ) {
    this.contentAttribute = styleScope ? `m-${styleScope}` : null;
  }

  /** Attribute marking elements of this view for its scoped styles. */
  private readonly contentAttribute: string | null;

  private scoped<E extends Element>(element: E): E {
    if (this.contentAttribute) {
      element.setAttribute(this.contentAttribute, "");
    }
    return element;
  }

  private get document(): Document {
    return this.owner.hostElement.ownerDocument;
  }

  // ---- creation instructions -------------------------------------------

  element(parent: Element | null, tag: string, svg?: 1): Element {
    const element = this.scoped(svg ? this.document.createElementNS(SVG_NAMESPACE, tag) : this.document.createElement(tag));
    this.append(parent, element);
    return element;
  }

  text(parent: Element | null, value: string): Text {
    const node = this.document.createTextNode(value);
    this.append(parent, node);
    return node;
  }

  attr(element: Element, name: string, value: string): void {
    element.setAttribute(name, value);
  }

  bindText(node: Text, read: () => string): void {
    this.bind(read, (value) => {
      node.data = value;
    });
  }

  bindProp(element: Element, name: string, read: () => unknown): void {
    if (name === "value" && isChoice(element)) {
      // `<option [value]>` and radio `[value]` keep the typed value for `[field]`.
      this.bind(read, (value) => {
        choiceValues.set(element, value);
        (element as HTMLInputElement).value = value === null || value === undefined ? "" : String(value);
      });
      return;
    }
    this.bind(read, (value) => {
      (element as unknown as Record<string, unknown>)[name] = value;
    });
  }

  /**
   * `[field]="..."` on `<input>`, `<textarea>`, or `<select>`: shows the Field's
   * value, writes user input back (converted to the field's type), marks the
   * Field touched on blur, and reflects `disabled` and `aria-invalid`.
   */
  bindField(element: Element, read: () => unknown): void {
    const control = element as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
    let field: Field<unknown> | null = null;
    let shown: unknown = undefined;
    let first = true;
    const runtime = this.owner.runtime;
    const kind = controlKind(control);
    const update = () => {
      if (!field) {
        return;
      }
      const value = readControl(control, kind);
      shown = value;
      field.value = value;
    };
    const onInput = () => runtime.run(update);
    const onBlur = () => runtime.run(() => field?.markTouched());
    const event = kind === "text" ? "input" : "change";
    control.addEventListener(event, onInput);
    control.addEventListener("blur", onBlur);
    this.cleanups.push(() => {
      control.removeEventListener(event, onInput);
      control.removeEventListener("blur", onBlur);
    });
    this.fieldUpdates.push(() => {
      const next = read();
      if (!(next instanceof Field)) {
        throw new MidasError("FIELD_BINDING_NOT_FIELD", `[field] on <${control.tagName.toLowerCase()}> in the view of '${this.owner.type.name}' must be a Field.`, {
          component: this.owner.type.name,
          received: next === null ? "null" : typeof next,
        });
      }
      if (next !== field) {
        field = next;
        first = true;
      }
      // Choices compare against the DOM: their options can change while the value stays the same.
      const stale =
        kind === "radio"
          ? (control as HTMLInputElement).checked !== Object.is(choiceValue(control as HTMLInputElement), field.value)
          : kind === "select" || kind === "select-multiple"
            ? !sameValue(readControl(control, kind), field.value)
            : !Object.is(field.value, shown);
      if (first || stale) {
        first = false;
        shown = field.value;
        writeControl(control, kind, field.value);
      }
      if (control.disabled !== field.disabled) {
        control.disabled = field.disabled;
      }
      const invalid = field.touched && field.invalid;
      if (invalid !== (control.getAttribute("aria-invalid") === "true")) {
        if (invalid) {
          control.setAttribute("aria-invalid", "true");
        } else {
          control.removeAttribute("aria-invalid");
        }
      }
    });
  }

  bindAttr(element: Element, name: string, read: () => unknown): void {
    this.bind(read, (value) => {
      if (value === null || value === undefined || value === false) {
        element.removeAttribute(name);
      } else {
        element.setAttribute(name, value === true ? "" : String(value));
      }
    });
  }

  bindClass(element: Element, name: string, read: () => unknown): void {
    this.bind(read, (value) => {
      element.classList.toggle(name, Boolean(value));
    });
  }

  /**
   * Listens for a Component output when `element` hosts a Component declaring
   * that output; otherwise listens for a DOM event.
   */
  listen(element: Element, name: string, handler: (event: unknown) => unknown): void {
    const runtime = this.owner.runtime;
    const dispatch = (event: unknown) => runtime.run(() => handler(event));
    const child = componentHostOf(element);
    if (child?.hasOutput(name)) {
      const emitter = (child.instance as Record<string, unknown>)[name];
      if (!(emitter instanceof EventEmitter)) {
        throw new MidasError(
          "OUTPUT_NOT_EMITTER",
          `Output '${name}' of '${child.type.name}' is not an EventEmitter.`,
          { component: child.type.name, output: name },
        );
      }
      this.cleanups.push(emitter.subscribe(dispatch));
      return;
    }
    element.addEventListener(name, dispatch);
    this.cleanups.push(() => element.removeEventListener(name, dispatch));
  }

  /** Creates a child Component host element resolved from the owning module's scope. */
  component(parent: Element | null, selector: string): Element {
    const type = this.scope.scope.get(selector);
    if (!type) {
      throw new MidasError(
        "UNKNOWN_ELEMENT",
        `'<${selector}>' in the view of '${this.owner.type.name}' is not a component visible to module '${this.scope.type.name}'.`,
        { selector, component: this.owner.type.name, module: this.scope.type.name },
      );
    }
    if (componentMetadata(type).page) {
      throw new MidasError(
        "PAGE_USED_AS_ELEMENT",
        `'<${selector}>' in the view of '${this.owner.type.name}' places Page '${type.name}'. Pages are navigation destinations; route to them instead.`,
        { selector, component: this.owner.type.name, page: type.name },
      );
    }
    const host = this.scoped(this.document.createElement(selector));
    this.children.push(new ComponentHost(this.owner.runtime, type, host, this.owner.injector, { parent: this.owner }));
    this.append(parent, host);
    return host;
  }

  /** `<x-y island>`: the Component is an island of a statically rendered page. */
  island(host: Element): void {
    componentHostOf(host)?.markIsland();
  }

  bindInput(host: Element, name: string, read: () => unknown): void {
    const child = this.requireInput(host, name);
    this.bind(read, (value) => child.setInput(name, value));
  }

  /** A static attribute on a component element: sets the input if declared, else the attribute. */
  staticInput(host: Element, name: string, value: string): void {
    const child = componentHostOf(host);
    if (child?.hasInput(name)) {
      child.setInput(name, value);
    } else {
      host.setAttribute(name, value);
    }
  }

  if(parent: Element | null, condition: () => unknown, block: (view: View) => void): void {
    const anchor = this.document.createComment("if");
    this.append(parent, anchor);
    let embedded: View | null = null;
    this.updates.push(() => {
      const show = Boolean(condition());
      if (show && !embedded) {
        embedded = new View(this.owner, this.scope, this.styleScope);
        block(embedded);
        insertBefore(anchor, embedded.rootNodes);
      } else if (!show && embedded) {
        embedded.destroy();
        embedded = null;
      }
    });
    this.containers.push({
      check: () => embedded?.check(),
      destroy: () => embedded?.destroy(),
    });
  }

  for(parent: Element | null, items: () => unknown, block: (view: View, locals: ForLocals) => void): void {
    const anchor = this.document.createComment("for");
    this.append(parent, anchor);
    interface Entry {
      readonly view: View;
      readonly locals: ForLocals;
    }
    let entries: Entry[] = [];

    this.updates.push(() => {
      const list = toList(items());
      const reusable = new Map<unknown, Entry[]>();
      for (const entry of entries) {
        const queue = reusable.get(entry.locals.item);
        if (queue) {
          queue.push(entry);
        } else {
          reusable.set(entry.locals.item, [entry]);
        }
      }

      const next = list.map((item, index): Entry => {
        const reused = reusable.get(item)?.shift();
        if (reused) {
          reused.locals.index = index;
          return reused;
        }
        const locals: ForLocals = { item, index };
        const view = new View(this.owner, this.scope, this.styleScope);
        block(view, locals);
        return { view, locals };
      });

      for (const queue of reusable.values()) {
        for (const entry of queue) {
          entry.view.destroy();
        }
      }

      // Place views in order, walking backwards and moving only misplaced nodes
      // so that unchanged rows keep focus and selection.
      let reference: Node = anchor;
      for (let i = next.length - 1; i >= 0; i--) {
        const nodes = next[i]!.view.rootNodes;
        if (nodes.at(-1)?.nextSibling !== reference) {
          insertBefore(reference, nodes);
        }
        reference = nodes[0] ?? reference;
      }
      entries = next;
    });
    this.containers.push({
      check: () => entries.forEach((entry) => entry.view.check()),
      destroy: () => entries.forEach((entry) => entry.view.destroy()),
    });
  }

  /** `<behavior [use]="expr">`: inserts the Behavior's view at this point. */
  behavior(parent: Element | null, read: () => unknown): void {
    const anchor = this.document.createComment("behavior");
    this.append(parent, anchor);
    let current: object | null = null;
    let embedded: View | null = null;
    const detach = () => {
      embedded?.destroy();
      embedded = null;
      if (current) {
        attachedBehaviors.delete(current);
      }
      current = null;
    };
    this.updates.push(() => {
      const next = (read() ?? null) as object | null;
      if (next === current) {
        return;
      }
      detach();
      if (!next) {
        return;
      }
      const type = next.constructor as Type;
      if (kindOf(type) !== "behavior") {
        throw new MidasError("NOT_A_BEHAVIOR", `<behavior [use]> in '${this.owner.type.name}' received a value that is not a Behavior.`, {
          component: this.owner.type.name,
          received: type?.name ?? typeof next,
        });
      }
      if (attachedBehaviors.has(next)) {
        throw new MidasError("BEHAVIOR_ALREADY_ATTACHED", `Behavior '${type.name}' is already placed in a view.`, { behavior: type.name });
      }
      const resolved = resolveView(type);
      const template = resolved?.template;
      if (!template) {
        throw new MidasError("BEHAVIOR_HAS_NO_VIEW", `Behavior '${type.name}' has no view to place.`, { behavior: type.name });
      }
      current = next;
      attachedBehaviors.add(next);
      embedded = new View(this.owner, this.owner.runtime.graph.moduleOf(type), resolved!.styleScope);
      template(embedded, next);
      insertBefore(anchor, embedded.rootNodes);
    });
    this.containers.push({ check: () => embedded?.check(), destroy: detach });
  }

  /** `<partial-name [input]="expr">`: inserts a Partial View at this point. */
  partial(parent: Element | null, name: string, read: () => Readonly<Record<string, unknown>>): void {
    const record = this.scope.partialScope.get(name);
    if (!record) {
      throw new MidasError(
        "UNKNOWN_PARTIAL",
        `'<partial-${name}>' in the view of '${this.owner.type.name}' is not a partial visible to module '${this.scope.type.name}'.`,
        { partial: name, component: this.owner.type.name, module: this.scope.type.name },
      );
    }
    const anchor = this.document.createComment(`partial-${name}`);
    this.append(parent, anchor);
    const inputs: Record<string, unknown> = {};
    const defaults = record.partial.defaults?.() ?? {};
    const embedded = new View(this.owner, record.module, this.styleScope);
    record.partial.template(embedded, inputs);
    let inserted = false;
    this.updates.push(() => {
      const values = read();
      for (const key of Object.keys(values)) {
        if (!record.partial.inputs.includes(key)) {
          throw new MidasError("INPUT_NOT_DECLARED", `'${key}' is not an input of partial '${name}'.`, { input: key, partial: name });
        }
      }
      for (const input of record.partial.inputs) {
        inputs[input] = values[input] !== undefined ? values[input] : defaults[input];
      }
      if (!inserted) {
        inserted = true;
        insertBefore(anchor, embedded.rootNodes);
      }
    });
    this.containers.push({ check: () => embedded.check(), destroy: () => embedded.destroy() });
  }

  /** `<router-outlet>`: renders the routed Component for this outlet's depth. */
  outlet(parent: Element | null): void {
    const runtime = this.owner.runtime;
    const depth = this.owner.outletDepth();
    const anchor = this.document.createComment("router-outlet");
    this.append(parent, anchor);
    let current: { readonly activation: Activation; readonly host: ComponentHost } | null = null;
    const clear = () => {
      if (current) {
        current.host.destroy();
        current.host.hostElement.remove();
        current = null;
      }
    };
    this.updates.push(() => {
      const activation = runtime.navigation.activationAt(depth);
      if (activation === current?.activation) {
        return;
      }
      clear();
      if (!activation) {
        return;
      }
      const element = this.scoped(this.document.createElement(componentMetadata(activation.component).selector));
      const host = new ComponentHost(runtime, activation.component, element, this.owner.injector, { parent: this.owner, routeDepth: depth });
      for (const [name, value] of Object.entries(activation.params)) {
        if (host.hasInput(name)) {
          host.setInput(name, value);
        }
      }
      insertBefore(anchor, [element]);
      current = { activation, host };
    });
    this.containers.push({ check: () => current?.host.check(), destroy: clear });
  }

  /** `link="/x"` / `[link]="expr"`: sets `href` on anchors and navigates on plain left clicks. */
  bindLink(element: Element, read: () => unknown): void {
    const runtime = this.owner.runtime;
    let target = "/";
    this.bind(read, (value) => {
      target = value === null || value === undefined ? "/" : String(value);
      if (element.localName === "a") {
        element.setAttribute("href", runtime.navigation.href(target));
      }
    });
    const onClick = (event: Event) => {
      const mouse = event as MouseEvent;
      if (!runtime.navigation.started || mouse.defaultPrevented || mouse.button !== 0 || mouse.metaKey || mouse.ctrlKey || mouse.shiftKey || mouse.altKey) {
        return;
      }
      const frame = element.getAttribute("target");
      if (frame && frame !== "_self") {
        return;
      }
      event.preventDefault();
      runtime.run(() => runtime.navigation.navigate(target));
    };
    element.addEventListener("click", onClick);
    this.cleanups.push(() => element.removeEventListener("click", onClick));
  }

  /**
   * `value | name(args)`: calls the Pipe's `transform`. Each use site has its
   * own Pipe instance (created with the owning Component's injector). Pure
   * pipes reuse their last result while the value and arguments are unchanged.
   */
  pipe(slot: number, name: string, value: unknown, ...args: unknown[]): unknown {
    let entry = this.pipes.get(slot);
    if (!entry) {
      const type = this.scope.pipeScope.get(name) ?? (BUILT_IN_PIPES.get(name) as Type | undefined);
      if (!type) {
        throw new MidasError(
          "UNKNOWN_PIPE",
          `Pipe '${name}' in the view of '${this.owner.type.name}' is not a built-in pipe or a pipe visible to module '${this.scope.type.name}'.`,
          { pipe: name, component: this.owner.type.name, module: this.scope.type.name },
        );
      }
      entry = {
        instance: this.owner.injector.instantiate(type, `pipe:${name}`) as PipeTransform,
        pure: pipeMetadata(type).pure,
        value: UNSET,
        args: [],
        result: undefined,
      };
      this.pipes.set(slot, entry);
    }
    const unchanged =
      entry.value !== UNSET &&
      Object.is(entry.value, value) &&
      entry.args.length === args.length &&
      entry.args.every((arg, index) => Object.is(arg, args[index]));
    if (entry.pure && unchanged) {
      return entry.result;
    }
    entry.value = value;
    entry.args = args;
    entry.result = entry.instance.transform(value, ...args);
    return entry.result;
  }

  /** Interpolation formatting: `null` and `undefined` render as empty text. */
  str(value: unknown): string {
    return value === null || value === undefined ? "" : String(value);
  }

  // ---- checking and teardown -------------------------------------------

  check(): void {
    for (const update of this.updates) {
      update();
    }
    for (const container of this.containers) {
      container.check();
    }
    for (const update of this.fieldUpdates) {
      update();
    }
    for (const child of this.children) {
      child.check();
    }
  }

  destroy(): void {
    if (this.destroyed) {
      return;
    }
    this.destroyed = true;
    for (const container of this.containers) {
      container.destroy();
    }
    for (const child of this.children) {
      child.destroy();
    }
    for (const cleanup of this.cleanups) {
      cleanup();
    }
    for (const node of this.rootNodes) {
      node.parentNode?.removeChild(node);
    }
  }

  private bind<T>(read: () => T, apply: (value: T) => void): void {
    let last: T | typeof UNSET = UNSET;
    this.updates.push(() => {
      const value = read();
      if (last === UNSET || !Object.is(value, last)) {
        last = value;
        apply(value);
      }
    });
  }

  private append(parent: Element | null, node: Node): void {
    if (parent) {
      parent.appendChild(node);
    } else {
      this.rootNodes.push(node);
    }
  }

  private requireInput(host: Element, name: string): ComponentHost {
    const child = componentHostOf(host);
    if (!child?.hasInput(name)) {
      throw new MidasError(
        "INPUT_NOT_DECLARED",
        `'${name}' is not an @Input() of '<${host.localName}>'.`,
        { input: name, selector: host.localName, component: child?.type.name ?? null },
      );
    }
    return child;
  }
}

function insertBefore(reference: Node, nodes: readonly Node[]): void {
  const parent = reference.parentNode;
  if (!parent) {
    throw new MidasError("VIEW_NOT_ATTACHED", "Cannot insert an embedded view before a detached anchor.");
  }
  for (const node of nodes) {
    parent.insertBefore(node, reference);
  }
}

function toList(value: unknown): readonly unknown[] {
  if (value === null || value === undefined) {
    return [];
  }
  if (Array.isArray(value)) {
    return value;
  }
  if (typeof (value as Iterable<unknown>)[Symbol.iterator] === "function") {
    return Array.from(value as Iterable<unknown>);
  }
  throw new MidasError("NOT_ITERABLE", "*for expression did not produce an iterable.", { value: typeof value });
}

// ---- [field] support ----------------------------------------------------

/** Typed values of `<option [value]>` and radio `[value]`, by element. */
const choiceValues = new WeakMap<Element, unknown>();

type ControlKind = "text" | "number" | "checkbox" | "radio" | "select" | "select-multiple";

function isChoice(element: Element): boolean {
  return element.tagName === "OPTION" || (element.tagName === "INPUT" && (element as HTMLInputElement).type === "radio");
}

function choiceValue(element: HTMLOptionElement | HTMLInputElement): unknown {
  return choiceValues.has(element) ? choiceValues.get(element) : element.value;
}

function controlKind(control: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement): ControlKind {
  if (control.tagName === "SELECT") {
    return (control as HTMLSelectElement).multiple ? "select-multiple" : "select";
  }
  if (control.tagName === "INPUT") {
    const type = (control as HTMLInputElement).type;
    if (type === "checkbox") return "checkbox";
    if (type === "radio") return "radio";
    if (type === "number" || type === "range") return "number";
  }
  return "text";
}

function readControl(control: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement, kind: ControlKind): unknown {
  switch (kind) {
    case "checkbox":
      return (control as HTMLInputElement).checked;
    case "number":
      return control.value === "" ? null : Number(control.value);
    case "radio":
      return choiceValue(control as HTMLInputElement);
    case "select": {
      const select = control as HTMLSelectElement;
      const option = select.selectedIndex < 0 ? undefined : select.options[select.selectedIndex];
      return option ? choiceValue(option) : null;
    }
    case "select-multiple":
      return [...(control as HTMLSelectElement).options].filter((option) => option.selected).map(choiceValue);
    default:
      return control.value;
  }
}

function writeControl(control: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement, kind: ControlKind, value: unknown): void {
  switch (kind) {
    case "checkbox":
      (control as HTMLInputElement).checked = value === true;
      return;
    case "radio":
      (control as HTMLInputElement).checked = Object.is(choiceValue(control as HTMLInputElement), value);
      return;
    case "select":
    case "select-multiple": {
      const selected = kind === "select-multiple" && Array.isArray(value) ? value : [value];
      for (const option of (control as HTMLSelectElement).options) {
        option.selected = selected.some((item) => Object.is(choiceValue(option), item));
      }
      return;
    }
    case "number":
      control.value = value === null || value === undefined || Number.isNaN(value) ? "" : String(value);
      return;
    default:
      control.value = value === null || value === undefined ? "" : String(value);
  }
}

function sameValue(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((item, index) => Object.is(item, b[index]));
  }
  return Object.is(a, b);
}
