import type { Diagnostic } from "../diagnostics.js";
import { loadModel } from "../model/index-store.js";
import type { SemanticModel } from "../model/schema.js";
import { applyPlan, type ActionPlan } from "./workspace.js";

export interface AppliedAction {
  /** The refreshed semantic model (also written to the index). */
  readonly model: SemanticModel;
  /** Diagnostics in the changed files or about the entities the action touched. */
  readonly diagnostics: readonly Diagnostic[];
}

/**
 * Writes a plan, re-analyzes the project (refreshing the index), and reports
 * the diagnostics that concern what the action changed, so the caller learns
 * immediately whether the application is still valid.
 */
export function applyAndVerify(root: string, plan: ActionPlan): AppliedAction {
  applyPlan(root, plan);
  const { model } = loadModel(root, { refresh: true });
  const files = new Set(plan.changes.map((change) => change.file));
  const entities = new Set(plan.entities);
  const diagnostics = model.diagnostics.filter(
    (diagnostic) => (diagnostic.location && files.has(diagnostic.location.file)) || (diagnostic.entity && entities.has(diagnostic.entity)),
  );
  return { model, diagnostics };
}
