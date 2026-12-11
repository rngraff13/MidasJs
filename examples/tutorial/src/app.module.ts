import { Module } from "@midasjs/core";
import { AboutPage } from "./about.page.js";
import { AppComponent } from "./app.component.js";
import { AppRouter } from "./app.router.js";
import { BookService } from "./books/book.service.js";
import { HomePage } from "./home.page.js";
import { NotFoundPage } from "./not-found.page.js";

@Module({
  components: [AppComponent, HomePage, NotFoundPage, AboutPage],
  services: [BookService],
  router: AppRouter,
})
export class AppModule {}
