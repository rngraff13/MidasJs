import { Component } from "@midasjs/core";
import { ConfirmBehavior } from "./confirm.behavior.js";

/** Owns a ConfirmBehavior and decides what confirming means, like the tutorial's detail page. */
@Component({ selector: "confirm-demo", view: "./confirm-demo.component.html" })
export class ConfirmDemoComponent {
  removed = 0;

  constructor(readonly confirm: ConfirmBehavior) {
    confirm.label = "Remove this book";
    confirm.confirmed.subscribe(() => {
      this.removed++;
    });
  }
}
