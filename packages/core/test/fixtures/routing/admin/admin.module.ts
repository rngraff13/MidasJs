import { Component, Module, Router, Service } from "@midasjs/core";
import { SessionService } from "../app.js";

@Service()
export class AdminService {
  readonly label = "admin service";
}

@Component({ selector: "admin-home", view: "./admin-home.html" })
export class AdminHomeComponent {
  constructor(
    readonly admin: AdminService,
    readonly session: SessionService,
  ) {}
}

@Router({
  routes: [
    { path: "", component: AdminHomeComponent },
    { path: "reports", load: () => import("./reports/reports.module.js") },
  ],
})
export class AdminRouter {}

@Module({ components: [AdminHomeComponent], services: [AdminService], router: AdminRouter })
export class AdminModule {}
