import { Module } from "@midasjs/core";
import { UserBadgeComponent } from "./user-badge.component.js";
import { UserListComponent } from "./user-list.component.js";
import { UserService } from "./user.service.js";

@Module({ components: [UserListComponent, UserBadgeComponent], services: [UserService], exports: [UserListComponent] })
export class UsersModule {}
