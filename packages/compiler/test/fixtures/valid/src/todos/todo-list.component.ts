import { ChangeDetector, Component, EventEmitter, Input, Output, type OnInit } from "@midasjs/core";
import type { Todo } from "./todo.js";
import { TodoService } from "./todo.service.js";

@Component({ selector: "todo-list", view: "./todo-list.component.html" })
export class TodoListComponent implements OnInit {
  @Input() filter = "";
  @Output() completed = new EventEmitter<Todo>();
  todos: readonly Todo[] = [];

  constructor(
    private readonly service: TodoService,
    private readonly changes: ChangeDetector,
  ) {}

  onInit(): void {
    this.todos = this.service.list();
    this.changes.markForCheck();
  }

  complete(todo: Todo): void {
    todo.done = true;
    this.completed.emit(todo);
  }
}
