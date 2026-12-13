---
title: Error codes
summary: Every error and diagnostic code, what it means, and how to fix it.
---

Every error Midas reports has a stable code: `MidasError.code` at runtime, `code` on each diagnostic from `mds verify` and the build, and `error.code` in a failed `mds` command's `--json` output. A code never changes meaning; new codes may be added in minor releases.

Look up one code with `mds docs show error-codes --section <CODE>`. This page is generated from the catalog in the source by `npm run docs:reference`.

## Application structure

### ALREADY_DECLARED

The entity is already declared by a module; an entity is declared by exactly one. To use it elsewhere, export it from its module and import that module (`mds module export`, `mds module import`).

Reported from `mds` commands.

### ARCHITECTURE_RULE

The project breaks one of its own architecture rules from `midas.config.json`. The message names the rule and says why it exists; change the code to follow it, or change the rule if it no longer fits. `mds rule list` shows the rules.

Reported in `mds verify` and the build.

### BEHAVIOR_IN_MULTIPLE_MODULES

A Behavior is declared by more than one module; each is declared by exactly one. Keep one declaration, export it from that module, and import the module where it is needed.

Reported at runtime, in `mds verify` and the build.

### BEHAVIOR_NOT_IN_MODULE

A Behavior is not declared by any module, so nothing can use it. Declare it in the module of its feature (`mds repair list` suggests which), or delete it.

Reported at runtime, in `mds verify` and the build.

### COMPONENT_IN_MULTIPLE_MODULES

A Component is declared by more than one module; each is declared by exactly one. Keep one declaration, export it from that module, and import the module where it is needed.

Reported at runtime, in `mds verify` and the build.

### COMPONENT_NOT_IN_MODULE

A Component is not declared by any module, so nothing can use it. Declare it in the module of its feature (`mds repair list` suggests which), or delete it.

Reported at runtime, in `mds verify` and the build, from `mds` commands.

### CONFIG_INVALID

`midas.config.json` is not valid: it is not JSON, or a rule is missing a key or has one it does not understand. The message says which rule and why.

Reported in `mds verify` and the build.

### DUPLICATE_ENTITY_NAME

Two entities share a class name, which makes `mds` references and documentation ambiguous. Rename one.

Reported in `mds verify` and the build.

### DUPLICATE_PARTIAL

Two Partial Views with the same name are visible in one module (registered there or exported by imported modules). Rename one, or stop importing one of them.

Reported at runtime.

### DUPLICATE_PIPE

Two pipes with the same template name are visible in one module. Rename one with `@Pipe({ name })`, or stop importing one of them.

Reported at runtime, in `mds verify` and the build.

### DUPLICATE_SELECTOR

Two components with the same selector are visible in one module, so an element could mean either. Give one a different selector.

Reported at runtime, in `mds verify` and the build.

### EXPORT_NOT_DECLARED

A module exports something it neither declares nor imports. Declare it in that module, or remove it from `exports`.

Reported at runtime, in `mds verify` and the build.

### EXPORT_NOT_IMPORTED

A module re-exports another module's entity without importing that module. Add the module to `imports`, or remove the export.

Reported at runtime.

### INVALID_PARTIAL_NAME

A Partial View file must be kebab-case and named `<name>.partial.html`.

Reported at runtime, in `mds verify` and the build, from `mds` commands.

### PARTIAL_IN_MULTIPLE_MODULES

A Partial View is declared by more than one module; each is declared by exactly one. Keep one declaration, export it from that module, and import the module where it is needed.

Reported at runtime, in `mds verify` and the build.

### PARTIAL_NOT_COMPILED

A module's Partial View was not compiled. The Midas Vite plugin must process the module's file: check that `midas()` is in the Vite config and the file is part of the build.

Reported at runtime.

### PARTIAL_NOT_FOUND

A module lists a Partial View file that does not exist. Fix the path in `partials` (relative to the module file), or create the file.

Reported in `mds verify` and the build.

### PARTIAL_NOT_IN_MODULE

A Partial View is not declared by any module, so nothing can use it. Declare it in the module of its feature (`mds repair list` suggests which), or delete it.

Reported at runtime, in `mds verify` and the build.

### PIPE_IN_MULTIPLE_MODULES

A Pipe is declared by more than one module; each is declared by exactly one. Keep one declaration, export it from that module, and import the module where it is needed.

Reported at runtime, in `mds verify` and the build.

### PIPE_NAME_RESERVED

A pipe uses the name of a built-in pipe (`date`, `number`, `currency`, `percent`, `upper`, `lower`, `json`). Choose another name.

Reported at runtime, in `mds verify` and the build.

### PIPE_NOT_IN_MODULE

A Pipe is not declared by any module, so nothing can use it. Declare it in the module of its feature (`mds repair list` suggests which), or delete it.

Reported at runtime, in `mds verify` and the build.

### ROUTER_IN_MULTIPLE_MODULES

A Router is declared by more than one module; each is declared by exactly one. Keep one declaration, export it from that module, and import the module where it is needed.

Reported at runtime, in `mds verify` and the build.

### ROUTER_NOT_IN_MODULE

A Router is not declared by any module, so nothing can use it. Declare it in the module of its feature (`mds repair list` suggests which), or delete it.

Reported at runtime, in `mds verify` and the build.

## Classes and decorators

### ABSTRACT_COMPONENT_NOT_ABSTRACT

An `@AbstractComponent` class must be declared `abstract class`.

Reported in `mds verify` and the build.

### ANONYMOUS_ENTITY

A class with a Midas decorator has no name. Give the class a name.

Reported in `mds verify` and the build.

### BEHAVIOR_LIFECYCLE_HOOK

A Behavior defines a Component lifecycle hook (`onInit`, `onChanges`, `onDestroy`). Behaviors have no lifecycle of their own: the owning Component calls them, and `dispose()` handles cleanup.

Reported in `mds verify` and the build.

### COMPONENT_EXTENDS_COMPONENT

A Component extends another concrete Component. Move the shared code into an `@AbstractComponent` that both extend.

Reported at runtime, in `mds verify` and the build.

### COMPONENT_IS_ABSTRACT

An abstract class is decorated with `@Component`. Use `@AbstractComponent` for abstract base classes.

Reported in `mds verify` and the build.

### GUARD_MISSING_CAN_ACTIVATE

A Guard must implement `canActivate(context)`.

Reported in `mds verify` and the build.

### INVALID_MEMBER_DECORATOR

`@Input()` or `@Output()` is on something other than a public, non-static field with a string name. Move it to a field.

Reported at runtime.

### INVALID_PIPE_NAME

A pipe's `name` must be a string that is a valid identifier, such as `timeAgo`.

Reported at runtime, in `mds verify` and the build.

### INVALID_SELECTOR

A selector must contain a hyphen (custom element names need one), must not start with `partial-`, and must not be `router-outlet`.

Reported at runtime, from `mds` commands.

### METADATA_NOT_STATIC

Decorator options must be readable without running code: use literals, identifiers, and arrays, not function calls or computed values.

Reported in `mds verify` and the build.

### MODEL_HAS_BEHAVIOR

A `@Model` declares a method or setter. Models are data only (fields, a constructor, and getters); move behavior into a Service.

Reported in `mds verify` and the build.

### MULTIPLE_ENTITY_DECORATORS

A class has more than one Midas entity decorator (for example `@Component` and `@Service`). Keep one.

Reported at runtime, in `mds verify` and the build.

### NOT_A_BEHAVIOR

A class used as a Behavior is not decorated with `@Behavior`.

Reported at runtime.

### NOT_A_COMPONENT

A class used as a Component (mounted, routed to, or placed) is not decorated with `@Component` or `@Page`.

Reported at runtime.

### NOT_A_GUARD

A class in a route's `guards` is not decorated with `@Guard`.

Reported at runtime.

### NOT_A_MODULE

A class used as a module (the root module, an import, or a lazy route's target) is not decorated with `@Module`.

Reported at runtime.

### NOT_A_PIPE

A class used as a pipe is not decorated with `@Pipe`.

Reported at runtime.

### NOT_A_ROUTER

A module's `router` is not decorated with `@Router`.

Reported at runtime.

### PIPE_MISSING_TRANSFORM

A Pipe must implement `transform(value, ...args)`.

Reported in `mds verify` and the build.

### TYPESCRIPT

A TypeScript error in the project's source files. The message is TypeScript's; `mds verify` reports these together with Midas's own checks.

Reported in `mds verify` and the build.

## Dependency injection

### BEHAVIOR_DEPENDENCY_NOT_ALLOWED

A Behavior injects something other than `ChangeDetector`. Behaviors are driven by their owning Component: let the Component inject the service, set the Behavior's state, and handle its events.

Reported at runtime, in `mds verify` and the build.

### BEHAVIOR_NOT_INJECTABLE

Something other than a Component injects a Behavior. Only Components own Behaviors.

Reported at runtime, in `mds verify` and the build.

### DEPENDENCIES_NOT_COMPILED

A class has constructor parameters but was not compiled, so its dependencies are unknown. The Midas Vite plugin must process its file: check that `midas()` is in the Vite config.

Reported at runtime.

### DEPENDENCY_CYCLE

Services depend on each other in a circle, so none can be constructed first. Break the cycle, for example by moving the shared part into a third service.

Reported at runtime.

### DEPENDENCY_NOT_INJECTABLE

A constructor parameter cannot be injected here, for example `ChangeDetector` in a Service (it belongs to Components, Behaviors, and Pipes) or a parameter typed with an interface. Type dependencies with classes.

Reported in `mds verify` and the build.

### DEPENDENCY_TYPE_ONLY

A dependency's class is imported with `import type`, which disappears at runtime. Use a regular import.

Reported in `mds verify` and the build.

### SERVICE_NOT_REGISTERED

Nothing provides a service that is injected. Register it in `services` of the module (or component) whose scope should share one instance; the root module's services are app-wide. `mds repair list` suggests where.

Reported at runtime, in `mds verify` and the build.

## Views and templates

### BEHAVIOR_ALREADY_ATTACHED

A Behavior instance is placed in a view more than once. Place each Behavior with one `<behavior>` element; create another Behavior for a second copy.

Reported at runtime.

### BEHAVIOR_HAS_NO_VIEW

A view places a Behavior that has no view. Give the Behavior a view, or use it from code only.

Reported at runtime.

### BEHAVIOR_VIEW_NOT_ALLOWED

A Behavior's view contains a Component, Behavior, or `<router-outlet>`. Behavior views contain native elements and Partial Views only.

Reported in `mds verify` and the build.

### CHANGE_DETECTION_LOOP

Views kept changing while being checked, usually because a getter or binding creates a new value (or changes state) every time it is read. Make bindings return stable values.

Reported at runtime.

### COMPONENT_NOT_COMPILED

A Component was not compiled, so it has no view code. The Midas Vite plugin must process its file: check that `midas()` is in the Vite config.

Reported at runtime.

### INPUT_NOT_DECLARED

A binding sets an input the component or Partial View does not declare. Check the name, or add `@Input()` to the component field (`@input` for a Partial View).

Reported at runtime, in `mds verify` and the build.

### ISLAND_BINDING

An island has an output or two-way binding. On a static page nothing can receive its events; pass data to islands with inputs only.

Reported in `mds verify` and the build.

### ISLAND_INPUT_NOT_SERIALIZABLE

An island's input value cannot be written to JSON, so it cannot be passed to the browser. Pass plain data (strings, numbers, booleans, arrays, objects).

Reported at runtime.

### ISLAND_INPUTS_INVALID

An island's serialized inputs in the static HTML are malformed. Rebuild the site; the HTML may have been edited by hand.

Reported at runtime.

### ISLAND_NOT_COMPONENT

The `island` attribute is on something other than a component element.

Reported in `mds verify` and the build.

### NOT_ITERABLE

A `*for` expression produced a value that is not iterable. Bind it to an array (or another iterable).

Reported at runtime.

### OUTPUT_NOT_DECLARED

A two-way binding `[(name)]` on a component needs an `@Output() nameChange`.

Reported in `mds verify` and the build.

### OUTPUT_NOT_EMITTER

A component field marked `@Output()` is not an `EventEmitter`. Initialize it with `new EventEmitter<T>()`.

Reported at runtime.

### PAGE_USED_AS_ELEMENT

A view places a Page as an element. Pages are navigation destinations: route to them, or move the shared markup into a Component.

Reported at runtime, in `mds verify` and the build.

### PARTIAL_BINDING_NOT_ALLOWED

A Partial View contains events, two-way or `[field]` bindings, `<behavior>`, or `<router-outlet>`. Partial Views are presentation only; use a Component or Behavior for interaction.

Reported in `mds verify` and the build.

### PARTIAL_HEADER

`@PartialView` must appear once, as the first directive of a Partial View file.

Reported in `mds verify` and the build.

### PARTIAL_INPUT_MISSING

A Partial View is placed without one of its required inputs. Bind it, or give the input a default in the partial's header.

Reported in `mds verify` and the build.

### PARTIAL_UNKNOWN_IDENTIFIER

A Partial View uses a name it does not declare. Declare it as an input: `@input name: Type`.

Reported in `mds verify` and the build.

### STYLES_NOT_FOUND

The `styles` file does not exist. Fix the path (relative to the class file) or create the file.

Reported in `mds verify` and the build.

### STYLES_WITHOUT_VIEW

A class has `styles` but no `view` of its own. Styles belong with the view they style: move `styles` to the class that declares the view.

Reported in `mds verify` and the build.

### TEMPLATE_EXPRESSION

A template expression cannot be parsed, or uses syntax templates do not allow. See the template syntax reference (`mds docs show template-syntax --section expressions`).

Reported in `mds verify` and the build.

### TEMPLATE_SYNTAX

A view's HTML or binding syntax is invalid, for example an unclosed element or a malformed `*for`. See the template syntax reference (`mds docs show template-syntax`).

Reported in `mds verify` and the build.

### TEMPLATE_TYPE

A template expression has a TypeScript type error, such as a misspelled member or a value of the wrong type for an input. The message is TypeScript's.

Reported in `mds verify` and the build.

### TWO_WAY_UNSUPPORTED

`[(name)]` is used where two-way binding is not supported. It works for `value` and `checked` on `<input>`, `value` on `<textarea>` and `<select>`, and component inputs with a matching `nameChange` output. For forms, prefer `[field]`.

Reported in `mds verify` and the build.

### UNKNOWN_ELEMENT

A view uses an element with a hyphen that is not a component visible to its module. Declare the component in this module, or export it from its module and import that module. `mds repair list` shows the fix.

Reported at runtime, in `mds verify` and the build.

### UNKNOWN_PARTIAL

A view places `<partial-name>` that is not a Partial View visible to its module. Register it in `partials`, or export it from another module and import that module.

Reported at runtime, in `mds verify` and the build.

### UNKNOWN_PIPE

A view uses a pipe that is neither built in nor visible to its module. Declare the pipe in this module, or export it from its module and import that module.

Reported at runtime, in `mds verify` and the build.

### UNSAFE_BINDING

The binding could insert HTML or script from a string (`[innerHTML]`, `[outerHTML]`, `[srcdoc]`, or an `on*` property), which Midas never does. Render the content with bindings and elements instead.

Reported in `mds verify` and the build.

### VIEW_NOT_ATTACHED

Internal: a view was updated after being removed from the page. Please report it with the steps that cause it.

Reported at runtime.

### VIEW_NOT_FOUND

The `view` file does not exist. Fix the path (relative to the class file) or create the file.

Reported in `mds verify` and the build.

## Forms

### FIELD_BINDING_NOT_FIELD

A `[field]` binding produced something other than a `Field`. Bind it to a Field, for example `form.fields.email`.

Reported at runtime.

### FIELD_UNSUPPORTED

`[field]` is on an element other than `<input>`, `<textarea>`, or `<select>`. On a Component element, `[field]` is an ordinary input named `field`.

Reported in `mds verify` and the build.

## Routing

### AMBIGUOUS_ROUTE

A route reference matches more than one route. Use the full path, as `mds route list` shows it.

Reported from `mds` commands.

### COMPONENT_NOT_VISIBLE

The route target is not visible to the module that owns the router. Declare it there, or export it from its module and import that module.

Reported from `mds` commands.

### DUPLICATE_ROUTE

A route repeats an earlier route's path and has no children, so it can never match. Remove one.

Reported in `mds verify` and the build.

### INVALID_REFERENCE

A route's `component` is not a Component or Page class. Point it at a Page (or Component).

Reported in `mds verify` and the build.

### INVALID_ROUTE

A `@Router` needs a `routes` array literal, so routes can be read without running code.

Reported in `mds verify` and the build.

### LAZY_MODULE

The module is lazily loaded by a route, so importing it eagerly would bundle it up front. Move what you need into a small shared module and import that instead.

Reported from `mds` commands.

### LAZY_MODULE_ALSO_EAGER

A module is lazily loaded but also imported eagerly, so it is bundled up front anyway. Remove it from `imports`.

Reported in `mds verify` and the build.

### LAZY_MODULE_HAS_NO_ROUTER

A lazily loaded module declares no `router`, so it has no routes to show. Add a router (`mds router create`).

Reported at runtime, in `mds verify` and the build.

### LAZY_MODULE_NOT_FOUND

A lazy route's `load` must import a file that exports exactly one `@Module`. Check the import path and the file's exports.

Reported at runtime, in `mds verify` and the build.

### MODULE_HAS_NO_ROUTER

The module has no router, so it cannot be loaded lazily. Create one first (`mds router create <Name> --module <Module>`).

Reported from `mds` commands.

### MODULE_HAS_ROUTER

The module already declares a router; a module has one. Add routes to that router instead.

Reported from `mds` commands.

### MODULE_IMPORTED_EAGERLY

The module is imported by another module, so it is already bundled up front. Remove that import before loading it lazily.

Reported from `mds` commands.

### NAVIGATION_NO_MATCH

No route matches the URL. Add a `**` route (a not-found page) to handle unknown URLs.

Reported at runtime.

### PAGE_NOT_ROUTED

A Page is not rendered by any route, so it can never be shown. Add a route (`mds route add`), or remove the page.

Reported in `mds verify` and the build.

### PARENT_IS_LAZY

The parent route lazily loads a module. Add the route to that module's router instead.

Reported from `mds` commands.

### PARENT_NOT_GROUP

The parent route has no children; giving it some would turn its component into a layout that needs a `<router-outlet>`. Edit the routes by hand if that is intended.

Reported from `mds` commands.

### REDIRECT_LOOP

Guards kept redirecting, so navigation never settled. Check that guards do not redirect to routes that redirect back.

Reported at runtime.

### ROUTE_COMPONENT_NOT_IN_SCOPE

A route renders a component that is not visible to the router's module. Declare it there, or export it from its module and import that module. `mds repair list` shows the fix.

Reported in `mds verify` and the build.

### ROUTE_EXISTS

A route with that path already exists.

Reported from `mds` commands.

### ROUTE_IS_STATIC

The route is rendered to a static file, which is public, so it cannot be guarded. Render it in the single-page app instead, or do not guard it.

Reported from `mds` commands.

### ROUTE_NOT_EDITABLE

The route is not written as an element of a `routes` array literal, so `mds` cannot edit it safely. Edit it by hand.

Reported from `mds` commands.

### ROUTE_NOT_FOUND

No route matches the reference (by full path or component). `mds route list` shows the routes.

Reported from `mds` commands.

### ROUTE_NOT_MATCHED

No route matches the URL given to `mds route resolve`.

Reported from `mds` commands.

### ROUTE_PARAM_NOT_INPUT

A route parameter (such as `:id`) has no matching `@Input()` on the routed component, so the value is lost. Add the input (`mds repair apply` adds it).

Reported in `mds verify` and the build.

### ROUTE_SOURCE_NOT_FOUND

The route moved since the index was built. Run `mds index refresh` and try again.

Reported from `mds` commands.

### ROUTER_NOT_FOUND

The application has no root router. Pass `--router`, or create one.

Reported from `mds` commands.

### ROUTER_UNREACHABLE

A router is never used: its module is neither the root module nor lazily loaded by a route. Route to the module, or remove the router.

Reported in `mds verify` and the build.

### ROUTING_NOT_CONFIGURED

Navigation was used, but the root module declares no router. Add one with `router: AppRouter`.

Reported at runtime.

### WILDCARD_NOT_LAST

A route follows a `**` route, so it can never match. Move the `**` route last.

Reported in `mds verify` and the build.

## Static pages

### SEO_DUPLICATE_TITLE

Several static pages share a title. Give each page a distinct title in `head()`.

Reported in `mds verify` and the build.

### SEO_H1

A static page does not have exactly one `<h1>`. Search engines and screen readers use it as the page's main heading; give each page one.

Reported in `mds verify` and the build.

### SEO_MISSING_DESCRIPTION

A static page has no meta description. Return `description` from `head()`.

Reported in `mds verify` and the build.

### SEO_MISSING_TITLE

A static page has no `<title>`. Return `title` from `head()`.

Reported in `mds verify` and the build.

### STATIC_ISLAND_UNRESOLVED

An island on a static page could not be traced to its source, so its script cannot be bundled. Make sure the island's component is declared by a module and placed in a compiled view.

Reported in `mds verify` and the build.

### STATIC_NO_APPLICATION

The static build's entry did not create a Midas `Application`. Point `static.entry` at the file that creates it (usually `src/main.ts`).

Reported in `mds verify` and the build.

### STATIC_NO_SITE_URL

No site URL is configured, so `sitemap.xml` and absolute canonical URLs are skipped. Set `midas({ static: { siteUrl } })`.

Reported in `mds verify` and the build.

### STATIC_PAGE_WITHOUT_HEAD

A static page has no `head()`, so it has no title or description. Implement `HasHead` (`mds repair apply` adds a stub).

Reported in `mds verify` and the build.

### STATIC_PATHS_INVALID

`static paths()` returned a value without every route parameter. Return one object per page, with a value for each parameter.

Reported at runtime.

### STATIC_PATHS_MISSING

A static route has parameters, but no routed component declares `static paths()` to list the pages to render. Add it (`mds repair apply` adds a stub).

Reported at runtime, in `mds verify` and the build.

### STATIC_PLAN_FAILED

The static build could not work out which pages to render. The message says why.

Reported in `mds verify` and the build.

### STATIC_RENDER_ERROR

An error was thrown while rendering a static page. The message is the error; it is usually in a component's `onInit` or a service it calls.

Reported in `mds verify` and the build.

### STATIC_RENDER_TIMEOUT

A static page did not finish loading in time, usually because a promise never settles. Fix the pending work, or raise `static.timeout`.

Reported in `mds verify` and the build.

### STATIC_ROUTE_GUARDED

A static route is guarded. Static files are public, so a guard cannot protect them: remove the guard, or render the route in the single-page app.

Reported at runtime, in `mds verify` and the build.

### STATIC_ROUTE_REDIRECTED

Rendering a static page ended at a different URL, because a guard or navigation redirected. Static pages cannot redirect.

Reported in `mds verify` and the build.

## Testing

### ELEMENT_NOT_FOUND

A tester action or `get()` found no element for the selector. Check the selector, and whether the element is rendered yet (`await tester.settle()`).

Reported at runtime.

### OPTION_NOT_FOUND

`tester.select()` found no option with that text, value, or index. The message lists the options.

Reported at runtime.

### TESTER_NEEDS_DOM

The testers need a DOM. With Vitest, add `// @vitest-environment jsdom` at the top of the test file.

Reported at runtime.

## mds commands

### AMBIGUOUS_NAME

The name matches more than one entity. Use the full id the message lists, such as `component:BookCardComponent`.

Reported from `mds` commands.

### CONFLICTING_OPTIONS

Options were given that cannot be combined. The message says which.

Reported from `mds` commands.

### DOC_NOT_FOUND

No documentation page has that name. `mds docs list` lists the pages; the message suggests similar ones.

Reported from `mds` commands.

### DOC_SECTION_NOT_FOUND

The page has no section with that heading. The message lists the sections.

Reported from `mds` commands.

### DOCS_UNAVAILABLE

This installation of `@midasjs/cli` has no bundled documentation. Reinstall the package.

Reported from `mds` commands.

### ENTITY_EXISTS

An entity with that name already exists.

Reported from `mds` commands.

### ENTITY_FILE_SHARED

The entity's file also exports other declarations, so deleting the file would delete them too. Move them (or the entity) to their own file first.

Reported from `mds` commands.

### ENTITY_IN_USE

The entity is still used, and the message lists where (views, routes, imports). Remove those uses first; `mds` never leaves the project broken.

Reported from `mds` commands.

### ENTITY_NOT_FOUND

No entity of that kind has that name. The `list` command for the kind shows the names; the kind suffix (`Component`, `Service`) is optional.

Reported from `mds` commands.

### ENTITY_SOURCE_NOT_FOUND

The entity is no longer where the index says. Run `mds index refresh` and try again.

Reported from `mds` commands.

### FILE_CHANGED

A file changed while the action was being planned. Run the action again.

Reported from `mds` commands.

### FILE_EXISTS

The action would create a file that already exists; actions never overwrite files. Choose another name, or remove the file.

Reported from `mds` commands.

### FILE_NOT_FOUND

The file does not exist. Paths are relative to the project root.

Reported from `mds` commands.

### GIT_FAILED

`--changed` and `--since` ask `git` which files changed, and it failed: the project may not be a git repository, or the reference may not exist.

Reported from `mds` commands.

### INTERNAL_ERROR

An unexpected error in `mds`. Please report it with the command and its output.

Reported from `mds` commands.

### INVALID_ARGUMENTS

The command got the wrong number of arguments. `mds describe <command>` shows its usage.

Reported from `mds` commands.

### INVALID_IMPORT

The import is not possible, for example a module importing itself.

Reported from `mds` commands.

### INVALID_NAME

The name is not valid for what is being created: entity names are PascalCase (`UserEditor`), Partial Views and projects kebab-case (`user-card`, `my-app`).

Reported from `mds` commands.

### MISSING_OPTION_VALUE

An option that takes a value was given without one.

Reported from `mds` commands.

### MODULE_REQUIRED

This kind of entity must be declared by a module, and `mds` could not choose one. Pass `--module`.

Reported from `mds` commands.

### NAME_TAKEN

Another entity already has the new name.

Reported from `mds` commands.

### NO_COMMAND

No command was given. `mds guide` is a good start; `mds capabilities` lists every command.

Reported from `mds` commands.

### NO_TEST_RUNNER

No test runner (Vitest or Jest) is in `package.json`, so `mds` cannot write a test. Install one: `npm install -D vitest jsdom`.

Reported from `mds` commands.

### NOT_DECLARED_HERE

The entity is declared by another module, so this module cannot export it. Export it from the module that declares it.

Reported from `mds` commands.

### OPTION_ALREADY_SET

The decorator already sets that option. Edit it by hand to change it.

Reported from `mds` commands.

### OPTIONS_NOT_EDITABLE

The decorator's options are not an object literal, so `mds` cannot edit them safely. Edit the source by hand.

Reported from `mds` commands.

### PAGE_SELECTOR

Pages have no selector to choose: they are not placed in views, and their element name follows the class name.

Reported from `mds` commands.

### PROJECT_CONFIG_INVALID

The project's `tsconfig.json` has errors. The message is TypeScript's.

Reported from `mds` commands.

### PROJECT_NOT_FOUND

No `tsconfig.json` was found. Run `mds` in the project directory, or pass `--root <dir>`.

Reported from `mds` commands.

### REMOVE_UNSUPPORTED

`mds` cannot remove this kind of entity (modules and routers hold other entities). Edit the source directly.

Reported from `mds` commands.

### SAME_NAME

The entity already has that name.

Reported from `mds` commands.

### SELECTOR_REQUIRED

The selector derived from the name has no hyphen (custom element names need one). Pass `--selector`, such as `app-header`.

Reported from `mds` commands.

### SELECTOR_TAKEN

Another component already uses that selector.

Reported from `mds` commands.

### TARGET_NOT_EMPTY

The project directory exists and is not empty. Choose another name or `--dir`.

Reported from `mds` commands.

### TEST_RUNNER_FAILED

`mds test run` started the test runner, but it produced no report, usually because its configuration failed to load. The message ends with the runner's output; run the command it suggests to see everything.

Reported from `mds` commands.

### UNKNOWN_COMMAND

There is no such command. `mds capabilities` lists every command.

Reported from `mds` commands.

### UNKNOWN_KIND

The prefix of an entity id is not an entity kind. Kinds are `component`, `page`, `service`, `module`, and the others `mds capabilities` lists.

Reported from `mds` commands.

### UNKNOWN_OPERATION

`mds describe` got an operation that does not exist. `mds capabilities` lists them.

Reported from `mds` commands.

### UNKNOWN_OPTION

The command has no such option. `mds describe <command>` lists its options.

Reported from `mds` commands.

### UNKNOWN_TEMPLATE

There is no project template with that name. The templates are `app` and `site`.

Reported from `mds` commands.

### URL_LOOKS_LIKE_FILE_PATH

A route argument looks like a Windows file path: Git Bash rewrites arguments that start with `/`. Leave out the leading slash (`about` instead of `/about`), or set `MSYS_NO_PATHCONV=1`.

Reported from `mds` commands.

### WRONG_KIND

The entity is a different kind than the command expects, such as a service given to `module include-component`.

Reported from `mds` commands.
