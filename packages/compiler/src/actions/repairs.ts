import type { DiagnosticCode } from "@midasjs/core/internal";
import path from "node:path";
import type { Diagnostic } from "../diagnostics.js";
import type { Entity, ModuleEntity, SemanticModel } from "../model/schema.js";
import { exportFromModule, importModule, includeInModule, type ModuleList } from "./generators.js";
import { addClassMember, addImplements, addNamedImport, addTypeImport, hasClassMember } from "./source-edits.js";
import { Workspace, type ActionPlan } from "./workspace.js";

/** A known fix for a diagnostic, expressed as the equivalent semantic operation. */
export interface Repair {
  /** The diagnostic code this repairs. */
  readonly code: DiagnosticCode;
  /** The entity the diagnostic is about. */
  readonly entity: string;
  /** What the repair does, or why it cannot be applied automatically. */
  readonly description: string;
  /** The equivalent `mds` command(s), so the repair is transparent and reproducible; `null` for source edits with no command. */
  readonly command: string | null;
  /** `false` when Midas cannot choose the fix deterministically (`reason` says why). */
  readonly applicable: boolean;
  readonly reason?: string;
}

interface RepairCandidate extends Repair {
  readonly apply?: (workspace: Workspace) => void;
}

const NOT_IN_MODULE: Readonly<Record<string, { kind: Entity["kind"]; list: ModuleList; operation: string }>> = {
  COMPONENT_NOT_IN_MODULE: { kind: "component", list: "components", operation: "include-component" },
  BEHAVIOR_NOT_IN_MODULE: { kind: "behavior", list: "behaviors", operation: "include-behavior" },
  PIPE_NOT_IN_MODULE: { kind: "pipe", list: "pipes", operation: "include-pipe" },
};

function modulesOf(model: SemanticModel): ModuleEntity[] {
  return model.entities.filter((entity): entity is ModuleEntity => entity.kind === "module");
}

/**
 * The module that owns a file by location: the module declared in the
 * nearest enclosing directory. `null` with a reason when there is none, or
 * when several modules share that directory.
 */
export function nearestModule(model: SemanticModel, file: string): { module: ModuleEntity | null; reason?: string } {
  const directory = path.posix.dirname(file);
  const candidates = modulesOf(model)
    .map((module) => ({ module, dir: path.posix.dirname(module.source.file) }))
    .filter(({ dir }) => dir === "." || directory === dir || directory.startsWith(`${dir}/`));
  if (candidates.length === 0) {
    return { module: null, reason: "no module is declared in this directory or any parent directory" };
  }
  const depth = Math.max(...candidates.map(({ dir }) => dir.split("/").length));
  const nearest = candidates.filter(({ dir }) => dir.split("/").length === depth);
  if (nearest.length > 1) {
    return { module: null, reason: `several modules share the nearest directory (${nearest.map(({ module }) => module.name).join(", ")})` };
  }
  return { module: nearest[0]!.module };
}

function candidateFor(model: SemanticModel, diagnostic: Diagnostic): RepairCandidate[] {
  const entity = model.entities.find((candidate) => candidate.id === diagnostic.entity);
  if (!entity) {
    return [];
  }
  const registration = NOT_IN_MODULE[diagnostic.code];
  if (registration && entity.kind === registration.kind) {
    const { module, reason } = nearestModule(model, entity.source.file);
    if (!module) {
      return [{ code: diagnostic.code, entity: entity.id, description: `Cannot choose a module for ${entity.name}: ${reason}.`, command: null, applicable: false, reason }];
    }
    return [
      {
        code: diagnostic.code,
        entity: entity.id,
        description: `Declare ${entity.name} in ${module.name}, the module in its directory.`,
        command: `mds module ${registration.operation} ${module.name} ${entity.name}`,
        applicable: true,
        apply: (workspace) => includeInModule(workspace, model, module, entity, registration.list),
      },
    ];
  }
  if (SCOPE_CODES.has(diagnostic.code)) {
    return scopeRepair(model, diagnostic, entity);
  }
  if (STUB_CODES.has(diagnostic.code)) {
    return stubRepair(model, diagnostic);
  }
  return [];
}

const SCOPE_CODES = new Set<DiagnosticCode>(["UNKNOWN_ELEMENT", "UNKNOWN_PIPE", "UNKNOWN_PARTIAL", "ROUTE_COMPONENT_NOT_IN_SCOPE"]);
const STUB_CODES = new Set<DiagnosticCode>(["ROUTE_PARAM_NOT_INPUT", "STATIC_PATHS_MISSING", "STATIC_PAGE_WITHOUT_HEAD"]);

/**
 * Something exists but is not visible where it is used: export it from the
 * module that declares it, and import that module where it is used.
 */
function scopeRepair(model: SemanticModel, diagnostic: Diagnostic, entity: Entity): RepairCandidate[] {
  const data = diagnostic.data ?? {};
  const provider = model.entities.find((candidate) =>
    diagnostic.code === "UNKNOWN_ELEMENT"
      ? candidate.kind === "component" && candidate.selector === data["selector"]
      : diagnostic.code === "UNKNOWN_PIPE"
        ? candidate.kind === "pipe" && candidate.pipeName === data["pipe"]
        : diagnostic.code === "UNKNOWN_PARTIAL"
          ? candidate.kind === "partial" && candidate.name === data["partial"]
          : candidate.id === data["component"],
  );
  if (!provider) {
    return []; // nothing by that name exists: not a scope problem
  }
  const consumerId = data["module"] ?? (entity.kind === "router" ? entity.module : null);
  const consumer = modulesOf(model).find((module) => module.id === consumerId);
  const providerModuleId = "module" in provider ? provider.module : null;
  const owner = modulesOf(model).find((module) => module.id === providerModuleId);
  const base = { code: diagnostic.code, entity: entity.id };
  if (!consumer || !owner) {
    const reason = owner ? "the module using it is unknown" : `${provider.name} is not declared by any module`;
    return [{ ...base, description: `Cannot make ${provider.name} visible: ${reason}.`, command: null, applicable: false, reason }];
  }
  if (owner.id === consumer.id) {
    return [];
  }
  if (owner.loadedBy.length > 0) {
    const reason = `${owner.name} is lazily loaded; importing it eagerly would bundle it up front. Move ${provider.name} into a shared module.`;
    return [{ ...base, description: `Cannot make ${provider.name} visible to ${consumer.name}: ${reason}`, command: null, applicable: false, reason }];
  }
  const exported = owner.exports.includes(provider.id);
  const imported = consumer.imports.includes(owner.id);
  const commands = [
    ...(exported ? [] : [`mds module export ${owner.name} ${provider.name}`]),
    ...(imported ? [] : [`mds module import ${consumer.name} ${owner.name}`]),
  ];
  return [
    {
      ...base,
      description: `Make ${provider.name} visible to ${consumer.name}: ${[...(exported ? [] : [`export it from ${owner.name}`]), ...(imported ? [] : [`import ${owner.name} into ${consumer.name}`])].join(" and ")}.`,
      command: commands.join("; ") || null,
      applicable: commands.length > 0,
      ...(commands.length ? {} : { reason: "already exported and imported; refresh the index" }),
      apply: (workspace) => {
        if (!exported) {
          exportFromModule(workspace, model, owner, provider);
        }
        if (!imported) {
          importModule(workspace, model, consumer, owner);
        }
      },
    },
  ];
}

/** Adds the member a diagnostic says is missing, as a stub for the developer or agent to complete. */
function stubRepair(model: SemanticModel, diagnostic: Diagnostic): RepairCandidate[] {
  const data = diagnostic.data ?? {};
  const component = model.entities.find((candidate) => candidate.id === data["component"]);
  if (!component || component.kind !== "component") {
    return [];
  }
  const file = component.source.file;
  const base = { code: diagnostic.code, entity: component.id, command: null, applicable: true };
  const title = component.name.replace(/(Page|Component)$/, "").replace(/([a-z0-9])([A-Z])/g, "$1 $2");
  switch (diagnostic.code) {
    case "ROUTE_PARAM_NOT_INPUT": {
      const param = data["param"]!;
      return [
        {
          ...base,
          description: `Add @Input() ${param} = "" to ${component.name} to receive the ':${param}' route parameter.`,
          apply: (workspace) => {
            let text = workspace.read(file);
            if (hasClassMember(text, file, component.name, param)) {
              return;
            }
            text = addNamedImport(text, file, "Input", "@midasjs/core");
            text = addClassMember(text, file, component.name, `@Input() ${param} = "";`);
            workspace.update(file, text, `add @Input() ${param} to ${component.name}`);
          },
        },
      ];
    }
    case "STATIC_PATHS_MISSING":
      return [
        {
          ...base,
          description: `Add a static paths() stub to ${component.name}; fill it with the parameter values to render for '${data["route"]}'.`,
          apply: (workspace) => {
            let text = workspace.read(file);
            if (hasClassMember(text, file, component.name, "paths")) {
              return;
            }
            text = addTypeImport(text, file, "RouteParams", "@midasjs/core");
            text = addClassMember(
              text,
              file,
              component.name,
              `/** Parameter values to render at build time for '${data["route"]}'. */\nstatic paths(): RouteParams[] {\n  return [];\n}`,
            );
            workspace.update(file, text, `add static paths() to ${component.name}`);
          },
        },
      ];
    case "STATIC_PAGE_WITHOUT_HEAD":
      return [
        {
          ...base,
          description: `Add a head() stub to ${component.name} with a title; add a description too.`,
          apply: (workspace) => {
            let text = workspace.read(file);
            if (hasClassMember(text, file, component.name, "head")) {
              return;
            }
            text = addTypeImport(text, file, "HasHead", "@midasjs/core");
            text = addTypeImport(text, file, "HeadDefinition", "@midasjs/core");
            text = addImplements(text, file, component.name, "HasHead");
            text = addClassMember(text, file, component.name, `head(): HeadDefinition {\n  return { title: ${JSON.stringify(title)} };\n}`);
            workspace.update(file, text, `add head() to ${component.name}`);
          },
        },
      ];
  }
  return [];
}

/** Repairs Midas knows for the model's current diagnostics. */
export function findRepairs(model: SemanticModel): Repair[] {
  return collect(model).map(({ apply: _apply, ...repair }) => repair);
}

function collect(model: SemanticModel): RepairCandidate[] {
  const seen = new Set<string>();
  return [...model.diagnostics.flatMap((diagnostic) => candidateFor(model, diagnostic)), ...serviceRepairs(model)].filter((repair) => {
    const key = repair.command ?? `${repair.code}|${repair.entity}|${repair.description}`;
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
}

/** The application's root module: neither imported by another module nor lazily loaded. */
function rootModule(model: SemanticModel): ModuleEntity | undefined {
  const modules = modulesOf(model);
  const bootstrapped = modules.find((module) => module.id === model.application?.module);
  if (bootstrapped) {
    return bootstrapped;
  }
  const imported = new Set(modules.flatMap((module) => module.imports));
  const roots = modules.filter((module) => !imported.has(module.id) && module.loadedBy.length === 0);
  return roots.length === 1 ? roots[0] : roots.find((module) => module.router !== null);
}

/**
 * SERVICE_NOT_REGISTERED: register each missing service once, where every
 * requester can resolve it. One requesting module gets it; requesters in
 * several modules share it through the root module (application scope),
 * which lazily loaded modules inherit. Registering it in each module instead
 * would give lazy modules separate instances and split the service's state.
 */
function serviceRepairs(model: SemanticModel): RepairCandidate[] {
  const services = new Map(
    model.entities.filter((entity): entity is Extract<Entity, { kind: "service" }> => entity.kind === "service").map((service) => [service.id, service]),
  );
  const requesters = new Map<string, Entity[]>();
  for (const diagnostic of model.diagnostics) {
    const entity = model.entities.find((candidate) => candidate.id === diagnostic.entity);
    if (diagnostic.code !== "SERVICE_NOT_REGISTERED" || !entity || !("dependencies" in entity)) {
      continue;
    }
    for (const dependency of entity.dependencies) {
      const service = services.get(dependency.target ?? "");
      if (service && service.providedBy.length === 0) {
        const list = requesters.get(service.id) ?? [];
        if (!list.includes(entity)) {
          list.push(entity);
        }
        requesters.set(service.id, list);
      }
    }
  }
  const repairs: RepairCandidate[] = [];
  for (const [serviceId, users] of requesters) {
    const service = services.get(serviceId)!;
    const names = users.map((user) => user.name).join(", ");
    const homes = new Set<ModuleEntity | null>();
    let reason: string | undefined;
    for (const user of users) {
      if ("module" in user && user.module) {
        homes.add(modulesOf(model).find((module) => module.id === user.module) ?? null);
      } else if (user.kind === "abstract-component") {
        reason = `${user.name} is an Abstract Component with no module of its own`;
      } else {
        const nearest = nearestModule(model, user.source.file);
        homes.add(nearest.module);
        reason ??= nearest.module ? undefined : `${user.name}: ${nearest.reason}`;
      }
    }
    const single = homes.size === 1 ? [...homes][0] : null;
    const target = reason ? null : single ?? rootModule(model) ?? null;
    if (!target) {
      reason ??= "the requesters are in several modules and the application has no single root module";
      repairs.push({ code: "SERVICE_NOT_REGISTERED", entity: serviceId, description: `Cannot choose where to register ${service.name}: ${reason}.`, command: null, applicable: false, reason });
      continue;
    }
    const why = single ? `the module of ${names}` : `the root module, so ${names} share one instance`;
    repairs.push({
      code: "SERVICE_NOT_REGISTERED",
      entity: serviceId,
      description: `Register ${service.name} in ${target.name}, ${why}.`,
      command: `mds module include-service ${target.name} ${service.name}`,
      applicable: true,
      apply: (workspace) => includeInModule(workspace, model, target, service, "services"),
    });
  }
  return repairs;
}

/** One plan applying every applicable repair (optionally filtered by code or entity). */
export function planRepairs(
  root: string,
  model: SemanticModel,
  filter: { readonly code?: string; readonly entity?: string } = {},
): { readonly plan: ActionPlan; readonly repairs: readonly Repair[] } {
  const selected = collect(model).filter(
    (repair) =>
      repair.applicable &&
      (!filter.code || repair.code === filter.code) &&
      (!filter.entity || repair.entity === filter.entity || repair.entity.endsWith(`:${filter.entity}`)),
  );
  const workspace = new Workspace(root);
  for (const repair of selected) {
    repair.apply!(workspace);
  }
  return {
    plan: workspace.plan(`Apply ${selected.length} repair(s)`),
    repairs: selected.map(({ apply: _apply, ...repair }) => repair),
  };
}
