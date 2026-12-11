import { compiledDefinition } from "../compiled.js";
import { MidasError } from "../errors.js";
import { kindOf } from "../metadata.js";
import type { Token, Type } from "../types.js";

function nameOf(token: object): string {
  return (token as { name?: string }).name || "<anonymous>";
}

/**
 * Resolves constructor dependencies for a class. The build step records them
 * via `defineCompiled`; a class compiled without its own constructor inherits
 * its parent's dependencies, following normal TypeScript constructor rules.
 */
export function dependenciesOf(type: object): readonly Token[] {
  for (let current: object | null = type; current && current !== Function.prototype; current = Object.getPrototypeOf(current)) {
    const definition = compiledDefinition(current);
    if (definition?.deps) {
      return definition.deps() as readonly Token[];
    }
    if (definition) {
      continue;
    }
    if ((current as Type).length === 0) {
      return [];
    }
    throw new MidasError(
      "DEPENDENCIES_NOT_COMPILED",
      `'${nameOf(current)}' has constructor parameters but no compiled dependency metadata. ` +
        "Ensure the Midas build plugin processes this file.",
      { className: nameOf(current) },
    );
  }
  return [];
}

/**
 * A hierarchical dependency-injection container.
 *
 * Instances are created lazily and are singletons within the injector that
 * provides them. Resolution walks the `parent` chain first, then each visited
 * injector's `fallback` chain. Component injectors use `parent` for ancestor
 * Components and `fallback` for their declaring module's injector, so
 * component-scoped services stay visible to descendants while components
 * from lazily loaded modules still see their module's services.
 */
export class Injector {
  private readonly instances = new Map<Token, unknown>();
  private readonly constructing = new Set<Token>();

  constructor(
    private readonly providers: ReadonlySet<Token>,
    values: ReadonlyMap<Token, unknown>,
    readonly parent: Injector | null,
    /** Readable scope name, e.g. `application` or `component:CounterComponent`. */
    readonly scope: string,
    /** Consulted after the whole `parent` chain (a Component's module injector). */
    readonly fallback: Injector | null = null,
  ) {
    for (const [token, value] of values) {
      this.instances.set(token, value);
    }
  }

  /** @internal Registers an already-constructed framework value, e.g. `Navigation`. */
  provideValue<T>(token: Token<T>, value: T): void {
    this.instances.set(token, value);
  }

  get<T>(token: Token<T>, requestedBy?: string): T {
    for (const injector of this.searchOrder()) {
      if (injector.provides(token)) {
        return injector.resolveOwn(token);
      }
    }
    throw new MidasError("SERVICE_NOT_REGISTERED", `No provider for '${nameOf(token)}'.`, {
      token: nameOf(token),
      requestedBy: requestedBy ?? null,
      searchedScopes: this.scopeChain(),
    });
  }

  /**
   * Constructs a class using this injector for its dependencies, without
   * registering it. Behavior dependencies are only allowed when `createBehavior`
   * is supplied, which only Component construction does.
   */
  instantiate<T>(type: Type<T>, requestedBy: string, createBehavior?: (behavior: Type) => unknown): T {
    const args = dependenciesOf(type).map((dependency) => {
      if (kindOf(dependency) === "behavior") {
        if (!createBehavior) {
          throw new MidasError(
            "BEHAVIOR_NOT_INJECTABLE",
            `'${requestedBy}' injects Behavior '${nameOf(dependency)}'; only Components may inject Behaviors.`,
            { behavior: nameOf(dependency), requestedBy },
          );
        }
        return createBehavior(dependency as Type);
      }
      return this.get(dependency, requestedBy);
    });
    return new type(...(args as never[]));
  }

  private provides(token: Token): boolean {
    return this.instances.has(token) || this.providers.has(token);
  }

  private resolveOwn<T>(token: Token<T>): T {
    if (this.instances.has(token)) {
      return this.instances.get(token) as T;
    }
    if (this.constructing.has(token)) {
      throw new MidasError("DEPENDENCY_CYCLE", `Circular dependency while constructing '${nameOf(token)}'.`, {
        token: nameOf(token),
        chain: [...this.constructing].map(nameOf),
      });
    }
    this.constructing.add(token);
    try {
      const instance = this.instantiate(token as unknown as Type<T>, `service:${nameOf(token)}`);
      this.instances.set(token, instance);
      return instance;
    } finally {
      this.constructing.delete(token);
    }
  }

  /** This injector and its `parent` chain, then each of their `fallback` chains, without repeats. */
  private searchOrder(): Injector[] {
    const chain: Injector[] = [];
    for (let injector: Injector | null = this; injector; injector = injector.parent) {
      chain.push(injector);
    }
    const order = new Set<Injector>(chain);
    for (const injector of chain) {
      for (let fallback = injector.fallback; fallback; fallback = fallback.parent) {
        order.add(fallback);
      }
    }
    return [...order];
  }

  private scopeChain(): string[] {
    return this.searchOrder().map((injector) => injector.scope);
  }
}
