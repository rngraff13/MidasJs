/**
 * Every stable error and diagnostic code in Midas, with what it means and how
 * to fix it. Codes never change meaning; new codes may be added in minor
 * releases. The documentation's error code reference is generated from this
 * table (`npm run docs:reference`).
 *
 * Where a code can appear:
 * - `runtime`: thrown as a `MidasError` in the browser, in tests, or while rendering static pages;
 * - `check`: reported by `mds verify` and the build (compile-time diagnostics);
 * - `mds`: returned by an `mds` command that cannot do what was asked (`{ ok: false, error }`).
 *
 * The runtime imports this module only for its types, so the descriptions add
 * nothing to application bundles.
 */

export type ErrorCodeArea = "runtime" | "check" | "mds";

export type ErrorCodeGroup =
  | "Application structure"
  | "Classes and decorators"
  | "Dependency injection"
  | "Views and templates"
  | "Forms"
  | "Routing"
  | "Static pages"
  | "Testing"
  | "mds commands";

export interface ErrorCodeInfo {
  readonly group: ErrorCodeGroup;
  readonly areas: readonly ErrorCodeArea[];
  /** What the code means and how to fix it. */
  readonly description: string;
}

type Declarable = "COMPONENT" | "BEHAVIOR" | "PARTIAL" | "ROUTER" | "PIPE";
const DECLARABLES: readonly Declarable[] = ["COMPONENT", "BEHAVIOR", "PARTIAL", "ROUTER", "PIPE"];
const declarableName = (kind: Declarable) => (kind === "PARTIAL" ? "Partial View" : `${kind[0]}${kind.slice(1).toLowerCase()}`);

/** `COMPONENT_NOT_IN_MODULE`, `PIPE_IN_MULTIPLE_MODULES`, and the other per-kind declaration codes. */
const DECLARATION_CODES = Object.fromEntries(
  DECLARABLES.flatMap((kind) => [
    [
      `${kind}_NOT_IN_MODULE`,
      {
        group: "Application structure",
        areas: kind === "COMPONENT" ? ["runtime", "check", "mds"] : ["runtime", "check"],
        description: `A ${declarableName(kind)} is not declared by any module, so nothing can use it. Declare it in the module of its feature (\`mds repair list\` suggests which), or delete it.`,
      },
    ],
    [
      `${kind}_IN_MULTIPLE_MODULES`,
      {
        group: "Application structure",
        areas: ["runtime", "check"],
        description: `A ${declarableName(kind)} is declared by more than one module; each is declared by exactly one. Keep one declaration, export it from that module, and import the module where it is needed.`,
      },
    ],
  ]),
) as unknown as Record<`${Declarable}_NOT_IN_MODULE` | `${Declarable}_IN_MULTIPLE_MODULES`, ErrorCodeInfo & { readonly areas: readonly ("runtime" | "check" | "mds")[] }>;

const CODES = {
  // ---- Application structure -------------------------------------------------
  ARCHITECTURE_RULE: { group: "Application structure", areas: ["check"], description: "The project breaks one of its own architecture rules from `midas.config.json`. The message names the rule and says why it exists; change the code to follow it, or change the rule if it no longer fits. `mds rule list` shows the rules." },
  CONFIG_INVALID: { group: "Application structure", areas: ["check"], description: "`midas.config.json` is not valid: it is not JSON, or a rule is missing a key or has one it does not understand. The message says which rule and why." },
  ALREADY_DECLARED: { group: "Application structure", areas: ["mds"], description: "The entity is already declared by a module; an entity is declared by exactly one. To use it elsewhere, export it from its module and import that module (`mds module export`, `mds module import`)." },
  DUPLICATE_ENTITY_NAME: { group: "Application structure", areas: ["check"], description: "Two entities share a class name, which makes `mds` references and documentation ambiguous. Rename one." },
  DUPLICATE_PARTIAL: { group: "Application structure", areas: ["runtime"], description: "Two Partial Views with the same name are visible in one module (registered there or exported by imported modules). Rename one, or stop importing one of them." },
  DUPLICATE_PIPE: { group: "Application structure", areas: ["runtime", "check"], description: "Two pipes with the same template name are visible in one module. Rename one with `@Pipe({ name })`, or stop importing one of them." },
  DUPLICATE_SELECTOR: { group: "Application structure", areas: ["runtime", "check"], description: "Two components with the same selector are visible in one module, so an element could mean either. Give one a different selector." },
  EXPORT_NOT_DECLARED: { group: "Application structure", areas: ["runtime", "check"], description: "A module exports something it neither declares nor imports. Declare it in that module, or remove it from `exports`." },
  EXPORT_NOT_IMPORTED: { group: "Application structure", areas: ["runtime"], description: "A module re-exports another module's entity without importing that module. Add the module to `imports`, or remove the export." },
  PARTIAL_NOT_FOUND: { group: "Application structure", areas: ["check"], description: "A module lists a Partial View file that does not exist. Fix the path in `partials` (relative to the module file), or create the file." },
  PARTIAL_NOT_COMPILED: { group: "Application structure", areas: ["runtime"], description: "A module's Partial View was not compiled. The Midas Vite plugin must process the module's file: check that `midas()` is in the Vite config and the file is part of the build." },
  PIPE_NAME_RESERVED: { group: "Application structure", areas: ["runtime", "check"], description: "A pipe uses the name of a built-in pipe (`date`, `number`, `currency`, `percent`, `upper`, `lower`, `json`). Choose another name." },
  ...DECLARATION_CODES,

  // ---- Classes and decorators ------------------------------------------------
  ABSTRACT_COMPONENT_NOT_ABSTRACT: { group: "Classes and decorators", areas: ["check"], description: "An `@AbstractComponent` class must be declared `abstract class`." },
  ANONYMOUS_ENTITY: { group: "Classes and decorators", areas: ["check"], description: "A class with a Midas decorator has no name. Give the class a name." },
  BEHAVIOR_LIFECYCLE_HOOK: { group: "Classes and decorators", areas: ["check"], description: "A Behavior defines a Component lifecycle hook (`onInit`, `onChanges`, `onDestroy`). Behaviors have no lifecycle of their own: the owning Component calls them, and `dispose()` handles cleanup." },
  COMPONENT_EXTENDS_COMPONENT: { group: "Classes and decorators", areas: ["runtime", "check"], description: "A Component extends another concrete Component. Move the shared code into an `@AbstractComponent` that both extend." },
  COMPONENT_IS_ABSTRACT: { group: "Classes and decorators", areas: ["check"], description: "An abstract class is decorated with `@Component`. Use `@AbstractComponent` for abstract base classes." },
  GUARD_MISSING_CAN_ACTIVATE: { group: "Classes and decorators", areas: ["check"], description: "A Guard must implement `canActivate(context)`." },
  INVALID_MEMBER_DECORATOR: { group: "Classes and decorators", areas: ["runtime"], description: "`@Input()` or `@Output()` is on something other than a public, non-static field with a string name. Move it to a field." },
  INVALID_PIPE_NAME: { group: "Classes and decorators", areas: ["runtime", "check"], description: "A pipe's `name` must be a string that is a valid identifier, such as `timeAgo`." },
  INVALID_SELECTOR: { group: "Classes and decorators", areas: ["runtime", "mds"], description: "A selector must contain a hyphen (custom element names need one), must not start with `partial-`, and must not be `router-outlet`." },
  METADATA_NOT_STATIC: { group: "Classes and decorators", areas: ["check"], description: "Decorator options must be readable without running code: use literals, identifiers, and arrays, not function calls or computed values." },
  MODEL_HAS_BEHAVIOR: { group: "Classes and decorators", areas: ["check"], description: "A `@Model` declares a method or setter. Models are data only (fields, a constructor, and getters); move behavior into a Service." },
  MULTIPLE_ENTITY_DECORATORS: { group: "Classes and decorators", areas: ["runtime", "check"], description: "A class has more than one Midas entity decorator (for example `@Component` and `@Service`). Keep one." },
  NOT_A_BEHAVIOR: { group: "Classes and decorators", areas: ["runtime"], description: "A class used as a Behavior is not decorated with `@Behavior`." },
  NOT_A_COMPONENT: { group: "Classes and decorators", areas: ["runtime"], description: "A class used as a Component (mounted, routed to, or placed) is not decorated with `@Component` or `@Page`." },
  NOT_A_GUARD: { group: "Classes and decorators", areas: ["runtime"], description: "A class in a route's `guards` is not decorated with `@Guard`." },
  NOT_A_MODULE: { group: "Classes and decorators", areas: ["runtime"], description: "A class used as a module (the root module, an import, or a lazy route's target) is not decorated with `@Module`." },
  NOT_A_PIPE: { group: "Classes and decorators", areas: ["runtime"], description: "A class used as a pipe is not decorated with `@Pipe`." },
  NOT_A_ROUTER: { group: "Classes and decorators", areas: ["runtime"], description: "A module's `router` is not decorated with `@Router`." },
  PIPE_MISSING_TRANSFORM: { group: "Classes and decorators", areas: ["check"], description: "A Pipe must implement `transform(value, ...args)`." },

  // ---- Dependency injection ---------------------------------------------------
  BEHAVIOR_DEPENDENCY_NOT_ALLOWED: { group: "Dependency injection", areas: ["runtime", "check"], description: "A Behavior injects something other than `ChangeDetector`. Behaviors are driven by their owning Component: let the Component inject the service, set the Behavior's state, and handle its events." },
  BEHAVIOR_NOT_INJECTABLE: { group: "Dependency injection", areas: ["runtime", "check"], description: "Something other than a Component injects a Behavior. Only Components own Behaviors." },
  DEPENDENCIES_NOT_COMPILED: { group: "Dependency injection", areas: ["runtime"], description: "A class has constructor parameters but was not compiled, so its dependencies are unknown. The Midas Vite plugin must process its file: check that `midas()` is in the Vite config." },
  DEPENDENCY_CYCLE: { group: "Dependency injection", areas: ["runtime"], description: "Services depend on each other in a circle, so none can be constructed first. Break the cycle, for example by moving the shared part into a third service." },
  DEPENDENCY_NOT_INJECTABLE: { group: "Dependency injection", areas: ["check"], description: "A constructor parameter cannot be injected here, for example `ChangeDetector` in a Service (it belongs to Components, Behaviors, and Pipes) or a parameter typed with an interface. Type dependencies with classes." },
  DEPENDENCY_TYPE_ONLY: { group: "Dependency injection", areas: ["check"], description: "A dependency's class is imported with `import type`, which disappears at runtime. Use a regular import." },
  SERVICE_NOT_REGISTERED: { group: "Dependency injection", areas: ["runtime", "check"], description: "Nothing provides a service that is injected. Register it in `services` of the module (or component) whose scope should share one instance; the root module's services are app-wide. `mds repair list` suggests where." },

  // ---- Views and templates ---------------------------------------------------
  BEHAVIOR_ALREADY_ATTACHED: { group: "Views and templates", areas: ["runtime"], description: "A Behavior instance is placed in a view more than once. Place each Behavior with one `<behavior>` element; create another Behavior for a second copy." },
  BEHAVIOR_HAS_NO_VIEW: { group: "Views and templates", areas: ["runtime"], description: "A view places a Behavior that has no view. Give the Behavior a view, or use it from code only." },
  BEHAVIOR_VIEW_NOT_ALLOWED: { group: "Views and templates", areas: ["check"], description: "A Behavior's view contains a Component, Behavior, or `<router-outlet>`. Behavior views contain native elements and Partial Views only." },
  CHANGE_DETECTION_LOOP: { group: "Views and templates", areas: ["runtime"], description: "Views kept changing while being checked, usually because a getter or binding creates a new value (or changes state) every time it is read. Make bindings return stable values." },
  COMPONENT_NOT_COMPILED: { group: "Views and templates", areas: ["runtime"], description: "A Component was not compiled, so it has no view code. The Midas Vite plugin must process its file: check that `midas()` is in the Vite config." },
  INPUT_NOT_DECLARED: { group: "Views and templates", areas: ["runtime", "check"], description: "A binding sets an input the component or Partial View does not declare. Check the name, or add `@Input()` to the component field (`@input` for a Partial View)." },
  ISLAND_BINDING: { group: "Views and templates", areas: ["check"], description: "An island has an output or two-way binding. On a static page nothing can receive its events; pass data to islands with inputs only." },
  ISLAND_INPUTS_INVALID: { group: "Views and templates", areas: ["runtime"], description: "An island's serialized inputs in the static HTML are malformed. Rebuild the site; the HTML may have been edited by hand." },
  ISLAND_INPUT_NOT_SERIALIZABLE: { group: "Views and templates", areas: ["runtime"], description: "An island's input value cannot be written to JSON, so it cannot be passed to the browser. Pass plain data (strings, numbers, booleans, arrays, objects)." },
  ISLAND_NOT_COMPONENT: { group: "Views and templates", areas: ["check"], description: "The `island` attribute is on something other than a component element." },
  NOT_ITERABLE: { group: "Views and templates", areas: ["runtime"], description: "A `*for` expression produced a value that is not iterable. Bind it to an array (or another iterable)." },
  OUTPUT_NOT_DECLARED: { group: "Views and templates", areas: ["check"], description: "A two-way binding `[(name)]` on a component needs an `@Output() nameChange`." },
  OUTPUT_NOT_EMITTER: { group: "Views and templates", areas: ["runtime"], description: "A component field marked `@Output()` is not an `EventEmitter`. Initialize it with `new EventEmitter<T>()`." },
  PAGE_USED_AS_ELEMENT: { group: "Views and templates", areas: ["runtime", "check"], description: "A view places a Page as an element. Pages are navigation destinations: route to them, or move the shared markup into a Component." },
  PARTIAL_BINDING_NOT_ALLOWED: { group: "Views and templates", areas: ["check"], description: "A Partial View contains events, two-way or `[field]` bindings, `<behavior>`, or `<router-outlet>`. Partial Views are presentation only; use a Component or Behavior for interaction." },
  PARTIAL_HEADER: { group: "Views and templates", areas: ["check"], description: "`@PartialView` must appear once, as the first directive of a Partial View file." },
  PARTIAL_INPUT_MISSING: { group: "Views and templates", areas: ["check"], description: "A Partial View is placed without one of its required inputs. Bind it, or give the input a default in the partial's header." },
  PARTIAL_UNKNOWN_IDENTIFIER: { group: "Views and templates", areas: ["check"], description: "A Partial View uses a name it does not declare. Declare it as an input: `@input name: Type`." },
  STYLES_NOT_FOUND: { group: "Views and templates", areas: ["check"], description: "The `styles` file does not exist. Fix the path (relative to the class file) or create the file." },
  STYLES_WITHOUT_VIEW: { group: "Views and templates", areas: ["check"], description: "A class has `styles` but no `view` of its own. Styles belong with the view they style: move `styles` to the class that declares the view." },
  TEMPLATE_EXPRESSION: { group: "Views and templates", areas: ["check"], description: "A template expression cannot be parsed, or uses syntax templates do not allow. See the template syntax reference (`mds docs show template-syntax --section expressions`)." },
  TEMPLATE_SYNTAX: { group: "Views and templates", areas: ["check"], description: "A view's HTML or binding syntax is invalid, for example an unclosed element or a malformed `*for`. See the template syntax reference (`mds docs show template-syntax`)." },
  TYPESCRIPT: { group: "Classes and decorators", areas: ["check"], description: "A TypeScript error in the project's source files. The message is TypeScript's; `mds verify` reports these together with Midas's own checks." },
  TEMPLATE_TYPE: { group: "Views and templates", areas: ["check"], description: "A template expression has a TypeScript type error, such as a misspelled member or a value of the wrong type for an input. The message is TypeScript's." },
  TWO_WAY_UNSUPPORTED: { group: "Views and templates", areas: ["check"], description: "`[(name)]` is used where two-way binding is not supported. It works for `value` and `checked` on `<input>`, `value` on `<textarea>` and `<select>`, and component inputs with a matching `nameChange` output. For forms, prefer `[field]`." },
  UNKNOWN_ELEMENT: { group: "Views and templates", areas: ["runtime", "check"], description: "A view uses an element with a hyphen that is not a component visible to its module. Declare the component in this module, or export it from its module and import that module. `mds repair list` shows the fix." },
  UNKNOWN_PARTIAL: { group: "Views and templates", areas: ["runtime", "check"], description: "A view places `<partial-name>` that is not a Partial View visible to its module. Register it in `partials`, or export it from another module and import that module." },
  UNKNOWN_PIPE: { group: "Views and templates", areas: ["runtime", "check"], description: "A view uses a pipe that is neither built in nor visible to its module. Declare the pipe in this module, or export it from its module and import that module." },
  UNSAFE_BINDING: { group: "Views and templates", areas: ["check"], description: "The binding could insert HTML or script from a string (`[innerHTML]`, `[outerHTML]`, `[srcdoc]`, or an `on*` property), which Midas never does. Render the content with bindings and elements instead." },
  VIEW_NOT_ATTACHED: { group: "Views and templates", areas: ["runtime"], description: "Internal: a view was updated after being removed from the page. Please report it with the steps that cause it." },
  VIEW_NOT_FOUND: { group: "Views and templates", areas: ["check"], description: "The `view` file does not exist. Fix the path (relative to the class file) or create the file." },

  // ---- Forms ------------------------------------------------------------------
  FIELD_BINDING_NOT_FIELD: { group: "Forms", areas: ["runtime"], description: "A `[field]` binding produced something other than a `Field`. Bind it to a Field, for example `form.fields.email`." },
  FIELD_UNSUPPORTED: { group: "Forms", areas: ["check"], description: "`[field]` is on an element other than `<input>`, `<textarea>`, or `<select>`. On a Component element, `[field]` is an ordinary input named `field`." },

  // ---- Routing ---------------------------------------------------------------
  AMBIGUOUS_ROUTE: { group: "Routing", areas: ["mds"], description: "A route reference matches more than one route. Use the full path, as `mds route list` shows it." },
  COMPONENT_NOT_VISIBLE: { group: "Routing", areas: ["mds"], description: "The route target is not visible to the module that owns the router. Declare it there, or export it from its module and import that module." },
  DUPLICATE_ROUTE: { group: "Routing", areas: ["check"], description: "A route repeats an earlier route's path and has no children, so it can never match. Remove one." },
  INVALID_REFERENCE: { group: "Routing", areas: ["check"], description: "A route's `component` is not a Component or Page class. Point it at a Page (or Component)." },
  INVALID_ROUTE: { group: "Routing", areas: ["check"], description: "A `@Router` needs a `routes` array literal, so routes can be read without running code." },
  LAZY_MODULE: { group: "Routing", areas: ["mds"], description: "The module is lazily loaded by a route, so importing it eagerly would bundle it up front. Move what you need into a small shared module and import that instead." },
  LAZY_MODULE_ALSO_EAGER: { group: "Routing", areas: ["check"], description: "A module is lazily loaded but also imported eagerly, so it is bundled up front anyway. Remove it from `imports`." },
  LAZY_MODULE_HAS_NO_ROUTER: { group: "Routing", areas: ["runtime", "check"], description: "A lazily loaded module declares no `router`, so it has no routes to show. Add a router (`mds router create`)." },
  LAZY_MODULE_NOT_FOUND: { group: "Routing", areas: ["runtime", "check"], description: "A lazy route's `load` must import a file that exports exactly one `@Module`. Check the import path and the file's exports." },
  MODULE_HAS_NO_ROUTER: { group: "Routing", areas: ["mds"], description: "The module has no router, so it cannot be loaded lazily. Create one first (`mds router create <Name> --module <Module>`)." },
  MODULE_HAS_ROUTER: { group: "Routing", areas: ["mds"], description: "The module already declares a router; a module has one. Add routes to that router instead." },
  MODULE_IMPORTED_EAGERLY: { group: "Routing", areas: ["mds"], description: "The module is imported by another module, so it is already bundled up front. Remove that import before loading it lazily." },
  NAVIGATION_NO_MATCH: { group: "Routing", areas: ["runtime"], description: "No route matches the URL. Add a `**` route (a not-found page) to handle unknown URLs." },
  PAGE_NOT_ROUTED: { group: "Routing", areas: ["check"], description: "A Page is not rendered by any route, so it can never be shown. Add a route (`mds route add`), or remove the page." },
  PARENT_IS_LAZY: { group: "Routing", areas: ["mds"], description: "The parent route lazily loads a module. Add the route to that module's router instead." },
  PARENT_NOT_GROUP: { group: "Routing", areas: ["mds"], description: "The parent route has no children; giving it some would turn its component into a layout that needs a `<router-outlet>`. Edit the routes by hand if that is intended." },
  REDIRECT_LOOP: { group: "Routing", areas: ["runtime"], description: "Guards kept redirecting, so navigation never settled. Check that guards do not redirect to routes that redirect back." },
  ROUTE_COMPONENT_NOT_IN_SCOPE: { group: "Routing", areas: ["check"], description: "A route renders a component that is not visible to the router's module. Declare it there, or export it from its module and import that module. `mds repair list` shows the fix." },
  ROUTE_EXISTS: { group: "Routing", areas: ["mds"], description: "A route with that path already exists." },
  ROUTE_IS_STATIC: { group: "Routing", areas: ["mds"], description: "The route is rendered to a static file, which is public, so it cannot be guarded. Render it in the single-page app instead, or do not guard it." },
  ROUTE_NOT_EDITABLE: { group: "Routing", areas: ["mds"], description: "The route is not written as an element of a `routes` array literal, so `mds` cannot edit it safely. Edit it by hand." },
  ROUTE_NOT_FOUND: { group: "Routing", areas: ["mds"], description: "No route matches the reference (by full path or component). `mds route list` shows the routes." },
  ROUTE_NOT_MATCHED: { group: "Routing", areas: ["mds"], description: "No route matches the URL given to `mds route resolve`." },
  ROUTE_PARAM_NOT_INPUT: { group: "Routing", areas: ["check"], description: "A route parameter (such as `:id`) has no matching `@Input()` on the routed component, so the value is lost. Add the input (`mds repair apply` adds it)." },
  ROUTE_SOURCE_NOT_FOUND: { group: "Routing", areas: ["mds"], description: "The route moved since the index was built. Run `mds index refresh` and try again." },
  ROUTER_NOT_FOUND: { group: "Routing", areas: ["mds"], description: "The application has no root router. Pass `--router`, or create one." },
  ROUTER_UNREACHABLE: { group: "Routing", areas: ["check"], description: "A router is never used: its module is neither the root module nor lazily loaded by a route. Route to the module, or remove the router." },
  ROUTING_NOT_CONFIGURED: { group: "Routing", areas: ["runtime"], description: "Navigation was used, but the root module declares no router. Add one with `router: AppRouter`." },
  WILDCARD_NOT_LAST: { group: "Routing", areas: ["check"], description: "A route follows a `**` route, so it can never match. Move the `**` route last." },

  // ---- Static pages ----------------------------------------------------------
  SEO_DUPLICATE_TITLE: { group: "Static pages", areas: ["check"], description: "Several static pages share a title. Give each page a distinct title in `head()`." },
  SEO_MISSING_DESCRIPTION: { group: "Static pages", areas: ["check"], description: "A static page has no meta description. Return `description` from `head()`." },
  SEO_H1: { group: "Static pages", areas: ["check"], description: "A static page does not have exactly one `<h1>`. Search engines and screen readers use it as the page's main heading; give each page one." },
  SEO_MISSING_TITLE: { group: "Static pages", areas: ["check"], description: "A static page has no `<title>`. Return `title` from `head()`." },
  STATIC_ISLAND_UNRESOLVED: { group: "Static pages", areas: ["check"], description: "An island on a static page could not be traced to its source, so its script cannot be bundled. Make sure the island's component is declared by a module and placed in a compiled view." },
  STATIC_NO_APPLICATION: { group: "Static pages", areas: ["check"], description: "The static build's entry did not create a Midas `Application`. Point `static.entry` at the file that creates it (usually `src/main.ts`)." },
  STATIC_NO_SITE_URL: { group: "Static pages", areas: ["check"], description: "No site URL is configured, so `sitemap.xml` and absolute canonical URLs are skipped. Set `midas({ static: { siteUrl } })`." },
  STATIC_PAGE_WITHOUT_HEAD: { group: "Static pages", areas: ["check"], description: "A static page has no `head()`, so it has no title or description. Implement `HasHead` (`mds repair apply` adds a stub)." },
  STATIC_PATHS_INVALID: { group: "Static pages", areas: ["runtime"], description: "`static paths()` returned a value without every route parameter. Return one object per page, with a value for each parameter." },
  STATIC_PATHS_MISSING: { group: "Static pages", areas: ["runtime", "check"], description: "A static route has parameters, but no routed component declares `static paths()` to list the pages to render. Add it (`mds repair apply` adds a stub)." },
  STATIC_PLAN_FAILED: { group: "Static pages", areas: ["check"], description: "The static build could not work out which pages to render. The message says why." },
  STATIC_RENDER_ERROR: { group: "Static pages", areas: ["check"], description: "An error was thrown while rendering a static page. The message is the error; it is usually in a component's `onInit` or a service it calls." },
  STATIC_RENDER_TIMEOUT: { group: "Static pages", areas: ["check"], description: "A static page did not finish loading in time, usually because a promise never settles. Fix the pending work, or raise `static.timeout`." },
  STATIC_ROUTE_GUARDED: { group: "Static pages", areas: ["runtime", "check"], description: "A static route is guarded. Static files are public, so a guard cannot protect them: remove the guard, or render the route in the single-page app." },
  STATIC_ROUTE_REDIRECTED: { group: "Static pages", areas: ["check"], description: "Rendering a static page ended at a different URL, because a guard or navigation redirected. Static pages cannot redirect." },

  // ---- Testing ---------------------------------------------------------------
  ELEMENT_NOT_FOUND: { group: "Testing", areas: ["runtime"], description: "A tester action or `get()` found no element for the selector. Check the selector, and whether the element is rendered yet (`await tester.settle()`)." },
  OPTION_NOT_FOUND: { group: "Testing", areas: ["runtime"], description: "`tester.select()` found no option with that text, value, or index. The message lists the options." },
  TESTER_NEEDS_DOM: { group: "Testing", areas: ["runtime"], description: "The testers need a DOM. With Vitest, add `// @vitest-environment jsdom` at the top of the test file." },

  // ---- mds commands ------------------------------------------------------------
  AMBIGUOUS_NAME: { group: "mds commands", areas: ["mds"], description: "The name matches more than one entity. Use the full id the message lists, such as `component:BookCardComponent`." },
  CONFLICTING_OPTIONS: { group: "mds commands", areas: ["mds"], description: "Options were given that cannot be combined. The message says which." },
  DOC_NOT_FOUND: { group: "mds commands", areas: ["mds"], description: "No documentation page has that name. `mds docs list` lists the pages; the message suggests similar ones." },
  DOC_SECTION_NOT_FOUND: { group: "mds commands", areas: ["mds"], description: "The page has no section with that heading. The message lists the sections." },
  DOCS_UNAVAILABLE: { group: "mds commands", areas: ["mds"], description: "This installation of `@midasjs/cli` has no bundled documentation. Reinstall the package." },
  ENTITY_EXISTS: { group: "mds commands", areas: ["mds"], description: "An entity with that name already exists." },
  ENTITY_FILE_SHARED: { group: "mds commands", areas: ["mds"], description: "The entity's file also exports other declarations, so deleting the file would delete them too. Move them (or the entity) to their own file first." },
  ENTITY_IN_USE: { group: "mds commands", areas: ["mds"], description: "The entity is still used, and the message lists where (views, routes, imports). Remove those uses first; `mds` never leaves the project broken." },
  ENTITY_NOT_FOUND: { group: "mds commands", areas: ["mds"], description: "No entity of that kind has that name. The `list` command for the kind shows the names; the kind suffix (`Component`, `Service`) is optional." },
  ENTITY_SOURCE_NOT_FOUND: { group: "mds commands", areas: ["mds"], description: "The entity is no longer where the index says. Run `mds index refresh` and try again." },
  FILE_CHANGED: { group: "mds commands", areas: ["mds"], description: "A file changed while the action was being planned. Run the action again." },
  FILE_EXISTS: { group: "mds commands", areas: ["mds"], description: "The action would create a file that already exists; actions never overwrite files. Choose another name, or remove the file." },
  FILE_NOT_FOUND: { group: "mds commands", areas: ["mds"], description: "The file does not exist. Paths are relative to the project root." },
  GIT_FAILED: { group: "mds commands", areas: ["mds"], description: "`--changed` and `--since` ask `git` which files changed, and it failed: the project may not be a git repository, or the reference may not exist." },
  INTERNAL_ERROR: { group: "mds commands", areas: ["mds"], description: "An unexpected error in `mds`. Please report it with the command and its output." },
  INVALID_ARGUMENTS: { group: "mds commands", areas: ["mds"], description: "The command got the wrong number of arguments. `mds describe <command>` shows its usage." },
  INVALID_IMPORT: { group: "mds commands", areas: ["mds"], description: "The import is not possible, for example a module importing itself." },
  INVALID_NAME: { group: "mds commands", areas: ["mds"], description: "The name is not valid for what is being created: entity names are PascalCase (`UserEditor`), Partial Views and projects kebab-case (`user-card`, `my-app`)." },
  INVALID_PARTIAL_NAME: { group: "Application structure", areas: ["runtime", "check", "mds"], description: "A Partial View file must be kebab-case and named `<name>.partial.html`." },
  MISSING_OPTION_VALUE: { group: "mds commands", areas: ["mds"], description: "An option that takes a value was given without one." },
  MODULE_REQUIRED: { group: "mds commands", areas: ["mds"], description: "This kind of entity must be declared by a module, and `mds` could not choose one. Pass `--module`." },
  NAME_TAKEN: { group: "mds commands", areas: ["mds"], description: "Another entity already has the new name." },
  NO_COMMAND: { group: "mds commands", areas: ["mds"], description: "No command was given. `mds guide` is a good start; `mds capabilities` lists every command." },
  NO_TEST_RUNNER: { group: "mds commands", areas: ["mds"], description: "No test runner (Vitest or Jest) is in `package.json`, so `mds` cannot write a test. Install one: `npm install -D vitest jsdom`." },
  NOT_DECLARED_HERE: { group: "mds commands", areas: ["mds"], description: "The entity is declared by another module, so this module cannot export it. Export it from the module that declares it." },
  OPTION_ALREADY_SET: { group: "mds commands", areas: ["mds"], description: "The decorator already sets that option. Edit it by hand to change it." },
  OPTIONS_NOT_EDITABLE: { group: "mds commands", areas: ["mds"], description: "The decorator's options are not an object literal, so `mds` cannot edit them safely. Edit the source by hand." },
  PAGE_SELECTOR: { group: "mds commands", areas: ["mds"], description: "Pages have no selector to choose: they are not placed in views, and their element name follows the class name." },
  PROJECT_CONFIG_INVALID: { group: "mds commands", areas: ["mds"], description: "The project's `tsconfig.json` has errors. The message is TypeScript's." },
  PROJECT_NOT_FOUND: { group: "mds commands", areas: ["mds"], description: "No `tsconfig.json` was found. Run `mds` in the project directory, or pass `--root <dir>`." },
  REMOVE_UNSUPPORTED: { group: "mds commands", areas: ["mds"], description: "`mds` cannot remove this kind of entity (modules and routers hold other entities). Edit the source directly." },
  SAME_NAME: { group: "mds commands", areas: ["mds"], description: "The entity already has that name." },
  SELECTOR_REQUIRED: { group: "mds commands", areas: ["mds"], description: "The selector derived from the name has no hyphen (custom element names need one). Pass `--selector`, such as `app-header`." },
  SELECTOR_TAKEN: { group: "mds commands", areas: ["mds"], description: "Another component already uses that selector." },
  TARGET_NOT_EMPTY: { group: "mds commands", areas: ["mds"], description: "The project directory exists and is not empty. Choose another name or `--dir`." },
  TEST_RUNNER_FAILED: { group: "mds commands", areas: ["mds"], description: "`mds test run` started the test runner, but it produced no report, usually because its configuration failed to load. The message ends with the runner's output; run the command it suggests to see everything." },
  UNKNOWN_COMMAND: { group: "mds commands", areas: ["mds"], description: "There is no such command. `mds capabilities` lists every command." },
  UNKNOWN_KIND: { group: "mds commands", areas: ["mds"], description: "The prefix of an entity id is not an entity kind. Kinds are `component`, `page`, `service`, `module`, and the others `mds capabilities` lists." },
  UNKNOWN_OPERATION: { group: "mds commands", areas: ["mds"], description: "`mds describe` got an operation that does not exist. `mds capabilities` lists them." },
  UNKNOWN_OPTION: { group: "mds commands", areas: ["mds"], description: "The command has no such option. `mds describe <command>` lists its options." },
  UNKNOWN_TEMPLATE: { group: "mds commands", areas: ["mds"], description: "There is no project template with that name. The templates are `app` and `site`." },
  URL_LOOKS_LIKE_FILE_PATH: { group: "mds commands", areas: ["mds"], description: "A route argument looks like a Windows file path: Git Bash rewrites arguments that start with `/`. Leave out the leading slash (`about` instead of `/about`), or set `MSYS_NO_PATHCONV=1`." },
  WRONG_KIND: { group: "mds commands", areas: ["mds"], description: "The entity is a different kind than the command expects, such as a service given to `module include-component`." },
} as const satisfies Record<string, ErrorCodeInfo>;

/** Every code, with its group, where it appears, and its description. */
export const ERROR_CODES: Readonly<Record<ErrorCode, ErrorCodeInfo>> = CODES;

export type ErrorCode = keyof typeof CODES;

type CodesIn<Area extends ErrorCodeArea> = {
  [Code in ErrorCode]: (typeof CODES)[Code] extends { readonly areas: readonly (infer A)[] } ? (Area extends A ? Code : never) : never;
}[ErrorCode];

/** Codes of `MidasError`, thrown in the browser, in tests, and while rendering static pages. */
export type RuntimeErrorCode = CodesIn<"runtime">;
/** Codes of diagnostics from `mds verify` and the build. */
export type DiagnosticCode = CodesIn<"check">;
/** Codes of failed `mds` commands. */
export type CommandErrorCode = CodesIn<"mds">;
