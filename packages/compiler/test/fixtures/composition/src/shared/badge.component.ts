import { Component, Input } from "@midasjs/core";

@Component({ selector: "app-badge", view: "./badge.component.html" })
export class BadgeComponent {
  @Input() label = "";
}
