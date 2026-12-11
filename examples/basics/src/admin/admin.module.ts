import { Module, Page, Router } from "@midasjs/core";
import { SessionService } from "../session.service.js";

@Page({ view: "./admin-home.page.html" })
export class AdminHomePage {
  constructor(readonly session: SessionService) {}
}

@Router({
  routes: [
    { path: "", component: AdminHomePage },
    // Nested lazy loading: the audit module is only fetched when visited.
    { path: "audit", load: () => import("./audit/audit.module.js") },
  ],
})
export class AdminRouter {}

/** Lazily loaded at /admin, after UnlockedGuard allows it. */
@Module({ components: [AdminHomePage], router: AdminRouter })
export class AdminModule {}
