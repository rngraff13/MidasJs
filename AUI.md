# Agent User Interface (AUI)

## Concept

An **Agent User Interface**, or **AUI**, is an ergonomic interface layer designed primarily for software agents interacting with software systems.

It is analogous in purpose to a Graphical User Interface or Command-Line Interface, but optimized around the strengths, weaknesses, costs, and operating characteristics of AI/software agents.

AUI is not specific to Midas.js.

Midas.js is an early implementation and proving ground for the broader AUI concept.

The Midas AUI initially uses a command-line mechanical surface, but an AUI is not inherently a CLI. Future implementations may expose the same underlying interaction model through:

- CLI commands
- MCP
- APIs
- agent protocols
- IDE integrations
- structured tool interfaces
- other machine-oriented transports

The transport is secondary.

The important concept is that the system deliberately exposes an interface optimized for agent cognition and action.

> **Note on command examples:** All `mds` commands, flags, and output formats shown in this document are illustrative placeholders used to explain concepts. They are not a canonical or final command surface, and minor inconsistencies between examples are not meaningful. The actual command grammar will be defined in implementation documentation under `docs/`.

---

## Core Definition

An **Agent User Interface (AUI)** is a domain-specific interaction layer that extends an AI agent's native capabilities with semantic tools, inspectable system state, repeatable actions, and self-describing operational knowledge tailored to the system the agent is interacting with.

An AUI is not merely an API, tool protocol, or AI integration mechanism.

Protocols such as MCP may be used to expose an AUI, but they do not define the AUI itself.

The AUI is the design of the interaction surface.

It determines:

- what system state is important to expose to an agent
- how that state is represented semantically
- what common actions should be exposed as deterministic operations
- how those actions map to domain concepts
- how the agent discovers available capabilities
- how the system explains its own architecture and rules
- how the agent receives structured feedback, validation, and recovery guidance

In this sense, an AUI functions almost like an extension of the agent's native toolset that is specific to the application, framework, platform, or domain in which the agent is operating.

### Three Core Responsibilities

A strong AUI should provide at least three categories of capability.

#### 1. Semantic State Inspection

The agent should be able to inspect meaningful system state directly in domain terms rather than reconstructing that state from low-level implementation artifacts.

For Midas.js, examples include:

```bash
mds component inspect UserEditor
mds module inspect UsersModule
mds router routes --for UserEditor
mds test relevant --for component:UserEditor
mds architecture dependencies UserEditor
```

These operations expose the application as Components, Modules, Services, routes, tests, and relationships rather than requiring the agent to infer those concepts from arbitrary source files.

The purpose is not merely convenience.

It provides a canonical semantic view of the system optimized for agent reasoning.

#### 2. Semantic Actions

The AUI should expose common, repeatable operations using domain-level syntax.

For example:

```bash
mds component create UserEditor
mds module include-component UsersModule UserEditor
mds service create UserService
mds repair component-inclusion ...
```

These commands represent architectural intentions rather than raw file operations.

A semantic action may internally perform multiple deterministic changes while preserving framework rules.

This makes the operation:

- repeatable
- predictable
- validatable
- explainable
- easier to reverse
- inexpensive for an agent to invoke

The AUI should not attempt to expose every possible development action.

Novel work and complicated implementation should still be performed through normal source editing.

Semantic actions are most valuable for operations that are common, structurally constrained, and safely automatable.

#### 3. System and Interface Knowledge

The AUI should expose information about both:

1. the system being operated, and
2. the AUI itself.

An agent should be able to ask questions such as:

```bash
mds capabilities
mds describe component.create
mds architecture rules
mds project conventions
```

This allows the interface to be substantially self-describing.

The agent should not need to receive a large static prompt containing every available command, architectural rule, and workflow convention before it can work effectively.

Instead, it should be able to discover relevant knowledge when needed.

## Relationship to Native Agent Tools

General-purpose coding agents already possess tools such as:

- reading files
- writing files
- searching source
- executing shell commands
- running tests
- inspecting Git

An AUI should not replace these capabilities.

It supplements them with **domain knowledge the generic tools do not possess**.

For example, a generic file tool understands:

```text
src/users/user-editor.component.ts
```

A Midas AUI understands:

```text
UserEditorComponent
  is a Component
  belongs to UsersModule
  extends EntityEditorComponent<User>
  uses UserToolbarBehavior
  injects UserService
  is routed at /users/:id/edit
  has three relevant tests
```

Likewise, a generic editing tool can change a file.

A Midas AUI can understand that the requested intention is:

> Register this Component with this Module and ensure routing and framework invariants remain valid.

The AUI therefore adds semantic capabilities to the agent's general-purpose toolset.

## Relationship to MCP

MCP and AUI solve different problems.

MCP can provide a standardized mechanism through which an agent invokes tools and obtains resources.

An AUI determines **which tools and resources should exist and how they should behave for the agent**.

A Midas AUI could therefore eventually be exposed through:

```text
CLI
MCP
API
IDE integration
other agent protocols
```

without changing the underlying AUI model.

Conceptually:

```text
AUI
  = semantic interaction design

MCP
  = one possible transport
```

A poor AUI exposed through MCP remains a poor agent experience.

A strong AUI can be exposed through multiple transports.

## Semantic Syntax

AUI operations should use the vocabulary of the domain.

Prefer:

```bash
mds component inspect UserEditor
```

over:

```bash
mds parse-file src/modules/users/components/user-editor.component.ts
```

Prefer:

```bash
mds module include-component UsersModule UserEditor
```

over:

```bash
mds insert-code --file users.module.ts --line 17 ...
```

The closer the syntax corresponds to the agent's intended action, the less translation and inference the agent must perform.

This principle applies to both queries and mutations.

## Determinism Where Appropriate

AUI actions should be deterministic when the operation itself is structurally deterministic.

Examples include:

- generating a conventional Component skeleton
- registering an entity with a Module
- creating route declarations
- repairing known registration problems
- refreshing semantic indexes
- finding tests associated with an entity
- validating framework invariants

The AUI should not attempt to deterministically automate work that genuinely requires open-ended reasoning.

For example:

> Design the optimal user onboarding workflow

belongs to the agent.

But:

> Create the correctly structured Midas Component and register it with its Module

is an excellent candidate for a deterministic AUI operation.

This boundary allows agent reasoning and framework automation to complement rather than compete with each other.

## State as an Agent Resource

An important AUI principle is that meaningful system state should be intentionally made available to agents.

A system often possesses state that a human can infer from a UI or that a developer can reconstruct from source, but which an agent cannot cheaply access.

The AUI should identify such state and expose it explicitly.

For Midas, this includes the semantic application model.

For another application domain, it might include:

- workflow status
- pending operations
- active configuration
- object relationships
- permissions
- resource health
- validation state
- operational history

The exact state varies by domain.

The principle does not:

> If the agent needs a piece of state repeatedly to operate the system correctly, the system should consider exposing that state semantically rather than forcing the agent to reconstruct it each time.

## AUI Ergonomics

AUI quality should be evaluated partly through agent ergonomics.

Useful criteria include:

- how many tool calls are required to accomplish a task
- how much irrelevant context must be consumed
- how reliably the agent can discover the correct operation
- how much architectural inference is required
- whether outputs are machine-readable
- whether failures are actionable
- whether operations are reversible
- whether the interface supports progressive disclosure
- whether capabilities can be discovered dynamically

An AUI should optimize for efficient, reliable agent operation without compromising system transparency or human usability.

## Summary

The AUI concept can be summarized as:

> **Expose the system to an AI agent in the semantic terms in which the system is actually understood and operated.**

This means giving the agent:

- meaningful state
- meaningful actions
- meaningful system knowledge
- meaningful interface discovery

while preserving access to general-purpose tools for everything outside the semantic surface.

# Why AUI Exists

Most software systems expose interfaces designed either for:

1. human users, or
2. conventional software integrations.

Neither is necessarily ideal for an AI coding agent.

A human interface assumes capabilities such as:

- visual scanning
- contextual inference
- familiarity with UI conventions
- relatively cheap browsing
- tolerance for ambiguity
- recognition based on layout and appearance

A traditional machine API assumes:

- deterministic callers
- predefined workflows
- exact knowledge of available operations
- programmatically authored integrations
- little need for architectural explanation or contextual guidance

AI agents occupy a different middle ground.

An agent can reason about unfamiliar systems and perform novel tasks, but it incurs meaningful costs when it must repeatedly:

- search repositories
- inspect many files
- reconstruct architectural relationships
- infer conventions
- determine relevant tests
- discover dependencies
- guess which operation is appropriate
- parse human-oriented output
- recover from ambiguous or incomplete context

An AUI attempts to reduce this unnecessary work.

The central question is:

> If an intelligent software agent were a first-class user of this system, what interface would allow it to understand and operate the system most effectively?

---

# AUI Is an Ergonomic Layer

AUI should be understood primarily as **ergonomics for agents**.

Human interfaces routinely optimize common actions.

A GUI does not require a human to manually edit a database record to rename a file.

A CLI does not require a human to directly invoke filesystem syscalls.

Those interfaces expose higher-level concepts that correspond to what the user is trying to accomplish.

An AUI should do the same for an agent.

An agent working on a frontend application should not always have to infer:

- which files constitute a Component
- what Module owns it
- what Services it depends on
- which routes expose it
- which tests cover it
- which shared Behaviors it composes
- what architectural rules apply to modifications

when the framework itself already possesses enough structure to answer those questions.

Instead, the system should expose those concepts directly.

For example:

```bash
mds component inspect UserEditor
```

may be more appropriate for an agent than manually issuing several combinations of:

```bash
find
grep
cat
rg
```

and then reconstructing the same information.

The latter must remain possible.

The former should be cheaper.

---

# AUI Does Not Replace Source Code

AUI is an additional interaction layer.

It must not make direct access to the underlying system impossible or undesirable.

Within Midas.js:

- TypeScript source remains canonical.
- HTML source remains canonical.
- humans may directly edit files.
- agents may directly edit files.
- ordinary development tools remain valid.

The AUI provides efficient higher-level operations when those operations are useful.

An agent should be free to decide:

> This is faster to accomplish directly in code.

and do so.

AUI should therefore avoid becoming a restrictive abstraction that forces all agent activity through proprietary commands.

It is an ergonomic accelerator, not an agent sandbox.

---

# AUI as an Architectural Consideration

A strong AUI cannot always be added effectively after a system has already been designed.

Systems that are architecturally ambiguous are difficult to expose semantically.

If the same conceptual responsibility may appear in dozens of unrelated forms, an AUI must perform substantial inference before it can describe the system.

Therefore, AUI has implications for underlying architecture.

Systems intended to support strong AUI capabilities benefit from:

- explicit architectural primitives
- stable conventions
- clear ownership
- identifiable dependencies
- deterministic relationships
- consistent naming
- introspectable structures
- well-defined lifecycles

This is one reason Midas.js is deliberately opinionated.

Midas does not constrain architecture solely for stylistic consistency.

Its architectural consistency also creates a system that can be represented to an agent efficiently and accurately.

AUI therefore exists at both:

1. an **interface layer**, and
2. an **architectural design layer**.

---

# Semantic Compression

One of the major purposes of an AUI is **semantic compression**.

Raw source code contains both essential and incidental information.

An agent attempting to understand a Component might need to inspect:

- the Component class
- its template
- its Module declaration
- associated Services
- its Router
- several imported types
- test files

before determining the architectural facts relevant to its task.

An AUI may instead provide:

```text
UserEditorComponent

Module:
  UsersModule

View:
  user-editor.html

Base:
  EntityEditorComponent<User>

Dependencies:
  UserService
  NotificationService

Behaviors:
  UserToolbarBehavior

Inputs:
  userId: string

Outputs:
  saved: Event<User>

Routes:
  /users/:id/edit

Tests:
  user-editor.component.spec.ts
  user.service.spec.ts
```

This representation may encode the important architectural information in a fraction of the tokens and tool calls required to independently reconstruct it.

The objective is not merely shorter output.

The objective is **higher semantic information density**.

A well-designed AUI should return the smallest amount of information that allows an agent to make the next correct decision.

---

# The Semantic Application Model

The semantic model is therefore a foundational part of the Midas AUI.

It is a structured representation of the application's architecture derived from canonical source code.

It may represent:

- Modules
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
- inputs
- outputs
- lifecycle participation
- dependency injection relationships
- inheritance
- composition
- routes
- source locations
- test relationships
- test coverage
- configuration
- architectural violations

The semantic model is not a second source of truth.

It is a **derived semantic index**.

The relationship is:

```text
Canonical Source
      ↓
Parsing / Analysis
      ↓
Semantic Application Model
      ↓
CLI / AUI / Documentation / Verification
```

Source code always wins.

---

# Semantic Model Requirements

The semantic model should be designed around several properties.

## Regenerable

The complete model must be reconstructable from project source and configuration.

Deleting the semantic index must never destroy application meaning.

## Incrementally Updateable

The system should not need to reparse an entire large application after every small change.

Midas should eventually be capable of determining which semantic entities are affected by changed files.

## Staleness Detectable

If source code is directly edited without using an AUI operation, Midas should be able to recognize that indexed information may be stale.

Possible strategies include source hashes, timestamps, dependency relationships, or incremental compiler information.

## Queryable

The model should efficiently answer questions that agents commonly need answered.

For example:

```bash
mds component inspect UserEditor
mds component dependencies UserEditor
mds component references UserEditor
mds test relevant --for component:UserEditor
mds router routes --for component:UserEditor
```

## Structured

The semantic representation should have explicit schemas rather than relying on unstructured prose.

Human-oriented formatting can be generated from those structures.

## Extensible

New framework capabilities should be able to contribute additional semantic information without requiring the entire model to be redesigned.

---

# Source Inspection and Semantic Refresh

AUI inspection operations should be able to work with both source and the semantic index.

For example:

```bash
mds component inspect UserEditor
```

may use the current semantic index when valid.

An option such as:

```bash
mds component inspect UserEditor --refresh
```

may inspect canonical source and update the relevant semantic records.

Broader operations may include:

```bash
mds index status
mds index refresh
mds index refresh --module users
```

The exact syntax is implementation-specific.

The requirement is that the agent has a cheap way to ensure that the architectural representation it is using reflects current source.

---

# Self-Describing Interfaces

Agents should not need to memorize the complete AUI surface.

AUI operations should be discoverable programmatically.

For example:

```bash
mds capabilities
```

might describe available entity types and operations.

```bash
mds describe component.inspect
```

might describe:

- purpose
- required inputs
- optional inputs
- output schema
- side effects
- related operations

The goal is for an unfamiliar capable agent to discover how to operate Midas without first consuming a large manual.

This reduces prompt overhead and protects against tooling changes.

---

# Stable Structured Output

Human-oriented CLI output and agent-oriented output serve different needs.

The AUI should support stable structured output for agent consumption.

For example:

```bash
mds component inspect UserEditor --json
```

should return predictable fields.

Agents should not be required to parse decorative terminal prose to recover critical information.

Structured output should distinguish clearly between:

- successful results
- warnings
- errors
- suggested next actions
- semantic entities
- verification status

Human-readable output may be generated from the same underlying result objects.

---

# Discovery Before Retrieval

AUI should help an agent narrow its search space before retrieving substantial source.

A poor interaction pattern is:

> read a large portion of the repository and determine what matters.

A better interaction pattern is:

> ask the application model what probably matters, then inspect those things.

For example:

```bash
mds relevant --for component:UserEditor --task "add avatar upload"
```

could eventually identify likely relevant:

- Component
- Behavior
- Service
- Model
- route
- tests
- project conventions

The agent can then inspect only the necessary source.

This is not intended to prevent exploration.

It is intended to make exploration purposeful.

---

# AUI Operations Should Be Semantic

Where practical, AUI operations should correspond to architectural intentions rather than low-level text mutations.

For example:

```bash
mds component create UserProfile
```

is semantically richer than:

> create three files with these names.

Likewise:

```bash
mds module include-component UsersModule UserProfile
```

expresses an architectural action.

A future repair operation might be capable of handling a common architecture inconsistency:

```bash
mds repair component-inclusion \
  --modules UsersModule SharedModule \
  --routers UsersRouter
```

Such operations may modify several source files while representing one conceptual change.

This improves:

- consistency
- validation
- reversibility
- logging
- agent understanding

Direct file edits remain supported when the semantic operation is insufficient or inefficient.

---

# Agent Guidance

AUI may provide contextual development guidance based on project configuration and current architecture.

This should not attempt to replace agent intelligence.

Instead, it should expose information the agent would otherwise have to discover manually.

For example, an agent planning to modify a Component may ask:

```bash
mds task guide --for component:UserEditor
```

The result might indicate:

```text
Project testing strategy: TDD

Relevant tests:
- user-editor.component.spec.ts
- user.service.spec.ts

Current coverage:
- load(): covered
- save(): covered
- delete(): not covered

Recommendation:
Create failing delete() tests before implementation.
```

This is valuable because the application knows both:

1. its architecture, and
2. its configured development expectations.

The AUI makes those facts available at the moment they matter.

---

# Testing as an AUI Primitive

Test relationships should be part of the semantic model.

Agents frequently waste time determining:

- whether tests exist
- which tests are relevant
- what should be updated
- how broadly tests should be run

Midas should make those relationships explicit where possible.

Potential operations include:

```bash
mds test relevant --for component:UserEditor
mds test coverage component UserEditor
mds test run --for component:UserEditor
```

The long-term objective is targeted testing based on semantic impact rather than merely directory location.

---

# Verification as an AUI Primitive

Agents need reliable feedback loops.

AUI should expose verification as a first-class operation rather than expecting each agent to independently determine what constitutes sufficient validation.

```bash
mds verify
```

may perform general verification.

More targeted forms may eventually include:

```bash
mds verify --module users
mds verify --component UserEditor
mds verify --since-task task_123
```

Verification may consider:

- TypeScript compilation
- template compilation
- relevant tests
- routing integrity
- DI integrity
- Module registration
- inheritance rules
- semantic index consistency
- framework architectural rules

The goal is to provide a trustworthy answer to:

> Did this change leave the application in a valid state?

---

# Repair as an AUI Primitive

Some errors are architectural rather than algorithmic.

If Midas can detect a known inconsistency and knows the valid repair, the AUI may expose that repair directly.

For example:

- Component exists but is not registered with its Module
- route references an invalid Component
- Behavior is referenced but not registered
- Service dependency cannot be resolved
- Abstract Component inheritance violates framework rules
- test relationship metadata is stale

Instead of requiring an agent to manually rediscover the framework rules each time, the AUI may provide a validated repair operation.

Repair operations should remain transparent.

The agent should be able to inspect what will change or what changed.

---

# Agent Identity

When multiple humans and agents modify a project, understanding authorship and intent becomes useful.

Midas may allow an agent to register itself:

```bash
mds agent register
```

Registration may include information such as:

- agent name
- provider
- model
- tool/integration
- optional metadata

The purpose is not surveillance.

The purpose is contextual provenance.

---

# Sessions and Tasks

An agent may perform many direct file operations during a development session.

Requiring every modification to pass through Midas would unnecessarily constrain the agent.

Instead, Midas can establish semantic checkpoints.

For example:

```bash
mds session start
mds task start --description "Add avatar uploads"
```

The agent may then use:

- AUI commands
- normal shell tools
- direct file editing
- test runners
- other development tools

At task completion:

```bash
mds task end
```

Midas can compare repository state against the task checkpoint.

It may determine:

- files added
- files modified
- files removed
- semantic entities affected
- tests changed
- configuration changed
- verification results

This creates task-level provenance without requiring Midas to intercept every edit.

---

# Rollback

Task and session boundaries can also provide safer rollback semantics.

Git remains the project's durable version-control system.

AUI rollback is complementary.

Its purpose is to support short-lived agent work boundaries such as:

> undo what this agent attempted during this task without destroying unrelated local work.

Therefore Midas should avoid naive rollback mechanisms such as unconditional hard Git resets.

A checkpoint may instead preserve enough information about pre-task working state to restore files affected by the task while retaining unrelated developer changes.

This is an important long-term capability and should influence how task/session tracking is designed even if the first implementation is simpler.

---

# Provenance

AUI can record semantic provenance such as:

```text
Agent:
  Claude

Session:
  Implement account settings

Task:
  Add avatar upload

Affected entities:
  UserEditorComponent
  UserService
  User

Files:
  5 modified
  1 added

Tests:
  3 added
  7 passed

Verification:
  PASS
```

This is more informative than either a raw filesystem diff or an opaque claim that “AI changed the code.”

It also gives future agents useful context.

---

# Documentation Generation

Because the semantic model describes application architecture, it can serve humans as well as agents.

The same representation that supports:

```bash
mds component inspect UserEditor
```

can support documentation generation.

For example:

```bash
mds docs generate
```

might produce:

- module maps
- component documentation
- dependency diagrams
- route documentation
- model references
- testing summaries

This illustrates an important principle:

> An architecture that is unusually legible to agents can also become unusually legible to humans.

AUI should create shared value rather than agent-only complexity.

---

# Agent Cost as an Ergonomic Concern

Agent interfaces have a resource that conventional interfaces rarely consider explicitly:

**context.**

Agent work consumes:

- input tokens
- output tokens
- tool calls
- retrieval operations
- reasoning effort
- execution time

AUI design should consider these costs.

If an agent can obtain the same reliable information with:

```bash
mds component inspect UserEditor
```

instead of reading twelve files, the interface has improved agent ergonomics.

This does not mean minimizing token count at all costs.

Correctness and sufficient context come first.

The objective is to eliminate **unnecessary context consumption**.

---

# Progressive Disclosure

An AUI should avoid returning everything it knows by default.

Agents benefit from progressive disclosure just as humans do.

For example:

```bash
mds component inspect UserEditor
```

should provide the important architectural summary.

Then more specific operations may provide:

```bash
mds component source UserEditor
mds component dependencies UserEditor
mds component tests UserEditor
mds component references UserEditor
mds component graph UserEditor
```

This allows the agent to deepen its understanding only when required.

---

# Predictability

AUI commands should follow consistent conventions.

If an agent understands:

```bash
mds component inspect
```

it should be able to make reasonable guesses about:

```bash
mds service inspect
mds behavior inspect
mds model inspect
```

Likewise, structured result schemas should reuse concepts and field names where possible.

Predictability reduces both documentation needs and agent mistakes.

---

# AUI Failure Design

Failures should be actionable.

An AUI should not merely report:

```text
Operation failed.
```

It should provide structured information such as:

```text
Error:
  SERVICE_NOT_REGISTERED

Entity:
  UserService

Requested by:
  UserEditorComponent

Expected scopes:
  UsersModule
  Application

Suggested operations:
  mds service registrations UserService
  mds module inspect UsersModule
```

A good agent interface helps the agent recover.

---

# Explainability

Semantic operations should be inspectable.

If an AUI command modifies architecture, the agent or human should be able to determine:

- what changed
- why it changed
- what rules were applied
- what verification occurred

An ergonomic abstraction should reduce unnecessary work without hiding consequential behavior.

---

# AUI Design Principle: Capability Over Prompting

Where a recurring operation can be expressed as a reliable tool capability, the system should prefer that over repeatedly explaining the operation in prompts.

For example, instead of every coding-agent instruction containing:

> Remember that Components must be registered in their Modules and check the Router...

Midas should make it possible to validate or perform those relationships programmatically.

Prompt instructions remain useful for high-level policy.

Mechanical correctness should increasingly be supported by tooling.

---

# AUI Design Principle: Architecture Over Repository Guessing

The AUI should expose application concepts, not merely filesystem concepts.

Agents should reason primarily about:

- Components
- Behaviors
- Services
- Modules
- routes
- Models
- tests

rather than:

- file 1
- file 2
- directory 3

Files remain important implementation artifacts.

They are not the application architecture.

---

# AUI Design Principle: Guidance Without Captivity

The AUI should make the correct path easy without making alternative development impossible.

Agents should be encouraged toward:

- project conventions
- relevant tests
- validated generation
- semantic inspection
- targeted verification

But they remain capable of:

- opening arbitrary source
- writing arbitrary valid code
- introducing new files
- using standard tooling
- solving novel problems directly

AUI should improve autonomy rather than reduce it.

---

# AUI Design Principle: Shared Architecture for Humans and Agents

The strongest AUI is not necessarily one that creates a second architecture exclusively for machines.

Midas instead attempts to make the application's normal architecture explicit enough that it can serve both audiences.

A human sees:

```ts
export class UserService
```

as a meaningful object.

An agent sees the same object represented semantically as a Service.

The semantic model does not invent a second application.

It provides a compressed, queryable representation of the real one.

---

# Relationship to Midas.js

AUI is broader than Midas.js.

However, Midas is intentionally well suited to implementing the concept because its programming model includes explicit, stable architectural entities.

Midas provides:

```text
Module
Component
AbstractComponent
Behavior
Partial View
Service
Router
Guard
Helper
Pipe
Model
```

These entities form a semantic vocabulary that the AUI can expose directly.

The Midas AUI should therefore be designed as an architectural tooling layer over the framework rather than a collection of unrelated AI convenience commands.

Conceptually:

```text
                 Human Developer
                       │
                 ┌─────┴─────┐
                 │           │
             Source Code     CLI
                 │           │
                 └─────┬─────┘
                       │
                   Midas.js
                       │
              Semantic Analysis
                       │
              Semantic App Model
                       │
                AUI Core Services
                  ┌────┼────┐
                  │    │    │
                 CLI  MCP  Future
                       │
                    Agents
```

Both humans and agents ultimately operate on the same application and canonical source.

---

# Long-Term Scope

The AUI concept is not limited to frontend frameworks.

The same principles may eventually apply to:

- backend frameworks
- programming languages
- databases
- cloud infrastructure
- development environments
- business software
- operating systems
- domain-specific tools

Any system increasingly operated by reasoning software agents may benefit from an interaction layer designed specifically around agent ergonomics.

Midas.js is the first practical environment in which this concept will be implemented and tested.

---

# Research Questions

Once the Midas AUI is mature enough, its effectiveness can be evaluated.

Useful questions include:

- Does semantic inspection reduce repository exploration?
- Does it reduce input token usage?
- Does it reduce tool calls?
- Does it reduce incorrect architectural assumptions?
- Does targeted test discovery improve implementation correctness?
- Do semantic repair operations reduce failed edits?
- Does task-level provenance improve recovery?
- Does architectural consistency reduce agent onboarding cost?
- Does the same architecture remain pleasant for human developers?

These questions may eventually support formal experimentation and publication.

They should not distract from building a useful system first.

---

# Core AUI Principle

The simplest summary of the concept is:

> **An Agent User Interface exposes the meaningful capabilities, architecture, and state of a system in a form optimized for intelligent software agents to understand and operate efficiently.**

For Midas, this means an agent should spend less effort reconstructing what the application is and more effort solving the problem it was asked to solve.# Agent User Interface (AUI)

## Concept

An **Agent User Interface**, or **AUI**, is an ergonomic interface layer designed primarily for software agents interacting with software systems.

It is analogous in purpose to a Graphical User Interface or Command-Line Interface, but optimized around the strengths, weaknesses, costs, and operating characteristics of AI/software agents.

AUI is not specific to Midas.js.

Midas.js is an early implementation and proving ground for the broader AUI concept.

The Midas AUI initially uses a command-line mechanical surface, but an AUI is not inherently a CLI. Future implementations may expose the same underlying interaction model through:

- CLI commands
- MCP
- APIs
- agent protocols
- IDE integrations
- structured tool interfaces
- other machine-oriented transports

The transport is secondary.

The important concept is that the system deliberately exposes an interface optimized for agent cognition and action.

---