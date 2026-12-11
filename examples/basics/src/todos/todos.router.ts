import { Router } from "@midasjs/core";
import { TodoDetailPage } from "./todo-detail.page.js";
import { TodoListPage } from "./todo-list.page.js";

@Router({
  routes: [
    { path: "", component: TodoListPage },
    { path: ":id", component: TodoDetailPage },
  ],
})
export class TodosRouter {}
