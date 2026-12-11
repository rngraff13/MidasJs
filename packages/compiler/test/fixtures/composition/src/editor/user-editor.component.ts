import { Component } from "@midasjs/core";
import type { User } from "../models/user.js";
import { EntityEditorComponent } from "./entity-editor.component.js";

@Component({ selector: "user-editor" })
export class UserEditorComponent extends EntityEditorComponent<User> {
  load(): User {
    return this.users.current();
  }
}
