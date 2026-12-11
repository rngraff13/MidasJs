import { Component } from "@midasjs/core";
import type { User } from "./models/user.js";
import { ToolbarBehavior } from "./toolbar.behavior.js";
import { UserService } from "./user.service.js";

@Component({ selector: "app-profile", view: "./profile.component.html" })
export class ProfileComponent {
  readonly user: User;

  constructor(
    readonly toolbar: ToolbarBehavior,
    users: UserService,
  ) {
    this.user = users.current();
  }
}
