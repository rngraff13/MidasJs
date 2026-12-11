import { Component } from "@midasjs/core";

/** Declared by UsersModule but not exported, yet used by HomePage. */
@Component({ selector: "user-badge", view: "./user-badge.component.html" })
export class UserBadgeComponent {}
