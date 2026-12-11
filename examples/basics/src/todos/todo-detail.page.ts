import { Input, Page } from "@midasjs/core";
import type { Todo } from "./todo.js";
import { TodoService } from "./todo.service.js";

@Page({ view: "./todo-detail.page.html" })
export class TodoDetailPage {
  /** Receives the `:id` route parameter. */
  @Input() id = "";

  constructor(private readonly todos: TodoService) {}

  get todo(): Todo | undefined {
    return this.todos.find(Number(this.id));
  }

  toggle(todo: Todo): void {
    this.todos.toggle(todo);
  }
}
