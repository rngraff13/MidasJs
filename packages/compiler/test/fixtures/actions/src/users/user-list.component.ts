import { Component } from "@midasjs/core";
import { AuditService } from "./audit.service.js";
import { UserService } from "./user.service.js";

@Component({ selector: "user-list", view: "./user-list.component.html" })
export class UserListComponent {
  constructor(
    readonly users: UserService,
    readonly audit: AuditService,
  ) {}
}
