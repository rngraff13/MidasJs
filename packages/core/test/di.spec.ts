// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { Application, Injector, MidasError, Module, Service } from "@midasjs/core";
import { defineCompiled } from "@midasjs/core/internal";
import {
  AsyncInitComponent,
  NeedsUnregisteredComponent,
  NotDeclaredComponent,
  ParentComponent,
  ScopesModule,
  UnknownChildComponent,
} from "./fixtures/scopes/scopes.js";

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

describe("Injector", () => {
  class Engine {}
  class Car {
    constructor(readonly engine: Engine) {}
  }
  defineCompiled(Car, { deps: () => [Engine] });

  it("creates singletons lazily within the providing injector", () => {
    const injector = new Injector(new Set([Engine, Car]), new Map(), null, "application");
    const car = injector.get(Car);
    expect(car.engine).toBe(injector.get(Engine));
    expect(injector.get(Car)).toBe(car);
  });

  it("resolves from ancestors and constructs in the providing scope", () => {
    const root = new Injector(new Set([Engine]), new Map(), null, "application");
    const child = new Injector(new Set([Car]), new Map(), root, "component:Garage");
    expect(child.get(Car).engine).toBe(root.get(Engine));
  });

  it("reports missing providers with the searched scopes", () => {
    const root = new Injector(new Set(), new Map(), null, "application");
    const child = new Injector(new Set(), new Map(), root, "component:Garage");
    const error = catchError(() => child.get(Engine, "component:Garage"));
    expect(error.code).toBe("SERVICE_NOT_REGISTERED");
    expect(error.details).toMatchObject({
      token: "Engine",
      requestedBy: "component:Garage",
      searchedScopes: ["component:Garage", "application"],
    });
  });

  it("detects dependency cycles", () => {
    class A {}
    class B {}
    defineCompiled(A, { deps: () => [B] });
    defineCompiled(B, { deps: () => [A] });
    const injector = new Injector(new Set([A, B]), new Map(), null, "application");
    expect(catchError(() => injector.get(A)).code).toBe("DEPENDENCY_CYCLE");
  });

  it("refuses to construct classes with uncompiled constructor parameters", () => {
    class Uncompiled {
      constructor(readonly engine: Engine) {}
    }
    const injector = new Injector(new Set([Uncompiled]), new Map(), null, "application");
    expect(catchError(() => injector.get(Uncompiled)).code).toBe("DEPENDENCIES_NOT_COMPILED");
  });

  it("inherits dependencies when a compiled subclass declares no constructor", () => {
    class SportsCar extends Car {}
    defineCompiled(SportsCar, {});
    const injector = new Injector(new Set([Engine, SportsCar]), new Map(), null, "application");
    expect(injector.get(SportsCar).engine).toBeInstanceOf(Engine);
  });
});

describe("component-scoped services", () => {
  it("creates one instance per component and shares it with descendants", () => {
    const container = document.createElement("div");
    const app = new Application(ScopesModule);
    const first = app.mount(ParentComponent, container);
    const second = app.mount(ParentComponent, container);
    expect(first.instance.counter).not.toBe(second.instance.counter);

    const parentId = first.hostElement.querySelector(".parent")!.textContent;
    const childIds = [...first.hostElement.querySelectorAll(".child")].map((node) => node.textContent);
    expect(childIds).toEqual([parentId, parentId]);
  });
});

describe("structured runtime errors", () => {
  it("SERVICE_NOT_REGISTERED names the requesting component", () => {
    const app = new Application(ScopesModule);
    const error = catchError(() => app.mount(NeedsUnregisteredComponent, document.createElement("div")));
    expect(error.code).toBe("SERVICE_NOT_REGISTERED");
    expect(error.details).toMatchObject({ token: "Unregistered", requestedBy: "component:NeedsUnregisteredComponent" });
  });

  it("COMPONENT_NOT_IN_MODULE for undeclared components", () => {
    const app = new Application(ScopesModule);
    expect(catchError(() => app.mount(NotDeclaredComponent, document.createElement("div"))).code).toBe(
      "COMPONENT_NOT_IN_MODULE",
    );
  });

  it("UNKNOWN_ELEMENT for hyphenated elements outside module scope", () => {
    const app = new Application(ScopesModule);
    const error = catchError(() => app.mount(UnknownChildComponent, document.createElement("div")));
    expect(error.code).toBe("UNKNOWN_ELEMENT");
    expect(error.details).toMatchObject({ selector: "missing-thing", module: "ScopesModule" });
  });

  it("COMPONENT_IN_MULTIPLE_MODULES when two modules declare one component", () => {
    @Module({ components: [ParentComponent] })
    class Other {}
    @Module({ imports: [ScopesModule, Other] })
    class Root {}
    expect(catchError(() => new Application(Root)).code).toBe("COMPONENT_IN_MULTIPLE_MODULES");
  });

  it("NOT_A_MODULE for undecorated roots", () => {
    @Service()
    class NotAModule {}
    expect(catchError(() => new Application(NotAModule)).code).toBe("NOT_A_MODULE");
  });
});

describe("lifecycle", () => {
  it("re-renders when an async onInit settles", async () => {
    const app = new Application(ScopesModule);
    const ref = app.mount(AsyncInitComponent, document.createElement("div"));
    expect(ref.hostElement.textContent).toBe("loading");
    await app.whenStable();
    expect(ref.hostElement.textContent).toBe("ready");
  });
});
