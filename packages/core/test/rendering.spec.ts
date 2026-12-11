// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { Application } from "@midasjs/core";
import { AppComponent } from "./fixtures/basic/app.component.js";
import { AppModule } from "./fixtures/basic/app.module.js";
import { LogService } from "./fixtures/basic/log.service.js";

let app: Application | undefined;

function start() {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const errors: unknown[] = [];
  app = new Application(AppModule, { onError: (error) => errors.push(error) });
  const ref = app.mount(AppComponent, container);
  const query = <T extends Element = HTMLElement>(selector: string) => container.querySelector(selector) as T;
  return { app, ref, container, query, errors, component: ref.instance };
}

afterEach(() => {
  app?.destroy();
  app = undefined;
  document.body.innerHTML = "";
});

describe("rendering", () => {
  it("renders interpolation, attribute bindings, and loops on mount", () => {
    const { query, container } = start();
    expect(query("h1").textContent).toBe("Hello Ada!");
    expect(query("h1").getAttribute("data-name")).toBe("Ada");
    const rows = [...container.querySelectorAll("li")].map((li) => li.textContent);
    expect(rows).toEqual(["0: a", "1: b", "2: c"]);
    expect(query("li:nth-child(2)").getAttribute("data-index")).toBe("1");
  });

  it("keeps component host elements and renders child views inside them", () => {
    const { query } = start();
    expect(query("test-app")).not.toBeNull();
    expect(query("test-counter .count").textContent).toBe("Count: 3");
  });

  it("drops comments and whitespace-only text", () => {
    const { query } = start();
    const texts = [...query("test-app").childNodes].filter((node) => node.nodeType === Node.TEXT_NODE);
    expect(texts).toHaveLength(0);
  });
});

describe("change detection", () => {
  it("re-renders after a DOM event handler runs", async () => {
    const { app, query } = start();
    query("test-counter .inc").click();
    await app.whenStable();
    expect(query("test-counter .count").textContent).toBe("Count: 4");
    expect(query("test-counter .count").classList.contains("high")).toBe(true);
  });

  it("delivers component outputs to the parent", async () => {
    const { app, query, component } = start();
    expect(query("p.last")).toBeNull();
    query("test-counter .inc").click();
    await app.whenStable();
    expect(component.lastChange).toBe(4);
    expect(query("p.last").textContent).toBe("Last: 4");
  });

  it("binds DOM properties", async () => {
    const { app, query } = start();
    const button = query<HTMLButtonElement>("test-counter .inc");
    expect(button.disabled).toBe(false);
    button.click();
    button.click();
    await app.whenStable();
    expect(button.disabled).toBe(true);
  });

  it("re-renders when a Promise returned by a handler settles", async () => {
    const { app, query } = start();
    query("button.rename").click();
    await app.whenStable();
    expect(query("h1").textContent).toBe("Hello Grace!");
  });

  it("does not re-render state changed outside tracked paths until asked", async () => {
    const { app, query, component } = start();
    component.name = "Linus";
    await app.whenStable();
    expect(query("h1").textContent).toBe("Hello Ada!");
    component.changes.markForCheck();
    await app.whenStable();
    expect(query("h1").textContent).toBe("Hello Linus!");
  });
});

describe("two-way binding", () => {
  it("syncs input value in both directions", async () => {
    const { app, query, component } = start();
    const input = query<HTMLInputElement>("input.name");
    expect(input.value).toBe("Ada");
    input.value = "Barbara";
    input.dispatchEvent(new Event("input"));
    await app.whenStable();
    expect(component.name).toBe("Barbara");
    expect(query("h1").textContent).toBe("Hello Barbara!");
  });

  it("syncs checkbox checked state", async () => {
    const { app, query, component } = start();
    query<HTMLInputElement>("input.agree").click();
    await app.whenStable();
    expect(component.agreed).toBe(true);
  });
});

describe("structural bindings", () => {
  it("*if creates and destroys a child component with lifecycle hooks", async () => {
    const { app, query, component } = start();
    const log = app.injector.get(LogService);
    expect(log.entries).toEqual(["counter init 3"]);
    component.showCounter = false;
    app.detectChanges();
    expect(query("test-counter")).toBeNull();
    expect(log.entries).toEqual(["counter init 3", "counter destroy"]);
    component.showCounter = true;
    app.detectChanges();
    expect(query("test-counter .count").textContent).toBe("Count: 3");
  });

  it("*for reuses row elements by item identity when reordering", () => {
    const { app, container, component } = start();
    const [a, b, c] = container.querySelectorAll("li");
    component.items = ["c", "a", "b"];
    app.detectChanges();
    const rows = [...container.querySelectorAll("li")];
    expect(rows).toEqual([c, a, b]);
    expect(rows.map((li) => li.textContent)).toEqual(["0: c", "1: a", "2: b"]);
  });

  it("*for adds and removes rows", () => {
    const { app, container, component } = start();
    component.items = ["a", "z"];
    app.detectChanges();
    expect([...container.querySelectorAll("li")].map((li) => li.textContent)).toEqual(["0: a", "1: z"]);
    component.items = [];
    app.detectChanges();
    expect(container.querySelectorAll("li")).toHaveLength(0);
  });
});

describe("dependency injection", () => {
  it("shares application-scope services between components", () => {
    const { app, component } = start();
    expect(component.log).toBe(app.injector.get(LogService));
  });
});
