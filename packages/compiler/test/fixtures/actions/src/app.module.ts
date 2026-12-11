import { Module } from "@midasjs/core";
import { AppRouter } from "./app.router.js";
import { HomePage } from "./home.page.js";
import { ShellComponent } from "./shell.component.js";
import { UsersModule } from "./users/users.module.js";

@Module({
  components: [ShellComponent, HomePage],
  imports: [UsersModule],
  router: AppRouter,
})
export class AppModule {}
