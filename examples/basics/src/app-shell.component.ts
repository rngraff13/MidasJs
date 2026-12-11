import { Component, Navigation } from "@midasjs/core";

/** Layout for the application: its own header, clock, and navigation. */
@Component({ selector: "app-shell", view: "./app-shell.component.html" })
export class AppShellComponent {
  constructor(readonly navigation: Navigation) {}
}
