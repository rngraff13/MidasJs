import { compiledDefinition, type CompiledPartial } from "./compiled.js";
import { MidasError } from "./errors.js";
import { behaviorMetadata, componentMetadata, kindOf, moduleMetadata, partialName, pipeMetadata } from "./metadata.js";
import { BUILT_IN_PIPES } from "./pipes/built-in.js";
import type { Injector } from "./di/injector.js";
import type { Token, Type } from "./types.js";

/** A compiled Partial View together with the module that registers it. */
export interface PartialRecord {
  readonly name: string;
  readonly partial: CompiledPartial;
  readonly module: ModuleRecord;
}

/** A Module as seen by the runtime: what it owns, exports, and can see. */
export class ModuleRecord {
  readonly components = new Set<Type>();
  readonly behaviors = new Set<Type>();
  readonly pipes = new Set<Type>();
  readonly partials = new Map<string, PartialRecord>();
  readonly exportedComponents = new Set<Type>();
  readonly exportedPipes = new Set<Type>();
  readonly exportedPartials = new Map<string, PartialRecord>();
  /** Selector -> component usable in views owned by this module. */
  readonly scope = new Map<string, Type>();
  /** Partial name -> partial usable in views owned by this module. */
  readonly partialScope = new Map<string, PartialRecord>();
  /** Pipe name -> Pipe usable in views owned by this module (built-ins are always available). */
  readonly pipeScope = new Map<string, Type>();
  exportsComputed = false;
  /** The module's injector: the application injector, or a lazy module's own injector. */
  injector!: Injector;

  constructor(readonly type: Type) {}
}

/** Modules newly added to the graph by one load, and the services they register. */
export interface GraphAddition {
  readonly root: ModuleRecord;
  readonly added: readonly ModuleRecord[];
  readonly services: ReadonlySet<Token>;
}

/** The module graph reachable from an application's root module. */
export class ModuleGraph {
  readonly modules = new Map<Type, ModuleRecord>();
  /** Services registered by the eagerly loaded modules (the application injector). */
  readonly services: ReadonlySet<Token>;
  readonly root: ModuleRecord;
  private readonly owners = new Map<Type, ModuleRecord>();

  constructor(rootModule: Type) {
    const addition = this.add(rootModule);
    this.root = addition.root;
    this.services = addition.services;
  }

  /**
   * Adds a lazily loaded module and any of its imports not already loaded.
   * Only newly added modules contribute services, so services already
   * provided by loaded modules are never duplicated.
   */
  addLazy(moduleType: Type): GraphAddition {
    const existing = this.modules.get(moduleType);
    return existing ? { root: existing, added: [], services: new Set() } : this.add(moduleType);
  }

  private add(moduleType: Type): GraphAddition {
    const added: ModuleRecord[] = [];
    const services = new Set<Token>();
    this.visit(moduleType, added, services);
    for (const record of added) {
      this.computeExports(record, new Set());
    }
    for (const record of added) {
      this.computeScope(record);
    }
    return { root: this.modules.get(moduleType)!, added, services };
  }

  /** The module that declares a Component, Behavior, or Pipe. */
  moduleOf(type: Type): ModuleRecord {
    const owner = this.owners.get(type);
    if (!owner) {
      const entityKind = kindOf(type);
      const kind = entityKind === "behavior" ? "BEHAVIOR" : entityKind === "pipe" ? "PIPE" : "COMPONENT";
      const label = kind === "BEHAVIOR" ? "Behavior" : kind === "PIPE" ? "Pipe" : "Component";
      throw new MidasError(
        `${kind}_NOT_IN_MODULE`,
        `${label} '${type.name}' is not declared by any module in this application.`,
        { className: type.name, modules: [...this.modules.keys()].map((m) => m.name) },
      );
    }
    return owner;
  }

  private claim(type: Type, record: ModuleRecord, kind: "COMPONENT" | "BEHAVIOR" | "PIPE"): void {
    const existing = this.owners.get(type);
    if (existing) {
      throw new MidasError(
        `${kind}_IN_MULTIPLE_MODULES`,
        `'${type.name}' is declared by both '${existing.type.name}' and '${record.type.name}'.`,
        { className: type.name, modules: [existing.type.name, record.type.name] },
      );
    }
    this.owners.set(type, record);
  }

  private visit(type: Type, added: ModuleRecord[], services: Set<Token>): void {
    if (this.modules.has(type)) {
      return;
    }
    const options = moduleMetadata(type);
    const record = new ModuleRecord(type);
    this.modules.set(type, record);
    added.push(record);

    for (const component of options.components ?? []) {
      componentMetadata(component);
      this.claim(component, record, "COMPONENT");
      record.components.add(component);
    }
    for (const behavior of options.behaviors ?? []) {
      behaviorMetadata(behavior);
      this.claim(behavior, record, "BEHAVIOR");
      record.behaviors.add(behavior);
    }
    for (const pipe of options.pipes ?? []) {
      const { name } = pipeMetadata(pipe);
      if (BUILT_IN_PIPES.has(name)) {
        throw new MidasError("PIPE_NAME_RESERVED", `Pipe '${pipe.name}' uses the name '${name}', which is reserved for a built-in pipe.`, {
          className: pipe.name,
          name,
        });
      }
      this.claim(pipe, record, "PIPE");
      record.pipes.add(pipe);
    }
    const compiledPartials = compiledDefinition(type)?.partials ?? {};
    for (const path of options.partials ?? []) {
      const name = this.partialNameOf(path, record);
      const partial = compiledPartials[name];
      if (!partial) {
        throw new MidasError(
          "PARTIAL_NOT_COMPILED",
          `Partial '${path}' of module '${type.name}' was not compiled. Ensure the Midas build plugin processes the module file.`,
          { module: type.name, partial: path },
        );
      }
      record.partials.set(name, { name, partial, module: record });
    }
    for (const service of options.services ?? []) {
      services.add(service);
    }
    for (const imported of options.imports ?? []) {
      this.visit(imported, added, services);
    }
  }

  private partialNameOf(path: string, record: ModuleRecord): string {
    const name = partialName(path);
    if (!name) {
      throw new MidasError(
        "INVALID_PARTIAL_NAME",
        `'${path}' in module '${record.type.name}' must be a kebab-case file named '<name>.partial.html'.`,
        { module: record.type.name, partial: path },
      );
    }
    return name;
  }

  private computeExports(record: ModuleRecord, visiting: Set<ModuleRecord>): void {
    if (record.exportsComputed || visiting.has(record)) {
      return;
    }
    visiting.add(record);
    for (const exported of moduleMetadata(record.type).exports ?? []) {
      if (typeof exported === "string") {
        const partial = record.partials.get(this.partialNameOf(exported, record));
        if (!partial) {
          throw new MidasError(
            "EXPORT_NOT_DECLARED",
            `Module '${record.type.name}' exports partial '${exported}', which it does not register.`,
            { module: record.type.name, export: exported },
          );
        }
        record.exportedPartials.set(partial.name, partial);
      } else if (kindOf(exported) === "module") {
        const reexported = this.modules.get(exported);
        if (!reexported) {
          throw new MidasError(
            "EXPORT_NOT_IMPORTED",
            `Module '${record.type.name}' re-exports '${exported.name}' without importing it.`,
            { module: record.type.name, export: exported.name },
          );
        }
        this.computeExports(reexported, visiting);
        reexported.exportedComponents.forEach((component) => record.exportedComponents.add(component));
        reexported.exportedPipes.forEach((pipe) => record.exportedPipes.add(pipe));
        reexported.exportedPartials.forEach((partial, name) => record.exportedPartials.set(name, partial));
      } else if (kindOf(exported) === "pipe") {
        if (!record.pipes.has(exported)) {
          throw new MidasError(
            "EXPORT_NOT_DECLARED",
            `Module '${record.type.name}' exports Pipe '${exported.name}', which it does not declare.`,
            { module: record.type.name, export: exported.name },
          );
        }
        record.exportedPipes.add(exported);
      } else {
        if (!record.components.has(exported)) {
          throw new MidasError(
            "EXPORT_NOT_DECLARED",
            `Module '${record.type.name}' exports '${exported.name}', which it does not declare.`,
            { module: record.type.name, export: exported.name },
          );
        }
        record.exportedComponents.add(exported);
      }
    }
    record.exportsComputed = true;
  }

  private computeScope(record: ModuleRecord): void {
    const addComponent = (component: Type) => {
      const { selector } = componentMetadata(component);
      const existing = record.scope.get(selector);
      if (existing && existing !== component) {
        throw new MidasError(
          "DUPLICATE_SELECTOR",
          `Selector '${selector}' matches both '${existing.name}' and '${component.name}' in module '${record.type.name}'.`,
          { module: record.type.name, selector, components: [existing.name, component.name] },
        );
      }
      record.scope.set(selector, component);
    };
    const addPartial = (partial: PartialRecord) => {
      const existing = record.partialScope.get(partial.name);
      if (existing && existing !== partial) {
        throw new MidasError(
          "DUPLICATE_PARTIAL",
          `Partial '${partial.name}' is registered by both '${existing.module.type.name}' and '${partial.module.type.name}' in the scope of '${record.type.name}'.`,
          { module: record.type.name, partial: partial.name },
        );
      }
      record.partialScope.set(partial.name, partial);
    };
    const addPipe = (pipe: Type) => {
      const { name } = pipeMetadata(pipe);
      const existing = record.pipeScope.get(name);
      if (existing && existing !== pipe) {
        throw new MidasError(
          "DUPLICATE_PIPE",
          `Pipe name '${name}' matches both '${existing.name}' and '${pipe.name}' in module '${record.type.name}'.`,
          { module: record.type.name, name, pipes: [existing.name, pipe.name] },
        );
      }
      record.pipeScope.set(name, pipe);
    };
    record.components.forEach(addComponent);
    record.partials.forEach(addPartial);
    record.pipes.forEach(addPipe);
    for (const imported of moduleMetadata(record.type).imports ?? []) {
      const importedRecord = this.modules.get(imported);
      importedRecord?.exportedComponents.forEach(addComponent);
      importedRecord?.exportedPartials.forEach(addPartial);
      importedRecord?.exportedPipes.forEach(addPipe);
    }
  }
}
