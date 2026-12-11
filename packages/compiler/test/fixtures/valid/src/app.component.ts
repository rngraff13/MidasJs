import { Component } from "@midasjs/core";

@Component({ selector: "app-root", view: "./app.component.html" })
export class AppComponent {
  title = "Todos";
  protected filter = "";
}
