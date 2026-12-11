import { Component, Module, Router } from "@midasjs/core";
import { AdminService } from "../admin.module.js";

@Component({ selector: "reports-page", view: "./reports.html" })
export class ReportsComponent {
  constructor(readonly admin: AdminService) {}
}

@Router({ routes: [{ path: "", component: ReportsComponent }] })
export class ReportsRouter {}

@Module({ components: [ReportsComponent], router: ReportsRouter })
export class ReportsModule {}
