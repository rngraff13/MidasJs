import type { View } from "./view/view.js";

/** A template compiled ahead of time by `@midasjs/compiler`. */
export type TemplateFunction = (view: View, ctx: object) => void;

/** A Partial View compiled ahead of time; `ctx` is the inputs object. */
export interface CompiledPartial {
  readonly inputs: readonly string[];
  /** Default values for optional inputs. */
  readonly defaults?: () => Readonly<Record<string, unknown>>;
  readonly template: TemplateFunction;
}

/** Information the build step contributes because TypeScript erases it at runtime. */
export interface CompiledDefinition {
  /** Constructor dependency tokens, in parameter order. Absent when inherited. */
  readonly deps?: () => readonly unknown[];
  /** Compiled view. Absent when the class declares no view of its own. */
  readonly template?: TemplateFunction;
  /**
   * A Page's selector, derived from its class name at build time (class names
   * do not survive minification).
   */
  readonly selector?: string;
  /** A Pipe's template name, derived from its class name at build time. */
  readonly pipeName?: string;
  /** Absolute source file, recorded only for server-side static rendering. */
  readonly source?: string;
  /** Partial Views registered by a module, by name. */
  readonly partials?: Readonly<Record<string, CompiledPartial>>;
}

const definitions = new WeakMap<object, CompiledDefinition>();

export function defineCompiled(type: object, definition: CompiledDefinition): void {
  definitions.set(type, definition);
}

export function compiledDefinition(type: object): CompiledDefinition | undefined {
  return definitions.get(type);
}

/**
 * View resolution: the class's own compiled view, otherwise the nearest
 * ancestor's (Abstract Components). Views are never merged.
 */
export function resolveTemplate(type: object): TemplateFunction | undefined {
  for (let current: object | null = type; current && current !== Function.prototype; current = Object.getPrototypeOf(current)) {
    const template = definitions.get(current)?.template;
    if (template) {
      return template;
    }
  }
  return undefined;
}
