import { MidasError } from "./errors.js";
import {
  addMember,
  kindOf,
  setKind,
  type AbstractComponentOptions,
  type BehaviorOptions,
  type ComponentOptions,
  type ModuleOptions,
  type PageOptions,
  type PipeOptions,
} from "./metadata.js";
import { pageSelector, PIPE_NAME_PATTERN, pipeName } from "./naming.js";
import type { RouterOptions } from "./routing/types.js";

type ClassDecorator = (target: abstract new (...args: never[]) => object, context: ClassDecoratorContext) => void;
type FieldDecorator = (target: undefined, context: ClassFieldDecoratorContext) => void;

/** Inheritance rule: Components and Abstract Components may only extend Abstract Components. */
function assertExtendsAbstractOnly(target: object, className: string): void {
  const parent = Object.getPrototypeOf(target) as object;
  if (kindOf(parent) === "component") {
    const parentName = (parent as { name?: string }).name ?? "<anonymous>";
    throw new MidasError(
      "COMPONENT_EXTENDS_COMPONENT",
      `'${className}' extends the concrete Component '${parentName}'. Extract shared code into an @AbstractComponent.`,
      { className, parent: parentName },
    );
  }
}

/** Declares an architectural and registration boundary. */
export function Module(options: ModuleOptions = {}): ClassDecorator {
  return (_target, context) => {
    setKind(context.metadata, "module", options, String(context.name));
  };
}

function assertSelector(selector: string, className: string): void {
  if (!selector.includes("-") || selector.startsWith("partial-") || selector === "router-outlet") {
    throw new MidasError(
      "INVALID_SELECTOR",
      `Component '${className}' selector '${selector}' must contain a hyphen, must not start with 'partial-', and must not be 'router-outlet'.`,
      { className, selector },
    );
  }
}

/** Declares an independent UI unit with a view, lifecycle, and its own DI scope. */
export function Component(options: ComponentOptions): ClassDecorator {
  return (target, context) => {
    const className = String(context.name);
    assertSelector(options.selector, className);
    assertExtendsAbstractOnly(target, className);
    setKind(context.metadata, "component", options, className);
  };
}

/**
 * Declares a Page: a Component that is a navigation destination. Pages are
 * routed (never placed by element tag), are registered in a module's
 * `components`, and typically implement `head()`. The selector defaults to
 * the class name in kebab case.
 */
export function Page(options: PageOptions = {}): ClassDecorator {
  return (target, context) => {
    const className = String(context.name);
    if (options.selector !== undefined) {
      assertSelector(options.selector, className);
    }
    assertExtendsAbstractOnly(target, className);
    // Without an explicit selector, the build step records one derived from the
    // source class name; `fallbackSelector` covers uncompiled, unminified code.
    setKind(context.metadata, "component", { ...options, page: true, fallbackSelector: pageSelector(className) }, className);
  };
}

/**
 * Declares an abstract base for Components: shared state, behavior,
 * dependencies, lifecycle implementations, and an optional default view.
 * Must decorate an `abstract class`.
 */
export function AbstractComponent(options: AbstractComponentOptions = {}): ClassDecorator {
  return (target, context) => {
    const className = String(context.name);
    assertExtendsAbstractOnly(target, className);
    setKind(context.metadata, "abstract-component", options, className);
  };
}

/**
 * Declares reusable presentation plus functionality. A Behavior exists only
 * inside the Component that injects it and is placed with `<behavior [use]>`.
 */
export function Behavior(options: BehaviorOptions = {}): ClassDecorator {
  return (_target, context) => {
    setKind(context.metadata, "behavior", options, String(context.name));
  };
}

/** Declares a module's route table. Register it with `@Module({ router })`. */
export function Router(options: RouterOptions): ClassDecorator {
  return (_target, context) => {
    setKind(context.metadata, "router", options, String(context.name));
  };
}

/**
 * Declares a routing-policy class implementing `CanActivate`. Guards use
 * constructor injection and are referenced from routes: `guards: [AuthGuard]`.
 */
export function Guard(): ClassDecorator {
  return (_target, context) => {
    setKind(context.metadata, "guard", {}, String(context.name));
  };
}

/**
 * Declares a Pipe: a formatting Helper used in views as `{{ value | name(arg) }}`,
 * which calls `transform(value, arg)`. Pipes should be stateless and free of
 * side effects; they may use constructor injection.
 */
export function Pipe(options: PipeOptions = {}): ClassDecorator {
  return (_target, context) => {
    const className = String(context.name);
    if (options.name !== undefined && !PIPE_NAME_PATTERN.test(options.name)) {
      throw new MidasError("INVALID_PIPE_NAME", `Pipe '${className}' name '${options.name}' must be a valid identifier.`, {
        className,
        name: options.name,
      });
    }
    // Without an explicit name, the build step records one derived from the source class name.
    setKind(context.metadata, "pipe", { ...options, fallbackName: pipeName(className) }, className);
  };
}

/**
 * Marks a class as a Model: a data-only structure (fields, constructor,
 * getters; no methods or setters). It has no runtime behavior; it exists for
 * the semantic model, validation, and documentation. Interfaces and type
 * aliases are marked with a `/** @model *\/` JSDoc tag instead.
 */
export function Model(): ClassDecorator {
  return (_target, context) => {
    setKind(context.metadata, "model", {}, String(context.name));
  };
}

/** Declares an injectable class holding reusable non-UI logic or state. */
export function Service(): ClassDecorator {
  return (_target, context) => {
    setKind(context.metadata, "service", {}, String(context.name));
  };
}

function memberDecorator(list: "inputs" | "outputs", decoratorName: string): FieldDecorator {
  return (_target, context) => {
    if (context.private || context.static || typeof context.name !== "string") {
      throw new MidasError(
        "INVALID_MEMBER_DECORATOR",
        `@${decoratorName}() must decorate a public, non-static, string-named field.`,
        { member: String(context.name) },
      );
    }
    addMember(context.metadata, list, context.name);
  };
}

/** Marks a Component field as settable from a parent view: `[name]="expr"`. */
export function Input(): FieldDecorator {
  return memberDecorator("inputs", "Input");
}

/** Marks a Component `EventEmitter` field as listenable from a parent view: `(name)="..."`. */
export function Output(): FieldDecorator {
  return memberDecorator("outputs", "Output");
}
