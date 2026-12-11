import type { Application } from "./application.js";
import type { Type } from "./types.js";

/**
 * Build-time static rendering state. While active, new Applications register
 * here, their errors are collected instead of logged, and island Components
 * record their inputs on their host elements. Internal to the framework and
 * `@midasjs/compiler`.
 */
export interface StaticRenderState {
  readonly applications: Application[];
  readonly errors: unknown[];
  /** Island selector -> the island Component and its declaring module. */
  readonly islands: Map<string, { readonly component: Type; readonly module: Type }>;
}

let current: StaticRenderState | null = null;

export function staticRenderState(): StaticRenderState | null {
  return current;
}

export function beginStaticRender(): StaticRenderState {
  current = { applications: [], errors: [], islands: new Map() };
  return current;
}

export function endStaticRender(): void {
  current = null;
}
