import type { Diagnostic, SourceLocation } from "../diagnostics.js";

/**
 * The semantic application model: a derived, regenerable index over canonical
 * source. Source code always wins; this model can be deleted and rebuilt.
 *
 * Schema evolution: add optional fields freely; bump `schemaVersion` only for
 * changes that break existing readers.
 */
export interface SemanticModel {
  readonly schemaVersion: 1;
  /** Revision of the analyzer that produced this model; an index from another revision is re-analyzed. */
  readonly analyzer?: number;
  /** Absolute project root. All `file` paths in the model are relative to it, using `/`. */
  readonly root: string;
  readonly entities: readonly Entity[];
  readonly diagnostics: readonly Diagnostic[];
  /** Relative path -> content hash, for every analyzed source, view, and partial file. */
  readonly sources: Readonly<Record<string, string>>;
  /** How the application starts, from `new Application(...)` and `.mount(...)` in source. */
  readonly application?: ApplicationBootstrap;
  /** Test files (`*.spec.ts`, `*.test.ts`) and the entities each imports. Absent in indexes written before slice 6. */
  readonly tests?: readonly TestEntry[];
}

export interface ApplicationBootstrap {
  /** The root module passed to `new Application(...)`. */
  readonly module: EntityId | null;
  /** Components passed to `.mount(...)`. */
  readonly roots: readonly EntityId[];
  /** Where the application is created (normally `main.ts`). */
  readonly entry: SourceLocation | null;
}

export interface TestEntry {
  /** Relative path of the test file. */
  readonly file: string;
  /** Entities the test file imports directly. */
  readonly imports: readonly EntityId[];
}

export type EntityKind =
  | "module"
  | "component"
  | "abstract-component"
  | "behavior"
  | "partial"
  | "service"
  | "router"
  | "guard"
  | "pipe"
  | "model";

/**
 * A Pipe used in a view: `pipe:<ClassName>` for application pipes, or
 * `framework:pipe:<name>` for built-in pipes such as `date`.
 */
export type PipeReference = EntityId;

/** `<kind>:<ClassName>` (or `partial:<name>`), e.g. `component:CounterComponent`. */
export type EntityId = string;

interface EntityBase {
  readonly id: EntityId;
  readonly kind: EntityKind;
  readonly name: string;
  readonly source: SourceLocation;
}

export interface Dependency {
  /** Constructor parameter name. */
  readonly parameter: string;
  /** Type name as written in source. */
  readonly type: string;
  /** Resolved entity, or `framework:<Name>` for framework tokens; `null` if unresolved. */
  readonly target: EntityId | null;
  /** Set when the dependency is declared by an ancestor's constructor. */
  readonly inheritedFrom?: EntityId;
}

export interface Member {
  readonly name: string;
  /** Declared or inferred TypeScript type, as text. */
  readonly type: string;
  readonly source: SourceLocation;
  /** Set when declared by an ancestor Abstract Component. */
  readonly inheritedFrom?: EntityId;
}

export interface ModuleEntity extends EntityBase {
  readonly kind: "module";
  readonly components: readonly EntityId[];
  readonly behaviors: readonly EntityId[];
  readonly partials: readonly EntityId[];
  readonly services: readonly EntityId[];
  readonly pipes: readonly EntityId[];
  readonly imports: readonly EntityId[];
  readonly exports: readonly EntityId[];
  /** This module's route table. */
  readonly router: EntityId | null;
  /** Full paths of routes that lazily load this module. */
  readonly loadedBy: readonly string[];
}

/** Members shared by Components and Abstract Components. */
interface ComponentLike extends EntityBase {
  /** Own view file, if declared. */
  readonly view: { readonly file: string } | null;
  /** Own scoped styles file (`styles` option), if declared. */
  readonly styles: { readonly file: string } | null;
  readonly inputs: readonly Member[];
  readonly outputs: readonly Member[];
  readonly dependencies: readonly Dependency[];
  /** Behaviors this class owns (injected through its constructor). */
  readonly behaviors: readonly EntityId[];
  /** Lifecycle hooks this class implements directly. */
  readonly lifecycle: readonly string[];
  /** Base class as written, e.g. `EntityEditorComponent<User>`. */
  readonly extends: string | null;
  /** The base class when it is an Abstract Component. */
  readonly base: EntityId | null;
}

export interface ComponentEntity extends ComponentLike {
  readonly kind: "component";
  readonly selector: string | null;
  /** Declaring module, or `null` when not declared by any module. */
  readonly module: EntityId | null;
  /** Services scoped to this component (`@Component({ services })`). */
  readonly services: readonly EntityId[];
  /** The view actually rendered: own, or inherited (see `viewInheritedFrom`). */
  readonly renderedView: { readonly file: string } | null;
  readonly viewInheritedFrom: EntityId | null;
  /** Components used in the rendered view. */
  readonly uses: readonly EntityId[];
  /** Partial Views used in the rendered view. */
  readonly partials: readonly EntityId[];
  /** Full paths of routes that render this component. */
  readonly routes: readonly string[];
  /** Declared with `@Page`: a navigation destination. */
  readonly page: boolean;
  /** Implements `head()` (directly or inherited). */
  readonly head: boolean;
  /** Declares `static paths()` for parameterized static routes. */
  readonly staticPaths: boolean;
  /** Components placed as islands (`<x-y island>`) in the rendered view. */
  readonly islands: readonly EntityId[];
  /** Pipes used in the rendered view. */
  readonly pipes: readonly PipeReference[];
}

export interface AbstractComponentEntity extends ComponentLike {
  readonly kind: "abstract-component";
  /** Abstract members that concrete subclasses must implement. */
  readonly abstractMembers: readonly string[];
}

export interface BehaviorEntity extends EntityBase {
  readonly kind: "behavior";
  readonly module: EntityId | null;
  readonly view: { readonly file: string } | null;
  /** Scoped styles file (`styles` option), if declared. */
  readonly styles: { readonly file: string } | null;
  readonly dependencies: readonly Dependency[];
  /** Components that inject this Behavior. */
  readonly ownedBy: readonly EntityId[];
  /** Components used in the Behavior's view. */
  readonly uses: readonly EntityId[];
  /** Pipes used in the Behavior's view. */
  readonly pipes: readonly PipeReference[];
}

export interface PartialInput {
  readonly name: string;
  readonly type: string;
  /** Default value source; inputs with a default are optional. */
  readonly default: string | null;
}

export interface PartialEntity extends EntityBase {
  readonly kind: "partial";
  /** Registering module, or `null` when unregistered. */
  readonly module: EntityId | null;
  /** Element name, e.g. `partial-user-card`. */
  readonly element: string;
  readonly inputs: readonly PartialInput[];
  /** Components used in the partial. */
  readonly uses: readonly EntityId[];
  /** Pipes used in the partial. */
  readonly pipes: readonly PipeReference[];
}

export interface ServiceEntity extends EntityBase {
  readonly kind: "service";
  readonly dependencies: readonly Dependency[];
  /** Modules and components that register this service. */
  readonly providedBy: readonly EntityId[];
}

export interface RouteEntry {
  /** Path as declared, relative to the parent route. */
  readonly path: string;
  /** Path from the application root (using the router's first mount point). */
  readonly fullPath: string;
  readonly component: EntityId | null;
  readonly guards: readonly EntityId[];
  /** Parameters declared by this route's own path. */
  readonly params: readonly string[];
  /** Lazy loading target, for `load: () => import(...)` routes. */
  readonly lazy: { readonly specifier: string; readonly module: EntityId | null } | null;
  readonly children: readonly RouteEntry[];
  /** `static`: rendered to HTML at build time (declared here or inherited from an ancestor route). */
  readonly render: "static" | "spa";
  readonly source: SourceLocation;
}

export interface RouterEntity extends EntityBase {
  readonly kind: "router";
  /** Owning module. */
  readonly module: EntityId | null;
  /** Full paths where this router's routes are mounted (`/` for the root router). */
  readonly mountedAt: readonly string[];
  readonly routes: readonly RouteEntry[];
}

export interface GuardEntity extends EntityBase {
  readonly kind: "guard";
  readonly dependencies: readonly Dependency[];
  /** Full paths of routes this guard protects. */
  readonly usedBy: readonly string[];
}

export interface PipeEntity extends EntityBase {
  readonly kind: "pipe";
  /** Name used in templates: `{{ value | name(args) }}`. */
  readonly pipeName: string;
  /** Pure pipes run again only when their value or arguments change. */
  readonly pure: boolean;
  /** Declaring module. */
  readonly module: EntityId | null;
  readonly dependencies: readonly Dependency[];
  /** `transform()` parameters after the piped value, and its return type. */
  readonly signature: string | null;
  /** Components, Behaviors, and Partials whose views use this pipe. */
  readonly usedBy: readonly EntityId[];
}

export interface ModelEntity extends EntityBase {
  readonly kind: "model";
  /** `@Model` class, or an interface / type alias marked `/** @model *\/`. */
  readonly form: "class" | "interface" | "type";
  /** Fields, constructor parameter properties, and getters. */
  readonly fields: readonly Member[];
  /** Entities whose source refers to this Model (types of inputs, fields, parameters, other Models). */
  readonly usedBy: readonly EntityId[];
}

export type Entity =
  | ModuleEntity
  | ComponentEntity
  | AbstractComponentEntity
  | BehaviorEntity
  | PartialEntity
  | ServiceEntity
  | RouterEntity
  | GuardEntity
  | PipeEntity
  | ModelEntity;
