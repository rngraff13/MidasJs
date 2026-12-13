// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { Application } from "@midasjs/core";
import { CoverComponent, LifecycleModule, ShelfComponent } from "./fixtures/lifecycle/lifecycle.js";

let app: Application | undefined;

function start() {
  const container = document.createElement("div");
  app = new Application(LifecycleModule);
  const ref = app.mount(ShelfComponent, container);
  const instance = (): CoverComponent => CoverComponent.last!;
  return { app, shelf: ref.instance, container, instance };
}

afterEach(() => {
  app?.destroy();
  app = undefined;
});

describe("onChanges", () => {
  it("does not run for the first inputs, which onInit sees", () => {
    const { instance } = start();
    expect(instance().calls).toEqual(["init 111"]);
  });

  it("runs once per check with every changed input, before the view updates", () => {
    const { app, shelf, container, instance } = start();
    shelf.isbn = "222";
    shelf.size = "l";
    app.detectChanges();
    expect(instance().calls).toEqual(["init 111", "changes isbn,size"]);
    expect(instance().seen[0]).toEqual({ isbn: { previous: "111", current: "222" }, size: { previous: "s", current: "l" } });
    expect(container.querySelector("img")!.getAttribute("src")).toBe("/covers/222-l.jpg");
  });

  it("does not run when no input changed", () => {
    const { app, shelf, instance } = start();
    shelf.title = "Other";
    app.detectChanges();
    expect(instance().calls).toEqual(["init 111"]);
  });
});
