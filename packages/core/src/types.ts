/** A concrete class that can be constructed by the framework. */
export type Type<T = object> = new (...args: never[]) => T;

/** A class usable as a dependency-injection token. */
export type Token<T = unknown> = abstract new (...args: never[]) => T;

/** Human/agent-readable identifier for an entity, e.g. `component:CounterComponent`. */
export function entityId(kind: string, type: { readonly name: string }): string {
  return `${kind}:${type.name || "<anonymous>"}`;
}
