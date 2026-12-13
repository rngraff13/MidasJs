import { readdirSync } from "node:fs";
import path from "node:path";
import type { Entity, EntityId, SemanticModel } from "./schema.js";

const TEST_FILE = /\.(spec|test)\.tsx?$/;
const SKIPPED_DIRECTORIES = new Set(["node_modules", "dist", "build", "coverage"]);

/** Test files under a project root (`*.spec.ts`, `*.test.ts`), absolute, sorted. */
export function discoverTestFiles(root: string): string[] {
  const found: string[] = [];
  const walk = (directory: string) => {
    let entries;
    try {
      entries = readdirSync(directory, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.isDirectory()) {
        if (!SKIPPED_DIRECTORIES.has(entry.name) && !entry.name.startsWith(".")) {
          walk(path.join(directory, entry.name));
        }
      } else if (TEST_FILE.test(entry.name)) {
        found.push(path.join(directory, entry.name));
      }
    }
  };
  walk(path.resolve(root));
  return found.sort();
}

export interface RelevantTest {
  /** Test file, relative to the project root. */
  readonly file: string;
  /** `0` when the test imports the entity itself; otherwise how many relationships away. */
  readonly distance: number;
  /** The chain from the entity to what the test imports, e.g. `["service:TodoService", "component:TodoListPage"]`. */
  readonly via: readonly EntityId[];
}

/**
 * Entities affected when `id` changes: those that inject it, use it in a
 * view, extend it, route to it, declare or import its module, or refer to it
 * as a Model.
 */
function dependents(model: SemanticModel): Map<EntityId, Set<EntityId>> {
  const edges = new Map<EntityId, Set<EntityId>>();
  const add = (from: EntityId | null | undefined, to: EntityId) => {
    if (from && from !== to) {
      edges.set(from, (edges.get(from) ?? new Set()).add(to));
    }
  };
  for (const entity of model.entities as readonly Entity[]) {
    if ("dependencies" in entity) {
      entity.dependencies.forEach((dependency) => add(dependency.target, entity.id));
    }
    if (entity.kind === "component" || entity.kind === "abstract-component") {
      add(entity.base, entity.id);
      entity.behaviors.forEach((behavior) => add(behavior, entity.id));
    }
    if (entity.kind === "component" || entity.kind === "behavior" || entity.kind === "partial") {
      entity.uses.forEach((used) => add(used, entity.id));
      entity.pipes.forEach((pipe) => add(pipe, entity.id));
    }
    if (entity.kind === "component") {
      entity.partials.forEach((partial) => add(partial, entity.id));
    }
    if (entity.kind === "module") {
      [...entity.components, ...entity.behaviors, ...entity.partials, ...entity.services, ...entity.pipes, ...entity.imports].forEach((member) =>
        add(member, entity.id),
      );
      add(entity.router, entity.id);
    }
    if (entity.kind === "router") {
      const visit = (routes: typeof entity.routes) =>
        routes.forEach((route) => {
          add(route.component, entity.id);
          route.guards.forEach((guard) => add(guard, entity.id));
          add(route.lazy?.module, entity.id);
          visit(route.children);
        });
      visit(entity.routes);
    }
    if (entity.kind === "model") {
      entity.usedBy.forEach((user) => add(entity.id, user));
    }
  }
  return edges;
}

/**
 * Tests relevant to a change in `id`: those importing it directly first, then
 * those importing entities that depend on it, nearest first.
 */
export function relevantTests(model: SemanticModel, id: EntityId, options: { readonly direct?: boolean } = {}): RelevantTest[] {
  const edges = dependents(model);
  const paths = new Map<EntityId, EntityId[]>([[id, []]]);
  const queue = [id];
  while (queue.length && !options.direct) {
    const current = queue.shift()!;
    for (const next of edges.get(current) ?? []) {
      if (!paths.has(next)) {
        paths.set(next, [...paths.get(current)!, next]);
        queue.push(next);
      }
    }
  }
  const results: RelevantTest[] = [];
  for (const test of model.tests ?? []) {
    let best: EntityId[] | undefined;
    for (const imported of test.imports) {
      const chain = paths.get(imported);
      if (chain && (!best || chain.length < best.length)) {
        best = chain;
      }
    }
    if (best) {
      results.push({ file: test.file, distance: best.length, via: best });
    }
  }
  return results.sort((a, b) => a.distance - b.distance || a.file.localeCompare(b.file));
}

/** Whether tests reach an entity: a test imports it, or only tests of entities that depend on it. */
export type CoverageStatus = "direct" | "indirect" | "none";

export interface EntityCoverage {
  readonly id: EntityId;
  readonly status: CoverageStatus;
  /** Test files that import the entity. */
  readonly tests: readonly string[];
  /** Test files that reach it only through dependents, nearest first. */
  readonly indirect: readonly string[];
}

/** Kinds whose behavior tests exercise; Models, Modules, Routers, Abstract Components, and Partial Views are covered through these. */
const TESTABLE = new Set<Entity["kind"]>(["component", "service", "pipe", "guard", "behavior"]);

/** For each testable entity, the tests that import it and the tests that reach it through dependents. */
export function testCoverage(model: SemanticModel): EntityCoverage[] {
  return model.entities
    .filter((entity) => TESTABLE.has(entity.kind))
    .map((entity) => {
      const relevant = relevantTests(model, entity.id);
      const tests = relevant.filter((test) => test.distance === 0).map((test) => test.file);
      const indirect = relevant.filter((test) => test.distance > 0).map((test) => test.file);
      return { id: entity.id, status: tests.length ? "direct" : indirect.length ? "indirect" : "none", tests, indirect } satisfies EntityCoverage;
    })
    .sort((a, b) => a.id.localeCompare(b.id));
}
