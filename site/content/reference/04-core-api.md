---
title: Core API
summary: Every export of @midasjs/core, generated from the source and its doc comments.
---

This page is generated from `@midasjs/core`'s exports and their doc comments by `npm run docs:reference`. Imports come from `@midasjs/core`:

```ts
import { Component, Input, Module } from "@midasjs/core";
```

## Decorators

### Module

```ts
function Module(options?: ModuleOptions): ClassDecorator
```

Declares an architectural and registration boundary.

### Component

```ts
function Component(options: ComponentOptions): ClassDecorator
```

Declares an independent UI unit with a view, lifecycle, and its own DI scope.

### Page

```ts
function Page(options?: PageOptions): ClassDecorator
```

Declares a Page: a Component that is a navigation destination. Pages are
routed (never placed by element tag), are registered in a module's
`components`, and typically implement `head()`. The selector defaults to
the class name in kebab case.

### AbstractComponent

```ts
function AbstractComponent(options?: AbstractComponentOptions): ClassDecorator
```

Declares an abstract base for Components: shared state, behavior,
dependencies, lifecycle implementations, and an optional default view.
Must decorate an `abstract class`.

### Behavior

```ts
function Behavior(options?: BehaviorOptions): ClassDecorator
```

Declares reusable presentation plus functionality. A Behavior exists only
inside the Component that injects it and is placed with `<behavior [use]>`.

### Service

```ts
function Service(): ClassDecorator
```

Declares an injectable class holding reusable non-UI logic or state.

### Router

```ts
function Router(options: RouterOptions): ClassDecorator
```

Declares a module's route table. Register it with `@Module({ router })`.

### Guard

```ts
function Guard(): ClassDecorator
```

Declares a routing-policy class implementing `CanActivate`. Guards use
constructor injection and are referenced from routes: `guards: [AuthGuard]`.

### Pipe

```ts
function Pipe(options?: PipeOptions): ClassDecorator
```

Declares a Pipe: a formatting Helper used in views as `{{ value | name(arg) }}`,
which calls `transform(value, arg)`. Pipes should be stateless and free of
side effects; they may use constructor injection.

### Model

```ts
function Model(): ClassDecorator
```

Marks a class as a Model: a data-only structure (fields, constructor,
getters; no methods or setters). It has no runtime behavior; it exists for
the semantic model, validation, and documentation. Interfaces and type
aliases are marked with a `/**

### Input

```ts
function Input(): FieldDecorator
```

Marks a Component field as settable from a parent view: `[name]="expr"`.

### Output

```ts
function Output(): FieldDecorator
```

Marks a Component `EventEmitter` field as listenable from a parent view: `(name)="..."`.

## Application and components

### Application

```ts
class Application
```

A running Midas application: the root module's graph, the application-scope
injector, navigation, and the components mounted into the page.

| Member | Description |
|---|---|
| `readonly rootModule: Type` | The root module this application was created with. |
| `readonly injector: Injector` | The application-scope injector. |
| `readonly navigation: Navigation` | Application navigation (routing). |
| `mount<T extends object>(component: Type<T>, container: Element): ComponentRef<T>` | Creates `component` inside `container` and renders it synchronously. When the root module declares a router, the first mount starts routing and performs the initial navigation (await `whenStable()` for it to finish). |
| `detectChanges(): void` | Checks all mounted components synchronously. |
| `whenStable(): Promise<void>` | Resolves once no change-detection pass is scheduled and no tracked async work (including navigation) is pending. |
| `destroy(): void` | Destroys every mounted component and stops routing. |

### ApplicationOptions

```ts
interface ApplicationOptions
```

| Member | Description |
|---|---|
| `readonly onError?: ((error: unknown) => void) \| undefined` | Receives errors thrown by event handlers, lifecycle hooks, navigations, and scheduled checks. |
| `readonly routing?: RoutingOptions \| undefined` | URL handling for applications whose root module declares a router. |

### ComponentRef

```ts
interface ComponentRef<T extends object>
```

A mounted root component.

| Member | Description |
|---|---|
| `readonly instance: T` |  |
| `readonly hostElement: Element` |  |
| `destroy(): void` |  |

### ChangeDetector

```ts
class ChangeDetector
```

Injectable per Component. Use it when state changes outside the paths the
framework already watches (template events, lifecycle hooks, navigation),
for example in timers, sockets, or third-party callbacks.

| Member | Description |
|---|---|
| `markForCheck(): void` | Schedules a check on the next microtask. |
| `detectChanges(): void` | Runs a check synchronously. |

### EventEmitter

```ts
class EventEmitter<T = void>
```

A minimal synchronous event source used for Component outputs.

| Member | Description |
|---|---|
| `emit(...args: T extends void ? [value?: T] : [value: T]): void` |  |
| `subscribe(listener: Listener<T>): () => void` | Registers a listener and returns a function that removes it. |

### EmittedValue

```ts
type EmittedValue<E> = E extends EventEmitter<infer V> ? V : never;
```

The value type carried by an `EventEmitter`.

### Listener

```ts
type Listener<T> = (value: T) => void;
```

### OnInit

```ts
interface OnInit
```

Called once, after the first inputs are set and before the view is first rendered.

| Member | Description |
|---|---|
| `onInit(): void \| Promise<void>` |  |

### OnDestroy

```ts
interface OnDestroy
```

Called once, when the Component is removed from the application.

| Member | Description |
|---|---|
| `onDestroy(): void` |  |

### Injector

```ts
class Injector
```

A hierarchical dependency-injection container.

Instances are created lazily and are singletons within the injector that
provides them. Resolution walks the `parent` chain first, then each visited
injector's `fallback` chain. Component injectors use `parent` for ancestor
Components and `fallback` for their declaring module's injector, so
component-scoped services stay visible to descendants while components
from lazily loaded modules still see their module's services.

| Member | Description |
|---|---|
| `get<T>(token: Token<T>, requestedBy?: string): T` |  |
| `instantiate<T>(type: Type<T>, requestedBy: string, createBehavior?: (behavior: Type) => unknown): T` | Constructs a class using this injector for its dependencies, without registering it. Behavior dependencies are only allowed when `createBehavior` is supplied, which only Component construction does. |

### MidasError

```ts
class MidasError extends Error
```

A structured framework error.

`code` is stable and machine-readable; `details` carries the entities and
scopes involved so that both humans and agents can act on the failure.

| Member | Description |
|---|---|
| `readonly name: "MidasError"` |  |

## Routing

### Navigation

```ts
class Navigation
```

Application navigation: route matching, guards, lazy loading, browser
history, and the activations `<router-outlet>`s render. Injectable anywhere.

| Member | Description |
|---|---|
| `readonly url: string` | The current URL path, e.g. `/users/42`. |
| `readonly started: boolean` | Whether this application handles navigation in a window (routing started on mount). |
| `readonly enabled: boolean` | Whether routing is configured (the root module declares a router). |
| `isActive(url: string, exact?: boolean): boolean` | Whether `url` is the current URL (`exact`) or one of its ancestors. |
| `href(url: string): string` | The `href` for a URL in the current mode. |
| `back(): void` | Goes back one entry in the browser history. |
| `navigate(url: string, options?: { readonly replace?: boolean; readonly fromHistory?: boolean; }): Promise<boolean>` | Navigates to `url`: matches routes, runs guards, loads lazy modules, then updates history and the activations. Resolves `true` when the navigation committed, `false` when it was cancelled, superseded, or matched nothing. |

### RoutingOptions

```ts
interface RoutingOptions
```

| Member | Description |
|---|---|
| `readonly mode?: "history" \| "hash" \| undefined` | `history` (default) uses clean URLs via the History API; `hash` uses `#/path`. |
| `readonly base?: string \| undefined` | The path the application is served under, e.g. `/docs/` for a site at `example.com/docs/`. Defaults to the `<meta name="midas-base">` the Midas Vite plugin writes from Vite's `base`, or `/`. Routes and `url` stay relative to it; `href()` and the browser URL include it. |

### Route

```ts
interface Route
```

A route in a `@Router({ routes })` table. Must be statically analyzable.

| Member | Description |
|---|---|
| `readonly path: string` | Path relative to the parent route: literals, `:param`, or `**`. |
| `readonly component?: Type \| undefined` | Component rendered into the next `<router-outlet>`. |
| `readonly guards?: readonly Type<CanActivate>[] \| undefined` | Guards run, in order, before this route activates (or loads). |
| `readonly children?: readonly Route[] \| undefined` | Nested routes. |
| `readonly load?: (() => Promise<Readonly<Record<string, unknown>>>) \| undefined` | Lazily loaded module: `() => import("./feature.module.js")`. Its router supplies the children. |
| `readonly render?: "static" \| undefined` | `"static"`: rendered to HTML at build time, for this route and its descendants. |

### RouterOptions

```ts
interface RouterOptions
```

| Member | Description |
|---|---|
| `readonly routes: readonly Route[]` |  |

### CanActivate

```ts
interface CanActivate
```

The routing-policy contract implemented by `@Guard()` classes.

| Member | Description |
|---|---|
| `canActivate(context: NavigationContext): GuardResult \| Promise<GuardResult>` |  |

### GuardResult

```ts
type GuardResult = boolean | string;
```

`true` allows, `false` cancels, a string redirects to that URL.

### NavigationContext

```ts
interface NavigationContext
```

Information a Guard receives about the navigation being attempted.

| Member | Description |
|---|---|
| `readonly url: string` | The full target URL path, e.g. `/users/42`. |
| `readonly params: Readonly<Record<string, string>>` | All parameters captured so far along the matched route chain. |
| `readonly path: string` | The route pattern being guarded, relative to its router, e.g. `users/:id`. |

### RouteParams

```ts
type RouteParams = Readonly<Record<string, string>>;
```

Route parameter values, e.g. `{ slug: "hello-world" }`.

### StaticPaths

```ts
type StaticPaths = () => readonly RouteParams[] | Promise<readonly RouteParams[]>;
```

Optional static member of a routed Page or Component: the parameter values
to render for a parameterized `render: "static"` route at build time.

```ts
static paths(): RouteParams[] { return posts.map((post) => ({ slug: post.slug })); }
```

## Head metadata

### HasHead

```ts
interface HasHead
```

Implemented by root and routed Components that describe the document head.

| Member | Description |
|---|---|
| `head(): HeadDefinition` | The head metadata for the current state; called after every check, so it may depend on loaded data. |

### HeadDefinition

```ts
interface HeadDefinition
```

Document head metadata contributed by a root or routed Component through
`head()`. `null` and `undefined` values contribute nothing.

| Member | Description |
|---|---|
| `readonly title?: string \| null \| undefined` | `<title>`. Also the default for `og:title`. |
| `readonly description?: string \| null \| undefined` | `<meta name="description">`. Also the default for `og:description`. |
| `readonly canonical?: string \| null \| undefined` | `<link rel="canonical">`. Relative URLs are made absolute in static output. Also the default for `og:url`. |
| `readonly robots?: string \| null \| undefined` | `<meta name="robots">`, e.g. `"noindex"` (also excludes the page from the sitemap). |
| `readonly meta?: Readonly<Record<string, string \| null \| undefined>> \| undefined` | Further meta tags. Keys containing `:` (`og:image`) are written as `property`, others as `name`. |
| `readonly structuredData?: object \| readonly object[] \| null \| undefined` | JSON-LD objects, each written as `<script type="application/ld+json">`. |

## Pipes

### PipeTransform

```ts
interface PipeTransform
```

The contract of a Pipe. `transform` receives the piped value first, then the
arguments: `{{ price | currency("EUR") }}` calls `transform(price, "EUR")`.

| Member | Description |
|---|---|
| `transform(value: unknown, ...args: unknown[]): unknown` | Formats `value`; template arguments follow it in order. |

### PipeOptions

```ts
interface PipeOptions
```

| Member | Description |
|---|---|
| `readonly name?: string \| undefined` | Name used in templates (`{{ value \| name(arg) }}`). Defaults to the class name without `Pipe`, in camel case. |
| `readonly pure?: boolean \| undefined` | `true` (default): `transform()` runs again only when its value or arguments change. `false`: it runs on every check, for pipes that depend on time or other state. |

### DateFormat

```ts
type DateFormat = "short" | "medium" | "long" | "full" | Intl.DateTimeFormatOptions;
```

`"short" | "medium" | "long" | "full"` (a date style) or `Intl.DateTimeFormatOptions`.

### DatePipe

```ts
class DatePipe implements PipeTransform
```

`{{ published | date("long") }}`: formats dates with `Intl.DateTimeFormat`.

| Member | Description |
|---|---|
| `transform(value: Date \| string \| number \| null \| undefined, format?: DateFormat, locale?: string): string` | Formats `value`; template arguments follow it in order. |

### NumberPipe

```ts
class NumberPipe implements PipeTransform
```

`{{ total | number({ maximumFractionDigits: 1 }) }}`: formats numbers with `Intl.NumberFormat`.

| Member | Description |
|---|---|
| `transform(value: number \| null \| undefined, options?: Intl.NumberFormatOptions, locale?: string): string` | Formats `value`; template arguments follow it in order. |

### CurrencyPipe

```ts
class CurrencyPipe implements PipeTransform
```

`{{ price | currency("EUR") }}`: formats an amount in a currency (default USD).

| Member | Description |
|---|---|
| `transform(value: number \| null \| undefined, currency?: string, options?: Intl.NumberFormatOptions, locale?: string): string` | Formats `value`; template arguments follow it in order. |

### PercentPipe

```ts
class PercentPipe implements PipeTransform
```

`{{ ratio | percent }}`: `0.25` becomes `25%`.

| Member | Description |
|---|---|
| `transform(value: number \| null \| undefined, options?: Intl.NumberFormatOptions, locale?: string): string` | Formats `value`; template arguments follow it in order. |

### UpperPipe

```ts
class UpperPipe implements PipeTransform
```

`{{ name | upper }}`

| Member | Description |
|---|---|
| `transform(value: string \| null \| undefined): string` | Formats `value`; template arguments follow it in order. |

### LowerPipe

```ts
class LowerPipe implements PipeTransform
```

`{{ name | lower }}`

| Member | Description |
|---|---|
| `transform(value: string \| null \| undefined): string` | Formats `value`; template arguments follow it in order. |

### JsonPipe

```ts
class JsonPipe implements PipeTransform
```

`{{ state | json }}`: for debugging. Impure, so it reflects mutations.

| Member | Description |
|---|---|
| `transform(value: unknown, indent?: number): string` | Formats `value`; template arguments follow it in order. |

### BUILT_IN_PIPES

```ts
const BUILT_IN_PIPES: ReadonlyMap<string, new () => PipeTransform>;
```

Pipes available in every view without registration. Their names are
reserved: an application Pipe may not reuse them.

## Options

### ModuleOptions

```ts
interface ModuleOptions
```

| Member | Description |
|---|---|
| `readonly components?: readonly Type[] \| undefined` | Components declared (owned) by this module. |
| `readonly behaviors?: readonly Type[] \| undefined` | Behaviors declared (owned) by this module. |
| `readonly partials?: readonly string[] \| undefined` | Partial View files (`./name.partial.html`) registered by this module. |
| `readonly services?: readonly Token[] \| undefined` | Services registered by this module. |
| `readonly pipes?: readonly Type[] \| undefined` | Pipes declared (owned) by this module. |
| `readonly router?: Type \| undefined` | This module's route table (`@Router` class). |
| `readonly imports?: readonly Type[] \| undefined` | Modules whose exports become usable in this module's views. |
| `readonly exports?: readonly (string \| Type)[] \| undefined` | Components, Pipes, partial paths, or re-exported modules visible to importing modules. |

### ComponentOptions

```ts
interface ComponentOptions
```

| Member | Description |
|---|---|
| `readonly selector: string` | Element name used to place the component in a view. Must contain a hyphen. |
| `readonly view?: string \| undefined` | Path to the component's HTML view, relative to the component source file. |
| `readonly services?: readonly Token[] \| undefined` | Services scoped to each instance of this component. |

### PageOptions

```ts
interface PageOptions
```

`@Page` options: Component options with an optional selector (derived from the class name).

| Member | Description |
|---|---|
| `readonly selector?: string \| undefined` | Host element name. Defaults to the class name in kebab case (`PricingPage` -> `pricing-page`). |
| `readonly view?: string \| undefined` | Path to the page's HTML view, relative to the page source file. |
| `readonly services?: readonly Token[] \| undefined` | Services scoped to each instance of this page. |

### AbstractComponentOptions

```ts
interface AbstractComponentOptions
```

| Member | Description |
|---|---|
| `readonly view?: string \| undefined` | Default view for concrete subclasses that do not declare their own. |

### BehaviorOptions

```ts
interface BehaviorOptions
```

| Member | Description |
|---|---|
| `readonly view?: string \| undefined` | Path to the Behavior's HTML view, placed with `<behavior [use]="...">`. |

## Advanced

Metadata accessors and types used by tools and the framework itself.

### ComponentMetadata

```ts
interface ComponentMetadata extends ComponentOptions
```

| Member | Description |
|---|---|
| `readonly page: boolean` | Declared with `@Page`: a navigation destination. |
| `readonly inputs: readonly string[]` | Inputs, including those inherited from Abstract Components. |
| `readonly outputs: readonly string[]` | Outputs, including those inherited from Abstract Components. |

### EntityKind

```ts
type EntityKind = | "module"
  | "component"
  | "abstract-component"
  | "behavior"
  | "service"
  | "router"
  | "guard"
  | "pipe"
  | "model";
```

### PipeMetadata

```ts
interface PipeMetadata
```

| Member | Description |
|---|---|
| `readonly name: string` |  |
| `readonly pure: boolean` |  |

### Token

```ts
type Token<T = unknown> = abstract new (...args: never[]) => T;
```

A class usable as a dependency-injection token.

### Type

```ts
type Type<T = object> = new (...args: never[]) => T;
```

A concrete class that can be constructed by the framework.

### behaviorMetadata

```ts
function behaviorMetadata(type: object): BehaviorOptions
```

### componentMetadata

```ts
function componentMetadata(type: object): ComponentMetadata
```

### kindOf

```ts
function kindOf(type: object): EntityKind | undefined
```

The kind declared directly on this class. Kinds are not inherited.

### moduleMetadata

```ts
function moduleMetadata(type: object): ModuleOptions
```

### pageSelector

```ts
function pageSelector(className: string): string
```

The selector derived for a `@Page` without an explicit one:
`PricingPage` -> `pricing-page`, `FAQPage` -> `faq-page`, `About` -> `about-page`.
Shared by the runtime and `@midasjs/compiler`, so both agree.

### partialName

```ts
function partialName(path: string): string | null
```

`./shared/user-card.partial.html` -> `user-card`; `null` when the file name is not a partial.

### pipeMetadata

```ts
function pipeMetadata(type: object): PipeMetadata
```

### pipeName

```ts
function pipeName(className: string): string
```

The template name derived for a `@Pipe` without an explicit one:
`CurrencyPipe` -> `currency`, `TimeAgoPipe` -> `timeAgo`, `URLEncodePipe` -> `urlEncode`.
Shared by the runtime and `@midasjs/compiler`, so both agree.

### routerMetadata

```ts
function routerMetadata(type: object): RouterOptions
```
