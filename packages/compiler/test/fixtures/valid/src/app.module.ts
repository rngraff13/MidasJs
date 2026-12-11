import { Module } from "@midasjs/core";
import { AppComponent } from "./app.component.js";
import { SharedModule } from "./shared/shared.module.js";
import { TodosModule } from "./todos/todos.module.js";

@Module({
  components: [AppComponent],
  imports: [SharedModule, TodosModule],
})
export class AppModule {}
