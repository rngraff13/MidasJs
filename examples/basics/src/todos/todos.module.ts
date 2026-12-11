import { Module } from "@midasjs/core";
import { SharedModule } from "../shared/shared.module.js";
import { ConfirmBehavior } from "./confirm.behavior.js";
import { TodoDetailPage } from "./todo-detail.page.js";
import { TodoItemComponent } from "./todo-item.component.js";
import { TodoListPage } from "./todo-list.page.js";
import { TodoService } from "./todo.service.js";
import { TodosRouter } from "./todos.router.js";

/** Lazily loaded at /todos. TodoService lives in this module's own injector. */
@Module({
  components: [TodoListPage, TodoItemComponent, TodoDetailPage],
  behaviors: [ConfirmBehavior],
  services: [TodoService],
  imports: [SharedModule],
  router: TodosRouter,
})
export class TodosModule {}
