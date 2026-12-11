import { Router } from "@midasjs/core";
import { AboutPage } from "./about.page.js";
import { HomePage } from "./home.page.js";
import { NotFoundPage } from "./not-found.page.js";
import { HasBooksGuard } from "./stats/has-books.guard.js";

@Router({
  routes: [
    { path: "", component: HomePage },
    { path: "books", load: () => import("./books/books.module.js") },
    { path: "stats", load: () => import("./stats/stats.module.js"), guards: [HasBooksGuard] },
    { path: "about", component: AboutPage, render: "static" },
    { path: "**", component: NotFoundPage },
  ],
})
export class AppRouter {}
