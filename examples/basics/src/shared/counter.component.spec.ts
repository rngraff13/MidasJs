// @vitest-environment jsdom
import { Application } from "@midasjs/core";
import { expect, it } from "vitest";
import { CounterComponent } from "./counter.component.js";
import { SharedModule } from "./shared.module.js";

// The component-test pattern from the Testing guide (site/content/guide/11-testing.md).
it("counts clicks", () => {
  const app = new Application(SharedModule);
  const ref = app.mount(CounterComponent, document.createElement("div"));
  ref.hostElement.querySelector("button")!.click();
  app.detectChanges();
  expect(ref.hostElement.querySelector(".value")!.textContent).toBe(String(ref.instance.step));
  app.destroy();
});
