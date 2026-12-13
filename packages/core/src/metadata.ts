import { compiledDefinition } from "./compiled.js";
import { MidasError } from "./errors.js";
import type { RouterOptions } from "./routing/types.js";
import type { Token, Type } from "./types.js";

// Standard decorators expose `context.metadata`, which TypeScript attaches to
// the class under `Symbol.metadata`. TypeScript only emits that wiring when
// `Symbol.metadata` exists at class-definition time, so define it before any
// decorated class is evaluated. Every decorated file imports this package,
// which guarantees the ordering.
const symbolConstructor = Symbol as unknown as { metadata?: symbol };
symbolConstructor.metadata ??= Symbol.for("Symbol.metadata");

export type EntityKind =
  | "module"
  | "component"
  | "abstract-component"
  | "behavior"
  | "service"
  | "router"
  | "guard"
  | "pipe"
  | "model";

export interface ModuleOptions {
  /** Components declared (owned) by this module. */
  readonly components?: readonly Type[];
  /** Behaviors declared (owned) by this module. */
  readonly behaviors?: readonly Type[];
  /** Partial View files (`./name.partial.html`) registered by this module. */
  readonly partials?: readonly string[];
  /** Services registered by this module. */
  readonly services?: readonly Token[];
  /** Pipes declared (owned) by this module. */
  readonly pipes?: readonly Type[];
  /** This module's route table (`@Router` class). */
  readonly router?: Type;
  /** Modules whose exports become usable in this module's views. */
  readonly imports?: readonly Type[];
  /** Components, Pipes, partial paths, or re-exported modules visible to importing modules. */
  readonly exports?: readonly (Type | string)[];
}

export interface ComponentOptions {
  /** Element name used to place the component in a view. Must contain a hyphen. */
  readonly selector: string;
  /** Path to the component's HTML view, relative to the component source file. */
  readonly view?: string;
  /** Path to a CSS file scoped to this view (`:host` styles the host element), relative to the source file. */
  readonly styles?: string;
  /** Services scoped to each instance of this component. */
  readonly services?: readonly Token[];
}

/** `@Page` options: Component options with an optional selector (derived from the class name). */
export interface PageOptions {
  /** Host element name. Defaults to the class name in kebab case (`PricingPage` -> `pricing-page`). */
  readonly selector?: string;
  /** Path to the page's HTML view, relative to the page source file. */
  readonly view?: string;
  /** Path to a CSS file scoped to this view (`:host` styles the host element), relative to the source file. */
  readonly styles?: string;
  /** Services scoped to each instance of this page. */
  readonly services?: readonly Token[];
}

export interface PipeOptions {
  /** Name used in templates (`{{ value | name(arg) }}`). Defaults to the class name without `Pipe`, in camel case. */
  readonly name?: string;
  /**
   * `true` (default): `transform()` runs again only when its value or arguments
   * change. `false`: it runs on every check, for pipes that depend on time or other state.
   */
  readonly pure?: boolean;
}

export interface PipeMetadata {
  readonly name: string;
  readonly pure: boolean;
}

export interface AbstractComponentOptions {
  /** Default view for concrete subclasses that do not declare their own. */
  readonly view?: string;
  /** Path to a CSS file scoped to this view (`:host` styles the host element), relative to the source file. */
  readonly styles?: string;
}

export interface BehaviorOptions {
  /** Path to the Behavior's HTML view, placed with `<behavior [use]="...">`. */
  readonly view?: string;
  /** Path to a CSS file scoped to this view (`:host` styles the host element), relative to the source file. */
  readonly styles?: string;
}

const KIND = Symbol("midas.kind");
const OPTIONS = Symbol("midas.options");
const INPUTS = Symbol("midas.inputs");
const OUTPUTS = Symbol("midas.outputs");

type Metadata = DecoratorMetadataObject;

function metadataOf(type: object): Metadata | undefined {
  const holder = type as { [Symbol.metadata]?: Metadata | null };
  return holder[Symbol.metadata] ?? undefined;
}

function nameOf(type: object): string {
  return (type as { name?: string }).name || "<anonymous>";
}

export function setKind(metadata: Metadata, kind: EntityKind, options: object, className: string): void {
  if (Object.hasOwn(metadata, KIND)) {
    throw new MidasError(
      "MULTIPLE_ENTITY_DECORATORS",
      `Class '${className}' has more than one Midas entity decorator.`,
      { className },
    );
  }
  metadata[KIND] = kind;
  metadata[OPTIONS] = options;
}

/** Appends a member name to a list, copying any inherited list first. */
export function addMember(metadata: Metadata, list: "inputs" | "outputs", name: string): void {
  const key = list === "inputs" ? INPUTS : OUTPUTS;
  if (!Object.hasOwn(metadata, key)) {
    const inherited = (metadata[key] as readonly string[] | undefined) ?? [];
    metadata[key] = [...inherited];
  }
  (metadata[key] as string[]).push(name);
}

/** The kind declared directly on this class. Kinds are not inherited. */
export function kindOf(type: object): EntityKind | undefined {
  const metadata = metadataOf(type);
  return metadata && Object.hasOwn(metadata, KIND) ? (metadata[KIND] as EntityKind) : undefined;
}

export interface ComponentMetadata extends ComponentOptions {
  /** Declared with `@Page`: a navigation destination. */
  readonly page: boolean;
  /** Inputs, including those inherited from Abstract Components. */
  readonly inputs: readonly string[];
  /** Outputs, including those inherited from Abstract Components. */
  readonly outputs: readonly string[];
}

export function componentMetadata(type: object): ComponentMetadata {
  const metadata = metadataOf(type);
  if (!metadata || kindOf(type) !== "component") {
    throw new MidasError("NOT_A_COMPONENT", `'${nameOf(type)}' is not decorated with @Component.`, { className: nameOf(type) });
  }
  const options = metadata[OPTIONS] as ComponentOptions & { readonly page?: boolean; readonly fallbackSelector?: string };
  return {
    ...options,
    selector: options.selector ?? compiledDefinition(type)?.selector ?? options.fallbackSelector ?? "",
    page: options.page === true,
    inputs: (metadata[INPUTS] as readonly string[] | undefined) ?? [],
    outputs: (metadata[OUTPUTS] as readonly string[] | undefined) ?? [],
  };
}

export function moduleMetadata(type: object): ModuleOptions {
  const metadata = metadataOf(type);
  if (!metadata || kindOf(type) !== "module") {
    throw new MidasError("NOT_A_MODULE", `'${nameOf(type)}' is not decorated with @Module.`, { className: nameOf(type) });
  }
  return metadata[OPTIONS] as ModuleOptions;
}

export function behaviorMetadata(type: object): BehaviorOptions {
  const metadata = metadataOf(type);
  if (!metadata || kindOf(type) !== "behavior") {
    throw new MidasError("NOT_A_BEHAVIOR", `'${nameOf(type)}' is not decorated with @Behavior.`, { className: nameOf(type) });
  }
  return metadata[OPTIONS] as BehaviorOptions;
}

/** `./shared/user-card.partial.html` -> `user-card`; `null` when the file name is not a partial. */
export function partialName(path: string): string | null {
  const match = /(?:^|[\\/])([a-z][a-z0-9]*(?:-[a-z0-9]+)*)\.partial\.html$/.exec(path);
  return match ? match[1]! : null;
}

export function pipeMetadata(type: object): PipeMetadata {
  const metadata = metadataOf(type);
  if (!metadata || kindOf(type) !== "pipe") {
    throw new MidasError("NOT_A_PIPE", `'${nameOf(type)}' is not decorated with @Pipe.`, { className: nameOf(type) });
  }
  const options = metadata[OPTIONS] as PipeOptions & { readonly fallbackName?: string };
  return {
    name: options.name ?? compiledDefinition(type)?.pipeName ?? options.fallbackName ?? "",
    pure: options.pure !== false,
  };
}

/** Declares a class as a Pipe without decorator syntax (used for the built-in pipes). */
export function definePipe(type: object, options: PipeOptions & { readonly name: string }): void {
  const holder = type as { [Symbol.metadata]?: Metadata | null };
  const metadata: Metadata = Object.hasOwn(type, Symbol.metadata) && holder[Symbol.metadata] ? holder[Symbol.metadata]! : {};
  Object.defineProperty(type, Symbol.metadata, { value: metadata, configurable: true });
  setKind(metadata, "pipe", options, nameOf(type));
}

export function routerMetadata(type: object): RouterOptions {
  const metadata = metadataOf(type);
  if (!metadata || kindOf(type) !== "router") {
    throw new MidasError("NOT_A_ROUTER", `'${nameOf(type)}' is not decorated with @Router.`, { className: nameOf(type) });
  }
  return metadata[OPTIONS] as RouterOptions;
}
