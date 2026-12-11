import { Module } from "@midasjs/core";
import { TodoListComponent } from "./todo-list.component.js";
import { TodoService } from "./todo.service.js";

@Module({
  components: [TodoListComponent],
  services: [TodoService],
  exports: [TodoListComponent],
})
export class TodosModule {}
