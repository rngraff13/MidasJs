import { Component, Input, Module, Router } from "@midasjs/core";

@Component({ selector: "admin-home", view: "./admin-home.html" })
export class AdminHomeComponent {}

@Component({ selector: "admin-user", view: "./admin-home.html" })
export class AdminUserComponent {
  @Input() id = "";
}

@Router({
  routes: [
    { path: "", component: AdminHomeComponent },
    { path: "users/:id", component: AdminUserComponent },
    { path: "reports", load: () => import("./reports/reports.module.js") },
  ],
})
export class AdminRouter {}

@Module({ components: [AdminHomeComponent, AdminUserComponent], router: AdminRouter })
export class AdminModule {}
