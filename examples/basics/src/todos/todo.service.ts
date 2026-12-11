import { Service } from "@midasjs/core";
import type { Todo } from "./todo.js";

/** Module-owned state: the todo list lives here, not in a global store. */
@Service()
export class TodoService {
  private nextId = 1;
  private todos: Todo[] = [];

  constructor() {
    this.add("Read PROJECT.md");
    this.add("Run mds component inspect TodoList");
  }

  list(): readonly Todo[] {
    return this.todos;
  }

  find(id: number): Todo | undefined {
    return this.todos.find((todo) => todo.id === id);
  }

  remaining(): number {
    return this.todos.filter((todo) => !todo.done).length;
  }

  add(title: string): void {
    this.todos = [...this.todos, { id: this.nextId++, title, done: false }];
  }

  toggle(todo: Todo): void {
    todo.done = !todo.done;
  }

  clearDone(): void {
    this.todos = this.todos.filter((todo) => !todo.done);
  }

  remove(todo: Todo): void {
    this.todos = this.todos.filter((candidate) => candidate !== todo);
  }

  /** Simulates a slow API call; the view updates when the Promise settles. */
  async addLater(title: string): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, 500));
    this.add(title);
  }
}
