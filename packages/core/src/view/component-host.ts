import { ChangeDetector } from "../change-detector.js";
import { compiledDefinition, resolveView } from "../compiled.js";
import { dependenciesOf, Injector } from "../di/injector.js";
import { MidasError } from "../errors.js";
import type { HasHead, HeadContributor, HeadDefinition } from "../head.js";
import { componentMetadata, type ComponentMetadata } from "../metadata.js";
import type { ModuleRecord } from "../module-graph.js";
import type { Checkable, Runtime } from "../runtime.js";
import { staticRenderState } from "../static-render.js";
import { entityId, type Type } from "../types.js";
import { View } from "./view.js";

/** A mounted root component. */
export interface ComponentRef<T extends object> {
  readonly instance: T;
  readonly hostElement: Element;
  destroy(): void;
}

const hosts = new WeakMap<Element, ComponentHost>();

/** The ComponentHost whose host element this is, if any. */
export function componentHostOf(element: Element): ComponentHost | undefined {
  return hosts.get(element);
}

/** Where a Component sits in the application. */
export interface Placement {
  /** The Component whose view contains this one. */
  readonly parent?: ComponentHost;
  /** For Components rendered by a `<router-outlet>`: that outlet's depth. */
  readonly routeDepth?: number;
  /** Mounted in the browser as an island of a static page. */
  readonly island?: boolean;
}

/**
 * Owns one Component instance: its injector, its view, and its lifecycle.
 * The view is created on the first check, after inputs are set and `onInit` runs.
 */
export class ComponentHost<T extends object = object> implements Checkable, HeadContributor {
  readonly instance: T;
  readonly injector: Injector;
  readonly metadata: ComponentMetadata;
  readonly module: ModuleRecord;
  /** Behaviors injected into this Component; disposed with it. */
  readonly behaviors: object[] = [];
  private view: View | null = null;
  /** Input values recorded on the host element while statically rendering an island. */
  private islandInputs: Record<string, unknown> | null = null;
  private initialized = false;
  private destroyed = false;
  /** Inputs changed since the last check, for `onChanges()`. */
  private changes: Record<string, { previous: unknown; current: unknown }> | null = null;

  /**
   * @param parentInjector The injector of the Component whose view contains
   *   this one, or `null` for a root Component.
   * @param placement Where the Component sits: its parent Component and, for
   *   Components rendered by a `<router-outlet>`, that outlet's depth.
   */
  constructor(
    readonly runtime: Runtime,
    readonly type: Type<T>,
    readonly hostElement: Element,
    parentInjector: Injector | null,
    readonly placement: Placement = {},
  ) {
    this.metadata = componentMetadata(type);
    this.module = runtime.graph.moduleOf(type);
    const id = entityId("component", type);
    if (!compiledDefinition(type)) {
      throw new MidasError(
        "COMPONENT_NOT_COMPILED",
        `Component '${type.name}' was not compiled. Ensure the Midas build plugin processes its source file.`,
        { component: type.name },
      );
    }
    this.injector = new Injector(
      new Set(this.metadata.services ?? []),
      new Map([[ChangeDetector, new ChangeDetector(runtime)]]),
      parentInjector,
      id,
      this.module.injector,
    );
    this.instance = this.injector.instantiate(type, id, (behavior) => this.createBehavior(behavior));
    hosts.set(hostElement, this);
    const contributesHead = !placement.island && (placement.routeDepth !== undefined || !placement.parent);
    if (contributesHead && typeof (this.instance as Partial<HasHead>).head === "function") {
      runtime.headContributors.add(this);
    }
  }

  get headDepth(): number {
    return this.placement.routeDepth ?? -1;
  }

  get document(): Document {
    return this.hostElement.ownerDocument;
  }

  readHead(): HeadDefinition {
    return (this.instance as unknown as HasHead).head() ?? {};
  }

  /**
   * Marks this Component as an island of a statically rendered page: the host
   * element is tagged, and input values are recorded on it as JSON so the
   * browser can mount the island with the same inputs. No effect outside
   * static rendering.
   */
  markIsland(): void {
    const state = staticRenderState();
    if (!state) {
      return;
    }
    state.islands.set(this.metadata.selector, { component: this.type, module: this.module.type });
    this.islandInputs = {};
    this.hostElement.setAttribute("data-midas-island", "");
  }

  /** Creates a Behavior owned by this Component: a new instance per injection. */
  private createBehavior(behavior: Type): object {
    this.runtime.graph.moduleOf(behavior); // throws BEHAVIOR_NOT_IN_MODULE
    // Behaviors are driven by their owner: the only dependency they may have is ChangeDetector.
    const disallowed = dependenciesOf(behavior).find((dependency) => dependency !== ChangeDetector);
    if (disallowed) {
      const name = (disallowed as { name?: string }).name ?? "<unknown>";
      throw new MidasError(
        "BEHAVIOR_DEPENDENCY_NOT_ALLOWED",
        `Behavior '${behavior.name}' injects '${name}'. Behaviors may inject only ChangeDetector; the owning Component '${this.type.name}' should set what the Behavior needs and handle its events.`,
        { behavior: behavior.name, dependency: name, component: this.type.name },
      );
    }
    const instance = this.injector.instantiate(behavior, entityId("behavior", behavior));
    this.behaviors.push(instance);
    return instance;
  }

  /** Depth of `<router-outlet>`s in this Component's view: one deeper than the nearest routed ancestor. */
  outletDepth(): number {
    for (let host: ComponentHost | undefined = this; host; host = host.placement.parent) {
      if (host.placement.routeDepth !== undefined) {
        return host.placement.routeDepth + 1;
      }
    }
    return 0;
  }

  hasInput(name: string): boolean {
    return this.metadata.inputs.includes(name);
  }

  hasOutput(name: string): boolean {
    return this.metadata.outputs.includes(name);
  }

  setInput(name: string, value: unknown): void {
    const instance = this.instance as Record<string, unknown>;
    const previous = instance[name];
    instance[name] = value;
    if (this.initialized && !Object.is(previous, value)) {
      this.changes ??= {};
      // Several sets before one check keep the value seen at the last check.
      const pending = this.changes[name];
      if (pending && Object.is(pending.previous, value)) {
        delete this.changes[name];
      } else {
        this.changes[name] = { previous: pending ? pending.previous : previous, current: value };
      }
    }
    if (this.islandInputs) {
      this.recordIslandInput(name, value);
    }
  }

  private recordIslandInput(name: string, value: unknown): void {
    const inputs = this.islandInputs!;
    let json: string | undefined;
    try {
      json = JSON.stringify({ ...inputs, [name]: value }, (_key, item: unknown) => {
        if (typeof item === "function" || typeof item === "symbol" || typeof item === "bigint") {
          throw new TypeError(typeof item);
        }
        return item;
      });
    } catch {
      json = undefined;
    }
    if (json === undefined) {
      throw new MidasError(
        "ISLAND_INPUT_NOT_SERIALIZABLE",
        `Input '${name}' of island '${this.type.name}' is not JSON-serializable, so it cannot be passed to the browser.`,
        { component: this.type.name, input: name },
      );
    }
    inputs[name] = value;
    this.hostElement.setAttribute("data-midas-inputs", json);
  }

  check(): void {
    if (this.destroyed) {
      return;
    }
    if (!this.initialized) {
      this.initialized = true;
      const component = this.instance as Partial<{ onInit(): unknown }>;
      if (typeof component.onInit === "function") {
        this.runtime.runHook(() => component.onInit!());
      }
    } else if (this.changes) {
      const changes = this.changes;
      this.changes = null;
      const component = this.instance as Partial<{ onChanges(changes: object): unknown }>;
      if (Object.keys(changes).length && typeof component.onChanges === "function") {
        this.runtime.runHook(() => component.onChanges!(changes));
      }
    }
    if (!this.view) {
      const resolved = resolveView(this.type);
      if (resolved?.styleScope) {
        this.hostElement.setAttribute(`mh-${resolved.styleScope}`, "");
      }
      this.view = new View(this, this.module, resolved?.styleScope ?? null);
      resolved?.template(this.view, this.instance);
      for (const node of this.view.rootNodes) {
        this.hostElement.appendChild(node);
      }
    }
    this.view.check();
  }

  destroy(): void {
    if (this.destroyed) {
      return;
    }
    this.destroyed = true;
    this.view?.destroy();
    const component = this.instance as Partial<{ onDestroy(): void }>;
    if (typeof component.onDestroy === "function") {
      try {
        component.onDestroy();
      } catch (error) {
        this.runtime.reportError(error);
      }
    }
    for (const behavior of this.behaviors) {
      const disposable = behavior as Partial<{ dispose(): void }>;
      if (typeof disposable.dispose === "function") {
        try {
          disposable.dispose();
        } catch (error) {
          this.runtime.reportError(error);
        }
      }
    }
    hosts.delete(this.hostElement);
    this.runtime.headContributors.delete(this);
  }
}
