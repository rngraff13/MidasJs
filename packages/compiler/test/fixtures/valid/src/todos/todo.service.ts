import { Service } from "@midasjs/core";
import type { Todo } from "./todo.js";

@Service()
export class TodoService {
  private readonly todos: Todo[] = [{ id: 1, title: "Write tests", done: false }];

  list(): readonly Todo[] {
    return this.todos;
  }
}
