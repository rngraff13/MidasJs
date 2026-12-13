import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import type { Diagnostic } from "../diagnostics.js";
import type { Entity, EntityId, ModuleEntity } from "./schema.js";

// Architecture rules: project-specific constraints that `mds verify` checks
// against the semantic model, read from `midas.config.json`:
//
//   {
//     "rules": [
//       { "name": "independent-features", "modules": "src/features/**", "mayImport": ["SharedModule"] },
//       { "name": "pure-pipes", "entities": "pipe:*", "mayNotInject": ["*"] },
//       { "name": "colocated", "colocate": true }
//     ]
//   }
//
// Selectors (`modules`, `entities`, and the lists) are globs. A pattern with a
// `/` matches the entity's source file (`src/features/**`); otherwise it
// matches the class name (`*Module`) or, with a kind prefix, the entity id
// (`pipe:*`). `*` matches within a name or path segment, `**` across segments.

export const CONFIG_FILE = "midas.config.json";

export type RuleSeverity = "error" | "warning";

interface RuleBase {
  /** Shown in diagnostics; also how `mds rule list` names the rule. */
  readonly name: string;
  /** Why the rule exists; shown with each violation. */
  readonly description?: string;
  readonly severity?: RuleSeverity;
}

/** Which modules the selected modules may import. */
export interface ImportRule extends RuleBase {
  readonly modules: string;
  readonly mayImport?: readonly string[];
  readonly mayNotImport?: readonly string[];
}

/** Which services the selected entities may inject. */
export interface InjectRule extends RuleBase {
  readonly entities: string;
  readonly mayInject?: readonly string[];
  readonly mayNotInject?: readonly string[];
}

/** Entities live in their declaring module's directory (or below it). */
export interface ColocateRule extends RuleBase {
  readonly colocate: true;
  /** Limits the rule to these entities; default all declared entities. */
  readonly entities?: string;
}

export type ArchitectureRule = ImportRule | InjectRule | ColocateRule;

export interface ArchitectureConfig {
  /** Project-relative path of the config file, or `null` when there is none. */
  readonly file: string | null;
  readonly rules: readonly ArchitectureRule[];
  /** Problems in the config file itself. */
  readonly diagnostics: readonly Diagnostic[];
}

const RULE_KEYS = new Set(["name", "description", "severity", "modules", "entities", "mayImport", "mayNotImport", "mayInject", "mayNotInject", "colocate"]);

/** Reads and validates `midas.config.json`; a missing file means no rules. */
export function readArchitectureConfig(root: string): ArchitectureConfig {
  const file = path.join(root, CONFIG_FILE);
  if (!existsSync(file)) {
    return { file: null, rules: [], diagnostics: [] };
  }
  const location = { file: CONFIG_FILE, line: 1, column: 1 };
  const invalid = (message: string): Diagnostic => ({ code: "CONFIG_INVALID", severity: "error", message: `${CONFIG_FILE}: ${message}`, location });
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    return { file: CONFIG_FILE, rules: [], diagnostics: [invalid(`not valid JSON (${error instanceof Error ? error.message : String(error)}).`)] };
  }
  if (!isRecord(parsed)) {
    return { file: CONFIG_FILE, rules: [], diagnostics: [invalid("must contain a JSON object.")] };
  }
  const diagnostics: Diagnostic[] = [];
  for (const key of Object.keys(parsed)) {
    if (key !== "rules" && key !== "$schema") {
      diagnostics.push(invalid(`unknown option '${key}'. The options are 'rules' and '$schema'.`));
    }
  }
  const list = parsed["rules"] ?? [];
  if (!Array.isArray(list)) {
    return { file: CONFIG_FILE, rules: [], diagnostics: [...diagnostics, invalid("'rules' must be an array.")] };
  }
  const rules: ArchitectureRule[] = [];
  const names = new Set<string>();
  list.forEach((candidate: unknown, index) => {
    const label = `rules[${index}]`;
    if (!isRecord(candidate)) {
      diagnostics.push(invalid(`${label} must be an object.`));
      return;
    }
    const problems: string[] = [];
    for (const key of Object.keys(candidate)) {
      if (!RULE_KEYS.has(key)) problems.push(`unknown key '${key}'`);
    }
    const name = candidate["name"];
    if (typeof name !== "string" || name === "") problems.push("needs a 'name'");
    else if (names.has(name)) problems.push(`repeats the name '${name}'`);
    if (candidate["description"] !== undefined && typeof candidate["description"] !== "string") problems.push("'description' must be a string");
    if (candidate["severity"] !== undefined && candidate["severity"] !== "error" && candidate["severity"] !== "warning") problems.push("'severity' must be 'error' or 'warning'");
    const lists = ["mayImport", "mayNotImport", "mayInject", "mayNotInject"].filter((key) => candidate[key] !== undefined);
    for (const key of lists) {
      const value = candidate[key];
      if (!Array.isArray(value) || !value.every((item) => typeof item === "string")) problems.push(`'${key}' must be an array of patterns`);
    }
    const kinds = [
      candidate["mayImport"] !== undefined || candidate["mayNotImport"] !== undefined ? "imports" : null,
      candidate["mayInject"] !== undefined || candidate["mayNotInject"] !== undefined ? "injections" : null,
      candidate["colocate"] !== undefined ? "colocation" : null,
    ].filter(Boolean);
    if (kinds.length !== 1) {
      problems.push("must have exactly one of mayImport/mayNotImport, mayInject/mayNotInject, or colocate");
    } else if (kinds[0] === "imports" && typeof candidate["modules"] !== "string") {
      problems.push("needs 'modules': a pattern selecting the modules it applies to");
    } else if (kinds[0] === "injections" && typeof candidate["entities"] !== "string") {
      problems.push("needs 'entities': a pattern selecting the entities it applies to");
    } else if (kinds[0] === "colocation" && candidate["colocate"] !== true) {
      problems.push("'colocate' must be true");
    }
    if (candidate["modules"] !== undefined && kinds[0] !== "imports") problems.push("'modules' applies only to import rules");
    if (problems.length) {
      diagnostics.push(invalid(`${label}${typeof name === "string" && name ? ` ('${name}')` : ""} ${problems.join("; ")}.`));
      return;
    }
    names.add(name as string);
    rules.push(candidate as unknown as ArchitectureRule);
  });
  return { file: CONFIG_FILE, rules, diagnostics };
}

/** Violations of the rules in the model's entities, as `ARCHITECTURE_RULE` diagnostics. */
export function checkArchitecture(entities: readonly Entity[], rules: readonly ArchitectureRule[]): Diagnostic[] {
  const byId = new Map(entities.map((entity) => [entity.id, entity]));
  const diagnostics: Diagnostic[] = [];
  const report = (rule: ArchitectureRule, entity: Entity, message: string, data: Record<string, string> = {}) =>
    diagnostics.push({
      code: "ARCHITECTURE_RULE",
      severity: rule.severity ?? "error",
      message: `Rule '${rule.name}': ${message}${rule.description ? ` ${rule.description}` : ""}`,
      location: entity.source,
      entity: entity.id,
      data: { rule: rule.name, ...data },
    });

  for (const rule of rules) {
    if ("modules" in rule) {
      for (const module of entities.filter((entity): entity is ModuleEntity => entity.kind === "module" && matches(rule.modules, entity))) {
        for (const id of module.imports) {
          const imported = byId.get(id);
          if (!imported) continue;
          const allowed = rule.mayImport ? rule.mayImport.some((pattern) => matches(pattern, imported)) : true;
          const denied = rule.mayNotImport?.some((pattern) => matches(pattern, imported)) ?? false;
          if (!allowed || denied) {
            const limit = rule.mayImport ? `it may import only ${list(rule.mayImport)}` : `it may not import ${list(rule.mayNotImport!)}`;
            report(rule, module, `${module.name} imports ${imported.name}; ${limit}.`, { imported: imported.id });
          }
        }
      }
    } else if ("colocate" in rule) {
      for (const entity of entities) {
        const owner = "module" in entity && typeof entity.module === "string" ? byId.get(entity.module as EntityId) : undefined;
        if (!owner || entity.kind === "module" || (rule.entities && !matches(rule.entities, entity))) continue;
        const directory = path.posix.dirname(owner.source.file);
        if (directory !== "." && !entity.source.file.startsWith(`${directory}/`)) {
          report(rule, entity, `${entity.name} is declared by ${owner.name} but lives outside its directory (${directory}/). Move the file there, or declare it in the module of its directory.`, { module: owner.id });
        }
      }
    } else {
      for (const entity of entities.filter((candidate) => matches(rule.entities, candidate) && "dependencies" in candidate)) {
        const dependencies = (entity as Entity & { readonly dependencies: ReadonlyArray<{ readonly target?: string | null }> }).dependencies;
        for (const dependency of dependencies) {
          const service = dependency.target?.startsWith("service:") ? byId.get(dependency.target as EntityId) : undefined;
          if (!service) continue;
          const allowed = rule.mayInject ? rule.mayInject.some((pattern) => matches(pattern, service)) : true;
          const denied = rule.mayNotInject?.some((pattern) => matches(pattern, service)) ?? false;
          if (!allowed || denied) {
            const limit = rule.mayInject ? `it may inject only ${list(rule.mayInject)}` : `it may not inject ${list(rule.mayNotInject!)}`;
            report(rule, entity, `${entity.name} injects ${service.name}; ${limit}.`, { service: service.id });
          }
        }
      }
    }
  }
  return diagnostics;
}

/** Whether a selector pattern matches an entity (see the file comment). */
export function matches(pattern: string, entity: Entity): boolean {
  if (pattern.includes("/")) {
    return globToRegExp(pattern, true).test(entity.source.file);
  }
  if (pattern.includes(":")) {
    return globToRegExp(pattern, false).test(entity.id);
  }
  return globToRegExp(pattern, false).test(entity.name);
}

function globToRegExp(pattern: string, isPath: boolean): RegExp {
  let source = "";
  for (let index = 0; index < pattern.length; index++) {
    const char = pattern[index]!;
    if (char === "*" && pattern[index + 1] === "*") {
      source += ".*";
      index++;
      if (pattern[index + 1] === "/") index++;
    } else if (char === "*") {
      source += isPath ? "[^/]*" : ".*";
    } else if (char === "?") {
      source += isPath ? "[^/]" : ".";
    } else {
      source += char.replace(/[.+^${}()|[\]\\]/g, "\\$&");
    }
  }
  return new RegExp(`^${source}$`);
}

function list(patterns: readonly string[]): string {
  return patterns.map((pattern) => `'${pattern}'`).join(", ");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
