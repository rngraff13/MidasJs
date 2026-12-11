import { describe, expect, it } from "vitest";
import { TodoService } from "./todo.service.js";

describe("TodoService", () => {
  it("adds, toggles, and clears todos", () => {
    const todos = new TodoService();
    todos.add("Write a test");
    expect(todos.remaining()).toBe(3);
    todos.toggle(todos.find(3)!);
    expect(todos.remaining()).toBe(2);
    todos.clearDone();
    expect(todos.list().map((todo) => todo.title)).not.toContain("Write a test");
  });
});
