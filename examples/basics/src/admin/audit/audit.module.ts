import { Module, Page, Router } from "@midasjs/core";
import { SessionService } from "../../session.service.js";

@Page({ view: "./audit-log.page.html" })
export class AuditLogPage {
  readonly entries = ["App started", "Admin unlocked", "Audit module loaded"];

  constructor(readonly session: SessionService) {}
}

@Router({ routes: [{ path: "", component: AuditLogPage }] })
export class AuditRouter {}

/** Lazily loaded at /admin/audit, inside the lazily loaded AdminModule. */
@Module({ components: [AuditLogPage], router: AuditRouter })
export class AuditModule {}
