# Midas.js

## Project Summary

Midas.js is an opinionated, TypeScript-first, object-oriented frontend application framework designed explicitly for both human developers and AI coding agents.

Midas is not an “AI framework,” a framework intended primarily for agents, or a layer that generates another frontend framework. It is a frontend framework in the same fundamental category as Angular or React.

Its defining distinction is that its architecture, programming model, development tooling, and code organization are designed from the beginning so that humans and software agents can both work with the same codebase effectively.

Neither humans nor agents are secondary users of the framework.

Midas should produce applications that are clear and pleasant for humans to write, read, debug, test, and maintain while simultaneously being structured enough for software agents to inspect, understand, modify, test, and verify efficiently.

## Core Philosophy

Modern frontend development often provides developers with many ways to solve the same problem.

Midas intentionally takes the opposite approach.

The framework should establish strong, stable conventions for:

- application architecture
- code organization
- component structure
- dependency management
- UI composition
- routing
- state ownership
- testing
- lifecycle behavior

The purpose of these opinions is not merely stylistic consistency.

Predictable architecture reduces cognitive search space for humans and computational/contextual search space for agents.

A developer or agent entering an unfamiliar Midas application should be able to make strong assumptions about where code belongs, what an architectural object does, how dependencies are represented, and how functionality should be added.

Midas favors architectural stability over repeatedly replacing its recommended programming model with newer frontend trends.

Framework evolution should generally extend the existing model rather than invalidate previously recommended application architecture.

## Human and Agent Equality

Midas is designed for humans and agents as equal participants in software development.

The framework must never require developers to sacrifice normal source-code ergonomics merely to make applications understandable to AI.

Likewise, AI support must not be treated as an external afterthought layered onto an architecture primarily designed for humans.

The same explicit architecture should benefit both.

For humans, this means:

- predictable project organization
- readable object-oriented code
- explicit dependencies
- clear boundaries
- conventional debugging
- straightforward testing
- minimal architectural magic

For agents, the same architecture enables:

- inexpensive semantic inspection
- reliable architectural inference
- targeted code retrieval
- dependency graph analysis
- test discovery
- safe code generation
- targeted verification
- task-level change tracking

The goal is not to constrain either participant to a proprietary editing system.

Humans and agents may always inspect and modify normal source files directly.

## TypeScript and Programming Paradigm

Midas is TypeScript-first.

JavaScript may be supported, but TypeScript is the primary language around which framework APIs, documentation, examples, tooling, and architectural decisions should be designed.

Midas treats TypeScript primarily as an object-oriented language.

Functional programming techniques are allowed where appropriate, but OOP is the dominant architectural paradigm.

When an application concept has meaningful state and behavior, it should generally be represented by a class.

Midas favors explicit language constructs such as:

- classes
- abstract classes
- interfaces
- inheritance
- composition
- encapsulation
- constructor dependency injection
- generics
- explicit visibility

over architectures primarily composed from anonymous functions, closures, hooks, effects, reducers, or other loosely connected functional primitives.

Framework semantics should complement normal TypeScript semantics rather than unnecessarily replace them.

## Application Architecture

Midas applications should have a simple, highly conventional organization.

The default architecture centers around modules containing concepts such as:

- Components
- Abstract Components
- Behaviors
- Partial Views
- Services
- Routers
- Guards
- Helpers
- Pipes
- Models

A shared/common area may contain reusable UI elements, helpers, services, models, Behaviors, Abstract Components, or other application-wide primitives.

Future versions may permit some configurable architectural conventions, but the initial framework should strongly prefer one standard project structure.

## Modules

A Module is an architectural boundary and registration scope.

A module groups related application functionality and declares the Components, Behaviors, Services, routing configuration, Guards, Pipes, and other framework entities that belong together.

Modules should make the architectural boundaries of an application obvious both to developers and to tooling.

They are not intended to become generic global state containers.

The general philosophy is similar to the module model of early Angular 2–6.

## Components

A Component is a complete application UI unit consisting primarily of:

1. a TypeScript class containing state and behavior
2. an associated HTML view

Components may have:

- inputs
- outputs/events
- injected dependencies
- child composition elements
- application lifecycle hooks

Components are the framework objects that participate in the application UI lifecycle.

Typical lifecycle capabilities may include initialization, mounting/navigation-related behavior, and destruction/cleanup.

Only Components participate independently in the application lifecycle.

A Component may be composed into another Component, or it may be reached through application routing.

## Bindings

Midas should support explicit bindings between Component classes and their views.

The framework should support:

- class-to-view one-way binding
- view-to-class event binding
- explicit two-way binding where appropriate

The syntax may remain broadly familiar to developers with Angular experience.

The framework should not categorically reject two-way binding merely to enforce a particular frontend philosophy.

Two-way binding is useful when its scope and behavior are explicit.

## Partial Views

A Partial View is reusable presentation.

It contains HTML/template markup and declared inputs necessary to render that markup.

A Partial View does not contain application behavior.

It has:

- no independent application lifecycle
- no class containing UI functionality
- no independent routing
- no independent DI scope

Partials exist as composition elements inside Components or other valid views.

They are intended for reusable display structures where creating a full behavioral object would be unnecessary.

Conceptually:

**Partial View = reusable presentation**

## Behaviors

A Behavior represents reusable UI presentation plus functionality.

Behaviors replace the conceptual role that “directives” or similar primitives sometimes occupy in other frameworks.

A Behavior is a real class because it contains properties/state and behavior.

A Behavior may optionally have an associated view.

It exists only through composition inside a Component.

Unlike a Component, a Behavior cannot independently attach itself to the application UI lifecycle.

A Behavior:

- cannot be routed to
- cannot independently mount
- cannot independently participate in application lifecycle hooks
- cannot have its own independent lifecycle scope

Its lifetime is bounded by the Component that owns it.

A Behavior may use dependencies through the owning Component's dependency-injection context.

The distinction is intentional:

**Partial View = presentation**

**Behavior = presentation + functionality**

**Component = independent application UI unit with lifecycle**

## Composition

Midas uses composition when assembling functionality from reusable pieces.

Partial Views and Behaviors are the primary UI composition mechanisms.

A Component may therefore own actual Behavior instances directly in its TypeScript class.

For example, a Component that displays a reusable toolbar may own a `UserToolbarBehavior` object and bind that object to the corresponding toolbar element in its view.

The framework should favor explicit object relationships over hidden template magic.

## Abstract Components

Midas also supports object-oriented inheritance through Abstract Components.

An Abstract Component is explicitly declared using an `@AbstractComponent` framework decorator and an abstract TypeScript class.

Abstract Components may define:

- common state
- common functionality
- injected dependencies
- lifecycle implementations
- an optional associated view
- abstract members that child Components must implement

A concrete `@Component` may inherit from an `@AbstractComponent`.

An `@AbstractComponent` may itself inherit from another `@AbstractComponent`.

View resolution follows a simple rule:

- if the concrete child Component declares a view, use that view
- otherwise use the nearest parent Abstract Component view
- continue recursively through the inheritance hierarchy if necessary

Views are not implicitly merged.

If a child requires the parent's HTML with additional markup, ordinary source-code duplication may sometimes be preferable to introducing complex template inheritance semantics.

Lifecycle overriding follows normal TypeScript/OOP behavior.

If a child overrides a lifecycle method and also wants the parent's implementation, it explicitly calls `super`.

Dependency injection should likewise behave naturally through ordinary constructor inheritance.

Conceptually:

**Midas uses inheritance for specialization and composition for assembly.**

## Services and Dependency Injection

Midas includes dependency injection as a first-class framework capability.

Constructor injection is the preferred mechanism.

The initial DI model should be simple and hierarchical, broadly inspired by early Angular.

Likely scopes include:

- application
- module
- component

Components establish component-level lifecycle/DI contexts.

Behaviors may receive injected dependencies, but they inherit resolution from the owning Component's context and do not establish their own lifecycle scope.

Services encapsulate reusable application logic, API interaction, state, or other non-UI responsibilities.

## State Management Philosophy

Midas assumes that most application state is relatively ordinary.

Simple API calls and CRUD operations should not require an elaborate global-state architecture.

The preferred state hierarchy should generally move from the narrowest necessary scope outward:

local method state  
→ Component state  
→ Service/module-owned state  
→ application-shared state  
→ specialized state-management subsystem

A future Midas state-management package may support applications with genuinely complicated global or reactive state requirements.

Such a package should be optional rather than making complex state machinery the default architectural solution for ordinary application development.

## Routers and Guards

Routing is a first-class framework capability.

Routers should explicitly map application paths/navigation to Components and related routing metadata.

Route Guards may encapsulate navigation policy.

Guards should remain simple.

The initial framework should avoid multiplying guard concepts unless distinct concepts prove necessary.

A Guard is a class and may use dependency injection.

Its purpose is to determine whether or how a navigation operation may proceed based on a supplied routing context.

## Helpers

Helpers contain reusable application functionality that does not require special Component or Service semantics.

Not every reusable TypeScript class or function needs to become a specialized framework concept.

Midas should avoid unnecessary primitive proliferation.

## Pipes

A Pipe is a specialized, declarative view-formatting Helper.

A Pipe is represented by a class using a `@Pipe` decorator.

It exposes a `transform()` operation.

When pipe syntax is used in a view, Midas effectively invokes the corresponding Pipe's `transform()` method.

Pipes should generally be:

- stateless
- deterministic where practical
- side-effect free
- focused on transforming values for presentation

## Models

Models represent application data structures.

They should remain ordinary TypeScript data structures rather than becoming ORM-like active-record objects.

Midas may provide an optional `@Model` decorator primarily to aid framework validation, semantic indexing, documentation, and AUI tooling.

A structure marked as a Midas Model is data-only.

It may define fields/types but should not contain behavioral methods.

Business behavior involving Models belongs in Components, Services, Helpers, or other appropriate classes.

## Source Code Is Canonical

Application source code is always the source of truth.

Midas must not require developers to maintain an external generated representation that becomes more authoritative than their TypeScript and HTML.

Midas may maintain a semantic index/model of the application for fast tooling and agent retrieval.

That index is derived from source and should be:

- refreshable
- regenerable
- incrementally updateable
- detectable as stale when source changes

Direct human or agent edits to source files remain completely valid.

The semantic model exists to improve inspection and tooling, not to replace source code.

## AUI

Midas includes an Agent User Interface, or AUI.

AUI is a tooling layer for Midas, not the fundamental identity of Midas itself.

Midas is first and foremost a frontend framework.

AUI exposes the framework's architecture and development operations in forms optimized for coding agents.

Its first mechanical surface should be the Midas CLI.

Future transports may include MCP or other agent protocols while sharing the same underlying tooling services.

The AUI should help agents rapidly:

- discover application architecture
- inspect framework entities
- inspect dependencies
- retrieve relevant source
- generate conventional framework code
- detect architectural inconsistencies
- perform common repairs
- inspect test relationships
- find relevant existing tests
- understand test coverage
- determine expected development practices
- perform targeted verification
- understand changes made during an agent task

AUI should not prevent an agent from directly reading, creating, or editing files.

Direct source editing remains a normal and supported development path.

## Semantic Application Model

Midas may maintain a semantic representation of a project containing information such as:

- modules
- Components
- Abstract Components
- Behaviors
- Partial Views
- Services
- Routers
- Guards
- Helpers
- Pipes
- Models
- dependency relationships
- inheritance relationships
- composition relationships
- routes
- test relationships
- coverage information
- relevant source locations

CLI/AUI commands should allow developers and agents to inspect source while optionally refreshing the semantic representation.

The semantic model may also be used to generate human-readable documentation artifacts.

## Self-Describing Tooling

AUI should be highly discoverable.

Agents should not need to consume extensive documentation merely to discover the available operations.

Commands should eventually expose machine-readable capabilities and schemas describing valid operations.

For example, agents should be able to discover:

- available entity types
- valid operations on each entity
- required parameters
- optional parameters
- result schemas

Machine-oriented operations should provide stable structured output where practical.

## Agent Registration, Sessions, and Tasks

Midas should support identifying coding agents participating in a project.

A command such as `mds register-agent` may register an agent identity.

Midas should also support explicit agent sessions and tasks.

Conceptually:

`mds session start`

`mds task start`

agent performs normal development work

`mds task end`

`mds session end`

These boundaries allow Midas to record repository state and determine what changed during an agent operation even when the agent directly edits files rather than routing every modification through Midas commands.

Tracked information may eventually include:

- files created
- files changed
- files deleted
- semantic entities affected
- tests created or modified
- dependency changes
- verification results
- agent identity
- task description
- session identity

Task/session checkpoints should eventually support safe rollback while preserving unrelated pre-existing developer changes.

This tracking is complementary to Git rather than a replacement for Git.

## Testing and Agent Guidance

Testing is an important part of AUI.

Midas should make it inexpensive for an agent to determine:

- what tests already cover an entity
- what test files are relevant to a planned modification
- whether a feature currently lacks test coverage
- which tests should be run after a change
- what the project's configured development/testing strategy requires

A project may eventually configure conventions such as test-driven development.

If the project requires TDD and an agent intends to add functionality without existing coverage, the AUI should be capable of informing the agent that it should first create failing tests and then implement against them.

The purpose is not to replace agent reasoning.

The purpose is to cheaply expose project-specific architectural and procedural knowledge that would otherwise require substantial repository exploration.

## Verification

Midas should provide targeted verification capabilities.

Verification may include:

- compilation/type checking
- unit tests
- relevant targeted tests
- module integrity
- routing integrity
- dependency validation
- semantic-index consistency
- framework architectural rules

The long-term goal is for Midas to understand enough about a change to recommend or execute the smallest trustworthy verification surface instead of blindly running every possible check.

## CLI

The command-line interface should serve both humans and the initial AUI implementation.

The preferred executable name is:

`mds`

Command structure should be regular and predictable.

A likely general form is:

`mds <entity> <operation> <target> [options]`

Examples may eventually include:

`mds component inspect UserEditor`

`mds service create UserService`

`mds module inspect users`

`mds model inspect User`

`mds test relevant --for component:UserEditor`

`mds verify`

`mds capabilities`

The exact command surface remains subject to implementation design, but consistency and machine discoverability are requirements.

> **Note on command examples:** All `mds` commands shown in this document (including those in the Agent Registration, Sessions, and Tasks section) are illustrative placeholders used to explain concepts. They are not a canonical command surface. The actual command grammar will be defined in implementation documentation under `docs/`.

## Design Restraint

Midas should remain deliberately small in conceptual surface area.

New framework primitives should be introduced only when they represent genuinely distinct architectural concepts.

The framework should not accumulate terminology merely because another frontend ecosystem contains that terminology.

The preferred question is:

> Can ordinary TypeScript already express this clearly?

If yes, Midas should normally use the language feature.

Framework concepts are appropriate when Midas needs additional semantics such as declaring a Component, registering routing, associating a view, establishing lifecycle behavior, or exposing architectural information to tooling.

## Long-Term Research Goal

Once Midas is sufficiently functional, its human-and-agent architecture can be evaluated empirically.

Equivalent application-development tasks can be performed against conventional frontend applications and Midas applications.

Potential measurements include:

- agent input/output tokens
- files inspected
- repository searches
- tool calls
- implementation attempts
- test failures
- unnecessary modifications
- completion time
- human intervention

This evaluation may form the basis of an eventual technical whitepaper.

The framework should be built before optimizing implementation around benchmark results.

The immediate objective is to build a coherent, useful frontend framework whose architecture naturally supports both human and agent development.