// @vitest-environment jsdom
import { ComponentTester } from "@midasjs/core/testing";
import { afterEach, describe, expect, it } from "vitest";
import { TodoItemComponent } from "./todo-item.component.js";
import { TodosModule } from "./todos.module.js";

let tester: ComponentTester<TodoItemComponent> | undefined;
afterEach(() => tester?.destroy());

describe("TodoItemComponent", () => {
  it("renders the todo and emits toggled and removed", () => {
    tester = new ComponentTester(TodoItemComponent, { module: TodosModule, inputs: { todo: { id: 1, title: "Write docs", done: false } } });
    const events: string[] = [];
    tester.instance.toggled.subscribe((todo) => events.push(`toggled ${todo.id}`));
    tester.instance.removed.subscribe((todo) => events.push(`removed ${todo.id}`));

    expect(tester.text("a")).toBe("Write docs");
    tester.check("input[type=checkbox]");
    tester.click("button");
    expect(events).toEqual(["toggled 1", "removed 1"]);
  });

  it("marks its elements for its scoped styles", () => {
    tester = new ComponentTester(TodoItemComponent, { module: TodosModule, inputs: { todo: { id: 2, title: "Ship", done: true } } });
    const host = [...tester.element.attributes].map((attribute) => attribute.name).find((name) => name.startsWith("mh-"));
    expect(host).toMatch(/^mh-[0-9a-z]{6}$/);
    const content = host!.replace(/^mh-/, "m-");
    expect(tester.get(".row").hasAttribute(content)).toBe(true);
    expect(tester.get("a").hasAttribute(content)).toBe(true);
    expect(tester.get(".row").classList.contains("done")).toBe(true);
  });
});
