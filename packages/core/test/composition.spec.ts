// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { AbstractComponent, Application, Behavior, Component, MidasError, Module } from "@midasjs/core";
import { defineCompiled } from "@midasjs/core/internal";
import {
  CompositionModule,
  CustomEditorComponent,
  GreedyHostComponent,
  LogService,
  PartialHostComponent,
  toolbarDisposals,
  ToolbarHostComponent,
  UserEditorComponent,
} from "./fixtures/composition/composition.js";

function mount<T extends object>(component: new (...args: never[]) => T) {
  const container = document.createElement("div");
  const app = new Application(CompositionModule);
  const ref = app.mount(component, container);
  return { app, ref, container, log: app.injector.get(LogService) };
}

function catchError(work: () => unknown): MidasError {
  try {
    work();
  } catch (error) {
    if (error instanceof MidasError) {
      return error;
    }
    throw error;
  }
  throw new Error("Expected a MidasError.");
}

describe("Abstract Components", () => {
  it("renders the nearest ancestor view when the Component declares none", () => {
    const { ref, log } = mount(UserEditorComponent);
    expect(ref.hostElement.querySelector(".base")?.textContent).toBe(" (user): ready");
    expect(log.entries).toEqual(["init user"]);
  });

  it("uses the Component's own view when present, without merging", () => {
    const { ref } = mount(CustomEditorComponent);
    expect(ref.hostElement.querySelector(".base")).toBeNull();
    expect(ref.hostElement.querySelector(".custom")?.textContent).toBe("Custom : customized");
  });

  it("inherits constructor dependencies and lifecycle from the abstract base", () => {
    const { ref, app } = mount(UserEditorComponent);
    expect((ref.instance as unknown as { log: LogService }).log).toBe(app.injector.get(LogService));
  });

  it("rejects a Component extending a concrete Component", () => {
    @Component({ selector: "concrete-a" })
    class ConcreteA {}
    const error = catchError(() => {
      @Component({ selector: "concrete-b" })
      class ConcreteB extends ConcreteA {}
      return ConcreteB;
    });
    expect(error.code).toBe("COMPONENT_EXTENDS_COMPONENT");
    expect(catchError(() => {
      @AbstractComponent()
      abstract class AbstractOverConcrete extends ConcreteA {}
      return AbstractOverConcrete;
    }).code).toBe("COMPONENT_EXTENDS_COMPONENT");
  });
});

describe("Behaviors", () => {
  it("injects a new instance per constructor parameter and places its view in line", () => {
    const { ref } = mount(ToolbarHostComponent);
    expect(ref.instance.toolbar).not.toBe(ref.instance.second);
    const tags = [...ref.hostElement.children].map((element) => element.className);
    expect(tags).toEqual(["before", "tool", "after"]);
  });

  it("binds the Behavior view to the Behavior instance and runs change detection", async () => {
    const { ref, app } = mount(ToolbarHostComponent);
    const button = ref.hostElement.querySelector<HTMLButtonElement>(".tool")!;
    button.click();
    await app.whenStable();
    expect(ref.instance.toolbar.clicks).toBe(1);
    expect(button.textContent).toBe("Clicked 1");
  });

  it("supports structural placement", () => {
    const { ref, app } = mount(ToolbarHostComponent);
    ref.instance.showSecond = true;
    app.detectChanges();
    expect(ref.hostElement.querySelectorAll(".tool")).toHaveLength(2);
  });

  it("disposes owned Behaviors when the Component is destroyed", () => {
    const { ref } = mount(ToolbarHostComponent);
    toolbarDisposals.length = 0;
    ref.instance.toolbar.clicks = 3;
    ref.destroy();
    expect(toolbarDisposals).toEqual(["dispose toolbar 3", "dispose toolbar 0"]);
  });

  it("may inject only ChangeDetector: their owner drives them", () => {
    // The build step rejects this (BEHAVIOR_DEPENDENCY_NOT_ALLOWED), so these classes are
    // declared locally, which the build step skips, and their metadata is registered by hand.
    @Behavior()
    class ServiceBehavior {
      constructor(readonly log: LogService) {}
    }
    @Component({ selector: "service-behavior-host" })
    class ServiceBehaviorHostComponent {
      constructor(readonly behavior: ServiceBehavior) {}
    }
    @Module({ components: [ServiceBehaviorHostComponent], behaviors: [ServiceBehavior], services: [LogService] })
    class ServiceBehaviorModule {}
    defineCompiled(ServiceBehavior, { deps: () => [LogService] });
    defineCompiled(ServiceBehaviorHostComponent, { deps: () => [ServiceBehavior] });

    const error = catchError(() => new Application(ServiceBehaviorModule).mount(ServiceBehaviorHostComponent, document.createElement("div")));
    expect(error.code).toBe("BEHAVIOR_DEPENDENCY_NOT_ALLOWED");
    expect(error.details).toMatchObject({ behavior: "ServiceBehavior", dependency: "LogService", component: "ServiceBehaviorHostComponent" });
  });

  it("only Components may inject Behaviors", () => {
    const error = catchError(() => mount(GreedyHostComponent));
    expect(error.code).toBe("BEHAVIOR_NOT_INJECTABLE");
    expect(error.details).toMatchObject({ behavior: "ToolbarBehavior", requestedBy: "service:GreedyService" });
  });
});

describe("Partial Views", () => {
  it("inserts partials in place with inputs and defaults", () => {
    const { ref } = mount(PartialHostComponent);
    const cards = [...ref.hostElement.querySelectorAll(".card")];
    expect(cards.map((card) => card.textContent)).toEqual(["Ada x1", "x x2", "y x2"]);
    expect(cards.map((card) => card.classList.contains("many"))).toEqual([false, true, true]);
    expect(ref.hostElement.querySelector("partial-card")).toBeNull();
  });

  it("re-reads inputs on every check", () => {
    const { ref, app } = mount(PartialHostComponent);
    ref.instance.name = "Grace";
    app.detectChanges();
    expect(ref.hostElement.querySelector(".card")?.textContent).toBe("Grace x1");
  });
});
