import { AbstractComponent, Input } from "@midasjs/core";
import { UserService } from "../user.service.js";

@AbstractComponent({ view: "./entity-editor.component.html" })
export abstract class EntityEditorComponent<T> {
  @Input() entityId = "";

  constructor(protected readonly users: UserService) {}

  abstract load(): T;
}
