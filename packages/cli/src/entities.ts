import type { Entity, EntityKind, ModuleEntity, SemanticModel } from "@midasjs/compiler";
import { CommandError } from "./command.js";

const SUFFIXES: Readonly<Record<EntityKind, string>> = {
  component: "Component",
  "abstract-component": "Component",
  behavior: "Behavior",
  partial: "",
  module: "Module",
  service: "Service",
  router: "Router",
  guard: "Guard",
  pipe: "Pipe",
  model: "",
};

function matcher(kind: EntityKind, name: string): Array<(entity: Entity) => boolean> {
  const suffix = SUFFIXES[kind];
  const suffixed = name.endsWith(suffix) ? name : `${name}${suffix}`;
  const bare = kind === "partial" ? name.replace(/^partial-/, "").replace(/\.partial\.html$/, "") : name;
  return [
    (entity) => entity.name === bare,
    // Pipes may also be named by their template name: `mds pipe inspect currency`.
    (entity) => entity.kind === "pipe" && entity.pipeName === name,
    (entity) => entity.name === suffixed,
    // Pages are Components conventionally named `...Page`.
    (entity) => kind === "component" && (entity.name === `${name}Page` || entity.name.toLowerCase() === `${name}page`.toLowerCase()),
    (entity) => entity.name.toLowerCase() === bare.toLowerCase() || entity.name.toLowerCase() === suffixed.toLowerCase(),
  ];
}

/**
 * Resolves a user-supplied name to an entity of `kind`. An exact name wins;
 * otherwise the kind suffix is optional (`Counter` -> `CounterComponent`), and
 * partials accept `user-card`, `partial-user-card`, or `user-card.partial.html`.
 * Matching falls back to case-insensitive comparison.
 */
export function resolveEntity<K extends EntityKind>(model: SemanticModel, kind: K, name: string): Extract<Entity, { kind: K }> {
  const candidates = model.entities.filter((entity): entity is Extract<Entity, { kind: K }> => entity.kind === kind);
  for (const matches of matcher(kind, name)) {
    const found = candidates.filter(matches);
    if (found.length === 1) {
      return found[0]!;
    }
    if (found.length > 1) {
      throw new CommandError(
        "AMBIGUOUS_NAME",
        `'${name}' matches ${found.length} ${kind}s.`,
        { candidates: found.map((entity) => ({ id: entity.id, source: entity.source })) },
      );
    }
  }
  const query = name.toLowerCase();
  const similar = candidates.filter((entity) => entity.name.toLowerCase().includes(query)).map((entity) => entity.name);
  // The name may belong to a different kind, e.g. an Abstract Component looked up as a component.
  const otherKinds = model.entities.filter(
    (entity) => entity.kind !== kind && matcher(entity.kind, name).some((matches) => matches(entity)),
  );
  throw new CommandError(
    "ENTITY_NOT_FOUND",
    `No ${kind} named '${name}'.${otherKinds.length ? ` Found ${otherKinds.map((entity) => entity.id).join(", ")}.` : ""}`,
    { kind, name, similar, otherKinds: otherKinds.map((entity) => entity.id) },
    [
      ...similar.map((candidate) => `mds ${kind} inspect ${candidate}`),
      ...otherKinds.map((entity) => `mds ${entity.kind} inspect ${entity.name}`),
      `mds ${kind} list`,
    ].slice(0, 4),
  );
}

export function displayName(id: string): string {
  if (id.startsWith("framework:pipe:")) {
    return `${id.slice("framework:pipe:".length)} (built-in)`;
  }
  return id.slice(id.indexOf(":") + 1);
}


/** Entities whose views use a component or partial. */
export function usedBy(model: SemanticModel, id: string): string[] {
  return model.entities
    .filter((entity) => {
      if (id.startsWith("partial:")) {
        return entity.kind === "component" && entity.partials.includes(id);
      }
      return (entity.kind === "component" || entity.kind === "behavior" || entity.kind === "partial") && entity.uses.includes(id);
    })
    .map((entity) => entity.id);
}

/** Classes extending an Abstract Component directly. */
export function subclassesOf(model: SemanticModel, id: string): string[] {
  return model.entities
    .filter((entity) => (entity.kind === "component" || entity.kind === "abstract-component") && entity.base === id)
    .map((entity) => entity.id);
}

export function modulesImporting(model: SemanticModel, id: string): string[] {
  return model.entities
    .filter((entity): entity is ModuleEntity => entity.kind === "module" && entity.imports.includes(id))
    .map((entity) => entity.id);
}
