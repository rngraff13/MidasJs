import { Page } from "@midasjs/core";
import { ConfirmBehavior } from "./confirm.behavior.js";
import type { Todo } from "./todo.js";
import { TodoService } from "./todo.service.js";

@Page({ view: "./todo-list.page.html" })
export class TodoListPage {
  draft = "";
  saving = false;

  constructor(
    private readonly todos: TodoService,
    readonly clearDone: ConfirmBehavior,
  ) {
    clearDone.label = "Clear done";
    clearDone.confirmed.subscribe(() => {
      this.todos.clearDone();
      this.syncClearDone();
    });
    this.syncClearDone();
  }

  get items(): readonly Todo[] {
    return this.todos.list();
  }

  get remaining(): number {
    return this.todos.remaining();
  }

  get done(): number {
    return this.items.length - this.remaining;
  }

  add(): void {
    const title = this.draft.trim();
    if (title) {
      this.todos.add(title);
      this.draft = "";
    }
  }

  async addSlowly(): Promise<void> {
    const title = this.draft.trim() || "Something slow";
    this.saving = true;
    this.draft = "";
    await this.todos.addLater(title);
    this.saving = false;
  }

  toggle(todo: Todo): void {
    this.todos.toggle(todo);
    this.syncClearDone();
  }

  remove(todo: Todo): void {
    this.todos.remove(todo);
    this.syncClearDone();
  }

  private syncClearDone(): void {
    this.clearDone.disabled = this.done === 0;
  }
}
