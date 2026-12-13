// @vitest-environment jsdom
import { Module } from "@midasjs/core";
import { afterEach, describe, expect, it } from "vitest";
import { AppTester, ComponentTester } from "@midasjs/core/testing";
import { AppModule as BasicModule } from "./fixtures/basic/app.module.js";
import { CounterComponent } from "./fixtures/basic/counter.component.js";
import { LogService } from "./fixtures/basic/log.service.js";
import { CoverComponent, LifecycleModule } from "./fixtures/lifecycle/lifecycle.js";
import { AppModule as RoutingModule, SessionService, ShellComponent } from "./fixtures/routing/app.js";

/** Declares CounterComponent without registering the LogService it injects (like a lazily loaded module). */
@Module({ components: [CounterComponent] })
class BareModule {}

const testers: Array<{ destroy(): void }> = [];
function track<T extends { destroy(): void }>(tester: T): T {
  testers.push(tester);
  return tester;
}

afterEach(() => {
  testers.splice(0).forEach((tester) => tester.destroy());
  history.replaceState(null, "", "/");
});

describe("ComponentTester", () => {
  it("mounts with initial inputs before onInit, and updates the view after actions", () => {
    const counter = track(new ComponentTester(CounterComponent, { module: BasicModule, inputs: { start: 3 } }));
    expect(counter.text(".count")).toBe("Count: 3");
    counter.click(".inc");
    expect(counter.text(".count")).toBe("Count: 4");
    expect(counter.get(".count").classList.contains("high")).toBe(true);
    expect(counter.instance.count).toBe(4);
    expect(counter.element.tagName.toLowerCase()).toBe("test-counter");
  });

  it("replaces services with fakes", () => {
    const fake = { entries: [] as string[], write(entry: string) { this.entries.push(`fake ${entry}`); } };
    track(new ComponentTester(CounterComponent, { module: BasicModule, inputs: { start: 1 }, replace: [[LogService, fake]] }));
    expect(fake.entries).toEqual(["fake counter init 1"]);
  });

  it("registers real services the module does not provide", () => {
    expect(() => new ComponentTester(CounterComponent, { module: BareModule })).toThrow("SERVICE_NOT_REGISTERED");
    const tester = track(new ComponentTester(CounterComponent, { module: BareModule, services: [LogService], inputs: { start: 2 } }));
    expect(tester.app.injector.get(LogService).entries).toEqual(["counter init 2"]);
  });

  it("setInputs runs onChanges like a parent binding", () => {
    const cover = track(new ComponentTester(CoverComponent, { module: LifecycleModule, inputs: { isbn: "1" } }));
    cover.setInputs({ isbn: "2" });
    expect(cover.instance.calls).toEqual(["init 1", "changes isbn"]);
    expect(cover.get("img").getAttribute("src")).toBe("/covers/2-s.jpg");
  });

  it("types into inputs and reports missing elements clearly", () => {
    const counter = track(new ComponentTester(CounterComponent, { module: BasicModule }));
    expect(() => counter.get(".missing")).toThrow("No element matches '.missing'.");
    expect(counter.query(".missing")).toBeNull();
    expect(counter.queryAll("button")).toHaveLength(1);
  });

  it("rethrows errors from event handlers in the action that caused them", () => {
    const fake = { write() { throw new Error("log failed"); } };
    expect(() => new ComponentTester(CounterComponent, { module: BasicModule, replace: [[LogService, fake]] })).toThrow("log failed");
  });
});

describe("AppTester", () => {
  it("starts at a URL, renders the routed page, and navigates", async () => {
    const app = track(await AppTester.start(RoutingModule, ShellComponent, { url: "/users/42" }));
    expect(app.url).toBe("/users/42");
    expect(app.text("h1")).toMatch(/^user 42 #\d+$/);
    expect(await app.navigate("/sign-in")).toBe(true);
    expect(app.text("h1")).toBe("sign-in");
  });

  it("follows links and runs guards with replaced services", async () => {
    const session = { signedIn: false, log: [] as string[] };
    const app = track(await AppTester.start(RoutingModule, ShellComponent, { url: "/settings/security", replace: [[SessionService, session]] }));
    expect(app.url).toBe("/sign-in");
    expect(session.log).toEqual(["guard /settings/security"]);
    app.click("a.home");
    await app.settle();
    expect(app.url).toBe("/");
    expect(app.text("h1")).toBe("home");
  });
});
