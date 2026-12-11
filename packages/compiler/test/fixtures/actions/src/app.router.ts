import { Router } from "@midasjs/core";
import { HomePage } from "./home.page.js";
import { ShellComponent } from "./shell.component.js";

@Router({
  routes: [
    { path: "", component: HomePage },
    {
      path: "account",
      component: ShellComponent,
      children: [
        { path: "", component: HomePage },
      ],
    },
    { path: "profile/:id", component: HomePage },
    { path: "**", component: HomePage },
  ],
})
export class AppRouter {}
