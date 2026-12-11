import { AbstractComponent } from "@midasjs/core";
import type { User } from "./user.js";

/** Shared editor behavior; subclasses say what they edit. */
@AbstractComponent({ view: "./editor-base.component.html" })
export abstract class EditorBase<T> {
  abstract readonly title: string;
  abstract load(id: string): T;
  abstract owner(): User;
}
