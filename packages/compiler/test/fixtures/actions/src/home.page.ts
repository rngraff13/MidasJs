import { Page } from "@midasjs/core";
import { AuditService } from "./users/audit.service.js";

@Page({ view: "./home.page.html" })
export class HomePage {
  constructor(readonly audit: AuditService) {}
}
