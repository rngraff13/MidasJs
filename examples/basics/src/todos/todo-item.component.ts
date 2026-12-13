import { Component, EventEmitter, Input, Output } from "@midasjs/core";
import type { Todo } from "./todo.js";

@Component({ selector: "todo-item", view: "./todo-item.component.html", styles: "./todo-item.component.css" })
export class TodoItemComponent {
  @Input() todo!: Todo;
  @Output() toggled = new EventEmitter<Todo>();
  @Output() removed = new EventEmitter<Todo>();
}
