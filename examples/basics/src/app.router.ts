import { Router } from "@midasjs/core";
import { AppShellComponent } from "./app-shell.component.js";
import { HomePage } from "./home.page.js";
import { LaunchPage } from "./launch.page.js";
import { LockedPage } from "./locked.page.js";
import { NotFoundPage } from "./not-found.page.js";
import { PlaygroundPage } from "./playground.page.js";
import { PricingPage } from "./pricing.page.js";
import { SiteLayoutComponent } from "./site/site-layout.component.js";
import { UnlockedGuard } from "./unlocked.guard.js";

/**
 * Layouts are parent routes with a component: the public site and the app each
 * have their own, and a Page may have none. Two `path: ""` groups are fine:
 * when no child of the first matches, matching falls through to the next.
 */
@Router({
  routes: [
    // The public site: static HTML, inside the site layout.
    {
      path: "",
      component: SiteLayoutComponent,
      render: "static",
      children: [
        { path: "", component: HomePage },
        { path: "pricing", component: PricingPage },
        { path: "blog", load: () => import("./blog/blog.module.js") },
      ],
    },
    // A static page with no layout.
    { path: "launch", component: LaunchPage, render: "static" },

    // The application: rendered in the browser, inside the app shell.
    {
      path: "",
      component: AppShellComponent,
      children: [
        { path: "playground", component: PlaygroundPage },
        { path: "todos", load: () => import("./todos/todos.module.js") },
        { path: "admin", guards: [UnlockedGuard], load: () => import("./admin/admin.module.js") },
        { path: "locked", component: LockedPage },
      ],
    },

    { path: "**", component: NotFoundPage, render: "static" },
  ],
})
export class AppRouter {}
