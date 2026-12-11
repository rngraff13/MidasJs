import { Module } from "@midasjs/core";
import { UserEditorComponent } from "./editor/user-editor.component.js";
import { ProfileComponent } from "./profile.component.js";
import { SharedModule } from "./shared/shared.module.js";
import { ToolbarBehavior } from "./toolbar.behavior.js";
import { UserService } from "./user.service.js";

@Module({
  components: [UserEditorComponent, ProfileComponent],
  behaviors: [ToolbarBehavior],
  partials: ["./shared/user-card.partial.html"],
  services: [UserService],
  imports: [SharedModule],
})
export class AppModule {}
